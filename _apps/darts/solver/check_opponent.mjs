// node solver/check_opponent.mjs [seconds] -- plays the finish of legs against an opponent, with a player
// the app has to learn, and adds up the chance of winning each way of planning gives away
// (against the best aim for the true player at every dart). OPPONENT_CHECK.md is the write-up.
//   guess:  what the app does: one player, the likeliest standard and shape at the start of each visit
//   stated: the average the player gave, never updated
//   ignore: the learned one-player advice, taking no notice of the opponent
import fs from "fs";
import { fork } from "child_process";
import { fileURLToPath } from "url";
import * as E from "../engine.js";
import * as Le from "../learn.js";
import * as Tw from "../twoplayer.js";
const [, , SECS = "60", seedArg] = process.argv;
if (!seedArg) {
  const N = 3,
    rows = [];
  await Promise.all(
    [...Array(N).keys()].map(
      (k) =>
        new Promise((ok) => {
          const c = fork(fileURLToPath(import.meta.url), [SECS, String(k + 1)]);
          c.on("message", (m) => rows.push(m));
          c.on("exit", ok);
        }),
    ),
  );
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length,
    se = (a) => Math.sqrt(a.reduce((x, y) => x + (y - mean(a)) ** 2, 0) / (a.length - 1) / a.length);
  console.log("trials", rows.length);
  for (const f of ["all", 0, 30, 100]) {
    const r = f === "all" ? rows : rows.filter((x) => x.n === f);
    if (r.length < 3) continue;
    console.log(
      String(f).padEnd(4),
      "n",
      r.length,
      ["guess", "stated", "ignore"]
        .map((k) => `${k} ${(100 * mean(r.map((x) => x[k]))).toFixed(2)}±${(100 * se(r.map((x) => x[k]))).toFixed(2)}`)
        .join("  "),
      " ignore-guess",
      (100 * mean(r.map((x) => x.ignore - x.guess))).toFixed(2) +
        "±" +
        (100 * se(r.map((x) => x.ignore - x.guess))).toFixed(2),
      " decisions/leg",
      mean(r.map((x) => x.dec)).toFixed(1),
    );
  }
  process.exit();
}
let s0 = +seedArg * 7919;
const rnd = () => {
  s0 = (s0 + 0x6d2b79f5) | 0;
  let t = Math.imul(s0 ^ (s0 >>> 15), 1 | s0);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const D = fileURLToPath(new URL("../../../public/apps/darts/data/", import.meta.url)),
  man = JSON.parse(fs.readFileSync(D + "levels.json")),
  pts = JSON.parse(fs.readFileSync(D + "points.json")),
  nbr = E.gridNeighbours(pts);
const lv = {};
const levelOf = (f, k) =>
  (lv[f + k] ||= (() => {
    const b = fs.readFileSync(D + man.models.find((m) => m.id === f).levels[k].file);
    return E.makeLevel(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), man);
  })());
const comps = Le.components(man);
const memo = (cap, fn) => {
  const m = new Map();
  return (...a) => {
    const k = a.join();
    if (m.has(k)) return m.get(k);
    const v = fn(...a);
    if (m.size >= cap) m.delete(m.keys().next().value);
    m.set(k, v);
    return v;
  };
};
const player = memo(40, (avg, fam) => {
  const l = man.models.find((m) => m.id === fam).levels,
    n = l.length - 1,
    a = Math.min(l[n].average, Math.max(l[0].average, avg));
  let k = 0;
  while (k < n - 1 && l[k + 1].average < a) k++;
  const w = (a - l[k].average) / (l[k + 1].average - l[k].average);
  const L =
    w <= 0
      ? levelOf(fam, k)
      : w >= 1
        ? levelOf(fam, k + 1)
        : E.blendLevels(levelOf(fam, k), levelOf(fam, k + 1), w, nbr);
  return { L, T: Tw.raceTables(L) };
});
const arg = (q, sg = 1) => {
  let b = 0;
  for (let i = 1; i < q.length; i++) if (sg * q[i] > sg * q[b]) b = i;
  return b;
};
const S = man.scores,
  nc = man.checkout_scores.length;
const throwAt = (L, i) => {
  let r = rnd(),
    j = 0;
  for (; j < S.length - 1; j++) {
    r -= L.P[i * S.length + j] * L.inv;
    if (r < 0) break;
  }
  const sc = S[j],
    co = L.coCol.has(sc) ? L.CO[i * nc + L.coCol.get(sc)] : 0;
  return [sc, rnd() < co / Math.max(1e-9, L.P[i * S.length + j])];
};
const t0 = Date.now();
while (Date.now() - t0 < +SECS * 1000) {
  const stated = [40, 51, 65][Math.floor(rnd() * 3)],
    sig0 = Le.statedSigma(man, stated);
  // the true player: drawn from the app's own prior around what they said
  const lp = Le.logPrior(comps, sig0);
  let r = rnd(),
    k = 0;
  for (; k < comps.length - 1; k++) {
    r -= Math.exp(lp[k]);
    if (r < 0) break;
  }
  const tc = comps[k],
    tru = player(tc.average, tc.family);
  const n = [0, 30, 100][Math.floor(rnd() * 3)],
    log = [],
    now = Date.now();
  const lvl0 = player(stated, "round"),
    a0 = E.policy(lvl0.L, 501, 1, 501);
  for (let q = 0; q < n; q++) {
    const [sc, db] = throwAt(tru.L, a0);
    log.push({ i: a0, score: sc, dbl: db, t: now, learn: true });
  }
  const oppAvg = Math.round(tc.average * (0.8 + 0.4 * rnd())),
    opp = player(Math.min(100, Math.max(12, oppAvg)), "round");
  let g = { ...Le.newLeg(null), u: 40 + Math.floor(rnd() * 142) };
  g.s = g.u;
  let ou = Math.max(2, Math.round(g.u * (0.4 + 1.2 * rnd())));
  if (ou < 2) ou = 2;
  const out = { n, guess: 0, stated: 0, ignore: 0, dec: 0 };
  let mine,
    visits = 0;
  for (; g.u > 0 && ou > 0 && visits < 60; ) {
    const near = (f, k) =>
      Math.abs(Math.log(man.models.find((m) => m.id === f).levels[k].sigma / sig0)) < Math.log(3.2)
        ? levelOf(f, k)
        : null;
    const w = Le.posterior(comps, near, sig0, log, now),
      { q } = Le.beliefAimValues(comps, w, near, g.u, g.d, g.d === 1 ? g.u : g.s),
      solo = arg(q, -1),
      s = g.d === 1 ? g.u : g.s;
    if (g.d === 1) {
      visits++;
      const b = Le.beliefSummary(comps, w);
      mine = log.length ? player(Math.round(b.average), b.heavy > 0.5 ? "heavy" : "round") : lvl0;
      mine.memo = {};
      for (const [x, p] of [
        ["g", mine],
        ["t", tru],
        ["o", lvl0],
      ])
        g["m" + x] = { p, E: Tw.endValues(p.T, opp.T, ou), memo: new Map(), win: Tw.raceWin(p.T, opp.T, s, ou) };
    }
    const plan = (x) => Tw.planVisit(x.p.L, x.E, g.u, g.d, s, x.memo);
    const truth = plan(g.mt),
      best = truth[arg(truth)];
    const pick = (x) => (Tw.playTheOpponent(s, x.win) ? arg(plan(x)) : solo);
    const i = pick(g.mg);
    out.guess += best - truth[i];
    out.stated += best - truth[pick(g.mo)];
    out.ignore += best - truth[solo];
    out.dec++;
    const keepm = { mg: g.mg, mt: g.mt, mo: g.mo };
    const [sc, db] = throwAt(tru.L, i);
    log.push({ i, score: sc, dbl: db, t: now, learn: true });
    g = Object.assign(Le.applyDart(g, sc, db, ""), keepm);
    if (g.u > 0 && g.d === 1) {
      const row = opp.T.kernel[ou];
      let z = rnd(),
        e = 0;
      while (e < row.p.length - 1 && (z -= row.p[e]) > 0) e++;
      ou = row.to[e];
    }
  }
  process.send(out);
}
