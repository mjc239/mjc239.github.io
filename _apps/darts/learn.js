// Learn as you play: a belief over the solved levels, updated from every dart the
// player enters, and rule B's aim (the lowest belief-weighted expected visits).
// No React; runs in the browser and in plain Node (see test_engine.mjs).
// The settings are the ones LEARNING_CHECK.md tested on these very tables.

import { aimValuesPV, dartOutcome } from "./engine.js";

export const FAMILIES = ["round", "heavy"]; // tall and wide are left out: see LEARNING_CHECK.md
export const BLENDS = [0.25, 0.5, 0.75]; // virtual levels between neighbouring levels
export const SPREAD = 1.4; // the prior's lognormal spread around the stated standard
export const EPS = 0.01; // allowance for a mistyped or wild dart...
export const N_OBS = 57; // ...spread over every observation a dart can make
export const FORGET = 0.9; // each earlier session's darts count this much less again
export const SESSION_GAP_MS = 2 * 3600 * 1000; // a break this long starts a new session
export const MASS = 0.999; // B prices aims with the components carrying this much belief

/**
 * The belief's components: every solved level of each family, and BLENDS-weighted
 * mixes of each pair of neighbouring levels, as the slider mixes them. Each has
 * the sigma it stands for (log-interpolated) and its three-dart average
 * (interpolated linearly, as the slider does).
 */
export function components(man, families = FAMILIES, blends = BLENDS) {
  const out = [];
  for (const model of man.models) {
    if (!families.includes(model.id)) continue;
    const lv = model.levels;
    lv.forEach((l, k) => {
      out.push({ family: model.id, k0: k, k1: k, w: 0, sigma: l.sigma, average: l.average });
      if (k + 1 < lv.length) {
        for (const w of blends) {
          out.push({
            family: model.id, k0: k, k1: k + 1, w,
            sigma: Math.exp((1 - w) * Math.log(l.sigma) + w * Math.log(lv[k + 1].sigma)),
            average: (1 - w) * l.average + w * lv[k + 1].average,
          });
        }
      }
    });
  }
  return out;
}

/** The round throw's sigma for a stated three-dart average (log-interpolated between levels). */
export function statedSigma(man, average) {
  const lv = [...man.models.find((m) => m.id === "round").levels].sort((a, b) => a.average - b.average);
  if (average <= lv[0].average) return lv[0].sigma;
  if (average >= lv[lv.length - 1].average) return lv[lv.length - 1].sigma;
  let k = 0;
  while (lv[k + 1].average < average) k++;
  const w = (average - lv[k].average) / (lv[k + 1].average - lv[k].average);
  return Math.exp((1 - w) * Math.log(lv[k].sigma) + w * Math.log(lv[k + 1].sigma));
}

/** The standard normal CDF, via erfc (Numerical Recipes' erfcc; fractional error below 1.2e-7). */
export function normCdf(z) {
  const x = -z / Math.SQRT2;
  const a = Math.abs(x);
  const t = 1 / (1 + 0.5 * a);
  const r = t * Math.exp(-a * a - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 +
    t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return 0.5 * (x >= 0 ? r : 2 - r);
}

/**
 * log prior weight of each component: a lognormal around sigma0 (spread SPREAD),
 * each component taking the probability of its own cell in log sigma (halfway to
 * its neighbours, the end cells running to infinity, so a stated standard near
 * the end of the range is not pulled towards the middle); the families share equally.
 */
export function logPrior(comps, sigma0) {
  const fams = [...new Set(comps.map((c) => c.family))];
  const out = new Array(comps.length);
  const z = (ls) => (ls - Math.log(sigma0)) / Math.log(SPREAD);
  for (const fam of fams) {
    const idx = comps.map((c, k) => k).filter((k) => comps[k].family === fam)
      .sort((a, b) => comps[a].sigma - comps[b].sigma);
    const ls = idx.map((k) => Math.log(comps[k].sigma));
    idx.forEach((k, n) => {
      const lo = n === 0 ? 0 : normCdf(z((ls[n - 1] + ls[n]) / 2));
      const hi = n === idx.length - 1 ? 1 : normCdf(z((ls[n] + ls[n + 1]) / 2));
      out[k] = Math.log(Math.max(hi - lo, 1e-300) / fams.length);
    });
  }
  return out;
}

/** P(score, landed in a double | aim i) under one level's tables. */
function levelObs(L, i, score, dbl) {
  const m = L.man;
  const j = m.scores.indexOf(score);
  if (j < 0) return 0;
  const c = L.coCol.has(score) ? L.coCol.get(score) : -1;
  const co = c >= 0 ? L.CO[i * m.checkout_scores.length + c] * L.inv : 0;
  if (dbl) return co;
  return Math.max(0, L.P[i * m.scores.length + j] * L.inv - co);
}

/** P(observation | aim) under a component, before the allowance. */
export function obsProb(comp, levelOf, i, score, dbl) {
  const A = levelOf(comp.family, comp.k0);
  if (comp.w === 0) return levelObs(A, i, score, dbl);
  const B = levelOf(comp.family, comp.k1);
  return (1 - comp.w) * levelObs(A, i, score, dbl) + comp.w * levelObs(B, i, score, dbl);
}

/** For each logged dart, how many sessions ago it was thrown (a session ends after a long break). */
export function sessionAges(log, now = Date.now()) {
  const ages = new Array(log.length).fill(0);
  let age = now - (log.length ? log[log.length - 1].t : now) > SESSION_GAP_MS ? 1 : 0;
  for (let k = log.length - 1; k >= 0; k--) {
    ages[k] = age;
    if (k > 0 && log[k].t - log[k - 1].t > SESSION_GAP_MS) age++;
  }
  return ages;
}

/**
 * The belief: weights over comps, from the prior and every logged dart, each
 * dart's evidence discounted by FORGET per session since it was thrown.
 * Components whose levels have not loaded yet get weight 0; when they arrive
 * the belief is simply recomputed from the log, so nothing is lost.
 * log entries: { i: aim index, score, dbl, t: ms timestamp, learn: bool }.
 */
export function posterior(comps, levelOf, sigma0, log, now = Date.now()) {
  const lw = logPrior(comps, sigma0);
  const ok = comps.map((c) => !!levelOf(c.family, c.k0) && !!levelOf(c.family, c.k1));
  const ages = sessionAges(log, now);
  log.forEach((e, n) => {
    if (e.learn === false) return;
    const f = Math.pow(FORGET, ages[n]);
    comps.forEach((c, k) => {
      if (ok[k]) lw[k] += f * Math.log((1 - EPS) * obsProb(c, levelOf, e.i, e.score, e.dbl) + EPS / N_OBS);
    });
  });
  let mx = -Infinity;
  lw.forEach((x, k) => { if (ok[k] && x > mx) mx = x; });
  const w = lw.map((x, k) => (ok[k] ? Math.exp(x - mx) : 0));
  const tot = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / tot);
}

/**
 * Rule B: the belief-weighted visits to finish after aiming at each point,
 * Float64Array over the aiming grid. Uses the components carrying MASS of the
 * belief; a blend is priced from its two levels' cross terms (engine.aimValuesPV).
 */
export function beliefAimValues(comps, weights, levelOf, u, d, s, mass = MASS) {
  const order = weights.map((w, k) => [w, k]).filter(([w]) => w > 0).sort((a, b) => b[0] - a[0]);
  const use = [];
  let acc = 0;
  for (const [w, k] of order) {
    use.push([w, k]);
    acc += w;
    if (acc >= mass) break;
  }
  const cache = new Map();
  const pv = (fam, kp, kv) => {
    const key = `${fam}/${kp}/${kv}`;
    if (!cache.has(key)) cache.set(key, aimValuesPV(levelOf(fam, kp), levelOf(fam, kv), u, d, s));
    return cache.get(key);
  };
  let out = null;
  for (const [w, k] of use) {
    const c = comps[k];
    const wn = w / acc;
    const terms = c.w === 0
      ? [[1, c.k0, c.k0]]
      : [[(1 - c.w) ** 2, c.k0, c.k0], [c.w * (1 - c.w), c.k0, c.k1], [c.w * (1 - c.w), c.k1, c.k0], [c.w ** 2, c.k1, c.k1]];
    for (const [a, kp, kv] of terms) {
      const q = pv(c.family, kp, kv);
      if (!out) out = new Float64Array(q.length);
      const f = wn * a;
      for (let i = 0; i < q.length; i++) out[i] += f * q[i];
    }
  }
  return { q: out, used: use.length };
}

/** Chances of checking out and of busting with one dart aimed at i from u, under the belief. */
export function beliefOutcome(comps, weights, levelOf, i, u) {
  let checkout = 0;
  let bust = 0;
  let tot = 0;
  comps.forEach((c, k) => {
    const w = weights[k];
    if (w < 1e-4) return;
    const a = dartOutcome(levelOf(c.family, c.k0), i, u);
    const b = c.w === 0 ? a : dartOutcome(levelOf(c.family, c.k1), i, u);
    checkout += w * ((1 - c.w) * a.checkout + c.w * b.checkout);
    bust += w * ((1 - c.w) * a.bust + c.w * b.bust);
    tot += w;
  });
  return { checkout: checkout / tot, bust: bust / tot };
}

/** What the belief says, for the player: average (median, and an 80% range) and the chance of a heavy tail. */
export function beliefSummary(comps, weights) {
  let mean = 0;
  let heavy = 0;
  comps.forEach((c, k) => {
    mean += weights[k] * c.average;
    if (c.family === "heavy") heavy += weights[k];
  });
  const byAvg = comps.map((c, k) => [c.average, weights[k]]).sort((a, b) => a[0] - b[0]);
  const quant = (p) => {
    let acc = 0;
    for (const [a, w] of byAvg) {
      acc += w;
      if (acc >= p) return a;
    }
    return byAvg[byAvg.length - 1][0];
  };
  return { average: quant(0.5), mean, lo: quant(0.1), hi: quant(0.9), heavy };
}

// ------------------------------------------------------------- keeping score

/** (score, landed in a double?) for a dart entered as a number and a ring. */
export function dartValue(n, mult) {
  if (n === 0) return { score: 0, dbl: false };
  if (n === 50) return { score: 50, dbl: true }; // the bull is a double for checking out
  if (n === 25) return { score: 25, dbl: false };
  return { score: n * mult, dbl: mult === 2 };
}

export function dartLabel(n, mult) {
  if (n === 0) return "Miss";
  if (n === 50) return "Bull";
  if (n === 25) return "25";
  return `${["", "S", "D", "T"][mult]}${n}`;
}

export function newLeg(game) {
  return { u: 501, d: 1, s: 501, visits: 1, darts: 0, leg: (game ? game.leg : 0) + 1, thisVisit: [], last: null };
}

/**
 * The game after one dart: checks out on a double that leaves exactly zero; a
 * dart that would leave less than 2 (or 0 without a double) is a bust, which
 * returns to the score the visit started on and ends the visit.
 */
export function applyDart(game, score, dbl, label) {
  const g = { ...game, darts: (game.darts || 0) + 1, thisVisit: [...game.thisVisit, label] };
  if (score === g.u && dbl) return { ...g, u: 0, last: "checkout" };
  if (score <= g.u - 2) {
    g.u -= score;
    if (g.d === 3) return { ...g, d: 1, s: g.u, visits: g.visits + 1, thisVisit: [], last: "visit", lastVisit: g.thisVisit };
    return { ...g, d: g.d + 1, last: "dart" };
  }
  return { ...g, u: g.s, d: 1, visits: g.visits + 1, thisVisit: [], last: "bust", lastVisit: g.thisVisit };
}
