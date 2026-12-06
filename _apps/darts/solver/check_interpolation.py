#!/usr/bin/env python
"""
Check the continuous slider's blending against the app's own solved levels.

The slider shows any three-dart average by blending the two solved levels either
side of it, linearly in log sigma: outcome probabilities and value tables are
mixed, and the board is priced from the mix. The checkout chart cannot afford to
price every aim in every situation it visits, so there each situation's aim is the
best (under the blend) of the two neighbouring levels' own best aims and the
aiming points immediately around them: at most 18 candidates.

Both shortcuts are tested here on levels the app actually solved: each interior
level is predicted from the levels two steps either side of it (twice the real
spacing, so this is conservative), and every decision the blend makes is priced
under the level's exact tables.

    python _apps/darts/solver/check_interpolation.py
"""
import json
import os

import numpy as np

from make_fixture import DATA, Level, read_level

STATES = None


def states(rng, n=2500):
    out = [(u, 1, u) for u in range(2, 502)]
    while len(out) < n:
        d = int(rng.integers(2, 4))
        u = int(rng.integers(2, 182))
        s = int(min(501, u + rng.integers(0, 60 * (d - 1) + 1)))
        out.append((u, d, s))
    return out


def neighbourhoods():
    """For each aiming point, itself and the grid points around it (3 x 3)."""
    pts = json.load(open(os.path.join(DATA, "points.json")))
    st, xs, ys = pts["stride_mm"], np.array(pts["x"]), np.array(pts["y"])
    miss = pts.get("miss", -1)  # the throw-away action is off the grid: its own only neighbour
    grid = np.arange(len(xs)) != miss
    gx = np.round((xs - xs[grid].min()) / st).astype(int)
    gy = np.round((ys - ys[grid].min()) / st).astype(int)
    cell = {(a, b): i for i, (a, b) in enumerate(zip(gx, gy)) if i != miss}
    return [[i] if i == miss else
            [cell[(gx[i] + dx, gy[i] + dy)] for dx in (-1, 0, 1) for dy in (-1, 0, 1)
             if (gx[i] + dx, gy[i] + dy) in cell] for i in range(len(xs))]


def blend(man, A, B, w):
    L = {}
    for name in ("P", "CO", "V1", "V2tab", "V3tab", "V2low", "V3low"):
        L[name] = (1 - w) * A.L[name] + w * B.L[name]
    return Level(man, L)


def main():
    man = json.load(open(os.path.join(DATA, "levels.json")))
    rng = np.random.default_rng(0)
    sts = states(rng)
    around = neighbourhoods()
    print(f"{'shape':>6} {'predicted':>9} {'from':>13} | board aims: mean / worst loss | chart aims: mean / worst loss")
    for model in man["models"]:
        lv = model["levels"]
        load = lambda k: Level(man, read_level(man, os.path.join(DATA, lv[k]["file"])))
        for k in range(1, len(lv) - 1):
            lo, hi = k - 1, k + 1
            s_lo, s_k, s_hi = lv[lo]["sigma"], lv[k]["sigma"], lv[hi]["sigma"]
            w = (np.log(s_k) - np.log(s_lo)) / (np.log(s_hi) - np.log(s_lo))
            A, B, E = load(lo), load(hi), load(k)
            M = blend(man, A, B, w)
            board, chart = [], []
            for (u, d, s) in sts:
                q_exact = E.q(u, d, s)
                best = q_exact.min()
                q_mix = M.q(u, d, s)
                board.append(q_exact[int(np.argmin(q_mix))] - best)
                cands = sorted(set(around[A.policy(u, d, s)] + around[B.policy(u, d, s)]))
                pick = cands[int(np.argmin(q_mix[cands]))]
                chart.append(q_exact[pick] - best)
            board, chart = np.array(board), np.array(chart)
            print(f"{model['id']:>6} {s_k:7.1f}mm {s_lo:5.1f}-{s_hi:5.1f}mm | "
                  f"{board.mean():.6f} / {board.max():.4f}            | {chart.mean():.6f} / {chart.max():.4f}")


if __name__ == "__main__":
    main()
