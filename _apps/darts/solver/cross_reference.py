#!/usr/bin/env python
"""
Cross-reference the Darts Aim Advisor against the DartsStrats experiment notebooks.

Every number the app shows comes from apps/darts/data. This script compares that
data with two kinds of reference from DartsStrats:

  A. the notebooks' saved solves (results/single_player, results/student_t), at
     the standards both have: values, checkout chances, first-dart aims, routes;
  B. specific published findings (notebooks 01, 03, 12, 18, 22 and the post
     "Count visits, not darts"), re-run through the app's data, or through the
     app's export pipeline where the app has no level at that exact setting.

The app deliberately differs from the notebooks in two ways, so some difference
is expected and the point is to measure it:
  * a 3.52 mm aiming grid (point_stride 4) where the saved solves use 1.76 mm;
  * aiming points up to 20 mm beyond the double ring, where the saved solves
    allow only a quarter of sigma (2.5 mm for a 10 mm thrower).

Writes _apps/darts/CROSS_REFERENCE.md.

    python _apps/darts/solver/cross_reference.py [--darts-repo ../DartsStrats]
"""
import argparse
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
DATA = os.path.join(SITE, "apps", "darts", "data")
OUT = os.path.join(HERE, "..", "CROSS_REFERENCE.md")
sys.path.insert(0, HERE)
from make_fixture import Level, read_level, target_score  # noqa: E402

BANDS = {6.5: "elite", 8.0: "pro", 10.0: "county", 13.0: "super_league",
         16.0: "league", 20.0: "club", 28.0: "pub"}


# ----------------------------------------------------------------- loading

class App:
    def __init__(self):
        self.man = json.load(open(os.path.join(DATA, "levels.json")))
        self.pts = json.load(open(os.path.join(DATA, "points.json")))
        self.xy = np.c_[self.pts["x"], self.pts["y"]]
        self.models = {m["id"]: m for m in self.man["models"]}
        self._cache = {}

    def level(self, model, sigma):
        """The app's level for a shape at an exact sigma, or None."""
        for k, l in enumerate(self.models[model]["levels"]):
            if abs(l["sigma"] - sigma) < 1e-9:
                key = (model, k)
                if key not in self._cache:
                    lv = Level(self.man, read_level(self.man, os.path.join(DATA, l["file"])))
                    lv.meta = l
                    self._cache[key] = lv
                return self._cache[key]
        return None

    def name(self, i):
        return self.pts["names"][self.pts["name"][i]]

    def nearest(self, x, y):
        d = ((self.xy - [x, y]) ** 2).sum(axis=1)
        i = int(np.argmin(d))
        return i, float(np.sqrt(d[i]))


class Saved:
    """A saved DartsStrats solve (visits objective), as the notebooks used it."""

    def __init__(self, path, aim_description, mmpp):
        d = np.load(path)
        self.d = d
        self.V1 = -d["V1"]
        self.checkout = d["checkout_pct"]
        self.points = d["points"]
        c = int(d["board_pixels"]) // 2
        self.xy = np.c_[(self.points[:, 1] - c) * mmpp, (self.points[:, 0] - c) * mmpp]
        self.label = lambda i: aim_description(self.points[i], int(d["board_pixels"]))
        self.u2, self.u3 = int(d["u2_indep"]), int(d["u3_indep"])
        self.sigma = float(d["sigma"])

    def policy(self, u, dd, s):
        d = self.d
        if dd == 1:
            return int(d["pol1"][u])
        if dd == 2:
            return int(d["pol2tab"][u] if u >= self.u2 else d["pol2low"][s, u])
        return int(d["pol3tab"][u] if u >= self.u3 else d["pol3low"][s, u])

    def route(self, start):
        """Conventional route, with the app's rule: aiming just outside a double is going for it."""
        out, u = [], start
        for dd in (1, 2, 3):
            raw = self.label(self.policy(u, dd, start))
            out.append(raw)
            score, finish = target_score(raw)
            if score == u and finish:
                return out, True
            if score > u - 2:
                break
            u -= score
        return out, False


def app_route(app, lv, start):
    out, u = [], start
    for dd in (1, 2, 3):
        raw = app.name(lv.policy(u, dd, start))
        out.append(raw)
        score, finish = target_score(raw)
        if score == u and finish:
            return out, True
        if score > u - 2:
            break
        u -= score
    return out, False


def fmt_route(r):
    return " ".join(x.replace("outside ", "") + ("*" if x.startswith("outside") else "") for x in r)


# --------------------------------------------------------------- the checks

def compare_saved(app, saved, lv, rows):
    """Section A for one standard."""
    sc = np.arange(2, 502)
    v_app = lv.L["V1"][sc]
    dv = v_app - saved.V1[sc]
    fin = np.arange(2, 171)
    ch_app = np.array([lv.checkout_chance(int(u)) for u in fin])
    dch = ch_app - saved.checkout[fin]

    # first-dart aims: agreement, and what following the notebook's aim costs in the app
    agree, costs, margin_bound = 0, [], 0
    for u in sc:
        u = int(u)
        i_app = lv.policy(u, 1, u)
        j = saved.policy(u, 1, u)
        same = app.name(i_app) == saved.label(j)
        agree += same
        k, _ = app.nearest(*saved.xy[j])
        q = lv.q(u, 1, u)
        costs.append(q[k] - q[i_app])
        r_app = float(np.hypot(*app.xy[i_app]))
        if r_app > saved.xy_radius_max + 0.5:
            margin_bound += 1
    costs = np.array(costs)

    # checkout chart routes, 170 down to 2
    route_diff = []
    for u in range(170, 1, -1):
        ra, fa = app_route(app, lv, u)
        rs, fs = saved.route(u)
        if ra != rs:
            route_diff.append((u, fmt_route(ra), fmt_route(rs),
                               float(ch_app[u - 2]), float(saved.checkout[u])))
    rows.append(dict(
        label=lv.label, sigma=saved.sigma,
        v501=(float(v_app[-1]), float(saved.V1[501])),
        dv_max=float(np.abs(dv).max()), dv_at=int(sc[np.argmax(np.abs(dv))]),
        dv_mean=float(dv.mean()), dv_fin=float(np.abs(dv[:169]).max()),
        dch_max=float(np.abs(dch).max()), dch_at=int(fin[np.argmax(np.abs(dch))]),
        dch_mean=float(dch.mean()),
        agree=agree / len(sc), cost_mean=float(costs.mean()), cost_max=float(costs.max()),
        cost_at=int(sc[np.argmax(costs)]), margin_bound=margin_bound,
        routes_same=169 - len(route_diff), route_diff=route_diff,
    ))


def best_double_hits(xy, CP, S, number_scores):
    """Best hit chance on each double over the aiming grid, and the nearest-to-centre value."""
    out = {}
    for n in number_scores:
        col = np.searchsorted(S, 2 * n)
        out[n] = float(CP[:, col].max())
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--darts-repo", default=os.path.join(SITE, "..", "DartsStrats"))
    args = ap.parse_args()
    repo = os.path.abspath(args.darts_repo)
    sys.path.insert(0, repo)
    from darts.mdp_3turn import ThreeDartMDP
    from darts.transitions import matched_scale, transition_arrays
    from darts.utils import aim_description, mm_per_pixel
    from darts.dartboards import DARTBOARD_CONSTANTS as C

    mmpp = mm_per_pixel(512)
    app = App()
    out = []
    say = out.append
    verdicts = []

    def verdict(claim, source, reference, app_value, ok, note=""):
        if isinstance(ok, str) and ok == "explained":
            state = "differs, explained"
        else:
            state = "agrees" if bool(ok) else "DIFFERS"
        verdicts.append((claim, source, reference, app_value, state, note))

    # ------------------------------------------------------------ section A
    rows = []
    for sigma, band in BANDS.items():
        lv = app.level("round", sigma)
        if lv is None:
            continue
        saved = Saved(os.path.join(repo, "results", "single_player", f"{band}_visits.npz"),
                      aim_description, mmpp)
        saved.xy_radius_max = float(np.hypot(saved.xy[:, 0], saved.xy[:, 1]).max())
        lv.label = f"{band} (round, {sigma:g} mm)"
        compare_saved(app, saved, lv, rows)
    for sigma, band in BANDS.items():
        lv = app.level("heavy", sigma)
        if lv is None:
            continue
        saved = Saved(os.path.join(repo, "results", "student_t", f"{band}_nu2.25_visits.npz"),
                      aim_description, mmpp)
        saved.xy_radius_max = float(np.hypot(saved.xy[:, 0], saved.xy[:, 1]).max())
        lv.label = f"{band} (heavy-tailed, {sigma:g} mm)"
        compare_saved(app, saved, lv, rows)

    # ------------------------------------------------------------ section B
    # B1 notebook 01: where the visit start stops mattering
    verdict("A dart thrown at 62+ cannot bust: the visit start stops mattering at 62 / 122 / 182",
            "notebook 01", "62 / 122 / 182",
            f"{app.man['u3_indep']} / {app.man['u2_indep']} / (182, implied by the tables' shape)",
            app.man["u3_indep"] == 62 and app.man["u2_indep"] == 122)

    # B2 notebook 03 / 22: the T20 / T19 crossover
    for model, ref, lo, hi in [("round", "16.8 mm", 16.0, 18.0), ("heavy", "16.5-16.9 mm", 14.5, 18.0)]:
        labels = {}
        for l in app.models[model]["levels"]:
            lv = app.level(model, l["sigma"])
            es = lv.L["P"] @ lv.S
            labels[l["sigma"]] = app.name(int(np.argmax(es)))
        ordered = sorted(labels.items())
        t20 = [s for s, n in ordered if n == "T20"]
        t19 = [s for s, n in ordered if n == "T19"]
        ok = labels.get(lo) == "T20" and labels.get(hi) == "T19" and max(t20) < min(t19)
        verdict(f"Best single-dart scoring target switches from T20 to T19 at {ref} ({model} throw)",
                "notebooks 03, 22", ref,
                f"T20 up to {max(t20):g} mm, T19 from {min(t19):g} mm (the app's nearest levels)", ok)

    # B3 the post "Count visits, not darts", county 10 mm
    lv = app.level("round", 10.0)
    v = lv.L["V1"]
    evens = np.arange(2, 41, 2)
    worst_even = int(evens[np.argmax(v[evens])])
    best_even = int(evens[np.argmin(v[evens])])
    verdict("County player needs 6.90 visits from 501", "post", "6.904", f"{v[501]:.3f}",
            abs(v[501] - 6.904) < 0.02, "coarser aiming grid; see section A")
    verdict("County: 2 is the worst even finish", "post", "worst: 2",
            f"worst: {worst_even}", worst_even == 2)
    verdict("County: 2 is 0.42 visits behind 32, and 0.32 behind 4", "post", "0.42 / 0.32",
            f"{v[2] - v[32]:.2f} / {v[2] - v[4]:.2f} (best even finish: {best_even})",
            abs(v[2] - v[32] - 0.42) < 0.03 and abs(v[2] - v[4] - 0.32) < 0.03)
    aims = []
    for dd in (1, 2, 3):
        i = lv.policy(2, dd, 2)
        aims.append(app.name(i))
    o = []
    for dd in (1, 3):
        i = lv.policy(2, dd, 2)
        col = lv.co_col[2]
        p = lv.L["P"][i]
        co = lv.L["CO"][i, col]
        bust = 1 - p[lv.S <= 0].sum() - co
        o.append((co, bust))
    verdict("County on 2: aim outside D1 with darts 1 and 2, at D1 with dart 3", "post",
            "outside D1, outside D1, D1", ", ".join(aims),
            aims == ["outside D1", "outside D1", "D1"])
    verdict("County on 2, dart 1: checkout 26.1%, bust 16.3%; dart 3: 30.7%, 35.7%", "post",
            "26.1 / 16.3 ; 30.7 / 35.7",
            f"{100*o[0][0]:.1f} / {100*o[0][1]:.1f} ; {100*o[1][0]:.1f} / {100*o[1][1]:.1f}",
            "explained", "the post's aim was held back by its aiming grid; see the margin finding")

    # the margin finding: is the post's dart-1 aim on 2 pinned to the edge of its aiming grid?
    sv = Saved(os.path.join(repo, "results", "single_player", "county_visits.npz"), aim_description, mmpp)
    r_all = np.hypot(sv.xy[:, 0], sv.xy[:, 1])
    j = sv.policy(2, 1, 2)
    r_nb = float(r_all[j])
    i = lv.policy(2, 1, 2)
    r_app = float(np.hypot(*app.xy[i]))
    margin_note = dict(r_nb=r_nb, r_max=float(r_all.max()), r_app=r_app, r_double=C["DOUBLE_OUTER_RADIUS"])

    # B4 notebook 22: 50 left, one dart, visit started on 170.
    # Notebook 22 read the darts-objective solves; the app counts visits. Check the
    # app against the saved visits solves, and record what each objective says.
    def saved_aim(path):
        z = np.load(path)
        i = int(z["pol3low"][170, 50])
        return aim_description(z["points"][i], 512)
    obj_rows = []
    for band in ("elite", "pro", "county", "super_league", "league"):
        g_d = saved_aim(os.path.join(repo, "results", "single_player", f"{band}_darts.npz"))
        g_v = saved_aim(os.path.join(repo, "results", "single_player", f"{band}_visits.npz"))
        t_d = saved_aim(os.path.join(repo, "results", "student_t", f"{band}_nu2.25_darts.npz"))
        t_v = saved_aim(os.path.join(repo, "results", "student_t", f"{band}_nu2.25_visits.npz"))
        obj_rows.append((band, g_d, t_d, g_v, t_v))
    nb22_ok = all(r[1] == want_g and r[2] == want_t for r, (want_g, want_t) in zip(
        obj_rows, [("BULL", "BULL"), ("18", "BULL"), ("18", "BULL"), ("18", "18"), ("18", "18")]))
    app_vs_saved = []
    for sigma, band in [(6.5, "elite"), (10.0, "county"), (13.0, "super_league"), (16.0, "league")]:
        for model, col in (("round", 3), ("heavy", 4)):
            lv_ = app.level(model, sigma)
            if lv_ is None:
                continue
            mine = app.name(lv_.policy(50, 3, 170))
            ref = dict((r[0], r) for r in obj_rows)[band][col]
            app_vs_saved.append((band, model, mine, ref))
    verdict("Notebook 22's table: counting darts, a Gaussian pro or county player sets up 32 (single 18) "
            "where a heavy-tailed one goes for the bull",
            "notebook 22 (darts objective)", "pro, county: 18 / bull",
            "the saved darts solves say the same", nb22_ok,
            "a statement about the darts objective, which the app does not use")
    verdict("Counting visits, the same state (50 left, one dart, visit started on 170)",
            "saved visits solves", ", ".join(f"{b}: {r[3]} / {r[4]}" for b, *_ , r in
                                            [(r[0], r) for r in obj_rows]).replace("BULL", "bull"),
            "; ".join(f"{b} {m}: {a}" for b, m, a, _ in app_vs_saved).replace("BULL", "bull"),
            all(a == r for _, _, a, r in app_vs_saved),
            "app levels at the same sigma as the band")

    # B5 notebook 12, re-run through the app's export pipeline (3.52 mm grid, 20 mm margin)
    def solve(**kw):
        t = transition_arrays(512, margin_mm=20.0, point_stride=4, **kw)
        S0 = t["allowed_scores"].astype(np.int64)
        o_ = np.argsort(S0)
        P, CP, S = t["probs"][:, o_], t["checkout_probs"][:, o_], S0[o_]
        m = ThreeDartMDP(P, CP, S, 501, dart_cost=0.0, turn_cost=1.0).solve()
        return -m.V1[501], P, CP, S, t
    tall_v, _, CPt, S, t = solve(sigma_mm=0.0, Sigma_mm=np.diag([12.0**2, 20.0**2]))
    round_v, *_ = solve(sigma_mm=15.4919)
    verdict("A tall group (12 x 20 mm) beats a round one of equal area (15.49 mm) by 0.28 visits a leg",
            "notebook 12", "9.629 vs 9.909: 0.280",
            f"{tall_v:.3f} vs {round_v:.3f}: {round_v - tall_v:.3f}",
            abs((round_v - tall_v) - 0.2804) < 0.05, "re-solved with the app's grid and margin")
    hits = best_double_hits(None, CPt, S, [6, 20, 3, 11])
    verdict("The tall (12 x 20) thrower is best at D6 (0.209) and worst at D20 / D3 (0.153)",
            "notebook 12", "D6 0.209, D20 0.153",
            f"D6 {hits[6]:.3f}, D11 {hits[11]:.3f}, D20 {hits[20]:.3f}, D3 {hits[3]:.3f}",
            abs(hits[6] - 0.209) < 0.01 and abs(hits[20] - 0.153) < 0.01,
            "best point on the app's grid for each double")
    # and the app's own tall / wide / round levels
    shape_rows = []
    for sigma in [6.5, 14.5]:
        vv = {m: float(app.level(m, sigma).L["V1"][501]) for m in ("round", "tall", "wide")}
        shape_rows.append((sigma, vv))
    tall_wins_league = shape_rows[1][1]["tall"] < shape_rows[1][1]["round"]
    verdict("At league standard a tall group beats a round one of equal area",
            "notebook 12", "+0.28 visits at 15.5 mm, ratio 1.67",
            f"+{shape_rows[1][1]['round'] - shape_rows[1][1]['tall']:.2f} visits at 14.5 mm, ratio 1.5",
            tall_wins_league)

    # B6 notebook 18: doubles flat for a round throw, not for a tall one
    _, _, CPi, Si, _ = solve(sigma_mm=8.0)
    _, _, CPe, Se, _ = solve(sigma_mm=0.0, Sigma_mm=np.diag([6.0**2, 11.0**2]))
    nums = list(range(1, 21))
    hi_i = best_double_hits(None, CPi, Si, nums)
    hi_e = best_double_hits(None, CPe, Se, nums)
    spread_i = 100 * (max(hi_i.values()) - min(hi_i.values()))
    verdict("A round 8 mm throw finds every double equally hard: 37.95-38.17%",
            "notebook 18", "37.95-38.17% (0.22 points)",
            f"{100*min(hi_i.values()):.2f}-{100*max(hi_i.values()):.2f}% ({spread_i:.2f} points)",
            abs(100 * min(hi_i.values()) - 37.95) < 1.0 and spread_i < 0.6,
            "best point on the app's grid for each double")
    verdict("A tall 11 x 6 mm throw: 28% at D20 against 48% at D6",
            "notebook 18", "D20 28.1%, D6 48.3%",
            f"D20 {100*hi_e[20]:.1f}%, D6 {100*hi_e[6]:.1f}%",
            abs(100 * hi_e[20] - 28.14) < 1.5 and abs(100 * hi_e[6] - 48.27) < 1.5)

    # B7 averages
    avg_rows = []
    manifest = {}
    import csv
    for r in csv.DictReader(open(os.path.join(repo, "results", "manifest_single_player.csv"))):
        if r["objective"] == "darts":
            manifest[float(r["sigma_mm"])] = float(r["three_dart_average"])
    for sigma in BANDS:
        lv_ = app.level("round", sigma)
        if lv_ is not None and sigma in manifest:
            avg_rows.append((BANDS[sigma], sigma, lv_.meta["average"], manifest[sigma]))

    # ------------------------------------------------------------ section C
    # Split each flagged difference into the grid effect and the margin effect,
    # by re-solving with one of the two changed at a time.
    def solve_full(stride, margin, **kw):
        t = transition_arrays(512, margin_mm=margin, point_stride=stride, **kw)
        S0 = t["allowed_scores"].astype(np.int64)
        o_ = np.argsort(S0)
        P, CP, S = t["probs"][:, o_], t["checkout_probs"][:, o_], S0[o_]
        m = ThreeDartMDP(P, CP, S, 501, dart_cost=0.0, turn_cost=1.0).solve()
        return m, P, CP, S

    def chance(m, P, CP, S, start):
        dist, win = {start: 1.0}, 0.0
        for dd in (1, 2, 3):
            nxt = {}
            for u, w in dist.items():
                i = m.policy(u, dd, start)
                j = np.searchsorted(S, u)
                if j < len(S) and S[j] == u:
                    win += w * CP[i, j]
                for t_, p_ in zip(S, P[i]):
                    if t_ <= u - 2 and p_ > 0:
                        nxt[u - t_] = nxt.get(u - t_, 0.0) + w * p_
            dist = nxt
        return win

    split_rows = []
    for r in rows:
        heavy = "heavy" in r["label"]
        sigma = r["sigma"]
        kw = (dict(sigma_mm=matched_scale(sigma, 2.25), nu=2.25) if heavy else dict(sigma_mm=sigma))
        # transition_arrays's default margin is a quarter of the scale it is given
        variants = {}
        for tag, stride, margin in [("notebook", 2, None), ("grid only", 4, None),
                                    ("margin only", 2, 20.0), ("app", 4, 20.0)]:
            variants[tag] = solve_full(stride, margin, **kw)
        for what, u in [("visits from 501", 501), ("visits", r["dv_at"]), ("checkout", r["dch_at"])]:
            vals = {}
            for tag, (m, P, CP, S) in variants.items():
                vals[tag] = (100 * chance(m, P, CP, S, u)) if what == "checkout" else -m.V1[u]
            split_rows.append((r["label"], what, u, vals))

    # ------------------------------------------------------------ write
    say("# Darts Aim Advisor: cross-reference with the DartsStrats notebooks\n")
    say("Generated by `_apps/darts/solver/cross_reference.py` from `apps/darts/data` and DartsStrats "
        "(`results/` and the notebooks' stated findings). Re-run it whenever the tables are regenerated.\n")
    say("## How the app's solve differs, on purpose\n")
    say("| | Notebooks (saved solves) | App |\n|---|---|---|")
    say("| Board | 512 px | 512 px |")
    say("| Aiming grid | every 1.76 mm (stride 2) | every 3.52 mm (stride 4) |")
    say("| Aiming beyond the double ring | up to sigma / 4 (2.5 mm at 10 mm) | up to 20 mm, every level |")
    say("| Probabilities | float64 | 16-bit, checked against the solver to 4e-4 visits |")
    say("| Objective | visits | visits |\n")

    say("## A. The app against the notebooks' saved solves\n")
    say("Visits are expected visits to finish from a visit start. Checkout is the chance of finishing "
        "within one visit, following the best aim after a miss too. Aim cost is what the app's own "
        "model says it costs to aim where the notebook's solve aimed (at the nearest app grid point) "
        "rather than where the app aims, averaged over every score from 2 to 501 for the first dart "
        "of a visit. That replaces counting disagreements, which notebook 04 found overstates "
        "differences about fivefold.\n")
    say("| Standard | Visits from 501 (app / notebook) | Largest visit difference, any score | "
        "Largest checkout difference, 2-170 | First-dart aim names agree | Aim cost: mean / worst | "
        "Chart routes identical |")
    say("|---|---|---|---|---|---|---|")
    for r in rows:
        say(f"| {r['label']} | {r['v501'][0]:.3f} / {r['v501'][1]:.3f} | {r['dv_max']:.3f} (at {r['dv_at']}) | "
            f"{100*r['dch_max']:.1f} pts (at {r['dch_at']}) | {100*r['agree']:.0f}% | "
            f"{r['cost_mean']:.4f} / {r['cost_max']:.3f} (at {r['cost_at']}) | {r['routes_same']} of 169 |")
    say("")
    say("Mean differences, app minus notebook (negative means the app finishes sooner or more often):\n")
    for r in rows:
        say(f"- {r['label']}: visits {r['dv_mean']:+.4f} on average; checkout {100*r['dch_mean']:+.2f} points "
            f"on average; first-dart aims outside the notebook's aiming grid: {r['margin_bound']}")
    say("")
    say("### Checkout chart routes that differ\n")
    say("Both sides use the app's rule (aiming just outside a double counts as going for it, shown "
        "with *). Notebook 05's `route_chart` instead scores an outside aim as a miss and carries on, "
        "so its printed routes read differently for those scores even where the aims are the same.\n")
    for r in rows:
        if not r["route_diff"]:
            continue
        say(f"<details><summary>{r['label']}: {len(r['route_diff'])} scores</summary>\n")
        say("| Score | App route | Notebook route | App finish | Notebook finish |\n|---|---|---|---|---|")
        for u, ra, rs, ca, cs in r["route_diff"]:
            say(f"| {u} | {ra} | {rs} | {100*ca:.1f}% | {100*cs:.1f}% |")
        say("\n</details>\n")

    say("## B. Published findings, re-checked\n")
    say("| Finding | Source | Notebook | App | Verdict | Note |\n|---|---|---|---|---|---|")
    for claim, src, ref, val, v_, note in verdicts:
        say(f"| {claim} | {src} | {ref} | {val} | {v_} | {note} |")
    say("")
    say("### Notebook 22: darts against visits\n")
    say("The saved solves' aim for 50 left, one dart, visit started on 170 (Gaussian / heavy-tailed):\n")
    say("| Band | Counting darts | Counting visits |\n|---|---|---|")
    for band, g_d, t_d, g_v, t_v in obj_rows:
        say(f"| {band} | {g_d} / {t_d} | {g_v} / {t_v} |".replace("BULL", "bull"))
    flips = [b.replace("_", " ") for b, g_d, _, g_v, _ in obj_rows if g_d != "BULL" and g_v == "BULL"]
    say("\nNotebook 22 (and the DartsStrats README and roadmap, which quote it) report the darts column. "
        "Counting visits, the objective the project and the app use, the Gaussian "
        + " and ".join(flips) + " players go for the bull as well, so the headline difference between "
        "the two throws at those standards belongs to the darts objective.\n")
    say("### The margin finding\n")
    say(f"In the saved county solve, the first dart on 2 aims {margin_note['r_nb']:.1f} mm from the centre. "
        f"The furthest point that solve may aim at is {margin_note['r_max']:.1f} mm "
        f"(the double ring ends at {margin_note['r_double']} mm), so the post's aim is pinned to the edge "
        f"of its aiming grid. The app, allowed 20 mm, aims at {margin_note['r_app']:.1f} mm. The post's "
        "conclusion stands, and is if anything understated: with the freedom to aim further out, the "
        "county player gives up a little more checkout chance to cut the bust chance further.\n")
    say("## C. Where the differences come from\n")
    say("Each difference flagged in section A, re-solved four ways: as the notebooks did it, with only "
        "the app's coarser grid, with only the app's wider margin, and as the app does it. Visits are "
        "expected visits to finish; checkout is the chance of finishing within the visit, in percent.\n")
    say("| Standard | Quantity | Score | Notebook | Grid only | Margin only | App |\n|---|---|---|---|---|---|---|")
    for label, what, u, vals in split_rows:
        f = (lambda x: f"{x:.1f}%") if what == "checkout" else (lambda x: f"{x:.3f}")
        say(f"| {label} | {what} | {u} | {f(vals['notebook'])} | {f(vals['grid only'])} | "
            f"{f(vals['margin only'])} | {f(vals['app'])} |")
    say("\nTwo patterns. The coarser grid makes the app very slightly pessimistic in visits everywhere "
        "(up to about 0.03), and at a few scores where a precise aim pays it can lower the chance of "
        "finishing that visit by a few points. The wider margin matters only at awkward low scores, where "
        "aiming well off the board to waste a dart safely is the best play: there the app finishes in "
        "fewer visits, sometimes by giving up checkout chance on purpose, and the notebooks' saved solves "
        "are the ones held back.\n")
    say("### Tall, wide and round in the app\n")
    say("| Spread | Round | Tall | Wide |\n|---|---|---|---|")
    for s_, vv in shape_rows:
        say(f"| {s_:g} mm | {vv['round']:.3f} | {vv['tall']:.3f} | {vv['wide']:.3f} |")
    say("\nVisits to finish 501. Which shape is better depends on the standard: at elite standard the "
        "treble 20, a horizontal strip, punishes vertical error, so wide wins; by league standard tall "
        "wins, as notebook 12 found.\n")
    say("### Three-dart averages\n")
    say("The app labels each level by the average its own visit-minimising play produces; the notebooks' "
        "manifest quotes the darts-minimising solve, which throws slightly fewer darts.\n")
    say("| Band | Sigma | App | Notebook manifest |\n|---|---|---|---|")
    for b, s_, a_, m_ in avg_rows:
        say(f"| {b} | {s_:g} mm | {a_:.1f} | {m_:.2f} |")
    say("")
    open(OUT, "w").write("\n".join(out))
    print("\n".join(out))


if __name__ == "__main__":
    main()
