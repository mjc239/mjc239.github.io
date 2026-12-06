// Darts Aim Advisor engine: the value of every aiming point for a state of a
// 501 leg, computed from tables exported by solver/export_tables.py.
// No React; runs in the browser and in plain Node (see test_engine.mjs).
//
// A state is (u, d, s): u is the score left, d the dart in hand (1-3), and s
// the score the visit started on (a bust goes back there). Values count
// visits, the unit a race between two players is run in.

const ARRAYS = { u2: Uint16Array, f4: Float32Array };

/** Parse one level's .bin file into typed arrays, following levels.json's `layout`. */
export function parseLevel(buffer, man) {
  const out = {};
  let off = 0;
  for (const { name, dtype, shape } of man.layout) {
    const Arr = ARRAYS[dtype];
    if (!Arr) throw new Error(`unknown dtype ${dtype}`);
    const count = shape.reduce((a, b) => a * b, 1);
    const bytes = count * Arr.BYTES_PER_ELEMENT;
    // slice() copies into a fresh, aligned buffer: arrays do not all start on
    // a 4-byte boundary in the file.
    out[name] = new Arr(buffer.slice(off, off + bytes));
    off += bytes;
  }
  if (off !== buffer.byteLength) throw new Error("level file does not match levels.json");
  return out;
}

/** A level plus everything derived from the manifest that every query needs. */
export function makeLevel(buffer, man) {
  const t = parseLevel(buffer, man);
  const coCol = new Map(man.checkout_scores.map((c, k) => [c, k]));
  const width = Object.fromEntries(man.layout.map((a) => [a.name, a.shape[a.shape.length - 1]]));
  return { ...t, man, coCol, width, inv: 1 / man.scale };
}

/** Expected further visits from (u, d, s), not counting a visit already under way. */
export function value(L, u, d, s) {
  const m = L.man;
  if (u === 0) return 0;
  if (d === 1) return L.V1[u];
  if (d === 2) return u >= m.u2_indep ? L.V2tab[u] : L.V2low[s * L.width.V2low + u];
  return u >= m.u3_indep ? L.V3tab[u] : L.V3low[s * L.width.V3low + u];
}

/** The solver's best aiming point (an index into points.json) for (u, d, s). */
export function policy(L, u, d, s) {
  if (L.blend) return blendedPolicy(L, u, d, s);
  const m = L.man;
  let i;
  if (d === 1) i = L.pol1[u];
  else if (d === 2) i = u >= m.u2_indep ? L.pol2tab[u] : L.pol2low[s * L.width.pol2low + u];
  else i = u >= m.u3_indep ? L.pol3tab[u] : L.pol3low[s * L.width.pol3low + u];
  if (i === 65535) throw new Error(`no aim stored for ${u}/${d}/${s}`);
  return i;
}

/** Visits to finish, counting the visit in progress, under best play from (u, d, s). */
export function visitsToFinish(L, u, d, s) {
  return value(L, u, d, s) + (d > 1 ? 1 : 0);
}

/**
 * Visits to finish (counting the visit in progress) after aiming at each point
 * from (u, d, s) and playing perfectly afterwards. Float64Array, one per point.
 */
function stateTerms(L, u, d, s) {
  const S = L.man.scores;
  // Continuation value for each score that leaves a legal remainder.
  const cols = [];
  const w = [];
  for (let j = 0; j < S.length; j++) {
    if (S[j] > u - 2) break; // scores are sorted
    cols.push(j);
    w.push(d === 3 ? L.V1[u - S[j]] : value(L, u - S[j], d + 1, s));
  }
  for (const x of w) if (!Number.isFinite(x)) throw new Error(`no value for a state reached from ${u}/${d}/${s}`);
  return {
    cols, w,
    co: L.coCol.has(u) ? L.coCol.get(u) : -1,
    back: L.V1[s],
    base: d === 1 ? 1 : 0,
    shown: d > 1 ? 1 : 0, // count the visit already under way
  };
}

function valueAt(L, t, i) {
  const ns = L.man.scores.length;
  const nc = L.man.checkout_scores.length;
  const row = i * ns;
  let acc = 0;
  let legal = 0;
  for (let k = 0; k < t.cols.length; k++) {
    const p = L.P[row + t.cols[k]] * L.inv;
    acc += p * t.w[k];
    legal += p;
  }
  const out = t.co >= 0 ? L.CO[i * nc + t.co] * L.inv : 0;
  return t.base + acc + (1 - legal - out) * t.back + t.shown;
}

export function aimValues(L, u, d, s) {
  return aimValuesPV(L, L, u, d, s);
}

/**
 * aimValues with the outcome probabilities of level Lp and the value tables of
 * level Lv. The value of an aim is bilinear in (probabilities, values), so a
 * mix of two levels A and B with weight w on B is exactly
 *   (1-w)^2 PV(A,A) + w(1-w) [PV(A,B) + PV(B,A)] + w^2 PV(B,B),
 * which is how learn.js prices blended levels without building their tables.
 */
export function aimValuesPV(Lp, Lv, u, d, s) {
  const t = stateTerms(Lv, u, d, s);
  const out = new Float64Array(Lp.man.n_points);
  for (let i = 0; i < out.length; i++) out[i] = valueAt(Lp, t, i);
  return out;
}

// ------------------------------------------------------------ blending

/**
 * For each aiming point, itself and the grid points around it (3 x 3), as an
 * Int32Array of n_points * 9 with -1 for points off the grid.
 */
export function gridNeighbours(pts) {
  const st = pts.stride_mm;
  const miss = pts.miss ?? -1; // the throw-away action is not on the grid: its only neighbour is itself
  let minX = Infinity, minY = Infinity;
  for (let i = 0; i < pts.x.length; i++) {
    if (i !== miss) { minX = Math.min(minX, pts.x[i]); minY = Math.min(minY, pts.y[i]); }
  }
  const gx = pts.x.map((x) => Math.round((x - minX) / st));
  const gy = pts.y.map((y) => Math.round((y - minY) / st));
  const cell = new Map();
  gx.forEach((x, i) => { if (i !== miss) cell.set(x * 100000 + gy[i], i); });
  const out = new Int32Array(pts.x.length * 9).fill(-1);
  if (miss >= 0) out[miss * 9] = miss;
  for (let i = 0; i < gx.length; i++) {
    if (i === miss) continue;
    let k = 0;
    for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
      const j = cell.get((gx[i] + dx) * 100000 + gy[i] + dy);
      if (j !== undefined) out[i * 9 + k++] = j;
    }
  }
  return out;
}

/**
 * A level between two solved ones: outcome probabilities and values mixed with
 * weight w on B (linear in log sigma; checked in solver/check_interpolation.py).
 * It behaves like a level everywhere. Its best aim in a situation is the best,
 * under the mix, of the two levels' own best aims and the points around them.
 */
export function blendLevels(A, B, w, nbr) {
  const mix = (a, b, scale) => {
    const out = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) out[i] = ((1 - w) * a[i] + w * b[i]) * scale;
    return out;
  };
  return {
    P: mix(A.P, B.P, A.inv), CO: mix(A.CO, B.CO, A.inv),
    V1: mix(A.V1, B.V1, 1), V2tab: mix(A.V2tab, B.V2tab, 1), V3tab: mix(A.V3tab, B.V3tab, 1),
    V2low: mix(A.V2low, B.V2low, 1), V3low: mix(A.V3low, B.V3low, 1),
    man: A.man, coCol: A.coCol, width: A.width, inv: 1,
    blend: { A, B, w, nbr }, _pol: new Map(),
  };
}

function blendedPolicy(L, u, d, s) {
  const key = (u * 4 + d) * 1024 + s;
  if (L._pol.has(key)) return L._pol.get(key);
  const { A, B, nbr } = L.blend;
  const cands = new Set();
  for (const c of [policy(A, u, d, s), policy(B, u, d, s)]) {
    for (let k = 0; k < 9; k++) if (nbr[c * 9 + k] >= 0) cands.add(nbr[c * 9 + k]);
  }
  const t = stateTerms(L, u, d, s);
  let best = -1;
  let bestV = Infinity;
  for (const i of [...cands].sort((a, b) => a - b)) {
    const v = valueAt(L, t, i);
    if (v < bestV) { bestV = v; best = i; }
  }
  L._pol.set(key, best);
  return best;
}

/** What one dart aimed at point i does from score u. */
export function dartOutcome(L, i, u) {
  const m = L.man;
  const S = m.scores;
  const ns = S.length;
  let legal = 0;
  let miss = 0;
  for (let j = 0; j < ns && S[j] <= u - 2; j++) {
    const p = L.P[i * ns + j] * L.inv;
    legal += p;
    if (S[j] === 0) miss = p;
  }
  const checkout = L.coCol.has(u) ? L.CO[i * m.checkout_scores.length + L.coCol.get(u)] * L.inv : 0;
  return { checkout, bust: Math.max(0, 1 - legal - checkout), miss };
}

/** Scores one dart can make, and two darts can make, for checking a visit start. */
function reachable(scores) {
  const one = new Set(scores);
  const two = new Set();
  for (const a of scores) for (const b of scores) two.add(a + b);
  return [one, two];
}

/**
 * Whether (u, d, s) can happen: u >= 2, and with darts already thrown the
 * visit must have started on a score those darts could have come down from.
 */
export function isLegalState(man, u, d, s) {
  if (!(u >= 2 && u <= man.game_start && s >= u && s <= man.game_start)) return false;
  if (d === 1) return s === u;
  const [one, two] = (man._reach ||= reachable(man.scores));
  return (d === 2 ? one : two).has(s - u);
}

/** Does the visit's starting score change the advice at this score and dart? */
export function startMatters(man, u, d) {
  if (d === 1) return false;
  return d === 2 ? u < man.u2_indep : u < man.u3_indep;
}

/**
 * Chance of checking out within this visit from `start`, following the best
 * aim for every dart, including after a miss.
 */
export function checkoutChance(L, start) {
  const m = L.man;
  const S = m.scores;
  const ns = S.length;
  let dist = new Map([[start, 1]]);
  let win = 0;
  for (let d = 1; d <= 3; d++) {
    const next = new Map();
    for (const [u, w] of dist) {
      const i = policy(L, u, d, start);
      if (L.coCol.has(u)) win += w * L.CO[i * m.checkout_scores.length + L.coCol.get(u)] * L.inv;
      for (let j = 0; j < ns && S[j] <= u - 2; j++) {
        const p = L.P[i * ns + j] * L.inv;
        if (p > 0) next.set(u - S[j], (next.get(u - S[j]) || 0) + w * p);
      }
    }
    dist = next;
  }
  return win;
}

/** Score of a target named in points.json, and whether it is "just outside" a double. */
export function targetScore(raw) {
  const outside = raw.startsWith("outside ");
  const name = outside ? raw.slice(8) : raw;
  if (name === "BULL") return { score: 50, finish: true, outside };
  if (name === "MISS") return { score: 0, finish: false, outside };
  if (name === "25") return { score: 25, finish: false, outside };
  if (name[0] === "T") return { score: 3 * Number(name.slice(1)), finish: false, outside };
  if (name[0] === "D") return { score: 2 * Number(name.slice(1)), finish: true, outside };
  return { score: Number(name), finish: false, outside };
}

/**
 * The conventional chart route from `start`: where to aim with each dart if
 * each one lands in the bed aimed at. Aiming just outside a double counts as
 * going for that double. Returns [{ i, raw, outside }], and whether it finishes.
 */
export function checkoutRoute(L, start, pts) {
  const route = [];
  let u = start;
  for (let d = 1; d <= 3; d++) {
    const i = policy(L, u, d, start);
    const raw = pts.names[pts.name[i]];
    const t = targetScore(raw);
    route.push({ i, raw, outside: t.outside });
    if (t.score === u && t.finish) return { route, finishes: true };
    if (t.score > u - 2) break; // not going for it with this dart
    u -= t.score;
  }
  return { route, finishes: false };
}
