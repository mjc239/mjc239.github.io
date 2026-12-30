// A leg on screen: learn.js's game, plus the opponent's side of it when there is one,
// and what this browser has saved. No React, no DOM; tested in Node (see test_engine.mjs).

import { newLeg as soloLeg } from "./learn.js";

/** The next leg after `prev` (null for the first). Who throws first alternates, unless `same` (a restart). */
export function startLeg(prev, versus, same = false) {
  const g = soloLeg(prev);
  if (!versus) return g;
  const was = prev && prev.first;
  const first = !was ? "me" : same ? was : was === "me" ? "them" : "me";
  return { ...g, ou: 501, first, turn: first, olast: null, won: (prev && prev.won) || { me: 0, them: 0 } };
}

export const isVersus = (g) => g.ou != null;
export const isOver = (g) => g.u === 0 || g.ou === 0;
/** A leg with something in it that has not finished. */
export const inProgress = (g) => !isOver(g) && (g.darts > 0 || (isVersus(g) && g.ou < 501));

const NO_CHECKOUT = [159, 162, 163, 165, 166, 168, 169];
const NO_VISIT = [163, 166, 169, 172, 173, 175, 176, 178, 179];

/** Can a player on u check out in one visit? */
export const canFinish = (u) => u >= 2 && u <= 170 && !NO_CHECKOUT.includes(u);

/** Why n cannot be the opponent's total for a visit from u, or "" if it can. */
export function badTotal(n, u) {
  if (!(Number.isInteger(n) && n >= 0 && n <= 180) || NO_VISIT.includes(n)) return "Three darts can't score that.";
  if (n === u) return canFinish(u) ? "" : `${u} can't be checked out in one visit.`;
  return n > u - 2 ? "That would be a bust, so tap No score." : "";
}

/** The game after the opponent scores n (0 for a bust or no score). */
export function opponentVisit(g, n) {
  const out = { ...g, ou: g.ou - n, turn: "me", olast: n };
  if (out.ou === 0) out.won = { ...g.won, them: g.won.them + 1 };
  return out;
}

/** After one of my darts: count a win, or hand over at the end of the visit. */
export function afterMyDart(g) {
  if (!isVersus(g)) return g;
  if (g.u === 0) return { ...g, won: { ...g.won, me: g.won.me + 1 } };
  return g.d === 1 ? { ...g, turn: "them" } : g;
}

const num = (x, lo, hi, or) => (Number.isFinite(x) && x >= lo && x <= hi ? Math.round(x) : or);

/** The first version's saved data ("daa-learn-v1") as this version's state, or {} if there is nothing usable. */
export function fromV1(old) {
  if (!old || typeof old !== "object") return {};
  const out = {};
  const avg = num(old.stated, 10, 108, null);
  if (avg != null) out.avg = out.prior = avg;
  if (Array.isArray(old.log)) out.log = old.log;
  if (Array.isArray(old.legs)) out.legs = old.legs.map((l) => l && l.darts).filter((n) => n > 0);
  const g = old.game;
  if (g && num(g.u, 0, 501, null) != null && [1, 2, 3].includes(g.d) && Array.isArray(g.thisVisit)) {
    out.game = { ...soloLeg(null), ...g, darts: g.darts || 0 };
  }
  return out;
}
