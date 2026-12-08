import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import {
  makeLevel, aimValues, dartOutcome, isLegalState, startMatters, visitsToFinish,
  checkoutChance, checkoutRoute, blendLevels, gridNeighbours,
} from "./engine.js";
import {
  components, statedSigma, posterior, beliefAimValues, beliefSummary, beliefOutcome,
  applyDart, newLeg, dartValue, dartLabel, FAMILIES,
} from "./learn.js";
import { raceTables, raceWin, endValues, planVisit, playTheOpponent, RACE_BELOW } from "./twoplayer.js";

const DATA = "data/";
const BLOG_POST = "https://mjc239.github.io/count-visits-not-darts/";
const OPP_POST = "https://mjc239.github.io/does-alice-need-to-watch-bob/";
const OPP_START = { score: 50, dart: 3, start: 110, opp: 32 }; // on 50, last dart, opponent on a finish: go for the bull
const PRESETS = [501, 170, 100, 61, 50, 40, 32, 2];
const START_LEVEL_AVERAGE = 51; // open on a league player...
const START_SCORE = 40; // ...requiring 40
const STORE = "daa-learn-v1"; // this browser's darts, game and stated average (localStorage)
const MATHS_STORE = "daa-maths-v1"; // "Show the maths": the blog series' units and notes (localStorage, or ?maths=1)
const PRO_AVERAGE = 90; // the checkout chart marks where a player this good would throw the first dart elsewhere
const PRO_FROM = 85; // ...unless the player is already about that good
const LOAD_RATIO = 2.2; // learning fetches the levels within this factor in sigma of the belief

// Visits worse than the best aim, at each colour stop (equally spaced in the key).
const STOPS = [0, 0.02, 0.05, 0.1, 0.2, 0.5, 1];
// Against an opponent the board shows chance of winning: a loss of x in win
// probability sits where 10x visits would (stops at 0.2 to 10 percentage points).
const WIN_TO_KEY = 10;

const CSS = `
:root {
  /* Layout: controls on the left, the board as the hero on the right; one column on a phone. */
  --bg: #f6f7f4;
  --panel: #ffffff;
  --ink: #16191d;
  --ink-2: #4c5560;
  --ink-3: #7a838d;
  --line: rgba(22, 25, 29, 0.42);
  --hair: rgba(22, 25, 29, 0.12);
  --accent: #c8102e;
  --accent-ink: #ffffff;
  --heat-0: #0e3d7e; --heat-1: #1757ac; --heat-2: #2370cd; --heat-3: #338ced;
  --heat-4: #84b9f3; --heat-5: #cce3fd; --heat-6: #f3f7fc;
  --halo: rgba(246, 247, 244, 0.85);
  --display: "Barlow Condensed", "Arial Narrow", "Roboto Condensed", sans-serif;
  --body: "Barlow", "Segoe UI", system-ui, sans-serif;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: #111417; --panel: #191d21; --ink: #eef1f3; --ink-2: #b4bcc4; --ink-3: #8a939c;
    --line: rgba(238, 241, 243, 0.45); --hair: rgba(238, 241, 243, 0.14);
    --accent: #ff4d5e; --accent-ink: #111417;
    --heat-0: #e3effd; --heat-1: #b6d5f8; --heat-2: #84b9f3; --heat-3: #519ced;
    --heat-4: #1f63b8; --heat-5: #1a3556; --heat-6: #1c2229;
    --halo: rgba(17, 20, 23, 0.85);
    color-scheme: dark;
  }
}
:root[data-theme="dark"] {
  --bg: #111417; --panel: #191d21; --ink: #eef1f3; --ink-2: #b4bcc4; --ink-3: #8a939c;
  --line: rgba(238, 241, 243, 0.45); --hair: rgba(238, 241, 243, 0.14);
  --accent: #ff4d5e; --accent-ink: #111417;
  --heat-0: #e3effd; --heat-1: #b6d5f8; --heat-2: #84b9f3; --heat-3: #519ced;
  --heat-4: #1f63b8; --heat-5: #1a3556; --heat-6: #1c2229;
  --halo: rgba(17, 20, 23, 0.85);
  color-scheme: dark;
}
html, body { background: var(--bg); color: var(--ink); }
body { margin: 0; font-family: var(--body); font-size: 15px; line-height: 1.45; }
.daa {
  max-width: 1180px; margin: 0 auto;
  padding-block: 20px 40px;
  padding-left: max(16px, env(safe-area-inset-left, 0px));
  padding-right: max(16px, env(safe-area-inset-right, 0px));
  display: grid; gap: 20px;
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas: "head" "controls" "board" "readout" "foot";
}
@media (min-width: 900px) {
  .daa {
    grid-template-columns: minmax(300px, 360px) minmax(0, 1fr);
    grid-template-areas: "head head" "controls board" "readout board" "foot foot";
    align-items: start; column-gap: 32px;
  }
}
.head { grid-area: head; display: grid; gap: 4px; }
.head h1 {
  font-family: var(--display); font-weight: 700; font-size: clamp(30px, 5vw, 44px);
  line-height: 1; margin: 0; letter-spacing: 0.01em; text-wrap: balance;
}
.head p { margin: 0; color: var(--ink-2); max-width: 62ch; }
.controls, .readout { display: grid; gap: 18px; min-width: 0; }
.controls { grid-area: controls; }
.readout { grid-area: readout; }
.board { grid-area: board; min-width: 0; display: grid; gap: 10px; }
.label {
  font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em;
  color: var(--ink-3); margin: 0 0 6px;
}
.require { display: flex; align-items: center; gap: 10px; }
.require .word { font-family: var(--display); font-size: 20px; color: var(--ink-2); }
.score {
  font-family: var(--display); font-weight: 700; font-size: 56px; line-height: 1;
  width: 3.2ch; padding: 2px 6px; border: 1px solid var(--hair); border-radius: 6px;
  background: var(--panel); color: var(--ink); font-variant-numeric: tabular-nums; text-align: center;
}
.step {
  width: 40px; height: 40px; border-radius: 50%; border: 1px solid var(--hair);
  background: var(--panel); color: var(--ink); font-size: 22px; line-height: 1; cursor: pointer;
}
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.chip {
  font: inherit; font-size: 13px; padding: 4px 10px; border-radius: 999px; cursor: pointer;
  border: 1px solid var(--hair); background: transparent; color: var(--ink-2);
  font-variant-numeric: tabular-nums;
}
.chip[aria-pressed="true"] { background: var(--ink); color: var(--bg); border-color: var(--ink); }
.seg { display: inline-flex; border: 1px solid var(--hair); border-radius: 8px; overflow: hidden; }
.seg button {
  font: inherit; font-family: var(--display); font-size: 22px; font-weight: 600;
  width: 52px; height: 40px; border: 0; background: var(--panel); color: var(--ink-2); cursor: pointer;
}
.seg button + button { border-left: 1px solid var(--hair); }
.seg button[aria-pressed="true"] { background: var(--ink); color: var(--bg); }
.row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.start { font: inherit; font-size: 18px; width: 5ch; padding: 6px 8px; border: 1px solid var(--hair);
  border-radius: 6px; background: var(--panel); color: var(--ink); font-variant-numeric: tabular-nums; }
.hint { font-size: 13px; color: var(--ink-3); margin: 4px 0 0; }
.warn { font-size: 13px; color: var(--accent); margin: 6px 0 0; }
.avg { display: flex; align-items: baseline; gap: 8px; }
.avg b { font-family: var(--display); font-size: 34px; line-height: 1; font-variant-numeric: tabular-nums; }
.avg span { color: var(--ink-2); }
input[type="range"] { width: 100%; accent-color: var(--accent); }
.ticks { display: flex; justify-content: space-between; font-size: 12px; color: var(--ink-3); font-variant-numeric: tabular-nums; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.card { background: var(--panel); border: 1px solid var(--hair); border-radius: 10px; padding: 16px; display: grid; gap: 10px; }
.card h2 { margin: 0; font-family: var(--display); font-size: 26px; font-weight: 700; line-height: 1.05; }
.big { font-family: var(--display); font-size: 40px; font-weight: 700; line-height: 1; font-variant-numeric: tabular-nums; }
.stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.stat { display: grid; gap: 2px; }
.stat dt { font-size: 12px; color: var(--ink-3); text-transform: uppercase; letter-spacing: 0.06em; }
.stat dd { margin: 0; font-size: 18px; font-weight: 600; font-variant-numeric: tabular-nums; }
.alts { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.alts li { display: flex; justify-content: space-between; gap: 12px; padding: 4px 0; border-bottom: 1px solid var(--hair); font-variant-numeric: tabular-nums; }
.alts li:last-child { border-bottom: 0; }
.alts span:last-child { color: var(--ink-2); }
.mine { border-color: var(--ink-3); }
.linkish { font: inherit; font-size: 13px; color: var(--ink-2); background: none; border: 0; padding: 0; text-decoration: underline; cursor: pointer; justify-self: start; }
.svgwrap { position: relative; width: 100%; max-width: 720px; justify-self: center; aspect-ratio: 1 / 1; }
.svgwrap svg { width: 100%; height: 100%; display: block; touch-action: manipulation; cursor: crosshair; }
.loading { position: absolute; inset: 0; display: grid; place-items: center; color: var(--ink-2);
  background: var(--halo); border-radius: 50%; font-family: var(--display); font-size: 20px; }
.key { display: grid; gap: 4px; max-width: 520px; width: 100%; justify-self: center; }
.key .bar { height: 10px; border-radius: 5px; }
.key .ticks span { flex: 1; text-align: center; }
.key .ticks span:first-child { text-align: left; }
.key .ticks span:last-child { text-align: right; }
.key .cap { font-size: 12px; color: var(--ink-3); text-align: center; }
.foot { grid-area: foot; color: var(--ink-2); font-size: 13px; max-width: 75ch; display: grid; gap: 6px; border-top: 1px solid var(--hair); padding-top: 14px; }
.foot p { margin: 0; }
.foot a { color: inherit; }
.tabs { display: flex; gap: 4px; margin-top: 10px; border-bottom: 1px solid var(--hair); }
.tabs button { font: inherit; font-family: var(--display); font-size: 20px; font-weight: 600; padding: 6px 12px;
  border: 0; border-bottom: 3px solid transparent; background: none; color: var(--ink-3); cursor: pointer; margin-bottom: -1px; }
.tabs button[aria-selected="true"] { color: var(--ink); border-bottom-color: var(--accent); }
@media (max-width: 599px) {
  /* four tabs in two rows of two on a phone, rather than one row wrapping each name over three lines */
  .tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 0 8px; }
  .tabs button { text-align: left; padding: 6px 4px; font-size: 19px; white-space: nowrap; }
}
.seg-words button { font-size: 17px; width: auto; padding: 0 12px; }
.seg-words { flex-wrap: wrap; }
.chart { grid-area: board; min-width: 0; display: grid; gap: 10px; align-content: start; }
@media (min-width: 900px) { .chart { grid-row: 2 / span 2; } }
.chart-head { display: flex; justify-content: space-between; align-items: end; gap: 12px; }
.chart h2 { margin: 0; font-family: var(--display); font-size: 30px; line-height: 1; }
.chart-sub { margin: 4px 0 0; color: var(--ink-2); }
.printbtn { font: inherit; font-weight: 600; padding: 8px 16px; border-radius: 8px; border: 1px solid var(--ink);
  background: var(--ink); color: var(--bg); cursor: pointer; }
.chart-list { list-style: none; margin: 0; padding: 0; columns: 3 230px; column-gap: 24px; }
.chart-list li { break-inside: avoid; }
.crow { width: 100%; display: grid; grid-template-columns: 3ch minmax(0, 1fr) 4ch; gap: 10px; align-items: baseline;
  font: inherit; text-align: left; padding: 3px 4px; border: 0; border-bottom: 1px solid var(--hair);
  background: none; color: var(--ink); cursor: pointer; font-variant-numeric: tabular-nums; }
.crow:hover { background: var(--panel); }
.cs { font-family: var(--display); font-weight: 700; font-size: 18px; text-align: right; }
.cr { display: flex; flex-wrap: wrap; gap: 6px; font-weight: 600; }
.setup { font-weight: 400; color: var(--ink-3); font-size: 13px; }
.cp { text-align: right; color: var(--ink-2); font-size: 13px; }
.game { display: grid; gap: 8px; }
.need { display: flex; align-items: baseline; gap: 10px; }
.need .word { font-family: var(--display); font-size: 20px; color: var(--ink-2); }
.need b { font-family: var(--display); font-size: 56px; line-height: 1; font-variant-numeric: tabular-nums; }
.visit { display: flex; gap: 6px; }
.visit span { font-family: var(--display); font-weight: 600; font-size: 18px; min-width: 3ch; text-align: center;
  padding: 1px 8px; border-radius: 6px; border: 1px solid var(--hair); background: var(--bg); }
.visit .empty { color: var(--ink-3); border-style: dashed; }
.advice { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.advice b { font-family: var(--display); font-size: 26px; line-height: 1.1; }
.pad { display: grid; gap: 8px; }
.pad .nums { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
.pad .extra { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.pad .k { font: inherit; font-family: var(--display); font-size: 22px; font-weight: 600; height: 46px; border-radius: 8px;
  border: 1px solid var(--hair); background: var(--panel); color: var(--ink); cursor: pointer; font-variant-numeric: tabular-nums;
  touch-action: manipulation; }
.pad .k:active { background: var(--ink); color: var(--bg); }
.pad .k:disabled { opacity: 0.4; cursor: default; }
.pad .k.soft { font-size: 17px; color: var(--ink-2); }
.banner { padding: 12px 14px; border-radius: 10px; background: var(--ink); color: var(--bg); display: grid; gap: 8px; }
.banner b { font-family: var(--display); font-size: 28px; line-height: 1; }
.banner button { justify-self: start; font: inherit; font-weight: 600; padding: 8px 14px; border-radius: 8px; border: 0;
  background: var(--accent); color: var(--accent-ink); cursor: pointer; }
.toggle { display: flex; align-items: center; gap: 8px; font-size: 14px; color: var(--ink-2); }
.toggle input { accent-color: var(--accent); width: 18px; height: 18px; }
.legs { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; font-variant-numeric: tabular-nums; }
.legs li { display: flex; justify-content: space-between; gap: 12px; border-bottom: 1px solid var(--hair); padding: 3px 0; }
.legs li:last-child { border-bottom: 0; }
.range { margin: 0; color: var(--ink-2); font-size: 14px; }
.danger { color: var(--accent); }
.seg-words button { display: inline-flex; align-items: center; gap: 6px; }
.shape-icon { width: 18px; height: 18px; flex: none; }
.head-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
.maths { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: var(--ink-2); cursor: pointer;
  border: 1px solid var(--hair); border-radius: 999px; padding: 4px 12px 4px 6px; background: var(--panel); white-space: nowrap; }
.maths input { appearance: none; width: 30px; height: 18px; border-radius: 9px; background: var(--hair); position: relative;
  margin: 0; cursor: pointer; flex: none; }
.maths input::after { content: ""; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%;
  background: var(--panel); box-shadow: 0 0 0 1px var(--hair); }
.maths input:checked { background: var(--accent); }
.maths input:checked::after { left: 14px; }
@media (prefers-reduced-motion: no-preference) { .maths input::after { transition: left 120ms; } }
.quick { display: none; }
@media (max-width: 899px) {
  .daa.has-quick { padding-bottom: 84px; }
  .quick { position: fixed; left: 0; right: 0; bottom: 0; z-index: 5; display: flex; align-items: center;
    justify-content: space-between; gap: 12px; padding: 10px max(16px, env(safe-area-inset-right, 0px))
    calc(10px + env(safe-area-inset-bottom, 0px)) max(16px, env(safe-area-inset-left, 0px));
    background: var(--ink); color: var(--bg); border: 0; font: inherit; text-align: left; cursor: pointer; width: 100%; }
  .quick[hidden] { display: none; }
  .quick .q-aim { display: grid; gap: 0; }
  .quick .q-aim small { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; opacity: 0.75; }
  .quick .q-aim b { font-family: var(--display); font-size: 24px; line-height: 1.05; }
  .quick .q-side { text-align: right; font-size: 14px; opacity: 0.9; }
}
.foot details { display: grid; gap: 6px; }
.foot summary { cursor: pointer; font-weight: 600; color: var(--ink); font-size: 14px; }
.foot details[open] summary { margin-bottom: 6px; }
.foot details > p + p { margin-top: 6px; }
.chart-key { display: grid; gap: 4px; }
.chart-key p { margin: 0; }
.crow.diff { box-shadow: inset 3px 0 0 var(--accent); }
.pro { font-weight: 400; color: var(--accent); font-size: 13px; }
@media print {
  .quick, .maths { display: none !important; }
  html:root:not(.print-x):not(.print-y) {
    --bg: #ffffff; --panel: #ffffff; --ink: #000000; --ink-2: #333333; --ink-3: #555555;
    --hair: #cccccc; --accent: #c8102e; color-scheme: light;
  }
  .head p, .tabs, .controls, .foot, .noprint, .chart > .hint { display: none !important; }
  .daa { display: block; padding: 0; max-width: none; }
  .chart-list { columns: 3; font-size: 9pt; }
  .crow { padding: 1px 2px; }
  .cs { font-size: 11pt; }
}
@media (prefers-reduced-motion: no-preference) { .chip, .seg button { transition: background 120ms, color 120ms; } }
`;

// ----------------------------------------------------------------- helpers

const pct = (p) => (p < 0.005 && p > 0 ? "<1%" : `${Math.round(p * 100)}%`);
const visits = (v) => v.toFixed(2);

function prettyName(raw) {
  if (raw === "BULL") return "Bullseye";
  if (raw === "25") return "Outer bull";
  if (raw === "off the board") return "Off the board";
  if (raw === "MISS") return "Miss the board on purpose";
  if (/^\d+$/.test(raw)) return `Single ${raw}`;
  if (raw.startsWith("outside ")) return `Just outside ${raw.slice(8)}`;
  return raw;
}

function shortName(raw) {
  const name = raw.startsWith("outside ") ? raw.slice(8) : raw;
  if (name === "BULL") return "Bull";
  if (name === "MISS") return "Miss";
  return name;
}

/**
 * The two solved levels either side of an average, and the weight on the upper.
 * Levels are sorted by average; the weight is linear in the average between
 * them, which is linear in log sigma to within the spacing of the levels.
 */
function bracket(levels, average) {
  const last = levels.length - 1;
  if (average <= levels[0].average) return { k0: 0, k1: 0, w: 0 };
  if (average >= levels[last].average) return { k0: last, k1: last, w: 0 };
  let k = 0;
  while (levels[k + 1].average < average) k++;
  const w = (average - levels[k].average) / (levels[k + 1].average - levels[k].average);
  return { k0: k, k1: k + 1, w };
}

function bandName(avg) {
  for (const [lo, name] of [[95, "World class"], [85, "Tour pro"], [70, "County"],
    [60, "Super league"], [45, "League"], [35, "Club"], [20, "Pub"]]) {
    if (avg >= lo) return name;
  }
  return "Beginner";
}

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function hexToRgb(hex) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function readRamp() {
  return STOPS.map((_, k) => hexToRgb(cssVar(`--heat-${k}`) || "#888888"));
}

/** Position on the key (0..1) of a loss in visits: stops are equally spaced. */
function keyPosition(loss) {
  if (loss <= 0) return 0;
  if (loss >= STOPS[STOPS.length - 1]) return 1;
  for (let k = 1; k < STOPS.length; k++) {
    if (loss <= STOPS[k]) {
      const f = (loss - STOPS[k - 1]) / (STOPS[k] - STOPS[k - 1]);
      return (k - 1 + f) / (STOPS.length - 1);
    }
  }
  return 1;
}

function rampColour(ramp, t) {
  const x = t * (ramp.length - 1);
  const k = Math.min(ramp.length - 2, Math.floor(x));
  const f = x - k;
  return ramp[k].map((c, i) => Math.round(c + (ramp[k + 1][i] - c) * f));
}

function useColourScheme() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const bump = () => setTick((t) => t + 1);
    mq.addEventListener?.("change", bump);
    const obs = new MutationObserver(bump);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      mq.removeEventListener?.("change", bump);
      obs.disconnect();
    };
  }, []);
  return tick;
}

function levelBlend(levels, fam, br, nbr) {
  if (!br || !nbr) return null;
  const A = levels[`${fam}/${br.k0}`];
  const B = levels[`${fam}/${br.k1}`];
  if (!A || !B) return null;
  const w = Math.round(br.w * 1000) / 1000;
  if (w === 0 || A === B) return A;
  if (w === 1) return B;
  return blendLevels(A, B, w, nbr);
}

// ------------------------------------------------- two audiences, one app
// By default the app speaks darts; "Show the maths" brings back the blog
// series' units (visits to two decimals, percentage points) and its notes.

/** Initial "Show the maths": ?maths=1 or ?maths=0 in the link wins (and is remembered), then this browser's choice. */
function readMaths() {
  try {
    const q = new URLSearchParams(window.location.search).get("maths");
    if (q === "1" || q === "0") {
      try { window.localStorage.setItem(MATHS_STORE, q); } catch (e) { /* storage unavailable */ }
      return q === "1";
    }
    return window.localStorage.getItem(MATHS_STORE) === "1";
  } catch (e) {
    return false;
  }
}

/** Throw shapes in a darts player's words; the model's own names and notes come with the maths. */
const SHAPE_WORDS = {
  round: { name: "Even spread", blurb: "Your misses go in any direction, equally." },
  heavy: { name: "Tight, odd wild one", blurb: "Most darts land close together, but now and then one flies well off. Measured on professionals' darts." },
  tall: { name: "Up and down", blurb: "Your misses are mostly high and low: about 1.5 times more than side to side." },
  wide: { name: "Side to side", blurb: "Your misses are mostly left and right: about 1.5 times more than up and down." },
};
const shapeName = (m, maths) => (maths || !SHAPE_WORDS[m.id] ? m.name : SHAPE_WORDS[m.id].name);
const shapeBlurb = (m, maths) => (maths || !SHAPE_WORDS[m.id] ? m.blurb : SHAPE_WORDS[m.id].blurb);

// A fixed handful of throws, drawn once from a round normal, for the little group pictures.
const DOTS = [[0.3, -0.5], [-0.9, 0.2], [1.1, 0.6], [-0.2, 1.0], [0.6, -1.3], [-1.4, -0.7], [0.1, 0.1],
  [1.6, -0.2], [-0.6, -1.5], [0.8, 1.4], [-1.2, 1.1], [0.4, 0.5], [-0.4, -0.2], [1.0, -0.8]];
function ShapeIcon({ id }) {
  const [sx, sy] = id === "tall" ? [1.9, 4.2] : id === "wide" ? [4.2, 1.9] : id === "heavy" ? [1.5, 1.5] : [3, 3];
  const wild = id === "heavy" ? [[7.5, -5.5], [-6.5, 7]] : [];
  return (
    <svg className="shape-icon" viewBox="-10 -10 20 20" aria-hidden="true">
      <circle r="9.4" fill="none" stroke="currentColor" strokeOpacity="0.25" />
      {DOTS.map(([x, y], k) => <circle key={k} cx={x * sx} cy={y * sy} r="1.05" fill="currentColor" />)}
      {wild.map(([x, y], k) => <circle key={`w${k}`} cx={x} cy={y} r="1.05" fill="currentColor" />)}
    </svg>
  );
}

/** What an aim costs in visits: two decimals with the maths, otherwise how often it costs a visit. */
function costText(loss, maths) {
  if (maths) return `+${visits(loss)} visits`;
  if (loss < 0.005) return "as good";
  if (loss < 0.5) return `+1 visit every ${Math.round(1 / loss)} legs`;
  return `+${loss.toFixed(1)} visits`;
}

/** A loss in the chance of winning the leg: percentage points with the maths, otherwise "% to win". */
const winLoss = (p, maths) => (maths ? `${(100 * p).toFixed(1)} pp` : `${(100 * p).toFixed(1)}% to win`);

/** The best aim, and the best aim within each other named target, for a set of aim values. */
function ranked(q, pts) {
  let best = 0;
  for (let i = 1; i < q.length; i++) if (q[i] < q[best]) best = i;
  const byName = new Map();
  for (let i = 0; i < q.length; i++) {
    const nm = pts.name[i];
    if (!byName.has(nm) || q[i] < q[byName.get(nm)]) byName.set(nm, i);
  }
  const alts = [...byName.entries()]
    .filter(([nm]) => nm !== pts.name[best])
    .map(([nm, i]) => ({ name: prettyName(pts.names[nm]), i, loss: q[i] - q[best] }))
    .sort((a, b) => a.loss - b.loss)
    .slice(0, 5);
  return { q, best, alts };
}

function readStore() {
  try {
    const raw = window.localStorage.getItem(STORE);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null; // private window, blocked storage: start fresh
  }
}

// ------------------------------------------------------------------ board

const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const R = { bull: 6.35, outer: 15.9, t0: 99, t1: 107, d0: 162, d1: 170, num: 181 };

function BoardLines() {
  const spokes = [];
  for (let k = 0; k < 20; k++) {
    const a = ((90 - 18 * k - 9) * Math.PI) / 180;
    spokes.push(
      <line key={k} x1={R.outer * Math.cos(a)} y1={-R.outer * Math.sin(a)}
        x2={R.d1 * Math.cos(a)} y2={-R.d1 * Math.sin(a)} />
    );
  }
  return (
    <g fill="none" stroke="var(--line)" strokeWidth="0.7" pointerEvents="none">
      {[R.bull, R.outer, R.t0, R.t1, R.d0, R.d1].map((r) => <circle key={r} r={r} />)}
      {spokes}
    </g>
  );
}

function BoardNumbers() {
  return (
    <g pointerEvents="none" fontFamily="var(--display)" fontWeight="600" fontSize="13"
      textAnchor="middle" dominantBaseline="central">
      {ORDER.map((n, k) => {
        const a = ((90 - 18 * k) * Math.PI) / 180;
        const x = R.num * Math.cos(a);
        const y = -R.num * Math.sin(a);
        return (
          <text key={n} x={x} y={y} fill="var(--ink-2)" stroke="var(--halo)" strokeWidth="3" paintOrder="stroke">{n}</text>
        );
      })}
    </g>
  );
}

// The throw-away action: a dart thrown well clear of the board, a certain miss.
const MISS_TILE = 30;
const missWhy = (u, s) => `Throw this dart well wide of the board. Many darts aimed at the board bust from ${u}, `
  + `and a bust sends you back to ${s}, where this visit started. A certain miss keeps you on ${u}, `
  + "and from the next visit on a bust only costs that visit.";
function MissTile({ x, y, fill }) {
  const h = MISS_TILE / 2;
  return (
    <g transform={`translate(${x} ${-y})`}>
      <rect x={-h} y={-h} width={MISS_TILE} height={MISS_TILE} rx="4"
        fill={fill || "var(--panel)"} stroke="var(--line)" strokeWidth="0.7" />
      <text y={h + 8} textAnchor="middle" dominantBaseline="central" fontFamily="var(--display)"
        fontWeight="600" fontSize="9" fill="var(--ink-2)" pointerEvents="none">MISS</text>
    </g>
  );
}

function Marker({ x, y, kind }) {
  if (kind === "best") {
    return (
      <g transform={`translate(${x} ${-y})`} pointerEvents="none">
        <circle r="7" fill="none" stroke="var(--halo)" strokeWidth="4" />
        <circle r="7" fill="none" stroke="var(--accent)" strokeWidth="2.2" />
        <circle r="1.6" fill="var(--accent)" />
      </g>
    );
  }
  return (
    <g transform={`translate(${x} ${-y})`} pointerEvents="none">
      <circle r="5" fill="none" stroke="var(--halo)" strokeWidth="3.5" />
      <circle r="5" fill="none" stroke="var(--ink)" strokeWidth="1.6" strokeDasharray="2.2 1.6" />
    </g>
  );
}

// ------------------------------------------------------------------- app

export function App() {
  const [man, setMan] = useState(null);
  const [pts, setPts] = useState(null);
  const [error, setError] = useState(null);
  const [modelId, setModelId] = useState(null);
  const [levels, setLevels] = useState({}); // "shape/index" -> parsed level
  const [view, setView] = useState("board");
  const [wantAvg, setWantAvg] = useState(START_LEVEL_AVERAGE); // the average the player chose, kept across shapes
  const [score, setScore] = useState(START_SCORE);
  const [scoreText, setScoreText] = useState(String(START_SCORE));
  const [dart, setDart] = useState(1);
  const [start, setStart] = useState(START_SCORE);
  const [startText, setStartText] = useState(String(START_SCORE));
  const [hover, setHover] = useState(null); // point index under the pointer
  const [pinned, setPinned] = useState(null); // point index tapped
  // learn as you play: every dart entered, the leg in progress, legs finished
  const [log, setLog] = useState([]); // { i: aim, score, dbl, t, learn }
  const [game, setGame] = useState(() => newLeg(null));
  const [legsDone, setLegsDone] = useState([]); // { leg, visits, darts }
  const [learnOn, setLearnOn] = useState(true);
  const [ring, setRing] = useState(1);
  const [undo, setUndo] = useState([]); // earlier { game, logLen, legsLen }
  const [confirmForget, setConfirmForget] = useState(false);
  const [restored, setRestored] = useState(false);
  // against an opponent
  const [oppAvg, setOppAvg] = useState(START_LEVEL_AVERAGE);
  const [oppModelId, setOppModelId] = useState("round");
  const [oppScore, setOppScore] = useState(OPP_START.opp);
  const [oppText, setOppText] = useState(String(OPP_START.opp));
  const [oppVisited, setOppVisited] = useState(false);
  // two audiences: darts words by default, the blog series' units and notes with the maths
  const [maths, setMaths] = useState(readMaths);
  const toggleMaths = (on) => {
    setMaths(on);
    try { window.localStorage.setItem(MATHS_STORE, on ? "1" : "0"); } catch (e) { /* storage unavailable */ }
  };
  const boardRef = useRef(null);
  const [boardSeen, setBoardSeen] = useState(false);
  const pending = useRef(new Set());
  const scheme = useColourScheme();

  // this browser's darts and game survive a reload
  useEffect(() => {
    const st = readStore();
    if (st) {
      if (Array.isArray(st.log)) setLog(st.log);
      if (st.game && typeof st.game.u === "number") setGame({ darts: 0, ...st.game });
      if (Array.isArray(st.legs)) setLegsDone(st.legs);
      if (typeof st.learnOn === "boolean") setLearnOn(st.learnOn);
      if (typeof st.stated === "number") setWantAvg(st.stated);
    }
    setRestored(true);
  }, []);
  useEffect(() => {
    if (!restored) return;
    try {
      window.localStorage.setItem(STORE, JSON.stringify({
        log: log.slice(-2000), game, legs: legsDone.slice(-200), learnOn, stated: wantAvg,
      }));
    } catch (e) { /* storage unavailable: nothing to keep */ }
  }, [restored, log, game, legsDone, learnOn, wantAvg]);
  const svgRef = useRef(null);

  // manifest + aiming grid
  useEffect(() => {
    Promise.all([fetch(DATA + "levels.json"), fetch(DATA + "points.json")])
      .then(async ([a, b]) => {
        if (!a.ok || !b.ok) throw new Error("The board data did not load.");
        const m = await a.json();
        const p = await b.json();
        setMan(m);
        setPts(p);
        const first = m.models.find((x) => x.id === m.default_model) || m.models[0];
        setModelId(first.id);
      })
      .catch((e) => setError(e.message || String(e)));
  }, []);

  const model = man && modelId ? man.models.find((x) => x.id === modelId) : null;
  const mLevels = model ? model.levels : [];
  const keyOf = (k) => `${modelId}/${k}`;

  const loadLevel = useCallback(
    (fam, k) => {
      if (!man || k == null) return;
      const m = man.models.find((x) => x.id === fam);
      const meta = m && m.levels[k];
      const key = `${fam}/${k}`;
      if (!meta || levels[key] || pending.current.has(key)) return;
      pending.current.add(key);
      const file = meta.file;
      fetch(DATA + file)
        .then((r) => {
          if (!r.ok) throw new Error("A board level did not load.");
          // Hosts that cannot serve binary files get the same bytes as base64 text.
          if (file.endsWith(".b64.txt")) {
            return r.text().then((t) => Uint8Array.from(atob(t.trim()), (c) => c.charCodeAt(0)).buffer);
          }
          return r.arrayBuffer();
        })
        .then((buf) => setLevels((L) => ({ ...L, [key]: makeLevel(buf, man) })))
        .catch((e) => setError(e.message || String(e)));
    },
    [man, levels]
  );
  const fetchLevel = useCallback((k) => loadLevel(modelId, k), [loadLevel, modelId]);

  // the average shown: any value between the shape's weakest and strongest solved levels
  const avgLo = mLevels.length ? mLevels[0].average : 0;
  const avgHi = mLevels.length ? mLevels[mLevels.length - 1].average : 0;
  const avg = mLevels.length ? Math.min(avgHi, Math.max(avgLo, wantAvg)) : wantAvg;
  const br = mLevels.length ? bracket(mLevels, avg) : null;

  useEffect(() => {
    if (!br) return;
    fetchLevel(br.k0);
    fetchLevel(br.k1);
  }, [br && br.k0, br && br.k1, fetchLevel]);

  // warm the levels beyond the pair so dragging the slider feels immediate
  useEffect(() => {
    if (!br || !levels[keyOf(br.k0)] || !levels[keyOf(br.k1)]) return;
    const t = setTimeout(() => {
      [br.k0 - 1, br.k1 + 1].forEach((k) => k >= 0 && k < mLevels.length && fetchLevel(k));
    }, 300);
    return () => clearTimeout(t);
  }, [br && br.k0, br && br.k1, levels, fetchLevel, mLevels]);

  const nbr = useMemo(() => (pts ? gridNeighbours(pts) : null), [pts]);
  const A = br ? levels[keyOf(br.k0)] : null;
  const B = br ? levels[keyOf(br.k1)] : null;
  const wKey = br ? Math.round(br.w * 1000) / 1000 : 0;
  const fresh = useMemo(() => {
    if (!A || !B || !nbr) return null;
    if (wKey === 0 || A === B) return A;
    if (wKey === 1) return B;
    return blendLevels(A, B, wKey, nbr);
  }, [A, B, wKey, nbr]);
  // keep showing the last board while a new level loads, rather than flashing a spinner
  const lastL = useRef(null);
  if (fresh) lastL.current = fresh;
  const L = fresh || lastL.current;

  // ---- against an opponent: their level, both players' race tables
  const twoP = view === "opp";
  const oppModel = man ? man.models.find((x) => x.id === oppModelId) || man.models[0] : null;
  const oLevels = oppModel ? oppModel.levels : [];
  const oAvgLo = oLevels.length ? oLevels[0].average : 0;
  const oAvgHi = oLevels.length ? oLevels[oLevels.length - 1].average : 0;
  const oAvg = oLevels.length ? Math.min(oAvgHi, Math.max(oAvgLo, oppAvg)) : oppAvg;
  const oBr = oLevels.length ? bracket(oLevels, oAvg) : null;
  useEffect(() => {
    if (!twoP || !oBr) return;
    loadLevel(oppModel.id, oBr.k0);
    loadLevel(oppModel.id, oBr.k1);
  }, [twoP, oppModel, oBr && oBr.k0, oBr && oBr.k1, loadLevel]);
  const LO = useMemo(() => (twoP ? levelBlend(levels, oppModel && oppModel.id, oBr && { ...oBr, w: Math.round(oBr.w * 1000) / 1000 }, nbr) : null),
    // levels: a newly loaded file; the rounded weight keeps the blend stable while dragging within a step
    [twoP, levels, oppModel, oBr && oBr.k0, oBr && oBr.k1, oBr && Math.round(oBr.w * 1000), nbr]);
  const raceMe = useMemo(() => (twoP && fresh ? raceTables(fresh) : null), [twoP, fresh]);
  const raceOpp = useMemo(() => (twoP && LO ? raceTables(LO) : null), [twoP, LO]);

  const switchModel = (id) => {
    setModelId(id);
    setPinned(null);
  };

  // the checkout chart: built only when it is on screen
  const chart = useMemo(() => {
    if (!L || view !== "chart" || !pts) return null;
    const rows = [];
    for (let u = 170; u >= 2; u--) {
      rows.push({ score: u, ...checkoutRoute(L, u, pts), chance: checkoutChance(L, u) });
    }
    return rows;
  }, [L, view, pts]);

  // ...and a tour pro's first darts, the same throw shape, to mark where yours differ
  const proK = useMemo(() => {
    if (!mLevels.length || avg >= PRO_FROM) return null;
    let k = 0;
    mLevels.forEach((l, j) => { if (Math.abs(l.average - PRO_AVERAGE) < Math.abs(mLevels[k].average - PRO_AVERAGE)) k = j; });
    return k;
  }, [mLevels, avg]);
  useEffect(() => {
    if (view === "chart" && proK != null) fetchLevel(proK);
  }, [view, proK, fetchLevel]);
  const proFirst = useMemo(() => {
    const LP = proK != null ? levels[keyOf(proK)] : null;
    if (!LP || view !== "chart" || !pts) return null;
    const first = {};
    for (let u = 170; u >= 2; u--) first[u] = shortName(checkoutRoute(LP, u, pts).route[0].raw);
    return first;
  }, [proK, levels, modelId, view, pts]);

  // grid lookup for the heat image and the pointer
  const grid = useMemo(() => {
    if (!pts) return null;
    const st = pts.stride_mm;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const onGrid = (i) => i !== pts.miss; // the throw-away action is drawn as its own tile
    for (let i = 0; i < pts.x.length; i++) {
      if (!onGrid(i)) continue;
      minX = Math.min(minX, pts.x[i]); maxX = Math.max(maxX, pts.x[i]);
      minY = Math.min(minY, pts.y[i]); maxY = Math.max(maxY, pts.y[i]);
    }
    const W = Math.round((maxX - minX) / st) + 1;
    const H = Math.round((maxY - minY) / st) + 1;
    const cell = new Int32Array(W * H).fill(-1);
    const ix = new Int32Array(pts.x.length);
    const iy = new Int32Array(pts.x.length);
    for (let i = 0; i < pts.x.length; i++) {
      if (!onGrid(i)) { ix[i] = iy[i] = -1; continue; }
      ix[i] = Math.round((pts.x[i] - minX) / st);
      iy[i] = Math.round((maxY - pts.y[i]) / st);
      cell[iy[i] * W + ix[i]] = i;
    }
    return { st, minX, maxY, W, H, cell, ix, iy, miss: pts.miss ?? -1 };
  }, [pts]);

  const legal = man ? isLegalState(man, score, dart, dart === 1 ? score : start) : false;
  const s = dart === 1 ? score : start;

  const result = useMemo(() => {
    if (!L || !legal) return null;
    return ranked(aimValues(L, score, dart, s), pts);
  }, [L, legal, score, dart, s, pts]);

  // Against an opponent: the race's chance at the start of this visit decides
  // whether to plan the visit against the opponent (the pilot's switching rule).
  const opp = useMemo(() => {
    if (!twoP || !raceMe || !raceOpp || !legal || !result || !fresh) return null;
    const startWin = raceWin(raceMe, raceOpp, s, oppScore);
    const vsOpp = playTheOpponent(s, startWin);
    const win = planVisit(fresh, endValues(raceMe, raceOpp, oppScore), score, dart, s);
    const neg = Float64Array.from(win, (x) => -x);
    const shown = vsOpp ? ranked(neg, pts) : result;
    return { startWin, vsOpp, win, shown, chance: win[shown.best] };
  }, [twoP, raceMe, raceOpp, legal, result, fresh, s, oppScore, score, dart, pts]);

  // ---- learn as you play: the belief, rule B's aim, and the levels it needs
  const learning = view === "learn";
  const comps = useMemo(() => (man ? components(man) : null), [man]);
  const levelOf = useCallback((fam, k) => levels[`${fam}/${k}`] || null, [levels]);
  const sigma0 = man ? statedSigma(man, wantAvg) : null;
  const weights = useMemo(() => {
    if (!learning || !comps) return null;
    const ready = comps.some((c) => levelOf(c.family, c.k0) && levelOf(c.family, c.k1));
    return ready ? posterior(comps, levelOf, sigma0, log) : null;
  }, [learning, comps, levelOf, sigma0, log]);
  const belief = useMemo(() => (weights ? beliefSummary(comps, weights) : null), [comps, weights]);
  const beliefSigma = man ? statedSigma(man, belief ? belief.average : wantAvg) : null;

  // fetch the round and heavy-tailed levels near the belief, nearest first
  useEffect(() => {
    if (!learning || !man || !beliefSigma) return;
    const want = [];
    for (const fam of FAMILIES) {
      man.models.find((x) => x.id === fam).levels.forEach((l, k) => {
        want.push({ fam, k, dist: Math.abs(Math.log(l.sigma / beliefSigma)) });
      });
    }
    want.sort((a, b) => a.dist - b.dist);
    const near = want.filter((x, n) => n < 4 || x.dist < Math.log(LOAD_RATIO));
    near.forEach((x) => loadLevel(x.fam, x.k));
  }, [learning, man, beliefSigma, loadLevel]);

  const learnResult = useMemo(() => {
    if (!weights || !pts || game.u === 0) return null;
    const { q } = beliefAimValues(comps, weights, levelOf, game.u, game.d, game.d === 1 ? game.u : game.s);
    return ranked(q, pts);
  }, [weights, comps, levelOf, game, pts]);
  const learnOut = learnResult && game.u > 0
    ? beliefOutcome(comps, weights, levelOf, pinned ?? learnResult.best, game.u) : null;
  const learned = log.reduce((n, e) => n + (e.learn === false ? 0 : 1), 0);

  const enterDart = (n, mult) => {
    if (!learnResult || game.u === 0) return;
    const { score: sc, dbl } = dartValue(n, mult);
    const aim = pinned ?? learnResult.best;
    setUndo((h) => [...h.slice(-99), { game, logLen: log.length, legsLen: legsDone.length }]);
    setLog((l) => [...l, { i: aim, score: sc, dbl, t: Date.now(), learn: learnOn }]);
    const g = applyDart(game, sc, dbl, dartLabel(n, mult));
    if (g.last === "checkout") setLegsDone((ls) => [...ls, { leg: g.leg, visits: g.visits, darts: g.darts }]);
    setGame(g);
    setPinned(null);
    setRing(1);
  };
  const undoDart = () => {
    if (!undo.length) return;
    const last = undo[undo.length - 1];
    setGame(last.game);
    setLog((l) => l.slice(0, last.logLen));
    setLegsDone((ls) => ls.slice(0, last.legsLen));
    setUndo(undo.slice(0, -1));
    setPinned(null);
  };
  const nextLeg = () => {
    setUndo((h) => [...h.slice(-99), { game, logLen: log.length, legsLen: legsDone.length }]);
    setGame(newLeg(game));
    setPinned(null);
  };
  const forget = () => {
    setLog([]);
    setUndo([]);
    setConfirmForget(false);
  };

  // what the board shows: the solved level's prices, rule B's under the belief, or chances against an opponent
  const cur = learning ? learnResult : twoP ? (opp ? opp.shown : null) : result;
  const winKey = twoP && opp && opp.vsOpp; // the board is in win probability, not visits

  // heat image
  const heatUrl = useMemo(() => {
    if (!cur || !grid) return null;
    const ramp = readRamp();
    const { W, H, ix, iy } = grid;
    const cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext("2d");
    const img = ctx.createImageData(W, H);
    const qb = cur.q[cur.best];
    for (let i = 0; i < cur.q.length; i++) {
      if (ix[i] < 0) continue;
      const [r, g, b] = rampColour(ramp, keyPosition((cur.q[i] - qb) * (winKey ? WIN_TO_KEY : 1)));
      const o = (iy[i] * W + ix[i]) * 4;
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return cv.toDataURL();
    // scheme: recolour when the theme changes
  }, [cur, grid, scheme, winKey]);
  const missFill = useMemo(() => {
    if (!cur || !grid || grid.miss < 0) return null;
    const v = (cur.q[grid.miss] - cur.q[cur.best]) * (winKey ? WIN_TO_KEY : 1);
    return `rgb(${rampColour(readRamp(), keyPosition(v)).join(",")})`;
  }, [cur, grid, scheme, winKey]);

  // the best spot is the darkest on a light page and the brightest on a dark one
  const better = useMemo(() => {
    if (typeof document === "undefined") return "darker";
    const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const ramp = readRamp();
    return lum(ramp[0]) <= lum(ramp[ramp.length - 1]) ? "darker" : "brighter";
    // man: the first render comes before the page's colours exist, as for the key below
  }, [scheme, man]);
  const Better = better[0].toUpperCase() + better.slice(1);

  const keyGradient = useMemo(() => {
    if (typeof document === "undefined") return "";
    const ramp = readRamp();
    return `linear-gradient(to right, ${ramp.map((c, k) => `rgb(${c.join(",")}) ${(100 * k) / (ramp.length - 1)}%`).join(", ")})`;
  }, [scheme, man]);

  // pointer -> nearest aiming point
  const pointAt = (evt) => {
    if (!grid || !svgRef.current) return null;
    const svg = svgRef.current;
    const pt = svg.createSVGPoint();
    pt.x = evt.clientX;
    pt.y = evt.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    if (grid.miss >= 0 && Math.abs(p.x - pts.x[grid.miss]) <= MISS_TILE / 2
        && Math.abs(p.y + pts.y[grid.miss]) <= MISS_TILE / 2) return grid.miss;
    const gx = Math.round((p.x - grid.minX) / grid.st);
    const gy = Math.round((p.y - -grid.maxY) / grid.st);
    if (gx < 0 || gy < 0 || gx >= grid.W || gy >= grid.H) return null;
    const i = grid.cell[gy * grid.W + gx];
    return i >= 0 ? i : null;
  };

  // controls
  const setScoreBoth = (v) => {
    const n = Math.max(2, Math.min(501, Math.round(v)));
    setScore(n);
    setScoreText(String(n));
    setPinned(null);
    // keep the visit start sensible
    if (dart === 1 || start < n) {
      setStart(n);
      setStartText(String(n));
    }
  };
  const setDartBoth = (d) => {
    setDart(d);
    setPinned(null);
    if (d === 1) {
      setStart(score);
      setStartText(String(score));
    }
  };

  // the first visit to the tab opens on a situation where the opponent changes the advice
  const openOpp = () => {
    if (!oppVisited) {
      setScore(OPP_START.score); setScoreText(String(OPP_START.score));
      setDart(OPP_START.dart);
      setStart(OPP_START.start); setStartText(String(OPP_START.start));
      setPinned(null);
      setOppVisited(true);
    }
    setView("opp");
  };
  const setOppBoth = (v) => {
    const n = Math.max(2, Math.min(501, Math.round(v)));
    setOppScore(n);
    setOppText(String(n));
    setPinned(null);
  };

  const showStart = man && startMatters(man, score, dart);
  // when the visit start does not matter, any legal start gives the same advice
  useEffect(() => {
    if (!man || dart === 1 || showStart) return;
    if (!isLegalState(man, score, dart, start)) {
      setStart(score);
      setStartText(String(score));
    }
  }, [man, score, dart, showStart, start]);

  // on a phone the answer sits under the controls: a bar at the foot of the screen carries it until the board is in view
  useEffect(() => {
    const el = boardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") { setBoardSeen(false); return; }
    const io = new IntersectionObserver(([e]) => setBoardSeen(e.isIntersecting), { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, [view]);

  const focus = pinned ?? hover;
  const lvl = mLevels.length ? { average: avg, band: bandName(avg) } : null;
  const canPrint = typeof window !== "undefined" && window.self === window.top;

  if (error) {
    return (
      <main className="daa"><style>{CSS}</style>
        <header className="head"><h1>Darts Aim Advisor</h1><p>{error} Reload the page to try again.</p></header>
      </main>
    );
  }

  const bestOut = result && L ? dartOutcome(L, result.best, score) : null;
  const focusOut = result && L && focus != null ? dartOutcome(L, focus, score) : null;
  const here = result && L ? visitsToFinish(L, score, dart, s) : null;
  const visitsShown = (v) => (maths ? visits(v) : v.toFixed(1));

  // the phone's answer bar: the best aim, and what it gives you
  const quick = view === "board" && result && bestOut
    ? { aim: prettyName(pts.names[pts.name[result.best]]),
        side: bestOut.checkout > 0 ? `${pct(bestOut.checkout)} to check out now` : `${visitsShown(here)} visits to finish` }
    : twoP && opp
      ? { aim: prettyName(pts.names[pts.name[opp.shown.best]]), side: `${pct(opp.chance)} to win the leg` }
      : null;

  return (
    <main className={quick ? "daa has-quick" : "daa"}>
      <style>{CSS}</style>
      <header className="head">
        <div className="head-row">
          <h1>Darts Aim Advisor</h1>
          <label className="maths">
            <input type="checkbox" role="switch" checked={maths} onChange={(e) => toggleMaths(e.target.checked)} />
            Show the maths
          </label>
        </div>
        {maths ? (
          <p>
            Where should you aim from here? Set your three-dart average and the score you require. The board shows
            what each spot costs you in visits to finish, solved exactly for a player of your standard.
          </p>
        ) : (
          <p>
            Where should you aim from here? Set your three-dart average and the score you need, and the board shows
            the best place to aim for a player of your standard: the {better} the spot, the better. Tap anywhere on the
            board to see what aiming there costs you.
          </p>
        )}
        <div className="tabs" role="tablist" aria-label="View">
          <button type="button" role="tab" aria-selected={view === "board"} onClick={() => setView("board")}>Where to aim</button>
          <button type="button" role="tab" aria-selected={view === "chart"} onClick={() => setView("chart")}>Checkout chart</button>
          <button type="button" role="tab" aria-selected={view === "learn"} onClick={() => setView("learn")}>Learn as you play</button>
          <button type="button" role="tab" aria-selected={twoP} onClick={openOpp}>Against an opponent</button>
        </div>
      </header>

      <section className="controls" aria-label="Your situation">
        <div>
          <p className="label" id="avg-label">{learning ? "The average you'd give yourself" : "Your three-dart average"}</p>
          {lvl ? (
            <>
              <div className="avg"><b>{Math.round(lvl.average)}</b><span>{lvl.band}</span></div>
              <input id="avg" type="range" min={Math.ceil(avgLo)} max={Math.floor(avgHi)} step="1"
                value={Math.round(avg)}
                aria-labelledby="avg-label" aria-valuetext={`${Math.round(lvl.average)} average, ${lvl.band}`}
                onChange={(e) => {
                  setWantAvg(Number(e.target.value));
                  setPinned(null);
                }} />
              <div className="ticks">
                <span>{Math.ceil(avgLo)}</span>
                <span>{Math.floor(avgHi)}</span>
              </div>
              {learning && <p className="hint">Learning starts here and moves with your darts.</p>}
            </>
          ) : <p className="hint">Loading…</p>}
        </div>

        {model && !learning && (
          <div>
            <p className="label" id="shape-label">{maths ? (twoP ? "Your throw shape" : "Throw shape") : "How your darts miss"}</p>
            <div className="seg seg-words" role="group" aria-labelledby="shape-label">
              {man.models.map((x) => (
                <button key={x.id} type="button" aria-pressed={x.id === modelId}
                  onClick={() => switchModel(x.id)}><ShapeIcon id={x.id} />{shapeName(x, maths)}</button>
              ))}
            </div>
            <p className="hint">{shapeBlurb(model, maths)}</p>
          </div>
        )}

        {twoP && oppModel && (
          <div className="card">
            <p className="label" id="opp-avg-label" style={{ margin: 0 }}>Your opponent</p>
            <div className="avg"><b>{Math.round(oAvg)}</b><span>{bandName(oAvg)} average</span></div>
            <input id="opp-avg" type="range" min={Math.ceil(oAvgLo)} max={Math.floor(oAvgHi)} step="1"
              value={Math.round(oAvg)} aria-labelledby="opp-avg-label"
              aria-valuetext={`opponent's average ${Math.round(oAvg)}, ${bandName(oAvg)}`}
              onChange={(e) => { setOppAvg(Number(e.target.value)); setPinned(null); }} />
            <div className="seg seg-words" role="group" aria-label="Opponent's throw shape">
              {man.models.map((x) => (
                <button key={x.id} type="button" aria-pressed={x.id === oppModel.id}
                  onClick={() => { setOppModelId(x.id); setPinned(null); }}><ShapeIcon id={x.id} />{shapeName(x, maths)}</button>
              ))}
            </div>
            <div className="require">
              <span className="word" id="opp-label">They require</span>
              <button type="button" className="step" aria-label="One less" onClick={() => setOppBoth(oppScore - 1)}>−</button>
              <input id="opp-score" className="score" inputMode="numeric" aria-labelledby="opp-label"
                value={oppText}
                onChange={(e) => {
                  setOppText(e.target.value);
                  const n = parseInt(e.target.value, 10);
                  if (n >= 2 && n <= 501) setOppBoth(n);
                }}
                onBlur={() => setOppText(String(oppScore))} />
              <button type="button" className="step" aria-label="One more" onClick={() => setOppBoth(oppScore + 1)}>+</button>
            </div>
            <p className="hint">It's your throw. They throw next.</p>
          </div>
        )}

        {(view === "board" || twoP) && <>
        <div>
          <p className="label" id="score-label">{twoP ? "Your score" : "Score left"}</p>
          <div className="require">
            <span className="word">You require</span>
            <button type="button" className="step" aria-label="One less" onClick={() => setScoreBoth(score - 1)}>−</button>
            <input id="score" className="score" inputMode="numeric" aria-labelledby="score-label"
              value={scoreText}
              onChange={(e) => {
                setScoreText(e.target.value);
                const n = parseInt(e.target.value, 10);
                if (n >= 2 && n <= 501) setScoreBoth(n);
              }}
              onBlur={() => setScoreText(String(score))} />
            <button type="button" className="step" aria-label="One more" onClick={() => setScoreBoth(score + 1)}>+</button>
          </div>
          <div className="chips" role="group" aria-label="Common scores">
            {PRESETS.map((p) => (
              <button key={p} type="button" className="chip" aria-pressed={score === p}
                onClick={() => setScoreBoth(p)}>{p === 2 ? "2 · the madhouse" : p}</button>
            ))}
          </div>
        </div>

        <div>
          <p className="label" id="dart-label">Dart in hand</p>
          <div className="seg" role="group" aria-labelledby="dart-label">
            {[1, 2, 3].map((d) => (
              <button key={d} type="button" aria-pressed={dart === d} onClick={() => setDartBoth(d)}>{d}</button>
            ))}
          </div>
          {dart > 1 && (
            showStart ? (
              <div style={{ marginTop: 12 }}>
                <label className="label" htmlFor="start" style={{ display: "block" }}>This visit started on</label>
                <div className="row">
                  <input id="start" className="start" inputMode="numeric" value={startText}
                    onChange={(e) => {
                      setStartText(e.target.value);
                      const n = parseInt(e.target.value, 10);
                      if (n >= 2 && n <= 501) { setStart(n); setPinned(null); }
                    }}
                    onBlur={() => setStartText(String(start))} />
                  <span className="hint" style={{ margin: 0 }}>A bust sends you back here.</span>
                </div>
                {!legal && (
                  <p className="warn">
                    {dart === 2 ? "One dart" : "Two darts"} can't take you from {start} to {score}. Change either score.
                  </p>
                )}
              </div>
            ) : (
              <p className="hint">From {score}, {dart === 2 ? "this dart" : "your last dart"} can't bust, so where the visit started doesn't change the advice.</p>
            )
          )}
        </div>
        </>}

        {learning && <>
        <div className="card game" aria-live="polite">
          {game.u === 0 ? (
            <div className="banner">
              <b>Game shot!</b>
              <span>Leg {game.leg} in {game.visits} visit{game.visits === 1 ? "" : "s"} ({game.darts} darts).</span>
              <button type="button" onClick={nextLeg}>Next leg</button>
            </div>
          ) : <>
            <p className="label" style={{ margin: 0 }}>Leg {game.leg} · visit {game.visits} · dart {game.d}</p>
            <div className="need"><span className="word">You require</span><b>{game.u}</b></div>
            <div className="visit" aria-label="This visit">
              {[0, 1, 2].map((k) => (game.thisVisit[k]
                ? <span key={k}>{game.thisVisit[k]}</span>
                : <span key={k} className="empty">·</span>))}
            </div>
            {game.d === 1 && game.last === "bust" && <p className="warn">Bust ({(game.lastVisit || []).join(", ")}): back to {game.u}.</p>}
            {learnResult ? (
              <div className="advice">
                <span className="hint" style={{ margin: 0 }}>{pinned != null ? "You're aiming at" : "Aim at"}</span>
                <b>{prettyName(pts.names[pts.name[pinned ?? learnResult.best]])}</b>
                {pinned != null && <span className="hint" style={{ margin: 0 }}>({costText(learnResult.q[pinned] - learnResult.q[learnResult.best], maths)})</span>}
              </div>
            ) : <p className="hint">Loading your levels…</p>}
          </>}
        </div>

        <div className="pad" role="group" aria-label="Enter a dart">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div className="seg seg-words" role="group" aria-label="Ring">
              {[[1, "Single"], [2, "Double"], [3, "Treble"]].map(([m, nm]) => (
                <button key={m} type="button" aria-pressed={ring === m} onClick={() => setRing(m)}>{nm}</button>
              ))}
            </div>
            <button type="button" className="linkish" onClick={undoDart} disabled={!undo.length}>Undo</button>
          </div>
          <div className="nums">
            {Array.from({ length: 20 }, (_, k) => k + 1).map((n) => (
              <button key={n} type="button" className="k" disabled={!learnResult}
                aria-label={dartLabel(n, ring)} onClick={() => enterDart(n, ring)}>{n}</button>
            ))}
          </div>
          <div className="extra">
            <button type="button" className="k soft" disabled={!learnResult} onClick={() => enterDart(25, 1)}>25</button>
            <button type="button" className="k soft" disabled={!learnResult} onClick={() => enterDart(50, 1)}>Bull</button>
            <button type="button" className="k soft" disabled={!learnResult} onClick={() => enterDart(0, 1)}>Miss</button>
            <button type="button" className="k soft" disabled={game.u === 0} onClick={nextLeg}>New leg</button>
          </div>
          <p className="hint">
            Enter each dart as it lands: pick the ring, then the number. Aimed somewhere other than the advice? Tap
            that spot on the board first, so it learns from where you really aimed.
          </p>
        </div>
        </>}
      </section>

      {view === "chart" && (
        <section className="chart" aria-label="Checkout chart">
          <div className="chart-head">
            <div>
              <h2>Checkout chart</h2>
              {lvl && <p className="chart-sub">For a {Math.round(lvl.average)} average ({lvl.band}), {model.name.toLowerCase()} throw</p>}
            </div>
            {canPrint && <button type="button" className="printbtn noprint" onClick={() => window.print()}>Print</button>}
          </div>
          {maths ? (
            <p className="hint">
              <b>Route</b>: where to aim with each dart if it lands where you aim. <b>Finish</b>: your chance of checking
              out this visit, following the advice even after a miss. * means aim just outside the double, so a miss
              drops off the board instead of busting. Tap a score to see it on the board.
            </p>
          ) : (
            <div className="hint chart-key">
              <p>
                Read each row one dart at a time, as if each dart lands where you aim. T is a treble, D a double.
                <b> Set up</b> means you can't finish this visit, so the route leaves you a good score for the next one.
                * means aim just outside the double: a miss falls off the board instead of busting you.
              </p>
              <p>The percentage is your chance of checking out this visit. Tap a score to see it on the board.</p>
            </div>
          )}
          {proFirst && (
            <p className="hint noprint">
              <b className="pro">Red</b> marks a score where a tour pro (a {PRO_AVERAGE} average) would throw the first
              dart somewhere else. Most printed charts are written for players like that.
            </p>
          )}
          {!chart ? <p className="hint">Loading…</p> : (
            <ol className="chart-list">
              {chart.map((r) => {
                const pro = proFirst && proFirst[r.score];
                const differs = pro && r.route.length && pro !== shortName(r.route[0].raw);
                return (
                <li key={r.score}>
                  <button type="button" className={differs ? "crow diff" : "crow"}
                    onClick={() => { setScoreBoth(r.score); setDartBoth(1); setView("board"); }}>
                    <span className="cs">{r.score}</span>
                    <span className="cr">
                      {r.route.map((t, k) => <span key={k} className="tok">{shortName(t.raw)}{t.outside ? "*" : ""}</span>)}
                      {!r.finishes && <span className="setup">set up</span>}
                      {differs && <span className="pro">pro: {pro}</span>}
                    </span>
                    <span className="cp">{r.chance > 0 ? pct(r.chance) : "–"}</span>
                  </button>
                </li>
                );
              })}
            </ol>
          )}
        </section>
      )}

      {(view === "board" || learning || twoP) && <>
      <section className="board" aria-label="Dartboard heat map" ref={boardRef}>
        <div className="svgwrap">
          <svg ref={svgRef} viewBox="-200 -200 400 400" role="img"
            aria-label={cur ? `Best aim: ${prettyName(pts.names[pts.name[cur.best]])}` : "Dartboard"}
            onPointerMove={(e) => { if (e.pointerType === "mouse") setHover(pointAt(e)); }}
            onPointerLeave={() => setHover(null)}
            onPointerDown={(e) => { const i = pointAt(e); setPinned((p) => (i == null || p === i ? null : i)); }}>
            <circle r="187" fill="var(--panel)" stroke="var(--hair)" />
            {heatUrl && grid && (
              <image href={heatUrl} x={grid.minX - grid.st / 2} y={-grid.maxY - grid.st / 2}
                width={grid.W * grid.st} height={grid.H * grid.st} preserveAspectRatio="none"
                style={{ imageRendering: "auto" }} clipPath="url(#daa-clip)" />
            )}
            <defs><clipPath id="daa-clip"><circle r="186" /></clipPath></defs>
            <BoardLines />
            <BoardNumbers />
            {grid && grid.miss >= 0 && <MissTile x={pts.x[grid.miss]} y={pts.y[grid.miss]} fill={missFill} />}
            {cur && <Marker x={pts.x[cur.best]} y={pts.y[cur.best]} kind="best" />}
            {cur && focus != null && focus !== cur.best && <Marker x={pts.x[focus]} y={pts.y[focus]} kind="mine" />}
          </svg>
          {(learning ? !learnResult && game.u > 0 : twoP ? legal && !opp : !L) && <div className="loading">Loading the board…</div>}
        </div>
        <div className="key" aria-hidden="true">
          <div className="bar" style={{ background: keyGradient }} />
          <div className="ticks">{STOPS.map((v, k) => {
            if (!maths) return <span key={k}>{["Best", "", "Close", "", "Worse", "", "Poor"][k]}</span>;
            const t = winKey ? Math.round(v * WIN_TO_KEY * 10) / 10 : v;
            return <span key={k}>{k === 0 ? "Best" : k === STOPS.length - 1 ? `${t}+` : t}</span>;
          })}</div>
          <div className="cap">
            {maths
              ? (learning
                ? "Visits worse than the best aim, for the player your darts so far suggest. Tap where you aimed if it wasn't the advice."
                : winKey
                  ? "Chance of winning the leg lost against the best aim, in percentage points. Hover or tap the board to price any spot."
                  : "Visits worse than the best aim. Hover or tap the board to price any spot.")
              : (learning
                ? `${Better} is better, for the player your darts so far suggest. Aimed somewhere else? Tap that spot before entering the dart.`
                : winKey
                  ? `${Better} is better: other spots lower your chance of winning the leg. Tap any spot to see by how much.`
                  : `${Better} is better: the ring marks the best aim. Tap any spot to see what aiming there costs.`)}
          </div>
        </div>
      </section>

      {twoP && <section className="readout" aria-live="polite">
        {opp && bestOut && (
          <div className="card">
            <p className="label" style={{ margin: 0 }}>Best aim</p>
            <h2>{prettyName(pts.names[pts.name[opp.shown.best]])}</h2>
            <dl className="stats">
              <div className="stat"><dt>Your chance</dt><dd>{pct(opp.chance)}</dd></div>
              <div className="stat"><dt>Check out now</dt><dd>{pct(dartOutcome(L, opp.shown.best, score).checkout)}</dd></div>
              <div className="stat"><dt>Bust</dt><dd>{pct(dartOutcome(L, opp.shown.best, score).bust)}</dd></div>
            </dl>
            <p className="range">
              {opp.vsOpp
                ? (s <= RACE_BELOW
                  ? `Playing the opponent: you started this visit on ${s}, so their score changes what's worth trying.`
                  : `Playing the opponent: you're behind (${pct(opp.startWin)} at the start of this visit), so it's worth taking risks to catch up.`)
                : `Playing the board: with more than ${RACE_BELOW} left and not behind, scoring heavily is what matters, so the board shows visits.`}
            </p>
            {opp.vsOpp && pts.name[result.best] !== pts.name[opp.shown.best] && (
              <p className="range">
                Ignoring them, you'd aim at {prettyName(pts.names[pts.name[result.best]])}: that costs you{" "}
                {maths
                  ? `${(100 * (opp.win[opp.shown.best] - opp.win[result.best])).toFixed(1)} percentage points of your chance.`
                  : `${(100 * (opp.win[opp.shown.best] - opp.win[result.best])).toFixed(1)}% of your chance of winning the leg.`}
              </p>
            )}
          </div>
        )}
        {opp && focus != null && focus !== opp.shown.best && (
          <div className="card mine">
            <p className="label" style={{ margin: 0 }}>{pinned != null ? "Your aim" : "Pointing at"}</p>
            <h2>{prettyName(pts.names[pts.name[focus]])}</h2>
            <dl className="stats">
              <div className="stat"><dt>Your chance</dt><dd>{pct(opp.win[focus])}</dd></div>
              <div className="stat"><dt>Costs you</dt><dd>{opp.vsOpp ? winLoss(opp.win[opp.shown.best] - opp.win[focus], maths) : costText(opp.shown.q[focus] - opp.shown.q[opp.shown.best], maths)}</dd></div>
              <div className="stat"><dt>Check out now</dt><dd>{pct(dartOutcome(L, focus, score).checkout)}</dd></div>
            </dl>
            {pinned != null && <button type="button" className="linkish" onClick={() => setPinned(null)}>Clear</button>}
          </div>
        )}
        {opp && (
          <div>
            <p className="label">Next best targets</p>
            <ul className="alts">
              {opp.shown.alts.map((a) => (
                <li key={a.name}><span>{a.name}</span><span>{opp.vsOpp ? `−${winLoss(a.loss, maths)}` : costText(a.loss, maths)}</span></li>
              ))}
            </ul>
          </div>
        )}
        {!legal && <p className="hint">Set a situation that can happen to see the advice.</p>}
      </section>}

      {!learning && !twoP && <section className="readout" aria-live="polite">
        {result && bestOut && (
          <div className="card">
            <p className="label" style={{ margin: 0 }}>Best aim</p>
            <h2>{prettyName(pts.names[pts.name[result.best]])}</h2>
            <dl className="stats">
              <div className="stat"><dt>{maths ? "Visits left" : "Visits to finish"}</dt><dd>{visitsShown(here)}</dd></div>
              <div className="stat"><dt>Check out now</dt><dd>{pct(bestOut.checkout)}</dd></div>
              <div className="stat"><dt>Bust</dt><dd>{pct(bestOut.bust)}</dd></div>
            </dl>
            {result.best === pts.miss && <p className="hint" style={{ margin: 0 }}>{missWhy(score, s)}</p>}
          </div>
        )}
        {result && focus != null && focus !== result.best && focusOut && (
          <div className="card mine">
            <p className="label" style={{ margin: 0 }}>{pinned != null ? "Your aim" : "Pointing at"}</p>
            <h2>{prettyName(pts.names[pts.name[focus]])}</h2>
            <dl className="stats">
              <div className="stat"><dt>Costs you</dt><dd>{maths ? `+${visits(result.q[focus] - result.q[result.best])}` : costText(result.q[focus] - result.q[result.best], false)}</dd></div>
              <div className="stat"><dt>Check out now</dt><dd>{pct(focusOut.checkout)}</dd></div>
              <div className="stat"><dt>Bust</dt><dd>{pct(focusOut.bust)}</dd></div>
            </dl>
            {pinned != null && <button type="button" className="linkish" onClick={() => setPinned(null)}>Clear</button>}
          </div>
        )}
        {result && (
          <div>
            <p className="label">Next best targets</p>
            <ul className="alts">
              {result.alts.map((a) => (
                <li key={a.name}><span>{a.name}</span><span>{costText(a.loss, maths)}</span></li>
              ))}
            </ul>
          </div>
        )}
      </section>}

      {learning && <section className="readout" aria-live="polite">
        {learnResult && learnOut && (
          <div className="card">
            <p className="label" style={{ margin: 0 }}>Best aim</p>
            <h2>{prettyName(pts.names[pts.name[learnResult.best]])}</h2>
            <dl className="stats">
              <div className="stat"><dt>{maths ? "Visits left" : "Visits to finish"}</dt><dd>{visitsShown(learnResult.q[learnResult.best])}</dd></div>
              <div className="stat"><dt>Check out now</dt><dd>{pct(learnOut.checkout)}</dd></div>
              <div className="stat"><dt>Bust</dt><dd>{pct(learnOut.bust)}</dd></div>
            </dl>
            {learnResult.best === pts.miss && <p className="hint" style={{ margin: 0 }}>{missWhy(game.u, game.d === 1 ? game.u : game.s)}</p>}
          </div>
        )}
        <div className="card">
          <p className="label" style={{ margin: 0 }}>What it has learned</p>
          {belief ? <>
            {/* before any darts, the average the player gave (the prior's median can differ at the ends of the range) */}
            <div className="avg">
              <b>{Math.round(learned ? belief.average : wantAvg)}</b>
              <span>{bandName(learned ? belief.average : wantAvg)} average</span>
            </div>
            <p className="range">
              {learned === 0
                ? "Nothing yet: this is the average you gave. Enter darts and it will move."
                : `Probably between ${Math.round(belief.lo)} and ${Math.round(belief.hi)}, from ${learned} dart${learned === 1 ? "" : "s"}.`}
            </p>
            <p className="range">
              {belief.heavy >= 0.65
                ? `Throw: mostly tight, with the odd wild dart (heavy-tailed, ${pct(belief.heavy)} likely).`
                : belief.heavy <= 0.35
                  ? `Throw: an even spread (round, ${pct(1 - belief.heavy)} likely).`
                  : "Throw: not sure yet whether it's an even spread or mostly tight with the odd wild dart."}
            </p>
          </> : <p className="hint">Loading…</p>}
          <label className="toggle">
            <input type="checkbox" checked={learnOn} onChange={(e) => setLearnOn(e.target.checked)} />
            Learn from my darts
          </label>
          {!confirmForget
            ? <button type="button" className="linkish" disabled={!log.length} onClick={() => setConfirmForget(true)}>Forget what it has learned</button>
            : <div className="row">
                <button type="button" className="linkish danger" onClick={forget}>Forget {log.length} darts</button>
                <button type="button" className="linkish" onClick={() => setConfirmForget(false)}>Keep them</button>
              </div>}
          <p className="hint">
            Kept in this browser only. Darts from earlier sessions count for less, so it follows your current form.
          </p>
        </div>
        {legsDone.length > 0 && (
          <div>
            <p className="label">Legs</p>
            <ul className="legs">
              {legsDone.slice(-8).reverse().map((l, k) => (
                <li key={`${l.leg}-${k}`}><span>Leg {l.leg}</span><span>{l.visits} visits · {l.darts} darts</span></li>
              ))}
            </ul>
          </div>
        )}
      </section>}
      </>}

      <footer className="foot">
        <details key={maths ? "maths" : "plain"} open={maths}>
          <summary>How it works</summary>
          <p>
            The app works out where to aim by solving the whole leg exactly, for a player of your standard: every
            score, every dart in the visit, and where the visit started, since a bust sends you back there. Your
            average sets how widely your darts spread, and the advice is whatever finishes the leg in the fewest
            visits on average. Against an opponent, near the finish or when you're behind, it plays to win the leg instead.
          </p>
          <p>
            Solved exactly as a Markov decision process over every score, dart and visit start, minimising the
            number of visits to finish, at 48 standards across four throw shapes, each unbiased (no pull to one
            side). An average between two solved standards blends the two nearest, which agrees with an exact
            solve to within about a thousandth of a visit per aim on average. The weakest standards are set by
            measured beginners, who throw with a spread of about 6 cm. Besides every spot on the board, any dart can
            be thrown well wide for a certain miss (the MISS tile). A weak player left on a small double sometimes
            should do this: a bust would send them back to where the visit started.
          </p>
          <p>
            Learn as you play keeps a belief over the solved standards (round and heavy-tailed throws, with blends
            between neighbouring standards), updates it from every dart you enter, and aims where the expected visits
            averaged over that belief are lowest. On simulated players it matched an exact research grid, and it
            allows for the odd mistyped dart.
          </p>
          <p>
            Against an opponent treats the leg as a race: each player's chance of needing each number of visits comes
            from their own solved strategy, and you win if you need no more than they do. With {RACE_BELOW} or less left
            at the start of your visit, or when the race says you're behind, the whole visit is planned to maximise that
            chance; otherwise the advice is the usual fewest visits. Against the exact two-player game this recovered
            over 90% of what ignoring the opponent costs. See <a href={OPP_POST}>Does Alice need to watch Bob?</a>
          </p>
        </details>
        <p>
          The maths behind it is in a blog series, starting with <a href={BLOG_POST}>Count visits, not darts</a>.
        </p>
      </footer>
      {quick && (
        <button type="button" className="quick noprint" hidden={boardSeen}
          onClick={() => boardRef.current && boardRef.current.scrollIntoView({ behavior: "smooth", block: "start" })}>
          <span className="q-aim"><small>Aim at</small><b>{quick.aim}</b></span>
          <span className="q-side">{quick.side}<br />See the board ↓</span>
        </button>
      )}
    </main>
  );
}
