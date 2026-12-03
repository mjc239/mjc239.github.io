// Darts Aim Advisor, against an opponent: the race between two players and a
// visit planned against it. No React; runs in the browser and in plain Node
// (see test_engine.mjs).
//
// DartsStrats notebook 31 (the two-player pilot) is the research behind this:
//  * The race. Each player follows their own one-player strategy and the first
//    to finish wins, so the player to throw on u, against an opponent on v, wins
//    with probability  sum_n P(N_me(u) = n) P(N_opp(v) >= n),  where N(u) is the
//    number of visits needed from u. It needs only the one-player tables.
//  * The advice. Plan the rest of the visit exactly (three darts, busts,
//    re-aiming after each dart), valuing each way the visit can end by the race
//    win probability after it, but only when it matters: with 181 or less left
//    at the start of the visit, or when the race says this player is behind.
//    Otherwise the one-player advice (fewest visits) is used. Over twelve equal
//    and twelve unequal match-ups this recovered 92-94% of what ignoring the
//    opponent costs, against the exact two-player game.

import { policy } from "./engine.js";

/** Visits counted in the race. A pub player needs about 20 from 501; the tail past this is negligible. */
export const N_MAX = 200;
/** The pilot's switching rule: plan against the race at this score or below... */
export const RACE_BELOW = 181;
/** ...or when the race gives this player less than this chance of winning. */
export const BEHIND = 0.5;

/**
 * Where a visit from each starting score s ends, following the level's best
 * aims: rows[s] = { to, p }, with to = 0 for a checkout and to = s for a bust
 * (or no score). Rows are normalised to sum to 1 (the tables are 16-bit).
 */
export function visitKernel(L) {
  const m = L.man;
  const S = m.scores;
  const ns = S.length;
  const nc = m.checkout_scores.length;
  const rows = new Array(m.game_start + 1).fill(null);
  for (let s = 2; s <= m.game_start; s++) {
    const end = new Map();
    const add = (map, k, w) => map.set(k, (map.get(k) || 0) + w);
    let dist = new Map([[s, 1]]);
    for (let d = 1; d <= 3; d++) {
      const next = new Map();
      for (const [u, w] of dist) {
        const i = policy(L, u, d, s);
        const co = L.coCol.has(u) ? L.CO[i * nc + L.coCol.get(u)] * L.inv : 0;
        let legal = 0;
        for (let j = 0; j < ns && S[j] <= u - 2; j++) {
          const p = L.P[i * ns + j] * L.inv;
          if (p <= 0) continue;
          legal += p;
          add(d === 3 ? end : next, u - S[j], w * p);
        }
        if (co > 0) add(end, 0, w * co);
        const bust = 1 - legal - co;
        if (bust > 0) add(end, s, w * bust);
      }
      dist = next;
    }
    let tot = 0;
    for (const p of end.values()) tot += p;
    rows[s] = { to: Int16Array.from(end.keys()), p: Float64Array.from([...end.values()].map((p) => p / tot)) };
  }
  return rows;
}

/**
 * The race tables for one player: f[n * (G + 1) + u] = P(N(u) = n) and
 * surv[n * (G + 1) + u] = P(N(u) >= n), for n = 0..N_MAX.
 */
export function raceTables(L) {
  const K = visitKernel(L);
  const G = L.man.game_start;
  const W = G + 1;
  const f = new Float64Array((N_MAX + 1) * W);
  const surv = new Float64Array((N_MAX + 1) * W);
  for (let u = 0; u <= G; u++) { surv[u] = 1; surv[W + u] = u === 0 ? 0 : 1; }
  // f_1(u): finish this visit; f_n(u) = sum over where the visit ends of f_{n-1} there
  for (let n = 1; n <= N_MAX; n++) {
    for (let u = 2; u <= G; u++) {
      const { to, p } = K[u];
      let acc = 0;
      for (let k = 0; k < to.length; k++) {
        if (to[k] === 0) { if (n === 1) acc += p[k]; } else if (n > 1) acc += p[k] * f[(n - 1) * W + to[k]];
      }
      f[n * W + u] = acc;
    }
    if (n < N_MAX) for (let u = 2; u <= G; u++) surv[(n + 1) * W + u] = surv[n * W + u] - f[n * W + u];
  }
  f[0] = 1; // already finished
  return { f, surv, W, G, kernel: K };
}

/** Chance that the player to throw, on u, beats an opponent on v, if both play the race. */
export function raceWin(me, opp, u, v) {
  if (u === 0) return 1;
  if (v === 0) return 0;
  const W = me.W;
  let acc = 0;
  for (let n = 1; n <= N_MAX; n++) acc += me.f[n * W + u] * opp.surv[n * W + v];
  return acc;
}

/** Expected visits to finish from u under the race tables (for checks). */
export function meanVisits(T, u) {
  let acc = 0;
  for (let n = 1; n <= N_MAX; n++) acc += n * T.f[n * T.W + u];
  return acc;
}

/**
 * What each score I could end this visit on is worth, as my chance of winning,
 * with the opponent on v and about to throw: E[u'] = 1 - race(opponent on v, me on u').
 * E[0] = 1: a checkout wins.
 */
export function endValues(me, opp, v) {
  const E = new Float64Array(me.G + 1);
  E[0] = 1;
  for (let u = 2; u <= me.G; u++) E[u] = 1 - raceWin(opp, me, v, u);
  E[1] = NaN; // never a legal end
  return E;
}

/**
 * Plan the rest of the visit against end values E: my chance of winning after
 * aiming at each point from (u, d, s), playing the rest of the visit as well as
 * possible. Busts and no-scores go back to s (worth E[s]). Float64Array per point.
 * memo is a Map shared between calls with the same E and s.
 */
export function planVisit(L, E, u, d, s, memo = new Map()) {
  const m = L.man;
  const S = m.scores;
  const ns = S.length;
  const nc = m.checkout_scores.length;
  const np = m.n_points;

  const best = (uu, dd) => {
    const key = uu * 4 + dd;
    if (memo.has(key)) return memo.get(key);
    const q = values(uu, dd);
    let b = -Infinity;
    for (let i = 0; i < np; i++) if (q[i] > b) b = q[i];
    memo.set(key, b);
    return b;
  };
  function values(uu, dd) {
    const cols = [];
    const w = [];
    for (let j = 0; j < ns && S[j] <= uu - 2; j++) {
      cols.push(j);
      w.push(dd === 3 ? E[uu - S[j]] : best(uu - S[j], dd + 1));
    }
    const co = L.coCol.has(uu) ? L.coCol.get(uu) : -1;
    const back = E[s];
    const out = new Float64Array(np);
    for (let i = 0; i < np; i++) {
      const row = i * ns;
      let acc = 0;
      let legal = 0;
      for (let k = 0; k < cols.length; k++) {
        const p = L.P[row + cols[k]] * L.inv;
        acc += p * w[k];
        legal += p;
      }
      const c = co >= 0 ? L.CO[i * nc + co] * L.inv : 0;
      out[i] = acc + c + Math.max(0, 1 - legal - c) * back;
    }
    return out;
  }
  return values(u, d);
}

/** Does the pilot's rule plan this visit against the opponent? `startWin` is the race at the visit's start. */
export function playTheOpponent(s, startWin) {
  return s <= RACE_BELOW || startWin < BEHIND;
}
