// The Darts Aim Advisor's screen: one sentence for the situation, the board, and a leg to play.
// The numbers come from engine.js, learn.js and twoplayer.js; the state of a leg from leg.js.
import * as E from "./engine.js";
import * as Le from "./learn.js";
import * as Tw from "./twoplayer.js";
import { startLeg, isVersus, isOver, inProgress, canFinish, badTotal, opponentVisit, afterMyDart, fromV1 } from "./leg.js";

const $ = (id) => document.getElementById(id);
const DATA = "data/";
const KEY = "daa-v2"; // everything below, in this browser only (localStorage)
const OLD_KEY = "daa-learn-v1"; // the first version's darts and game: read once, never written
const st = {
  avg: 51, shape: "round", u: 40, left: 3, start: 40, // the sentence
  opp: null, // { avg, u }, or null when playing alone
  play: false, game: Le.newLeg(null),
  log: [], prior: 51, // darts entered, and the average learning starts from
  undo: [], legs: [], // darts taken in each finished leg
  pin: null, // the spot tapped on the board
};
function restore() {
  try {
    const now = JSON.parse(localStorage.getItem(KEY));
    Object.assign(st, now || fromV1(JSON.parse(localStorage.getItem(OLD_KEY))), { pin: null });
  } catch (e) { /* storage unavailable or unreadable: start fresh */ }
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* storage unavailable */ } };

let man, pts, nbr, grid, comps, cur = null, pad = false;
const levels = {}, pending = {};
const BANDS = [[95, "world class"], [85, "tour pro"], [70, "county"], [60, "super league"], [45, "league"], [35, "club"], [20, "pub"], [0, "beginner"]];
const band = (a) => BANDS.find(([lo]) => a >= lo)[1];
const pct = (p) => (p > 0 && p < 0.005 ? "under 1%" : `${Math.round(100 * p)}%`);
const SHAPES = [["round", "Any direction", 3, 3], ["heavy", "Tight, with the odd wild one", 1.5, 1.5], ["tall", "Mostly high and low", 1.9, 4.2], ["wide", "Mostly left and right", 4.2, 1.9]];
const shapeName = (id) => SHAPES.find((s) => s[0] === id)[1].toLowerCase();
const dartsLeft = (n) => `${n} dart${n === 1 ? "" : "s"}`;
function pretty(raw) {
  if (raw === "BULL") return "the bullseye";
  if (raw === "25") return "the outer bull";
  if (raw === "MISS") return "missing on purpose";
  if (raw === "off the board") return "off the board";
  if (raw.startsWith("outside ")) return `just outside ${raw.slice(8)}`;
  return /^\d+$/.test(raw) ? `single ${raw}` : raw;
}
const nameOf = (i) => pretty(pts.names[pts.name[i]]);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
function cost(loss) {
  if (loss < 0.005) return "As good as the best aim";
  return loss < 0.5 ? `Costs about 1 extra visit every ${Math.round(1 / loss)} legs` : `Costs about ${loss.toFixed(1)} extra visits`;
}

// ---- data
async function load(fam, k) {
  const key = `${fam}/${k}`;
  if (levels[key]) return levels[key];
  return (pending[key] ||= (async () => {
    const r = await fetch(DATA + man.models.find((m) => m.id === fam).levels[k].file);
    if (!r.ok) { delete pending[key]; throw new Error("A board level did not load"); }
    const buf = await r.arrayBuffer();
    return (levels[key] = E.makeLevel(buf, man));
  })());
}
const blends = new Map();
async function player(avg, fam) {
  const key = `${fam}/${avg}`;
  if (blends.has(key)) return blends.get(key);
  const lv = man.models.find((m) => m.id === fam).levels, n = lv.length - 1;
  const a = Math.min(lv[n].average, Math.max(lv[0].average, avg));
  let k = 0;
  while (k < n - 1 && lv[k + 1].average < a) k++;
  const w = (a - lv[k].average) / (lv[k + 1].average - lv[k].average);
  const [A, B] = await Promise.all([load(fam, k), load(fam, k + 1)]);
  const L = w <= 0 ? A : w >= 1 ? B : E.blendLevels(A, B, w, nbr);
  if (blends.size > 6) blends.delete(blends.keys().next().value);
  blends.set(key, L);
  return L;
}
const races = new WeakMap();
const race = (L) => { if (!races.has(L)) races.set(L, Tw.raceTables(L)); return races.get(L); };
function rank(q) { let b = 0; for (let i = 1; i < q.length; i++) if (q[i] < q[b]) b = i; return b; }

// ---- a leg
const duel = () => st.play && isVersus(st.game);
const over = () => isOver(st.game);
const keep = () => { st.undo = [...st.undo.slice(-60), { game: st.game, n: st.log.length, legs: st.legs.length }]; };
function theirVisit(n) {
  keep();
  st.game = opponentVisit(st.game, n);
  save(); say(); solve();
}
/** Play their visit for them, from the chances of where one of their visits ends. */
async function throwForThem() {
  const row = race(await player(st.opp.avg, "round")).kernel[st.game.ou];
  let r = Math.random(), k = 0;
  while (k < row.p.length - 1 && (r -= row.p[k]) > 0) k++;
  theirVisit(st.game.ou - row.to[k]);
}

// ---- the advice for the situation on screen
let turn = 0;
const WORKING = "<h2>Working it out…</h2><p>Playing both sides of the leg.</p>";
async function solve() {
  $("hits").inert = true; // no darts until the advice they are aimed at is on screen
  const me = ++turn, u = st.play ? st.game.u : st.u, d = st.play ? st.game.d : 4 - st.left;
  try {
    if (st.play) {
      if (over()) { cur = null; return paint(); }
      const s0 = Le.statedSigma(man, st.prior);
      const near = [];
      for (const fam of Le.FAMILIES) man.models.find((m) => m.id === fam).levels.forEach((l, k) => near.push([Math.abs(Math.log(l.sigma / s0)), fam, k]));
      near.sort((a, b) => a[0] - b[0]);
      await Promise.all(near.filter((x, n) => n < 4 || x[0] < Math.log(2)).map((x) => load(x[1], x[2])));
      if (me !== turn) return;
      const lv = (f, k) => levels[`${f}/${k}`], w = Le.posterior(comps, lv, s0, st.log), s = d === 1 ? u : st.game.s;
      const { q } = Le.beliefAimValues(comps, w, lv, u, d, s), best = rank(q);
      cur = { q, best, u, d, s, scale: 1, out: (i) => Le.beliefOutcome(comps, w, lv, i, u), sum: Le.beliefSummary(comps, w) };
      if (duel()) {
        // the race needs one player, not a belief: the likeliest standard and shape at the start of this visit
        const g = st.game;
        if (d === 1 || !g.me) g.me = st.log.length ? [Math.round(cur.sum.average), cur.sum.heavy > 0.5 ? "heavy" : "round"] : [st.prior, "round"];
        const c = cur, [L, LO] = await Promise.all([player(...g.me), player(st.opp.avg, "round")]);
        if (me !== turn) return;
        if (!races.has(L) || !races.has(LO)) { $("tip").innerHTML = WORKING; await new Promise((r) => setTimeout(r, 20)); if (me !== turn) return; }
        const A = race(L), B = race(LO);
        if (g.turn === "them") cur = { ...c, them: true, chance: 1 - Tw.raceWin(B, A, g.ou, u) };
        else cur = versus(c, L, A, B, g.ou);
      }
    } else {
      const L = await player(st.avg, st.shape);
      if (me !== turn) return;
      const asks = d > 1 && E.startMatters(man, u, d);
      if (!E.isLegalState(man, u, d, st.start)) st.start = d === 1 ? u : firstLegal(u, d);
      const s = d === 1 ? u : st.start, q = E.aimValues(L, u, d, s), best = rank(q);
      cur = { q, best, u, d, s, asks, scale: 1, out: (i) => E.dartOutcome(L, i, u), visits: q[best] };
      if (st.opp) {
        $("tip").innerHTML = WORKING;
        const LO = await player(st.opp.avg, "round");
        await new Promise((r) => setTimeout(r, 20));
        if (me !== turn) return;
        cur = versus(cur, L, race(L), race(LO), st.opp.u);
      }
    }
    say(); paint();
  } catch (e) {
    $("tip").innerHTML = "<h2>That didn't load</h2><p>Check your connection, then reload the page.</p>";
    console.error(e);
  }
}
/** The advice c, replanned to win the leg when the live app's rule says the opponent matters. */
function versus(c, L, A, B, ou) {
  const win = Tw.planVisit(L, Tw.endValues(A, B, ou), c.u, c.d, c.s);
  if (!Tw.playTheOpponent(c.s, Tw.raceWin(A, B, c.s, ou))) return { ...c, win };
  const q = Float64Array.from(win, (x) => -x);
  return { ...c, win, solo: c.best, q, best: rank(q), scale: 10, vs: true };
}
/** A likely visit start for a score reached mid-visit: one treble 20 (or two) ago if that can happen, else the nearest legal one. */
function firstLegal(u, d) {
  const guess = u + 60 * (d - 1);
  for (let k = 0; k < 501; k++) for (const s of [guess - k, guess + k]) if (s > u && E.isLegalState(man, u, d, s)) return s;
  return u;
}

// ---- the sentence, or the scoreboard
function say() {
  if (st.play) {
    const g = st.game, done = g.u === 0;
    const darts = `<div class="dartsin" aria-label="This visit">${[0, 1, 2].map((k) => `<i class="${g.thisVisit[k] ? "in" : ""}">${(g.thisVisit[k] || "").replace("S", "")}</i>`).join("")}</div>`;
    if (g.ou != null) {
      const them = g.turn === "them" && !over();
      $("say").innerHTML = `<div class="score two"><div class="${them || g.ou === 0 ? "off" : ""}"><span>${g.last === "bust" && them ? "You (bust)" : "You"}</span><b>${g.u}</b></div>${over() || them ? "" : darts}<div class="${them || g.ou === 0 ? "" : "off"}"><span>Them${g.olast != null ? `, scored ${g.olast}` : ""}</span><b>${g.ou}</b></div></div>`;
      return;
    }
    $("say").innerHTML = `<div class="score"><div><span>${done ? "Game shot!" : g.last === "bust" && g.d === 1 ? "Bust. You still need" : "You need"}</span><b>${done ? `${g.darts} darts` : g.u}</b></div>${done ? "" : darts}</div>`;
    return;
  }
  const o = st.opp, asks = st.left < 3 && E.startMatters(man, st.u, 4 - st.left);
  const f = document.activeElement && document.activeElement.id, keep = f && $("say").contains(document.activeElement) ? f : null;
  if (keep && $(keep).tagName === "INPUT" && !!$("ou") === !!o && !!$("start") === asks) return; // do not redraw under someone typing
  $("say").innerHTML = `<p>I average <button class="w" id="avg" aria-label="My average, ${st.avg}">${st.avg}</button> and need <input class="w" id="u" inputmode="numeric" maxlength="3" aria-label="Score I need" value="${st.u}"> with
    <select class="w" id="left" aria-label="Darts left">${[3, 2, 1].map((n) => `<option value="${n}"${n === st.left ? " selected" : ""}>${dartsLeft(n)}</option>`).join("")}</select> left${asks ? `, having started this visit on <input class="w" id="start" inputmode="numeric" maxlength="3" aria-label="Score this visit started on" value="${st.start}">` : ""}.${o ? ` My opponent averages <input class="w" id="oa" inputmode="numeric" maxlength="3" aria-label="Opponent's average" value="${o.avg}"> and needs <input class="w" id="ou" inputmode="numeric" maxlength="3" aria-label="Score they need" value="${o.u}">.` : ""}</p>`;
  $("avg").onclick = throwSheet;
  $("left").onchange = (e) => { st.left = +e.target.value; st.start = st.left === 3 ? st.u : firstLegal(st.u, 4 - st.left); change(); };
  const num = (id, lo, hi, set) => {
    const el = $(id);
    if (!el) return;
    el.onfocus = () => el.select();
    el.onkeydown = (e) => { if (e.key === "Enter") el.blur(); if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); el.value = Math.min(hi, Math.max(lo, +el.value + (e.key === "ArrowUp" ? 1 : -1))); el.oninput(); } };
    el.oninput = () => { const n = parseInt(el.value, 10); const ok = n >= lo && n <= hi; el.setAttribute("aria-invalid", !ok); if (ok) { set(n); change(); } };
    el.onblur = () => setTimeout(() => { if (!$("say").contains(document.activeElement)) say(); else el.value = { u: st.u, start: st.start, oa: st.opp && st.opp.avg, ou: st.opp && st.opp.u }[id]; }, 0);
  };
  num("u", 2, 501, (n) => { st.u = n; st.start = st.left === 3 ? n : firstLegal(n, 4 - st.left); });
  num("start", 2, 501, (n) => { if (E.isLegalState(man, st.u, 4 - st.left, n)) st.start = n; });
  num("oa", 10, 108, (n) => { st.opp.avg = n; });
  num("ou", 2, 501, (n) => { st.opp.u = n; });
  if (keep && $(keep)) $(keep).focus();
}
function change() { st.pin = null; save(); say(); solve(); }

// ---- the advice, the hit buttons and the board
const rgb = (name) => { const s = document.createElement("i"); s.style.color = `var(${name})`; document.body.append(s); const c = getComputedStyle(s).color.match(/[\d.]+/g).slice(0, 3).map(Number); s.remove(); return c; };
const STOPS = [0, 0.02, 0.05, 0.1, 0.2, 0.5, 1];
function keyPos(x) {
  if (x <= 0) return 0;
  for (let k = 1; k < 7; k++) if (x <= STOPS[k]) return (k - 1 + (x - STOPS[k - 1]) / (STOPS[k] - STOPS[k - 1])) / 6;
  return 1;
}
/** After the winning dart, a way back from a slip. */
function oops(T) {
  const n = st.legs.length, last = st.legs.slice(-6).reverse();
  if (n > 1) T.insertAdjacentHTML("beforeend", `<p>${n > 6 ? "Your last six finished legs" : "Your finished legs"}, latest first: ${last.join(", ")} darts.</p>`);
  if (!st.undo.length) return;
  T.insertAdjacentHTML("beforeend", '<button class="quiet" id="oops">Undo last entry</button>');
  $("oops").onclick = undoDart;
}
function tip() {
  const T = $("tip"), c = cur, i = st.pin;
  T.className = i != null && c && i !== c.best ? "mine" : "";
  if (!c && duel()) { const g = st.game, w = g.won; T.innerHTML = `<h2>${g.u === 0 ? "You win the leg" : "They win the leg"}</h2><p>${w.me + w.them > 1 ? `Legs: you ${w.me}, them ${w.them}.` : g.u === 0 ? `${g.darts} darts.` : `You were left on ${g.u}.`}</p>`; return oops(T); }
  if (c && c.them) { T.className = ""; T.innerHTML = `<h2>Their throw</h2><p>You have a ${pct(c.chance)} chance of winning the leg.</p>`; return; }
  if (!c) { T.innerHTML = `<h2>Well played</h2><p>Leg ${st.game.leg}: ${st.game.visits} visits.</p>`; return oops(T); }
  const chance = (o) => (c.u === 50 || (c.u <= 40 && c.u % 2 === 0) ? `${pct(o.checkout)} to check out with this dart` : null);
  if (i != null && i !== c.best) {
    const o = c.out(i), loss = c.q[i] - c.q[c.best];
    T.innerHTML = `<h2>${!st.play ? `What about ${nameOf(i)}?` : i === pts.miss ? "Missing on purpose" : `Aiming at ${nameOf(i)}`}</h2><p>${c.vs ? (loss < 0.0005 ? "As good as the best aim" : `Lowers your chance of winning by ${(100 * loss).toFixed(1)} points`) : cost(loss)}.</p>
      <small>${[chance(o), `${pct(o.bust)} chance of a bust`].filter(Boolean).join(", ")}. </small><button class="quiet" id="back">Back to the best aim</button>`;
    $("back").onclick = () => { st.pin = null; paint(); };
    return;
  }
  const o = c.out(c.best), wide = c.best === pts.miss;
  const main = c.win ? `${pct(c.win[c.best])} to win the leg` : chance(o) || (c.sum ? "" : `${c.visits.toFixed(1)} visits to finish, on average`);
  const extra = wide ? `Too many darts bust from ${c.u}, and a bust sends you back to ${c.s}.`
    : c.vs && pts.name[c.solo] !== pts.name[c.best] ? `Playing alone, you'd ${c.solo === pts.miss ? "miss on purpose" : `aim at ${nameOf(c.solo)}`}.` : "";
  T.innerHTML = `<h2>${wide ? "Miss on purpose" : `Aim at ${nameOf(c.best)}`}</h2>${main ? `<p>${main}</p>` : ""}${extra ? `<small>${extra}</small>` : ""}`;
}
const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const RING = [6.35, 15.9, 99, 107, 162, 170];
function bedAt(x, y) {
  const r = Math.hypot(x, y);
  if (r < RING[0]) return [50, 1];
  if (r < RING[1]) return [25, 1];
  if (r > RING[5]) return [0, 1];
  const n = ORDER[((Math.round(Math.atan2(x, y) / (Math.PI / 10)) % 20) + 20) % 20];
  return [n, r > RING[4] ? 2 : r > RING[2] && r < RING[3] ? 3 : 1];
}
const NORM = (() => { let s = 7; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647); return Array.from({ length: 3000 }, () => { const a = Math.sqrt(-2 * Math.log(R())), b = 2 * Math.PI * R(); return [a * Math.cos(b), a * Math.sin(b)]; }); })();
/** The beds a dart aimed at point i is likeliest to land in, for the one-tap buttons. */
function likely(i, sigma, n = 8) {
  const m = new Map();
  for (const [a, b] of NORM) { const k = bedAt(pts.x[i] + sigma * a, pts.y[i] + sigma * b).join(); m.set(k, (m.get(k) || 0) + 1 / NORM.length); }
  return [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, p]) => [...k.split(",").map(Number), p]);
}
const bedName = (n, m) => (n === 0 ? "Missed board" : n === 50 ? "Bull" : n === 25 ? "Outer bull" : `${["", "", "D", "T"][m]}${n}`);
function hits() {
  const H = $("hits");
  H.hidden = !st.play || !cur;
  if (H.hidden) return;
  if (cur.them) return theirs(H);
  const i = st.pin ?? cur.best;
  let ring = 1;
  const full = (few) => {
    H.innerHTML = `<div class="seg" role="group" aria-label="Ring">${["Single", "Double", "Treble"].map((x, k) => `<button aria-pressed="${ring === k + 1}" data-r="${k + 1}">${x}</button>`).join("")}</div>
      <div class="pad">${Array.from({ length: 20 }, (_, k) => `<button data-b="${k + 1},r">${k + 1}</button>`).join("")}<button data-b="25,1">25</button><button data-b="50,1">Bull</button><button data-b="0,1">Miss</button></div><div class="row">${few ? '<button class="quiet" id="less">Back to the short list</button>' : ""}${st.undo.length ? '<button class="quiet" id="undo">Undo last dart</button>' : ""}</div>`;
    H.querySelectorAll("[data-r]").forEach((b) => { b.onclick = () => { ring = +b.dataset.r; full(few); }; });
    if ($("less")) $("less").onclick = () => { pad = false; hits(); };
    wire();
  };
  const wire = () => { if ($("undo")) $("undo").onclick = undoDart; H.querySelectorAll("[data-b]").forEach((b) => { b.onclick = () => { const [n, m] = b.dataset.b.split(","); throwDart(+n, m === "r" ? ring : +m); }; }); };
  const top = i === pts.miss ? [[0, 1, 1]] : likely(i, Le.statedSigma(man, cur.sum.average));
  const few = top.reduce((t, b) => t + b[2], 0) > 0.9; // near the bull a dart can go anywhere: show every number
  if (pad || !few) return full(few);
  H.innerHTML = `<p>Where did it land?</p><div class="beds">${top.map(([n, m]) => `<button data-b="${n},${m}">${bedName(n, m)}</button>`).join("")}</div>
    <div class="row"><button class="quiet" id="more">Somewhere else</button>${duel() && !st.undo.length && st.game.u === 501 && st.game.ou === 501 ? '<button class="quiet" id="first">They throw first</button>' : ""}${st.undo.length ? '<button class="quiet" id="undo">Undo last dart</button>' : ""}</div>`;
  $("more").onclick = () => { pad = true; hits(); };
  if ($("first")) $("first").onclick = () => { st.game = { ...st.game, first: "them", turn: "them" }; save(); say(); solve(); };
  wire();
}
function undoDart() { const x = st.undo.pop(); st.game = x.game; st.log = st.log.slice(0, x.n); st.legs = st.legs.slice(0, x.legs); st.pin = null; save(); say(); solve(); }
function theirs(H) {
  const u = st.game.ou, quick = [26, 41, 45, 60, 81, 85, 100, 140].filter((n) => !badTotal(n, u));
  H.innerHTML = `<p>What did they score?</p><form id="total"><input id="tot" inputmode="numeric" maxlength="3" autocomplete="off" placeholder="Total for the visit" aria-label="Their total for the visit"><button>Enter</button></form><p class="warn" id="bad" role="alert" hidden></p>
    <div class="beds">${quick.map((n) => `<button data-n="${n}">${n}</button>`).join("")}<button data-n="0">No score</button>${canFinish(u) ? `<button data-n="${u}">Won it</button>` : ""}</div>
    <button class="wide" id="auto">Throw for them</button><div class="row">${st.undo.length ? '<button class="quiet" id="undo">Undo</button>' : u === 501 && st.game.u === 501 ? '<button class="quiet" id="first">I throw first</button>' : ""}</div>`;
  H.querySelectorAll("[data-n]").forEach((b) => { b.onclick = () => theirVisit(+b.dataset.n); });
  $("total").onsubmit = (e) => { e.preventDefault(); const t = $("tot").value.trim(), bad = /^\d+$/.test(t) ? badTotal(+t, u) : "Enter their total for the visit."; $("bad").hidden = !bad; $("bad").textContent = bad; if (!bad) theirVisit(+t); };
  $("auto").onclick = throwForThem;
  if ($("undo")) $("undo").onclick = undoDart;
  if ($("first")) $("first").onclick = () => { st.game = { ...st.game, first: "me", turn: "me" }; save(); say(); solve(); };
}
function throwDart(n, m) {
  const { score, dbl } = Le.dartValue(n, m), i = st.pin ?? cur.best;
  keep();
  st.log = [...st.log.slice(-1000), { i, score, dbl, t: Date.now(), learn: true }];
  st.game = Le.applyDart(st.game, score, dbl, Le.dartLabel(n, m));
  if (st.game.u === 0) st.legs = [...st.legs, st.game.darts];
  st.game = afterMyDart(st.game);
  st.pin = null; pad = false; save(); say(); solve();
}
const LINES = (() => {
  const a = (k) => ((81 - 18 * k) * Math.PI) / 180, b = (k) => ((90 - 18 * k) * Math.PI) / 180;
  return `<g fill="none" stroke="var(--line)" stroke-width=".8">${RING.map((r) => `<circle r="${r}"/>`).join("")}${ORDER.map((_, k) => `<path d="M${15.9 * Math.cos(a(k))} ${-15.9 * Math.sin(a(k))}L${170 * Math.cos(a(k))} ${-170 * Math.sin(a(k))}"/>`).join("")}</g>
  <g font-family="Barlow Condensed" font-weight="600" font-size="14" text-anchor="middle" dominant-baseline="central" fill="var(--ink)" stroke="var(--halo)" stroke-width="3" paint-order="stroke">${ORDER.map((n, k) => `<text x="${179 * Math.cos(b(k))}" y="${-179 * Math.sin(b(k))}">${n}</text>`).join("")}</g>`;
})();
function paint() {
  $("hits").inert = false;
  tip(); hits(); foot();
  const c = cur, S = $("board");
  $("pic").hidden = !c;
  $("pic").className = c && c.them ? "dim" : "";
  if (!c) return;
  const ramp = [0, 1, 2, 3, 4, 5, 6].map((k) => rgb(`--h${k}`)), cv = document.createElement("canvas");
  cv.width = grid.W; cv.height = grid.H;
  const x = cv.getContext("2d"), im = x.createImageData(grid.W, grid.H);
  for (let i = 0; i < c.q.length; i++) {
    if (i === pts.miss) continue;
    const t = keyPos((c.q[i] - c.q[c.best]) * c.scale) * 6, k = Math.min(5, Math.floor(t)), o = (grid.iy[i] * grid.W + grid.ix[i]) * 4;
    for (let j = 0; j < 3; j++) im.data[o + j] = ramp[k][j] + (ramp[k + 1][j] - ramp[k][j]) * (t - k);
    im.data[o + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  const mark = (i, col, dash) => (i === pts.miss ? "" : `<g fill="none" transform="translate(${pts.x[i]} ${-pts.y[i]})"><circle r="8" stroke="var(--halo)" stroke-width="5"/><circle r="8" stroke="${col}" stroke-width="2.6" ${dash ? 'stroke-dasharray="3 2"' : ""}/>${dash ? "" : `<circle r="2" fill="${col}"/>`}</g>`);
  S.innerHTML = `<clipPath id="cp"><circle r="188"/></clipPath><image clip-path="url(#cp)" href="${cv.toDataURL()}" x="${grid.minX - grid.st / 2}" y="${-grid.maxY - grid.st / 2}" width="${grid.W * grid.st}" height="${grid.H * grid.st}" preserveAspectRatio="none"/>${LINES}${mark(c.best, "var(--red)")}${st.pin != null && st.pin !== c.best ? mark(st.pin, "var(--ink)", 1) : ""}`;
  S.setAttribute("aria-label", `Dartboard heat map. Best aim: ${nameOf(c.best)}`);
  $("key").innerHTML = c.them ? "" : st.pin != null ? "Best <i></i> Worst" : st.play ? "Aiming somewhere else? Tap it before you throw." : 'Tap anywhere to compare it, or <button id="nearb">see the next best</button>';
  if ($("nearb")) $("nearb").onclick = nearSheet;
}
function foot() {
  const G = $("go");
  if (!st.play) {
    G.innerHTML = `<button class="main" id="playb">${inProgress(st.game) && isVersus(st.game) === !!st.opp ? "Carry on with your leg" : st.opp ? "Play a leg against them" : "Play a leg"}</button><button id="chartb">My checkout chart</button>`;
    $("playb").onclick = () => { st.play = true; if (!st.log.length) st.prior = st.avg; if (over() || !!st.opp !== (st.game.ou != null)) { st.game = startLeg(null, !!st.opp); st.undo = []; } change(); scrollTo(0, 0); };
    $("chartb").onclick = chartSheet;
  } else {
    const n = st.log.length, m = cur && cur.sum;
    G.innerHTML = `${over() ? '<button class="main" id="next">Next leg</button>' : '<button id="next">Restart leg</button>'}<button id="stop">${n >= 30 && m ? `Stop, and use ${Math.round(m.average)}` : "Stop playing"}</button>`;
    $("next").onclick = () => { st.undo = []; st.game = startLeg(st.game, !!st.opp, !over()); change(); };
    $("stop").onclick = () => { st.play = false; if (n >= 30 && m) st.avg = Math.round(m.average); change(); };
  }
  $("opp").hidden = st.play; $("opp").textContent = st.opp ? "Remove opponent" : "Add an opponent";
  $("why").textContent = st.play && cur ? (st.log.length ? `You're throwing like a ${Math.round(cur.sum.average)} average` : "It learns your standard as you throw") : "How does this work?";
}

// ---- sheets
let opener = null;
function sheet(html, tall) {
  opener = document.activeElement && document.activeElement.id;
  $("card").className = tall ? "tall" : ""; $("card").innerHTML = html; $("sheet").hidden = false; $("main").inert = true; document.body.classList.add("held");
  $("card").querySelectorAll("[data-x]").forEach((b) => { b.onclick = shut; }); $("card").scrollTop = 0;
  const f = $("card").querySelector("button,input"); if (f) f.focus();
}
function shut() { $("sheet").hidden = true; $("card").innerHTML = ""; $("main").inert = false; document.body.classList.remove("held"); if (opener && $(opener)) $(opener).focus(); }
$("sheet").onclick = (e) => { if (e.target === $("sheet")) shut(); };
addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("sheet").hidden) shut(); });
const DOTS = [[0.3, -0.5], [-0.9, 0.2], [1.1, 0.6], [-0.2, 1], [0.6, -1.3], [-1.4, -0.7], [0.1, 0.1], [1.6, -0.2], [-0.6, -1.5], [0.8, 1.4], [-1.2, 1.1], [0.4, 0.5], [-0.4, -0.2], [1, -0.8]];
function throwSheet() {
  sheet(`<div class="row"><h2>My throw</h2><button class="close" data-x>Close</button></div>
    <p class="big" id="av"></p><input type="range" id="rng" min="10" max="108" value="${st.avg}" aria-label="Three-dart average">
    <h3>Where do your misses go?</h3><div class="shapes">${SHAPES.map(([id, nm, sx, sy]) => `<button data-s="${id}" aria-pressed="${st.shape === id}"><svg viewBox="-10 -10 20 20" aria-hidden="true"><circle r="9.5" fill="none" stroke="currentColor" opacity=".3"/>${[...DOTS.map(([x, y]) => [x * sx, y * sy]), ...(id === "heavy" ? [[7.5, -5.5], [-6.5, 7]] : [])].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1" fill="currentColor"/>`).join("")}</svg>${nm}</button>`).join("")}</div>
    <p>Not sure? Leave it on "Any direction". For a league player, getting this wrong costs about one extra visit every 10 legs.</p><button class="done" data-x>Done</button>`);
  const show = () => { $("av").innerHTML = `${st.avg}<small>${band(st.avg)}</small>`; };
  show();
  $("rng").oninput = (e) => { st.avg = +e.target.value; show(); };
  $("rng").onchange = change;
  $("card").querySelectorAll("[data-s]").forEach((b) => { b.onclick = () => { st.shape = b.dataset.s; $("card").querySelectorAll("[data-s]").forEach((z) => z.setAttribute("aria-pressed", z === b)); change(); }; });
}
/** The best spot in each of the five next best targets; tap one to see it on the board. */
function nearSheet() {
  const c = cur, by = new Map();
  for (let i = 0; i < c.q.length; i++) { const n = pts.name[i]; if (n !== pts.name[c.best] && (!by.has(n) || c.q[i] < c.q[by.get(n)])) by.set(n, i); }
  const top = [...by.values()].sort((a, b) => c.q[a] - c.q[b]).slice(0, 5), wide = c.best === pts.miss;
  const price = (l) => (c.vs ? (l < 0.0005 ? "as good" : `${(100 * l).toFixed(1)} points less likely to win`) : l < 0.005 ? "as good" : l < 0.5 ? `1 extra visit every ${Math.round(1 / l)} legs` : `${l.toFixed(1)} extra visits`);
  sheet(`<div class="row"><h2>Next best from ${c.u}</h2><button class="close" data-x>Close</button></div><p>The best aim is ${nameOf(c.best)}. ${wide ? "" : "Here is what the others cost you. "}Tap one to see it on the board.</p>
    <ol id="near">${top.map((i) => `<li><button data-i="${i}"><b>${cap(nameOf(i))}</b><span>${price(c.q[i] - c.q[c.best])}</span></button></li>`).join("")}</ol>`);
  $("card").querySelectorAll("[data-i]").forEach((b) => { b.onclick = () => { st.pin = +b.dataset.i; shut(); paint(); scrollTo(0, 0); }; });
}
const PRO = 90, PRO_FROM = 85; // as in the live app: a tour pro's average, and when you're close enough not to compare
async function chartSheet() {
  const top = window.self === window.top; // a page inside a frame cannot print
  sheet(`<div class="row"><h2>Checkout chart for a ${st.avg} average</h2><div class="acts">${top ? '<button class="close" id="print">Print</button>' : ""}<button class="close" data-x>Close</button></div></div>
    <p>Where to aim with each dart, and your chance of finishing this visit.<span class="noprint"> Tap a score to see it on the board.</span></p><p id="notes"></p><ol id="chart"></ol>`, true);
  if (top) $("print").onclick = () => window.print();
  const lv = man.models.find((m) => m.id === st.shape).levels, proK = lv.reduce((b, l, k) => (Math.abs(l.average - PRO) < Math.abs(lv[b].average - PRO) ? k : b), 0);
  const [L, LP] = await Promise.all([player(st.avg, st.shape), st.avg < PRO_FROM ? load(st.shape, proK) : null]);
  await new Promise((r) => setTimeout(r, 20));
  if (!$("chart")) return; // closed while loading
  const bed = (raw) => { const n = raw.replace("outside ", ""); return { BULL: "Bull", MISS: "Miss" }[n] || n; };
  let h = "", star = false;
  for (let u = 170; u >= 2; u--) {
    const r = E.checkoutRoute(L, u, pts), p = E.checkoutChance(L, u), pro = LP && bed(E.checkoutRoute(LP, u, pts).route[0].raw);
    star ||= r.route.some((t) => t.outside);
    h += `<li><button data-u="${u}"><b>${u}</b><span>${r.route.map((t) => bed(t.raw) + (t.outside ? "*" : "")).join(" ")}${r.finishes ? "" : " <em>set up</em>"}${pro && pro !== bed(r.route[0].raw) ? ` <i>pro: ${pro}</i>` : ""}</span><em>${p > 0 ? pct(p).replace("under ", "<") : "–"}</em></button></li>`;
  }
  $("chart").innerHTML = h;
  $("notes").innerHTML = `<b>Set up</b> means you can't finish this visit, so it leaves a good score for the next.${LP ? ` <b>Pro</b> shows where a ${PRO} average would throw the first dart instead.` : ""}${star ? " <b>*</b> means aim just outside the double: a miss drops off the board instead of busting." : ""}`;
  $("chart").querySelectorAll("button").forEach((b) => { b.onclick = () => { st.u = +b.dataset.u; st.left = 3; st.start = st.u; shut(); change(); }; });
}
const BLOG = "https://mjc239.github.io";
/** Sixty darts at treble 20 for a player of this average, and how often the treble is hit. */
function scatter(avg) {
  const sg = Le.statedSigma(man, avg), at = ([a, b]) => [sg * a, 103 + sg * b], hit = NORM.filter((z) => bedAt(...at(z)).join() === "20,3").length / NORM.length;
  return `<div id="you"><svg viewBox="-190 -190 380 380" role="img" aria-label="Sixty darts aimed at treble 20 by a ${avg} average player">${LINES}${NORM.slice(0, 60).map((z) => { const [x, y] = at(z); return `<circle cx="${x.toFixed(1)}" cy="${(-y).toFixed(1)}" r="4.5" fill="var(--red)" stroke="var(--bg)"/>`; }).join("")}</svg>
    <p>Sixty darts from a ${avg} average player, all aimed at treble 20. About 1 in ${Math.round(1 / hit)} hits the treble.</p></div>`;
}
$("why").onclick = () => {
  const o = st.opp, P = st.play, n = st.log.length, m = cur && cur.sum, avg = P && n && m ? Math.round(m.average) : P ? st.prior : st.avg;
  const rows = P ? [["Your standard", n && m ? `Learned from ${n} dart${n === 1 ? "" : "s"}, starting from the ${st.prior} average you gave. Probably between ${Math.round(m.lo)} and ${Math.round(m.hi)}.` : `The ${st.prior} average you gave. Every dart you enter refines it.`], ["Your aim", "You aimed at the advice, unless you tapped another spot on the board first."], ["Your misses", "In any direction, or tight with the odd wild one. It works out which from your darts."]]
    : [["Your standard", `A ${st.avg} three-dart average (${band(st.avg)}).`], ["Your misses", `${cap(shapeName(st.shape))}, and centred on where you aim: no pull to one side.`]];
  if (o) rows.push(["Your opponent", `Averages ${o.avg}, and misses in any direction.${P ? "" : " They throw next."}`]);
  if (!P && cur && cur.d > 1 && !cur.asks) rows.push(["This visit", "Where it started doesn't change the advice here, so it isn't asked."]);
  if (!P && cur && cur.visits) rows.push(["Exact value", `${cur.visits.toFixed(2)} visits to finish from here, aiming for the fewest visits.`]);
  sheet(`<div class="row"><h2>How this works</h2><button class="close" data-x>Close</button></div>
    <h3>Nobody hits everything they aim at</h3>${scatter(avg)}
    <p>Your average tells the app how widely your darts spread. For every spot on the board, it works out where a dart aimed there could land, and how likely each result is.</p>
    <h3>The best aim has useful misses</h3>
    <p>It then plays out the rest of the leg from each result, and picks the spot that finishes in the fewest visits on average. That often means a target whose neighbours help you too. Aim at D16, miss just inside, and you still have D8.</p>
    <p>This is why your best aim can differ from a professional's: they miss by less, so they can take on smaller targets.</p>
    <h3>Reading the board</h3>
    <p>The ring marks the best aim, and spots close to the ring's colour are nearly as good. Where that colour covers a large area, the choice hardly matters, so aim where you're comfortable.</p>
    <h3>Busting costs a whole visit</h3>
    <p>A bust sends you back to where the visit started and ends your turn. That's why the app counts visits, not darts, and sometimes prefers a safer aim.</p>
    <h3>Playing someone</h3>
    <p>Far from the finish, the best way to win is usually just to score quickly. Near the finish, or when you're behind, it aims for the best chance of winning the leg. If they're about to finish, a risky checkout can beat a sensible set-up.</p>
    <h3>Learning from your darts</h3>
    <p>When you play a leg, each dart you enter shifts its estimate of your standard, and the advice moves with it. Your darts stay in this browser.</p>
    <h3>What it's assuming right now</h3><dl>${rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl>
    ${P ? (n ? '<button class="quiet" id="forget">Forget what it has learned</button>' : "") : '<button class="quiet" id="edit">Change my throw</button>'}
    <h3>The maths, on the blog</h3><ul><li><a href="${BLOG}/count-visits-not-darts/">Count visits, not darts</a></li><li><a href="${BLOG}/learning-a-player/">How it learns a player</a></li><li><a href="${BLOG}/does-alice-need-to-watch-bob/">Does your opponent matter?</a></li></ul>`);
  if ($("edit")) $("edit").onclick = throwSheet;
  if ($("forget")) $("forget").onclick = () => { st.log = []; st.undo = []; st.prior = st.avg; shut(); change(); };
};
$("opp").onclick = () => { st.opp = st.opp ? null : { avg: st.avg, u: 32 }; change(); scrollTo(0, 0); };
$("board").onclick = (e) => {
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform($("board").getScreenCTM().inverse());
  const gx = Math.round((p.x - grid.minX) / grid.st), gy = Math.round((p.y + grid.maxY) / grid.st);
  const i = gx < 0 || gy < 0 || gx >= grid.W || gy >= grid.H ? -1 : grid.cell[gy * grid.W + gx];
  if (i < 0 || !cur || cur.them) return;
  if (Math.hypot(pts.x[i] - pts.x[cur.best], pts.y[i] - pts.y[cur.best]) < 9) return nearSheet(); // the ring itself
  st.pin = st.pin === i ? null : i; paint();
};
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => cur && paint());

async function start() {
  try { [man, pts] = await Promise.all(["levels", "points"].map(async (f) => (await fetch(`${DATA}${f}.json`)).json())); } catch (e) { $("tip").innerHTML = "<h2>That didn't load</h2><p>Check your connection, then reload the page.</p>"; return; }
  nbr = E.gridNeighbours(pts); comps = Le.components(man);
  const on = pts.x.map((_, i) => i).filter((i) => i !== pts.miss), sT = pts.stride_mm;
  const minX = Math.min(...on.map((i) => pts.x[i])), maxX = Math.max(...on.map((i) => pts.x[i])), minY = Math.min(...on.map((i) => pts.y[i])), maxY = Math.max(...on.map((i) => pts.y[i]));
  const W = Math.round((maxX - minX) / sT) + 1, H = Math.round((maxY - minY) / sT) + 1, cell = new Int32Array(W * H).fill(-1), ix = [], iy = [];
  on.forEach((i) => { ix[i] = Math.round((pts.x[i] - minX) / sT); iy[i] = Math.round((maxY - pts.y[i]) / sT); cell[iy[i] * W + ix[i]] = i; });
  grid = { st: sT, minX, maxY, W, H, cell, ix, iy };
  say(); foot(); solve();
}
restore();
start();
