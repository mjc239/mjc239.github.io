#!/usr/bin/env python
"""
Check "learn as you play" on the app's own levels, before building it.

DartsStrats notebook 27 found the posterior-weighted rule ("B") the best way to
learn a player during a game, on a research grid of exactly solved throws. The
app would run it on something coarser: its own 35 solved levels, stored as
16-bit probabilities. This replays notebook 27's experiment on exactly those
tables. The belief is a weight on each level, updated after every dart from the
level's own tables, and the aim minimises the belief-weighted expected visits.
Every decision is then priced under an exactly solved *true* throw that is on
none of the app's levels.

Rules, all facing the same darts in a given session:
    oracle            knows the true throw (loss 0 by definition)
    fixed             the stated level's own aims: the app today
    B                 the proposal: round and heavy-tailed levels, half the prior
                      on each, and a 1% allowance for a mistyped or wild dart
    B, no allowance   the same with the tables' probabilities taken literally
    B, round only     without the heavy-tailed levels
    B, all shapes     with the tall and wide levels too (a quarter on each shape)
    research grid     notebook 27's wide grid: 46 exact solves, no quantisation

Writes _apps/darts/solver/learning_legs.csv.gz (one row per leg) and prints the
summary the report quotes (_apps/darts/LEARNING_CHECK.md).

Needs a DartsStrats checkout, next to this repository by default:
    python _apps/darts/solver/check_learning.py [--darts-repo PATH] [--sessions 40 --legs 10]
"""
import os

for _v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(_v, "1")   # one thread per worker; the pool supplies the parallelism
import argparse
import json
import sys
import time
from multiprocessing import Pool

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
OUT = os.path.join(HERE, "learning_legs.csv.gz")

EPS = 0.01          # the allowance for a mistyped or wild dart
N_OBS = 57          # distinguishable observations: (score, landed in a double?)
SPREAD = 1.4        # the prior's spread around the stated standard (notebook 27)

# true throws: none of them is one of the app's levels
TRUTHS = {
    "round 15 mm": dict(sigma=15.0),
    "round 9 mm": dict(sigma=9.0),
    "round 30 mm": dict(sigma=30.0),
    "round 20 mm": dict(sigma=20.0),
    "heavy-tailed 15 mm (nu 2.3)": dict(sigma=15.0, nu=2.3),
    "heavy-tailed 9 mm (nu 4)": dict(sigma=9.0, nu=4.0),
    "tall 15 mm (1.5 : 1)": dict(Sigma=[[15.0 ** 2 / 1.5, 0.0], [0.0, 15.0 ** 2 * 1.5]]),
    "round 6 mm": dict(sigma=6.0),
}
# (name, truth, stated sigma: one of the app's round levels, typo rate)
SCENARIOS = [
    ("league, says league", "round 15 mm", 16.0, 0.0),
    ("county, says county", "round 9 mm", 10.0, 0.0),
    ("pub, says pub", "round 30 mm", 27.0, 0.0),
    ("club, says county", "round 20 mm", 10.0, 0.0),
    ("county, says league", "round 9 mm", 16.0, 0.0),
    ("heavy-tailed league, says league", "heavy-tailed 15 mm (nu 2.3)", 16.0, 0.0),
    ("heavy-tailed county, says county", "heavy-tailed 9 mm (nu 4)", 10.0, 0.0),
    ("tall league, says league", "tall 15 mm (1.5 : 1)", 16.0, 0.0),
    ("league, says league, 2% typos", "round 15 mm", 16.0, 0.02),
    ("world class, says world class", "round 6 mm", 6.5, 0.0),
]
RULES = ["oracle", "fixed", "B", "B, no allowance", "B, round only", "B, all shapes", "research grid",
         "B, with blends"]
# rule -> (belief, allowance)
BELIEF_OF = {"B": ("app2", EPS), "B, no allowance": ("app2", 0.0), "B, round only": ("round", EPS),
             "B, all shapes": ("app4", EPS), "research grid": ("grid", 0.0),
             "B, with blends": ("app2blend", EPS)}
BLENDS = (0.25, 0.5, 0.75)   # virtual levels between each pair of neighbouring levels

BELIEFS = {}      # name -> (ModelSet, sigma per model, family per model)
TRUTH_SETS = {}


def app_models(man, families, blends=()):
    """
    The app's quantised levels as one darts.adaptive.ModelSet, read from the shipped files.

    blends adds virtual levels between each pair of neighbouring levels of a shape,
    mixed exactly as the app's slider mixes them (outcome probabilities and
    values, with weight w on the second), at sigma interpolated in log sigma.
    """
    from darts.adaptive import ModelSet
    from make_fixture import DATA, read_level
    S = np.array(man["scores"], dtype=np.int64)
    co_idx = np.searchsorted(S, man["checkout_scores"])
    tabs, sig, fam = [], [], []
    for model in man["models"]:
        if model["id"] not in families:
            continue
        mt = [read_level(man, os.path.join(DATA, lv["file"])) for lv in model["levels"]]
        ms = [lv["sigma"] for lv in model["levels"]]
        for k, (t, sg) in enumerate(zip(mt, ms)):
            tabs.append(t)
            sig.append(sg)
            fam.append(model["id"])
            if k + 1 < len(mt):
                for w in blends:
                    tabs.append({n: (1 - w) * t[n] + w * mt[k + 1][n] for n in
                                 ("P", "CO", "V1", "V2tab", "V3tab", "V2low", "V3low")})
                    sig.append(float(np.exp((1 - w) * np.log(sg) + w * np.log(ms[k + 1]))))
                    fam.append(model["id"])
    m = ModelSet.__new__(ModelSet)
    m.S = S
    m.P = np.stack([t["P"] for t in tabs])
    m.CP = np.zeros_like(m.P)
    m.CP[:, :, co_idx] = np.stack([t["CO"] for t in tabs])
    for name in ("V1", "V2tab", "V3tab", "V2low", "V3low"):
        setattr(m, name, np.stack([t[name] for t in tabs]))
    if not blends:   # a blend has no stored aims of its own; only "fixed" reads them
        for name in ("pol1", "pol2tab", "pol3tab", "pol2low", "pol3low"):
            setattr(m, name, np.stack([t[name] for t in tabs]))
    m.u2, m.u3 = man["u2_indep"], man["u3_indep"]
    m.K, m.n = m.P.shape[:2]
    m._co_col = {int(c): int(i) for c, i in zip(man["checkout_scores"], co_idx)}
    m.labels = [f"{f}-{s:g}" for f, s in zip(fam, sig)]
    return m, np.array(sig), np.array(fam)


def _solve_grid(args):
    from darts.adaptive import solve_model
    from darts.transitions import matched_scale
    sigma, nu = args
    return solve_model(sigma if nu is None else matched_scale(sigma, nu), nu=nu, throw_away=True)


def _solve_truth(name):
    from darts.adaptive import ModelSet, solve_model
    from darts.transitions import matched_scale
    spec = TRUTHS[name]
    if "Sigma" in spec:
        solved = solve_model(Sigma_mm=np.array(spec["Sigma"]), throw_away=True)
    else:
        nu = spec.get("nu")
        solved = solve_model(spec["sigma"] if nu is None else matched_scale(spec["sigma"], nu), nu=nu,
                             throw_away=True)
    return name, ModelSet([solved], labels=[name])


def build(jobs):
    from darts.adaptive import ModelSet
    man = json.load(open(os.path.join(SITE, "public", "apps", "darts", "data", "levels.json")))
    grid = np.unique(np.round(np.r_[np.geomspace(5.0, 36.0, 20), 10.0, 16.0, 28.0], 3))
    with Pool(jobs) as pool:
        g = pool.map_async(_solve_grid, [(float(s), None) for s in grid] + [(float(s), 2.25) for s in grid], chunksize=1)
        t = pool.map_async(_solve_truth, list(TRUTHS), chunksize=1)
        for name, fams in [("app2", ("round", "heavy")), ("round", ("round",)),
                           ("app4", ("round", "heavy", "tall", "wide"))]:
            BELIEFS[name] = app_models(man, fams)
        BELIEFS["app2blend"] = app_models(man, ("round", "heavy"), BLENDS)
        solved = g.get()
        TRUTH_SETS.update(dict(t.get()))
    BELIEFS["grid"] = (ModelSet(solved), np.r_[grid, grid], np.array(["round"] * len(grid) + ["heavy"] * len(grid)))
    # the app's aims and the research grid's are the same 9,041 points plus the
    # deliberate miss, in the same order
    assert BELIEFS["app2"][0].n == next(iter(TRUTH_SETS.values())).n


def prior(sig, fam, stated):
    """
    A lognormal around the stated standard (spread SPREAD), each level taking the
    probability of its own cell in log sigma (halfway to its neighbours, the end
    cells running to infinity), the shapes sharing equally: learn.js's prior.
    """
    from scipy.special import ndtr
    out = np.zeros(len(sig))
    shapes = np.unique(fam)
    for f in shapes:
        idx = np.flatnonzero(fam == f)
        idx = idx[np.argsort(sig[idx])]
        ls = np.log(sig[idx])
        edges = np.r_[-np.inf, (ls[1:] + ls[:-1]) / 2, np.inf]
        cdf = ndtr((edges - np.log(stated)) / np.log(SPREAD))
        out[idx] = np.diff(cdf) / len(shapes)
    return out


def play(rule, truth, stated, typo, n_legs, seed, max_visits=300):
    """notebook 27's darts.adaptive.play_session, with the allowance and typos; same random streams."""
    throw_rng = np.random.default_rng([seed, 0])
    typo_rng = np.random.default_rng([seed, 3])
    if rule in BELIEF_OF:
        bname, eps = BELIEF_OF[rule]
        models, sig, fam = BELIEFS[bname]
        w = prior(sig, fam, stated)
    else:
        models, sig, fam = BELIEFS["round"]
        fixed_k = int(np.argmin(np.abs(sig - stated)))
    rows = []
    for leg in range(n_legs):
        u = s = 501
        d, visits, darts, loss, wrong, t_rule = 1, 1, 0, 0.0, 0, 0.0
        while True:
            t0 = time.perf_counter()
            if rule == "oracle":
                a = truth.policy(0, u, d, s)
            elif rule == "fixed":
                a = models.policy(fixed_k, u, d, s)
            else:
                ks = np.flatnonzero(w > 1e-6)
                a = int(np.argmin((w[ks] / w[ks].sum()) @ models.q(u, d, s, ks)))
            t_rule += time.perf_counter() - t0
            qt = truth.q(u, d, s, [0])[0]
            loss += qt[a] - qt.min()
            wrong += qt[a] - qt.min() > 1e-9
            j, dbl = truth.sample(0, a, throw_rng)
            darts += 1
            if rule in BELIEF_OF:
                oj, odbl = j, dbl
                if typo and typo_rng.random() < typo:        # the player enters the wrong score
                    oj = int(typo_rng.integers(len(models.S)))
                    odbl = bool(models.S[oj] in models._co_col and typo_rng.random() < 0.5)
                p = models.CP[:, a, oj] if odbl else models.P[:, a, oj] - models.CP[:, a, oj]
                w = w * ((1 - eps) * np.clip(p, 0.0, 1.0) + eps / N_OBS)
                if w.sum() <= 0:     # every level ruled out: start again from the prior
                    w = prior(sig, fam, stated)
                w /= w.sum()
            t = int(truth.S[j])
            if t == u and dbl:
                break
            if t <= u - 2:
                u -= t
                if d == 3:
                    s, d, visits = u, 1, visits + 1
                else:
                    d += 1
            else:
                u, d, visits = s, 1, visits + 1
            if visits > max_visits:
                break
        row = dict(leg=leg + 1, loss=loss, visits=visits, darts=darts, wrong=wrong, rule_seconds=t_rule)
        if rule in BELIEF_OF:
            row.update(sigma_mean=float(w @ sig), heavy=float(w[fam == "heavy"].sum()),
                       top=models.labels[int(np.argmax(w))] if hasattr(models, "labels") and models.labels else "",
                       top_weight=float(w.max()))
        rows.append(row)
    return rows


def run_one(task):
    i, rule, session, n_legs = task
    name, truth, stated, typo = SCENARIOS[i]
    rows = play(rule, TRUTH_SETS[truth], stated, typo, n_legs, seed=10_000 * (i + 1) + session)
    for r in rows:
        r.update(scenario=name, truth=truth, stated=stated, typo=typo, rule=rule, session=session)
    return rows


def summarise(df):
    import pandas as pd
    names = [s[0] for s in SCENARIOS]
    per = df.groupby(["scenario", "rule", "session"]).loss.mean().unstack("rule")
    tab = per.groupby("scenario").mean().reindex(names)[RULES[1:]]
    print("\nExtra visits per leg over the oracle (mean over all legs of a session, then sessions)")
    print(tab.to_string(float_format=lambda x: f"{x:.3f}"))
    for a in ["fixed", "B, no allowance", "B, round only", "B, all shapes", "research grid", "B, with blends"]:
        d = (per[a] - per["B"]).groupby("scenario").agg(["mean", "sem"]).reindex(names)
        d["z"] = d["mean"] / d["sem"]
        print(f"\n{a} minus B (paired over sessions; positive = B better)")
        print(d.to_string(float_format=lambda x: f"{x:.4f}"))
    first = df[df.leg == 1].groupby(["scenario", "rule"]).loss.mean().unstack().reindex(names)[RULES[1:]]
    print("\nFirst leg only")
    print(first.to_string(float_format=lambda x: f"{x:.3f}"))
    late = df[df.leg > df.leg.max() // 2].groupby(["scenario", "rule"]).loss.mean().unstack().reindex(names)[RULES[1:]]
    print("\nSecond half of the session only")
    print(late.to_string(float_format=lambda x: f"{x:.3f}"))
    b = df[df.rule == "B"]
    last = b[b.leg == b.leg.max()].groupby("scenario")[["sigma_mean", "heavy", "top_weight"]].median().reindex(names)
    print("\nB's belief after the last leg (medians): equivalent sigma, P(heavy-tailed), weight on its top level")
    print(last.to_string(float_format=lambda x: f"{x:.2f}"))
    c = df.groupby("rule").agg(s=("rule_seconds", "sum"), n=("darts", "sum"))
    print("\nms per dart deciding (Python, one thread):")
    print((1000 * c.s / c.n).reindex(RULES).round(1).to_string())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--darts-repo", default=os.path.join(SITE, "..", "DartsStrats"))
    ap.add_argument("--sessions", type=int, default=40)
    ap.add_argument("--legs", type=int, default=10)
    ap.add_argument("--jobs", type=int, default=os.cpu_count())
    ap.add_argument("--summary-only", action="store_true", help="re-print the summary from the saved legs")
    ap.add_argument("--rules", nargs="*", help="play only these rules and merge them into the saved legs")
    args = ap.parse_args()
    sys.path.insert(0, os.path.abspath(args.darts_repo))
    sys.path.insert(0, HERE)
    import pandas as pd
    if args.summary_only:
        summarise(pd.read_csv(OUT))
        return
    t0 = time.perf_counter()
    build(args.jobs)
    print(f"built: app beliefs, {len(TRUTH_SETS)} true throws and the research grid in {time.perf_counter() - t0:.0f}s", flush=True)
    rules = args.rules or RULES
    tasks = [(i, r, s, args.legs) for r in reversed(rules) for i in range(len(SCENARIOS)) for s in range(args.sessions)]
    out = []
    t0 = time.perf_counter()
    with Pool(args.jobs) as pool:
        for k, rows in enumerate(pool.imap_unordered(run_one, tasks, chunksize=2)):
            out.extend(rows)
            if (k + 1) % max(1, len(tasks) // 10) == 0:
                print(f"  {k + 1}/{len(tasks)} sessions, {time.perf_counter() - t0:.0f}s", flush=True)
    df = pd.DataFrame(out)
    if args.rules and os.path.exists(OUT):
        old = pd.read_csv(OUT)
        df = pd.concat([old[~old.rule.isin(rules)], df])
    df = df.sort_values(["scenario", "rule", "session", "leg"])
    df.to_csv(OUT, index=False, float_format="%.6g")
    print(f"played {len(tasks)} sessions in {time.perf_counter() - t0:.0f}s; wrote {OUT}")
    summarise(df)


if __name__ == "__main__":
    main()
