// node test_engine.mjs — checks engine.js against solver/make_fixture.py's numbers.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  makeLevel, aimValues, dartOutcome, isLegalState, startMatters, visitsToFinish,
  policy, checkoutChance, checkoutRoute, blendLevels, gridNeighbours,
} from "./engine.js";
import {
  components, statedSigma, posterior, beliefAimValues, beliefSummary, applyDart, newLeg, dartValue,
} from "./learn.js";
import { startLeg, isOver, inProgress, canFinish, badTotal, opponentVisit, afterMyDart, fromV1 } from "./leg.js";
import { raceTables, raceWin, meanVisits, endValues, planVisit, playTheOpponent } from "./twoplayer.js";

const here = dirname(fileURLToPath(import.meta.url));
const data = join(here, "..", "..", "public", "apps", "darts", "data");
const man = JSON.parse(readFileSync(join(data, "levels.json"), "utf8"));
const pts = JSON.parse(readFileSync(join(data, "points.json"), "utf8"));
const fixture = JSON.parse(readFileSync(join(here, "test_fixture.json"), "utf8"));
const models = Object.fromEntries(man.models.map((m) => [m.id, m]));

let failures = 0;
const check = (ok, msg) => {
  if (!ok) {
    failures++;
    console.error("FAIL", msg);
  }
};

const cache = new Map();
const level = (model, k) => {
  const key = `${model}/${k}`;
  if (!cache.has(key)) {
    const buf = readFileSync(join(data, models[model].levels[k].file));
    cache.set(key, makeLevel(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), man));
  }
  return cache.get(key);
};
const argmin = (q) => {
  let b = 0;
  for (let i = 1; i < q.length; i++) if (q[i] < q[b]) b = i;
  return b;
};

// 1. the value of every aiming point
let worst = 0;
for (const c of fixture.cases) {
  const L = level(c.model, c.level);
  const q = aimValues(L, c.u, c.d, c.s);
  // The engine also counts a visit already under way (darts 2 and 3); the fixture does not.
  const underWay = c.d > 1 ? 1 : 0;
  c.idx.forEach((i, k) => {
    worst = Math.max(worst, Math.abs(q[i] - underWay - c.q[k]));
  });
  const best = argmin(q);
  const tag = `${c.model}/${c.level} at ${c.u}/${c.d}/${c.s}`;
  check(best === c.best || Math.abs(q[best] - q[c.best]) < 1e-12, `best aim, ${tag}`);
  check(Math.abs(q[best] - visitsToFinish(L, c.u, c.d, c.s)) < 5e-3, `state value, ${tag}`);
  // the stored solver aim is (near) the best on the board the browser sees
  check(policy(L, c.u, c.d, c.s) === c.policy, `stored aim, ${tag}`);
  check(q[c.policy] - q[best] < 2e-3, `stored aim is ${q[c.policy] - q[best]} visits off, ${tag}`);
}
check(worst < 1e-9, `aim values differ from the fixture by ${worst}`);

// 2. checkout chances and routes
let worstChance = 0;
for (const c of fixture.chances) {
  worstChance = Math.max(worstChance, Math.abs(checkoutChance(level(c.model, c.level), c.start) - c.chance));
}
check(worstChance < 1e-9, `checkout chances differ by ${worstChance}`);
for (const r of fixture.routes) {
  const got = checkoutRoute(level(r.model, r.level), r.start, pts);
  const names = got.route.map((x) => x.raw);
  check(JSON.stringify(names) === JSON.stringify(r.route) && got.finishes === r.finishes,
    `route ${r.model}/${r.level} from ${r.start}: ${names} vs ${r.route}`);
}

// 2b. blended levels (the continuous slider)
const nbr = gridNeighbours(pts);
let worstBlend = 0;
let worstBlendChance = 0;
const blendCache = new Map();
for (const b of fixture.blends) {
  const key = `${b.model}/${b.lo}/${b.hi}/${b.w}`;
  if (!blendCache.has(key)) blendCache.set(key, blendLevels(level(b.model, b.lo), level(b.model, b.hi), b.w, nbr));
  const M = blendCache.get(key);
  if (b.idx) {
    const q = aimValues(M, b.u, b.d, b.s);
    const underWay = b.d > 1 ? 1 : 0;
    b.idx.forEach((i, k) => { worstBlend = Math.max(worstBlend, Math.abs(q[i] - underWay - b.q[k])); });
    check(policy(M, b.u, b.d, b.s) === b.policy, `blended aim ${key} at ${b.u}/${b.d}/${b.s}`);
  } else {
    worstBlendChance = Math.max(worstBlendChance, Math.abs(checkoutChance(M, b.start) - b.chance));
    const got = checkoutRoute(M, b.start, pts);
    check(JSON.stringify(got.route.map((x) => x.raw)) === JSON.stringify(b.route) && got.finishes === b.finishes,
      `blended route ${key} from ${b.start}`);
  }
}
check(worstBlend < 1e-9, `blended aim values differ by ${worstBlend}`);
check(worstBlendChance < 1e-9, `blended checkout chances differ by ${worstBlendChance}`);

// 3. sanity: the D1 story from the post, for a county player with a round throw
const round = models.round.levels;
const county = round.findIndex((l) => l.sigma === 10);
const L = level("round", county);
const o1 = dartOutcome(L, argmin(aimValues(L, 2, 1, 2)), 2);
const o3 = dartOutcome(L, argmin(aimValues(L, 2, 3, 2)), 2);
check(o1.bust < 0.25 && o1.checkout > 0.2, `county on 2, dart 1: ${JSON.stringify(o1)}`);
check(o3.checkout > o1.checkout, "the last dart on 2 goes for the double");
check(checkoutChance(L, 169) === 0 && checkoutChance(L, 170) > 0, "169 cannot be finished in a visit; 170 can");

check(isLegalState(man, 2, 3, 4) && !isLegalState(man, 2, 2, 65) && isLegalState(man, 2, 2, 62), "legal states");
check(!isLegalState(man, 100, 2, 123) && isLegalState(man, 100, 3, 123), "23 is two darts, not one");
check(startMatters(man, 40, 3) && !startMatters(man, 70, 3) && startMatters(man, 100, 2), "when the start matters");

// 3b. the throw-away action: a certain miss, used by a novice to avoid a bust (Baird's example)
{
  check(pts.miss === man.miss && pts.miss === man.n_points - 1 && pts.names[pts.name[pts.miss]] === "MISS", "miss point");
  const N = level("round", 0); // the widest round level, 80 mm
  const out = dartOutcome(N, pts.miss, 8);
  check(out.miss === 1 && out.checkout === 0 && out.bust === 0, `a miss is certain: ${JSON.stringify(out)}`);
  check(policy(N, 8, 3, 128) === pts.miss, "on 8 with the visit started on 128, a novice throws the dart away");
  check(policy(L, 8, 3, 128) !== pts.miss, "a county player goes for the double");
  const q = aimValues(N, 2, 2, 3);
  check(argmin(q) === pts.miss, "on 2 from 3, a novice throws the dart away");
  let used = 0;
  for (let u = 2; u <= 501; u++) if (policy(N, u, 1, u) === pts.miss) used++;
  check(used === 0, "nobody throws away the first dart of a visit");
  const nb = gridNeighbours(pts);
  check(nb[pts.miss * 9] === pts.miss && nb[pts.miss * 9 + 1] === -1, "the miss has no grid neighbours");
}

// 4. learn as you play: the belief and rule B, against an independent Python version
const lf = fixture.learning;
const comps = components(man);
check(comps.length === lf.n_components, `components: ${comps.length} vs ${lf.n_components}`);
check(Math.abs(statedSigma(man, lf.stated) - lf.sigma0) < 1e-9, "stated sigma");
const levelOf = (fam, k) => level(fam, k);
const w = posterior(comps, levelOf, lf.sigma0, lf.log, lf.now);
let worstW = 0;
w.forEach((x, k) => { worstW = Math.max(worstW, Math.abs(x - lf.weights[k])); });
check(worstW < 1e-9, `belief weights differ by ${worstW}`);
const sm = beliefSummary(comps, w);
check(Math.abs(sm.mean - lf.average) < 1e-9 && Math.abs(sm.heavy - lf.heavy) < 1e-9, "belief summary");
let worstQ = 0;
for (const st of lf.states) {
  const { q } = beliefAimValues(comps, w, levelOf, st.u, st.d, st.s, 1.0);
  const underWay = st.d > 1 ? 1 : 0;
  st.idx.forEach((i, k) => { worstQ = Math.max(worstQ, Math.abs(q[i] - underWay - st.q[k])); });
  check(argmin(q) === st.best, `rule B's aim at ${st.u}/${st.d}/${st.s}: ${argmin(q)} vs ${st.best}`);
  // the default (99.9% of the belief) picks an aim within a hair of the full one
  const part = beliefAimValues(comps, w, levelOf, st.u, st.d, st.s).q;
  check(q[argmin(part)] - q[st.best] < 1e-3, `rule B with 99.9% of the belief at ${st.u}/${st.d}/${st.s}`);
}
check(worstQ < 1e-9, `rule B's aim values differ by ${worstQ}`);
// a component whose level has not loaded is left out, and comes back when it does
const partial = (fam, k) => (fam === "heavy" && k > 6 ? null : level(fam, k));
const wp = posterior(comps, partial, lf.sigma0, lf.log, lf.now);
check(comps.every((c, k) => (c.family === "heavy" && c.k1 > 6 ? wp[k] === 0 : wp[k] > 0)), "unloaded levels get no weight");

// 5. keeping score
let g = newLeg(null);
for (const [n, m] of [[20, 3], [20, 3], [20, 3]]) { const v = dartValue(n, m); g = applyDart(g, v.score, v.dbl, "T20"); }
check(g.u === 321 && g.d === 1 && g.s === 321 && g.visits === 2 && g.last === "visit" && g.darts === 3, "a 180");
g = { ...newLeg(null), u: 32, s: 32 };
g = applyDart(g, 16, false, "S16");
check(g.u === 16 && g.d === 2, "32 -> 16");
g = applyDart(g, 15, false, "S15");
check(g.u === 32 && g.d === 1 && g.last === "bust" && g.visits === 2 && g.darts === 2, "leaving 1 is a bust, back to 32");
g = applyDart({ ...newLeg(null), u: 40, s: 40 }, 40, false, "S20 x2?");
check(g.last === "bust", "finishing without a double is a bust");
const bull = dartValue(50, 1);
check(applyDart({ ...newLeg(null), u: 50, s: 50 }, bull.score, bull.dbl, "Bull").last === "checkout", "the bull finishes 50");
g = applyDart({ ...newLeg(null), u: 40, s: 40 }, 40, true, "D20");
check(g.last === "checkout" && g.u === 0, "D20 checks out 40");

// 6. against an opponent: the race and a visit planned against it
{
  const k13 = models.round.levels.findIndex((l) => l.sigma === 13);
  const L13 = level("round", k13);
  const T = raceTables(L13);
  let worstMean = 0;
  for (let u = 2; u <= 501; u++) worstMean = Math.max(worstMean, Math.abs(meanVisits(T, u) - L13.V1[u]));
  check(worstMean < 2e-3, `race visits match the value table (${worstMean})`);
  // W(u, v) + W(v, u) = 1 + P(both need the same number of visits)
  for (const [u, v] of [[501, 501], [301, 120], [40, 170], [2, 3]]) {
    let tie = 0;
    for (let n = 1; n <= 200; n++) tie += T.f[n * T.W + u] * T.f[n * T.W + v];
    check(Math.abs(raceWin(T, T, u, v) + raceWin(T, T, v, u) - 1 - tie) < 1e-9, `race symmetry at ${u} v ${v}`);
  }
  // DartsStrats notebook 31: a 13 mm round thrower's race from 501 v 501 is 0.58555
  check(Math.abs(raceWin(T, T, 501, 501) - 0.58555) < 5e-4, `race at 501 v 501 (${raceWin(T, T, 501, 501)})`);
  // a better opponent makes it worse
  const Tpro = raceTables(level("round", models.round.levels.length - 1));
  check(raceWin(T, Tpro, 501, 501) < raceWin(T, T, 501, 501) - 0.2, "a much better opponent");
  // last dart: the plan is the end values averaged over where the dart lands
  const E = endValues(T, T, 60);
  const q3 = planVisit(L13, E, 40, 3, 100);
  const i = policy(L13, 40, 3, 100);
  const ns = man.scores.length;
  let want = 0, legal = 0;
  for (let j = 0; j < ns && man.scores[j] <= 38; j++) {
    const p = L13.P[i * ns + j] / man.scale;
    want += p * E[40 - man.scores[j]];
    legal += p;
  }
  const c = L13.CO[i * man.checkout_scores.length + L13.coCol.get(40)] / man.scale;
  want += c + Math.max(0, 1 - legal - c) * E[100]; // 16-bit tables can sum a hair over 1
  check(Math.abs(q3[i] - want) < 1e-12, `last-dart plan (${q3[i]} v ${want}, legal ${legal}, checkout ${c})`);
  // a whole visit planned against the race is at least as good, under the race, as the one-player aim
  for (const [u, v] of [[100, 32], [501, 60], [170, 40]]) {
    const q = planVisit(L13, endValues(T, T, v), u, 1, u);
    let b = 0;
    for (let k = 1; k < q.length; k++) if (q[k] > q[b]) b = k;
    check(q[b] >= q[policy(L13, u, 1, u)] - 1e-12 && q[b] <= 1 + 1e-9, `planned visit at ${u} v ${v}`);
  }
  check(playTheOpponent(181, 0.9) && !playTheOpponent(182, 0.6) && playTheOpponent(400, 0.4), "switching rule");
}

// ---- leg.js: what three darts can score and check out, a leg with two sides, and the first version's saved data
{
  const beds = [0, 25, 50];
  for (let n = 1; n <= 20; n++) beds.push(n, 2 * n, 3 * n);
  const doubles = [50, ...Array.from({ length: 20 }, (_, k) => 2 * (k + 1))];
  const totals = new Set(), outs = new Set();
  for (const a of beds) for (const b of beds) {
    for (const c of beds) totals.add(a + b + c);
    for (const c of doubles) outs.add(a + b + c);
  }
  for (let n = 0; n <= 185; n++) check((badTotal(n, 501) === "") === totals.has(n), `visit total ${n}`);
  for (let u = 0; u <= 185; u++) check(canFinish(u) === outs.has(u), `checkout from ${u}`);
  check(badTotal(40, 40) === "" && badTotal(39, 40) && badTotal(41, 40) && badTotal(38, 40) === "" && badTotal(2.5, 40) && badTotal(NaN, 40), "opponent's totals near the finish");
  let g = startLeg(null, true);
  check(g.first === "me" && g.turn === "me" && !inProgress(g), "a new leg against an opponent");
  for (let k = 0; k < 3; k++) g = afterMyDart(applyDart(g, 60, false, "T20"));
  check(g.u === 321 && g.turn === "them" && inProgress(g), "handing over after three darts");
  g = opponentVisit(g, 100);
  check(g.ou === 401 && g.turn === "me" && g.olast === 100, "the opponent's visit");
  const won = afterMyDart(applyDart({ ...g, u: 40, s: 40 }, 40, true, "D20"));
  const lost = opponentVisit({ ...g, ou: 100, turn: "them" }, 100);
  check(isOver(won) && won.won.me === 1 && won.won.them === 0 && isOver(lost) && lost.won.them === 1, "winning and losing a leg");
  check(startLeg(won, true).first === "them" && startLeg(g, true, true).first === "me" && startLeg(won, true).won.me === 1, "who throws first");
  check(startLeg(won, false).ou === undefined && !afterMyDart(applyDart(newLeg(null), 60, false, "T20")).turn, "a leg alone has no opponent");
  const bust = afterMyDart(applyDart({ ...g, u: 20, s: 20 }, 60, false, "T20"));
  check(bust.turn === "them" && bust.u === 20, "a bust hands over");
  const old = { stated: 63.2, learnOn: true, log: [{ i: 1, score: 20, dbl: false, t: 1, learn: true }], legs: [{ leg: 1, visits: 9, darts: 27 }],
    game: { u: 441, d: 2, s: 461, visits: 2, darts: 4, leg: 2, thisVisit: ["S20"], last: "dart" } };
  const s = fromV1(old);
  check(s.avg === 63 && s.prior === 63 && s.log.length === 1 && s.legs[0] === 27 && s.game.u === 441 && inProgress(s.game), "the first version's data carries over");
  check([null, 3, {}, { game: { u: "x" } }, { stated: "a", log: 5 }].every((x) => Object.keys(fromV1(x)).length === 0), "unusable data is ignored");
}

console.log(failures ? `${failures} failure(s)`
  : `all good (aim values to ${worst.toExponential(1)}, checkout chances to ${worstChance.toExponential(1)}, ` +
    `blends to ${worstBlend.toExponential(1)} and ${worstBlendChance.toExponential(1)}, ` +
    `belief to ${worstW.toExponential(1)}, rule B to ${worstQ.toExponential(1)})`);
process.exit(failures ? 1 : 0);
