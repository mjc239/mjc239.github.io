#!/usr/bin/env python
"""
Write the fixture that test_engine.mjs checks engine.js against.

Reads the exported files back with numpy (so it also checks the file layout),
and computes, independently of engine.js:
  * the value of every aiming point for a handful of states, with the same
    formula the exporter verified against the solver (a sample is stored);
  * the chance of finishing within one visit, following the stored best aims;
  * the conventional checkout route.

    python _apps/darts/solver/make_fixture.py
"""
import json
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "..", "..", "public", "apps", "darts", "data")
OUT = os.path.join(HERE, "..", "test_fixture.json")

STATES = [(501, 1, 501), (170, 1, 170), (61, 1, 61), (50, 1, 50), (40, 1, 40),
          (2, 1, 2), (2, 2, 2), (2, 3, 2), (2, 3, 4), (32, 2, 52), (16, 3, 76), (121, 2, 141),
          (2, 2, 3), (8, 3, 128)]  # the last two: where a novice misses on purpose
STARTS = [170, 141, 100, 81, 61, 50, 41, 40, 32, 25, 17, 4, 3, 2, 169, 159]
# (shape, level index) pairs to check: a weak and a strong round level, one of each other
# shape, and the two widest (novice) levels
PICKS = [("round", 5), ("round", 13), ("heavy", 6), ("tall", 6), ("wide", 8), ("round", 0), ("heavy", 0)]
# (shape, lower level, upper level, weight on the upper) for the continuous slider's blends
BLENDS = [("round", 9, 10, 0.37), ("wide", 5, 6, 0.6), ("heavy", 3, 4, 0.5), ("round", 1, 2, 0.4)]


def read_level(man, path):
    raw = open(path, "rb").read()
    off, out = 0, {}
    for a in man["layout"]:
        dt = np.dtype("<" + a["dtype"])
        size = dt.itemsize * int(np.prod(a["shape"]))
        arr = np.frombuffer(raw[off:off + size], dtype=dt).reshape(a["shape"])
        out[a["name"]] = arr.astype(np.float64) if a["dtype"] == "f4" else arr.astype(np.int64)
        off += size
    assert off == len(raw), "file length does not match the manifest"
    out["P"] = out["P"] / man["scale"]
    out["CO"] = out["CO"] / man["scale"]
    return out


class Level:
    def __init__(self, man, L):
        self.man, self.L = man, L
        self.S = np.array(man["scores"])
        self.co_col = {c: k for k, c in enumerate(man["checkout_scores"])}

    def value(self, x, d, s):
        L, m = self.L, self.man
        if x == 0:
            return 0.0
        if d == 1:
            return L["V1"][x]
        if d == 2:
            return L["V2tab"][x] if x >= m["u2_indep"] else L["V2low"][s, x]
        return L["V3tab"][x] if x >= m["u3_indep"] else L["V3low"][s, x]

    def policy(self, u, d, s):
        L, m = self.L, self.man
        if d == 1:
            i = L["pol1"][u]
        elif d == 2:
            i = L["pol2tab"][u] if u >= m["u2_indep"] else L["pol2low"][s, u]
        else:
            i = L["pol3tab"][u] if u >= m["u3_indep"] else L["pol3low"][s, u]
        assert i != 65535, (u, d, s)
        return int(i)

    def q(self, u, d, s):
        L = self.L
        valid = self.S <= u - 2
        nxt = np.array([L["V1"][u - t] if d == 3 else self.value(u - t, d + 1, s) for t in self.S[valid]])
        co = L["CO"][:, self.co_col[u]] if u in self.co_col else 0.0
        bust = 1.0 - L["P"][:, valid].sum(axis=1) - co
        return (1.0 if d == 1 else 0.0) + L["P"][:, valid] @ nxt + bust * L["V1"][s]

    def checkout_chance(self, start):
        L, S = self.L, self.S
        dist, win = {start: 1.0}, 0.0
        for d in (1, 2, 3):
            nxt = {}
            for u, w in dist.items():
                i = self.policy(u, d, start)
                if u in self.co_col:
                    win += w * L["CO"][i, self.co_col[u]]
                for t, p in zip(S, L["P"][i]):
                    if t <= u - 2 and p > 0:
                        nxt[u - t] = nxt.get(u - t, 0.0) + w * p
            dist = nxt
        return win


class BlendLevel(Level):
    """Two levels mixed as engine.js's blendLevels does, in single precision."""

    def __init__(self, man, A, B, w, around):
        L = {}
        for name in ("P", "CO", "V1", "V2tab", "V3tab", "V2low", "V3low"):
            L[name] = ((1 - w) * A.L[name] + w * B.L[name]).astype(np.float32).astype(np.float64)
        super().__init__(man, L)
        self.A, self.B, self.around = A, B, around

    def policy(self, u, d, s):
        cands = sorted(set(self.around[self.A.policy(u, d, s)] + self.around[self.B.policy(u, d, s)]))
        q = self.q(u, d, s)
        return int(cands[int(np.argmin(q[cands]))])


def target_score(raw):
    outside = raw.startswith("outside ")
    name = raw[8:] if outside else raw
    if name == "BULL":
        return 50, True
    if name == "25":
        return 25, False
    if name == "MISS":
        return 0, False
    if name[0] == "T":
        return 3 * int(name[1:]), False
    if name[0] == "D":
        return 2 * int(name[1:]), True
    return int(name), False


def route(lv, pts, start):
    out, u = [], start
    for d in (1, 2, 3):
        i = lv.policy(u, d, start)
        raw = pts["names"][pts["name"][i]]
        out.append(raw)
        score, finish = target_score(raw)
        if score == u and finish:
            return out, True
        if score > u - 2:
            break
        u -= score
    return out, False


# ------------------------------------------------------------ learn as you play

LEARN_FAMILIES = ("round", "heavy")
LEARN_BLENDS = (0.25, 0.5, 0.75)
SPREAD, EPS, N_OBS, FORGET, GAP_MS = 1.4, 0.01, 57, 0.9, 2 * 3600 * 1000
LEARN_STATES = [(501, 1, 501), (40, 1, 40), (32, 2, 52), (16, 3, 36)]


def norm_cdf(z):
    """learn.js's normCdf: Numerical Recipes' erfcc, the same formula, so the two agree exactly."""
    x = -z / np.sqrt(2.0)
    a = abs(x)
    t = 1 / (1 + 0.5 * a)
    r = t * np.exp(-a * a - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (
        -0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))))
    return 0.5 * (r if x >= 0 else 2 - r)


def cell_prior(comps, sigma0, cdf=norm_cdf):
    """Each component's lognormal probability over its cell in log sigma; families share equally."""
    out = np.zeros(len(comps))
    fams = sorted({c["family"] for c in comps})
    for f in fams:
        idx = sorted((k for k, c in enumerate(comps) if c["family"] == f), key=lambda k: comps[k]["sigma"])
        ls = np.log([comps[k]["sigma"] for k in idx])
        z = lambda v: (v - np.log(sigma0)) / np.log(SPREAD)
        for n, k in enumerate(idx):
            lo = 0.0 if n == 0 else cdf(z((ls[n - 1] + ls[n]) / 2))
            hi = 1.0 if n == len(idx) - 1 else cdf(z((ls[n] + ls[n + 1]) / 2))
            out[k] = max(hi - lo, 1e-300) / len(fams)
    return out


def learning_fixture(man, models):
    """
    The belief after a logged sequence of darts, and rule B's aim values, computed
    independently of learn.js: blends are built by mixing the tables (learn.js
    never builds them), and every number is double precision.
    """
    comps, tables = [], {}
    for fam in LEARN_FAMILIES:
        lv = models[fam]["levels"]
        for k, l in enumerate(lv):
            tables[(fam, k)] = read_level(man, os.path.join(DATA, l["file"]))
        for k, l in enumerate(lv):
            comps.append(dict(family=fam, k0=k, k1=k, w=0.0, sigma=l["sigma"], average=l["average"]))
            if k + 1 < len(lv):
                for w in LEARN_BLENDS:
                    comps.append(dict(family=fam, k0=k, k1=k + 1, w=w,
                                      sigma=float(np.exp((1 - w) * np.log(l["sigma"]) + w * np.log(lv[k + 1]["sigma"]))),
                                      average=(1 - w) * l["average"] + w * lv[k + 1]["average"]))

    def mixed(c):
        A, B = tables[(c["family"], c["k0"])], tables[(c["family"], c["k1"])]
        return Level(man, {n: (1 - c["w"]) * A[n] + c["w"] * B[n] for n in ("P", "CO", "V1", "V2tab", "V3tab", "V2low", "V3low")})

    levels = [mixed(c) for c in comps]
    S, co = list(man["scores"]), {c: k for k, c in enumerate(man["checkout_scores"])}

    def obs(lv, i, score, dbl):
        cp = lv.L["CO"][i, co[score]] if score in co else 0.0
        return cp if dbl else max(0.0, lv.L["P"][i, S.index(score)] - cp)

    # the stated average's sigma, log-interpolated between the round levels
    rl = sorted(models["round"]["levels"], key=lambda l: l["average"])
    stated = 51.0
    k = max(j for j in range(len(rl) - 1) if rl[j]["average"] <= stated)
    f = (stated - rl[k]["average"]) / (rl[k + 1]["average"] - rl[k]["average"])
    sigma0 = float(np.exp((1 - f) * np.log(rl[k]["sigma"]) + f * np.log(rl[k + 1]["sigma"])))

    # a log: darts from a heavy-tailed player, aimed where a league player would, in two sessions
    truth = Level(man, tables[("heavy", 5)])
    guide = Level(man, tables[("round", 9)])
    rng = np.random.default_rng(11)
    log, u, d, s, t = [], 501, 1, 501, 0
    for n in range(16):
        i = guide.policy(u, d, s)
        p = truth.L["P"][i]
        j = int(min(np.searchsorted(np.cumsum(p), rng.random()), len(p) - 1))
        score = S[j]
        dbl = bool(score in co and p[j] > 0 and rng.random() < truth.L["CO"][i, co[score]] / p[j])
        t += 60_000 if n != 7 else 3 * 3600 * 1000      # a long break after the 7th dart
        log.append(dict(i=int(i), score=int(score), dbl=dbl, t=t, learn=(n != 3)))
        if score <= u - 2:
            u -= score
            d, s = (1, u) if d == 3 else (d + 1, s)
        else:
            u, d = s, 1
    now = t + 60_000
    ages, age = [0] * len(log), 0
    for n in range(len(log) - 1, -1, -1):
        ages[n] = age
        if n > 0 and log[n]["t"] - log[n - 1]["t"] > GAP_MS:
            age += 1
    fam = np.array([c["family"] for c in comps])
    lw = np.log(cell_prior(comps, sigma0))
    for e, a in zip(log, ages):
        if not e["learn"]:
            continue
        lw += FORGET ** a * np.log([(1 - EPS) * obs(lv, e["i"], e["score"], e["dbl"]) + EPS / N_OBS for lv in levels])
    w = np.exp(lw - lw.max())
    w /= w.sum()
    out = dict(stated=stated, sigma0=sigma0, log=log, now=now, weights=w.tolist(),
               n_components=len(comps), average=float(w @ [c["average"] for c in comps]),
               heavy=float(w[fam == "heavy"].sum()), states=[])
    # rule B over every component (mass 1), against learn.js with mass 1
    for (u, d, s) in LEARN_STATES:
        qbar = sum(wk * lv.q(u, d, s) for wk, lv in zip(w, levels) if wk > 0)
        idx = list(range(0, man["n_points"], 101)) + [int(np.argmin(qbar))]
        out["states"].append(dict(u=u, d=d, s=s, best=int(np.argmin(qbar)), idx=idx, q=[float(qbar[i]) for i in idx]))
    return out


def main():
    man = json.load(open(os.path.join(DATA, "levels.json")))
    pts = json.load(open(os.path.join(DATA, "points.json")))
    models = {m["id"]: m for m in man["models"]}
    cases, chances, routes = [], [], []
    for mid, k in PICKS:
        meta = models[mid]["levels"][k]
        lv = Level(man, read_level(man, os.path.join(DATA, meta["file"])))
        for (u, d, s) in STATES:
            qs = lv.q(u, d, s)
            idx = list(range(0, man["n_points"], 97)) + [int(np.argmin(qs)), lv.policy(u, d, s)]
            cases.append(dict(model=mid, level=k, u=u, d=d, s=s, best=int(np.argmin(qs)),
                              policy=lv.policy(u, d, s), idx=idx, q=[float(qs[i]) for i in idx]))
        for start in STARTS:
            chances.append(dict(model=mid, level=k, start=start, chance=float(lv.checkout_chance(start))))
            r, fin = route(lv, pts, start)
            routes.append(dict(model=mid, level=k, start=start, route=r, finishes=fin))
    from check_interpolation import neighbourhoods
    around = neighbourhoods()
    blends = []
    for mid, lo, hi, w in BLENDS:
        lv = models[mid]["levels"]
        A = Level(man, read_level(man, os.path.join(DATA, lv[lo]["file"])))
        B = Level(man, read_level(man, os.path.join(DATA, lv[hi]["file"])))
        M = BlendLevel(man, A, B, w, around)
        for (u, d, s) in STATES:
            qs = M.q(u, d, s)
            idx = list(range(0, man["n_points"], 97))
            blends.append(dict(model=mid, lo=lo, hi=hi, w=w, u=u, d=d, s=s, idx=idx,
                               q=[float(qs[i]) for i in idx], policy=M.policy(u, d, s)))
        for start in STARTS:
            r, fin = route(M, pts, start)
            blends.append(dict(model=mid, lo=lo, hi=hi, w=w, start=start,
                               chance=float(M.checkout_chance(start)), route=r, finishes=fin))
    learning = learning_fixture(man, models)
    json.dump(dict(cases=cases, chances=chances, routes=routes, blends=blends, learning=learning), open(OUT, "w"))
    print(f"wrote {len(cases)} cases, {len(chances)} checkout chances, {len(routes)} routes "
          f"and {len(blends)} blended checks to {os.path.relpath(OUT)}")


if __name__ == "__main__":
    main()
