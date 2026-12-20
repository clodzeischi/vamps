// The enemy thinks on two tiers (docs/design/tactical.md, Two tiers).
// * The squad controller (here): once a turn, each alerted pod reads the fight and gives its
//   members their parts: who works round the side (flank), who keeps the team's heads down from
//   where it is (cover), who leads; and which operative the pod's guns go for (focus). It also
//   keeps the side's tally of attacks on each operative this turn, so the guns spread or pile on
//   as the difficulty says.
// * The unit controller (ai.ts): each member plays its part with its own eyes, picking its spot
//   and its target.
// How clever both are is the difficulty's (CRAFT), not the house's (ways.ts): a house fights its
// own way at every difficulty; a harder difficulty fights it better, and every house fights a
// step better from threat level II and again at IV (craftOf).
import type { DifficultyId } from "../data/difficulty";
import { CRAFT_STEPS } from "./threat";
import type { Pt3 } from "./map/map";
import {
  active,
  knownAgents,
  oddsAgainst,
  sees,
  aimingFrom,
  seenByAgents,
  isFeral,
  type Battle,
  type BattleEvent,
  type Unit,
} from "./battle";
import { distance, WEAPONS } from "./rules";

export interface Craft {
  /** It picks its spot at random among the best `pick` (1: the best). */
  pick: number;
  /** ± this, at random, on each spot's worth: it misjudges. */
  noise: number;
  /** The most attacks the side makes on one operative in a turn (while it has another to shoot). */
  focusCap: number;
  /** The chance an alerted pod sends a flanker this turn. */
  flankChance: number;
  /** The smallest pod that sends a flanker; it sends a second from `twoFlankers`. */
  flankFrom: number;
  twoFlankers: number;
  /** Added to a flanker's spot worth when its shot takes a target in the flank. */
  flankBonus: number;
  /** Added to a target's worth when it's the pod's focus, and when it's already hurt. */
  focusBonus: number;
  /** The parts it shows over a unit the team can see as it takes them up. */
  telegraph: Part[];
}

export const CRAFT: Record<DifficultyId, Craft> = {
  // Muddled: it misjudges spots, spreads its fire, rarely works round, and shows what it's doing.
  novice: {
    pick: 3,
    noise: 12,
    focusCap: 2,
    flankChance: 0.3,
    flankFrom: 4,
    twoFlankers: 99,
    flankBonus: 15,
    focusBonus: 0,
    telegraph: ["flank", "cover"],
  },
  // Sound: a little misjudging; a flanker from a pod of three, shown as it goes.
  inquisitor: {
    pick: 1,
    noise: 4,
    focusCap: 3,
    flankChance: 1,
    flankFrom: 3,
    twoFlankers: 99,
    flankBonus: 20,
    focusBonus: 8,
    telegraph: ["flank"],
  },
  // Sharp: the best spot every time, its guns on one operative (the hurt first), two working
  // round a big pod's sides; nothing shown that the team doesn't see.
  grand: {
    pick: 1,
    noise: 0,
    focusCap: 99,
    flankChance: 1,
    flankFrom: 2,
    twoFlankers: 5,
    flankBonus: 25,
    focusBonus: 15,
    telegraph: [],
  },
};

/** The difficulties, from the most muddled to the sharpest. */
const CRAFT_ORDER: DifficultyId[] = ["novice", "inquisitor", "grand"];

/** How cleverly the enemy fights: the difficulty's craft, a step sharper at each of CRAFT_STEPS
 *  the threat level has reached (the houses learn as they fall), at most the sharpest. */
export function craftOf(b: Battle): Craft {
  const level = b.threat?.level ?? 1;
  const from = CRAFT_ORDER.indexOf(b.difficulty ?? "inquisitor");
  const steps = CRAFT_STEPS.filter((l) => level >= l).length;
  return CRAFT[CRAFT_ORDER[Math.min(CRAFT_ORDER.length - 1, from + steps)]!];
}

/** A member's part this turn: lead (the default), flank round the side, cover from where it is. */
export type Part = "lead" | "flank" | "cover";

/** How far to the side of where the team was seen a flanker heads. */
export const FLANK_OFFSET = 6;
/** Nearer than this to the team, a flanker stops working round and closes in. */
export const FLANK_CLOSE = 4;

interface Orders {
  part: Part;
  /** A flanker's waypoint, beside the team. */
  via?: Pt3;
  /** The operative the pod's guns go for. */
  focus?: string;
}

/** What one enemy turn knows: the orders given, the attacks made on each operative. */
interface TurnState {
  turn: number;
  salt: number;
  orders: Map<string, Orders>;
  attacks: Map<string, number>;
}
const turns = new WeakMap<Battle, TurnState>();
/** The parts last shown, so a part is shown once as it's taken up. */
const shown = new WeakMap<Battle, Map<string, Part>>();

/** At the start of the enemy's turn: a clean slate (the salt makes this battle's misjudgements its own). */
export function newTurn(b: Battle) {
  turns.set(b, { turn: b.turn, salt: b.rng, orders: new Map(), attacks: new Map() });
}

const state = (b: Battle): TurnState => {
  let s = turns.get(b);
  if (!s || s.turn !== b.turn) {
    s = { turn: b.turn, salt: b.rng, orders: new Map(), attacks: new Map() };
    turns.set(b, s);
  }
  return s;
};

export const ordersOf = (b: Battle, e: Unit): Orders =>
  state(b).orders.get(e.id) ?? { part: "lead" };

/** An attack made on `a` this turn (the tally the focus cap counts). */
export function tally(b: Battle, a: Unit) {
  const s = state(b);
  s.attacks.set(a.id, (s.attacks.get(a.id) ?? 0) + 1);
}

/** Has the side made as many attacks on `a` this turn as the difficulty allows? */
export const capped = (b: Battle, a: Unit) =>
  (state(b).attacks.get(a.id) ?? 0) >= craftOf(b).focusCap;

/** A steady pseudo-random number in [0, 1) for this battle, turn and these keys: the same
 *  question asked twice gets the same answer, and the battle's own dice aren't touched. */
export function jitter(b: Battle, ...keys: (string | number)[]): number {
  let h = (state(b).salt ^ (b.turn * 0x9e3779b1)) >>> 0;
  for (const k of keys) {
    const s = String(k);
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
    h = Math.imul(h ^ 0xff, 0x01000193) >>> 0;
  }
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  return (h >>> 0) / 0x100000000;
}

/** A spot's worth as this unit judges it: misjudged by up to ± the difficulty's noise. */
export const misjudge = (b: Battle, e: Unit, tile: number) => {
  const n = craftOf(b).noise;
  return n ? (jitter(b, e.id, tile) * 2 - 1) * n : 0;
};

/** A gunner that can take a part: it shoots, and isn't held to a post or about to fall back. */
const gunner = (e: Unit) =>
  active(e) && !e.post && !isFeral(e) && !WEAPONS[e.weapon].melee && e.tier !== "familiar";

/**
 * The squad controller: the orders for an alerted pod this turn.
 * * Focus: the known operative the pod's members, together, have the best shots at.
 * * Flank: with the team known and more than FLANK_CLOSE off, the members lying furthest to
 *   either side of the pod's line to the team head round that side to a point FLANK_OFFSET
 *   beside where they were seen (as many as the difficulty sends, if it sends any this turn).
 * * Cover: the rest of a pod that sent a flanker, with the team in sight, keep their heads down
 *   from where they are; with nobody in sight they lead on.
 * Returns what the team sees of it (a part shown over a unit, as the difficulty telegraphs).
 */
export function orderPod(b: Battle, pod: Unit[], goals: Pt3[]): BattleEvent[] {
  const s = state(b);
  const c = craftOf(b);
  const members = pod.filter(active);
  for (const u of members) s.orders.set(u.id, { part: "lead" });
  const known = knownAgents(b);
  if (!members.length || !known.length || !goals.length) return [];

  // Focus: summed chances from where they stand.
  let focus: { id: string; v: number } | null = null;
  for (const a of known) {
    let v = 0;
    for (const u of members)
      if (gunner(u) && sees(b, aimingFrom(u, u), a, a)) v += oddsAgainst(b, u, a, u).chance;
    if (v > 0 && (!focus || v > focus.v)) focus = { id: a.id, v };
  }
  for (const u of members) s.orders.get(u.id)!.focus = focus?.id;

  // Flank: who's furthest to each side of the line from the pod's middle to the nearest goal.
  const guns = members.filter(gunner);
  const mid = {
    x: guns.reduce((t, u) => t + u.x, 0) / Math.max(1, guns.length),
    y: guns.reduce((t, u) => t + u.y, 0) / Math.max(1, guns.length),
  };
  const goal = [...goals].sort(
    (p, q) => Math.hypot(p.x - mid.x, p.y - mid.y) - Math.hypot(q.x - mid.x, q.y - mid.y),
  )[0]!;
  const dx = goal.x - mid.x;
  const dy = goal.y - mid.y;
  const len = Math.hypot(dx, dy);
  const sending =
    guns.length >= c.flankFrom &&
    len > FLANK_CLOSE &&
    jitter(b, "flank", pod[0]!.pod) < c.flankChance;
  const flankers: { u: Unit; side: number }[] = [];
  if (sending) {
    // Perpendicular offset of each gunner from the line (positive: left of it).
    const side = (u: Unit) => (dx * (u.y - mid.y) - dy * (u.x - mid.x)) / len;
    const bySide = [...guns].sort((p, q) => side(q) - side(p));
    const left = bySide[0]!;
    const right = bySide.at(-1)!;
    const first = Math.abs(side(left)) >= Math.abs(side(right)) ? left : right;
    flankers.push({ u: first, side: side(first) >= 0 ? 1 : -1 });
    if (guns.length >= c.twoFlankers) {
      const other = first === left ? right : left;
      if (other !== first) flankers.push({ u: other, side: -flankers[0]!.side });
    }
  }
  const mapW = b.map.w;
  const mapH = b.map.h;
  for (const { u, side } of flankers) {
    if (distance(u, goal) <= FLANK_CLOSE) continue;
    const via = {
      x: Math.max(0, Math.min(mapW - 1, Math.round(goal.x + (-dy / len) * side * FLANK_OFFSET))),
      y: Math.max(0, Math.min(mapH - 1, Math.round(goal.y + (dx / len) * side * FLANK_OFFSET))),
      z: goal.z,
    };
    Object.assign(s.orders.get(u.id)!, { part: "flank", via });
  }
  if (flankers.length)
    for (const u of guns)
      if (s.orders.get(u.id)!.part === "lead") s.orders.get(u.id)!.part = "cover";

  // Telegraph: a part shown once as it's taken up, over a unit the team sees.
  const events: BattleEvent[] = [];
  const last = shown.get(b) ?? new Map<string, Part>();
  shown.set(b, last);
  for (const u of members) {
    const part = s.orders.get(u.id)!.part;
    if (last.get(u.id) === part) continue;
    last.set(u.id, part);
    if (!c.telegraph.includes(part)) continue;
    const seen = seenByAgents(b, u, u);
    if (seen) events.push({ kind: "status", unit: u.id, text: PART_TEXT[part], seen });
  }
  return events;
}

const PART_TEXT: Record<Part, string> = { lead: "Advances", flank: "Flanking", cover: "Covering" };

/** The attacks the side has made on `a` this turn. */
export const attacksOn = (b: Battle, a: Unit) => state(b).attacks.get(a.id) ?? 0;
