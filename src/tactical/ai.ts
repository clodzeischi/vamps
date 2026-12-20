// The enemy's turn (docs/design/tactical.md, Enemies), the unit tier of two: an alerted pod's
// squad controller (squad.ts) gives each member its part first. Each enemy, by its
// tier (battle.ts TIERS), on what it knows: the agents its pod has seen or
// heard (knownAgents, hunted where they were last seen: seenAt), a place to
// look (Unit.suspect: a sound, a comrade fallen), or nothing.
// * Unaware: it looks about; goes to see what it heard (quietly, without
//   waking anyone); else wanders a little. A guard at a post stays put.
// * Alerted, with an agent in sight: a gunner (familiar, thrall, vampire,
//   elite guard, elder) moves to a spot that mixes a shot with cover (not a
//   familiar: it shoots from where it is), then shoots, or holds for
//   reactions. A feral closes from cover to cover out of the guns' sight,
//   and claws. Hurt past its tier's line (a familiar at half, a feral at
//   30%) it pulls back out of sight instead. A vampire with a will may bend
//   a mind when it has no good shot (the elder every other turn, others once).
// * Alerted, nobody in sight: it closes on where they were last seen (a
//   familiar won't: it holds), else goes to look where it was sent, else
//   holds its ground and looks about.
// * A pod stands down after CALM_AFTER turns with nothing seen or heard, if
//   it knows of no agent and the house hasn't lost anyone.
import { COVER_HALF, type Pt3 } from "./map/map";
import {
  active,
  agents,
  canCrouch,
  knownAgents,
  TU_COST,
  attackCost,
  battleRng,
  enemies,
  oddsAgainst,
  sees,
  seenByAgents,
  visibleFoes,
  aimingFrom,
  tuCost,
  TU_PER_TILE,
  TIERS,
  CALM_AFTER,
  friendInLine,
  type Battle,
  type BattleEvent,
  type Unit,
  asleep,
  weak,
  notice,
  isFeral,
  inSun,
  traits,
  ELDER_WILL_EVERY,
  patrolDrones,
  FRAG,
  INCENDIARY,
  isDown,
  unitAt,
} from "./battle";
import {
  canStand,
  face,
  fromIdx,
  alertPod,
  look,
  moveTogether,
  pathTo,
  reach,
  walk,
  tuTo,
  type GroupMove,
} from "./movement";
import { attack, blastArea, burst } from "./harm";
import {
  commandHeal,
  commandReload,
  commandThrow,
  healPlan,
  throwBlocker,
  throwPreview,
} from "./commands";
import { stowedOf } from "../sim/people/inventory";
import { hunt } from "./waves";
import { isThrall, RUSH_RANGE, SPREAD, wayOf } from "./ways";
import { INDOORS_FROM } from "./threat";
import {
  capped,
  craftOf,
  FLANK_CLOSE,
  jitter,
  misjudge,
  newTurn,
  orderPod,
  ordersOf,
  tally,
} from "./squad";
import { adjacent, coverAgainst, COVER_PENALTY, distance, WEAPONS } from "./rules";

/** How far a vampire's will reaches. */
const DOMINATE_RANGE = 10;
/** Turns a place to look stays worth looking at. */
const SUSPECT_TURNS = 4;

const tierOf = (e: Unit) => TIERS[e.tier ?? (e.kind === "vampire" ? "vampire" : "thrall")];

/** How much it values cover: vampires more than people, and each house its own way (ways.ts). */
function careOf(b: Battle, e: Unit): number {
  const vampire = tierOf(e).vampire;
  const c = wayOf(b).care;
  return (vampire ? 1.5 : 1) * ((vampire ? c?.vampires : c?.people) ?? 1);
}

/**
 * How much of `budget` it spends closing on the team, with nobody in sight, by the house's way:
 * a raider dashing in spends all it has; an ambush waiting for the team to come near spends none; the covering half of a bounding pod
 * (it swaps each turn) follows at half pace, keeping the rest to fire on whatever shows.
 */
function huntBudget(b: Battle, e: Unit, budget: number): number {
  if (e.wave) return budget;
  if (dashing(b, e)) return e.tu;
  const way = wayOf(b);
  if (way.hold && !goals(b).some((g) => distance(g, e) <= way.hold!)) return 0;
  if (way.bound && isThrall(e)) {
    const pod = b.units.filter((u) => u.side === "enemy" && u.pod === e.pod && active(u));
    if ((pod.indexOf(e) + b.turn) % 2 === 1) return Math.floor(budget / 2);
  }
  return budget;
}

/** A raider (ways.ts rush) still well out of range of the team: it runs in with all its time,
 *  keeping none for a shot. */
function dashing(b: Battle, e: Unit): boolean {
  if (!wayOf(b).rush || !isThrall(e)) return false;
  const to = goals(b);
  return !!to.length && Math.min(...to.map((g) => distance(g, e))) > RUSH_RANGE * 3;
}

/** The time it may spend moving to a spot with the team in sight: enough to keep a shot, unless
 *  it's dashing in. */
const spotBudget = (b: Battle, e: Unit, snap: number) => (dashing(b, e) ? e.tu : e.tu - snap);

/** Below this share of its best shot, a vampire bends a mind instead. */
const bendBelow = (b: Battle, e: Unit) =>
  (tierOf(e).vampire ? wayOf(b).stayBack?.bendBelow : undefined) ?? 30;

/** The turn from which quiet pods start checking on the others (docs/design/tactical.md, Roll call). */
export const ROLL_CALL_TURN = 6;
/** The share of the house left at which everyone regroups at the hideout. */
export const LAST_STAND = 0.25;
/** How near a pod sent to where another fell must come to find the bodies. */
const FIND_BODIES = 3;

/**
 * The roll call, at the start of the enemy's turn: the house notices its people going quiet and
 * comes to look, so a fight ends because the enemy acts, not because the team searches every room.
 * * A pod wiped out: the nearest pod still unaware goes to where it fell; finding the bodies, it's
 *   alerted.
 * * From ROLL_CALL_TURN, or once a pod is lost: each unaware pod sends half its people to the
 *   muster point (the hideout), once.
 * * Down to LAST_STAND of its people: everyone left goes to the muster point.
 * A guard at a post stays; anyone that knows where the team is hunts it instead; waves aren't
 * the house's roll. Nobody is shown: the team still has to see or hear them.
 */
export function rollCall(b: Battle): BattleEvent[] {
  const events: BattleEvent[] = [];
  const muster = b.muster;
  const house = b.units.filter((u) => u.side === "enemy" && !u.wave);
  if (!muster || !house.length) return events;
  const rc = (b.rollCall ??= { lost: [], called: [] });
  const pods = new Map<number, Unit[]>();
  for (const u of house) pods.set(u.pod, [...(pods.get(u.pod) ?? []), u]);
  const quiet = (v: Unit) => active(v) && !v.alerted && !v.post;
  for (const [pod, us] of pods) {
    if (rc.lost.includes(pod) || us.some(active)) continue;
    rc.lost.push(pod);
    const fell = us.at(-1)!;
    let nearest: { us: Unit[]; d: number } | null = null;
    for (const [q, vs] of pods) {
      if (q === pod || !vs.some(quiet)) continue;
      const d = Math.min(...vs.filter(active).map((v) => distance(v, fell)));
      if (!nearest || d < nearest.d) nearest = { us: vs, d };
    }
    for (const v of nearest?.us ?? []) if (quiet(v)) v.rally = { x: fell.x, y: fell.y, z: fell.z };
  }
  if (b.turn >= ROLL_CALL_TURN || rc.lost.length)
    for (const [pod, us] of pods) {
      if (rc.called.includes(pod) || us.some((v) => active(v) && v.alerted)) continue;
      const q = us.filter(quiet);
      if (!q.length) continue;
      rc.called.push(pod);
      q.forEach((v, k) => {
        if (k % 2 === 0 && !v.rally) v.rally = { ...muster };
      });
    }
  const left = house.filter(active).length;
  const lastStand = house.length >= 4 && left <= house.length * LAST_STAND;
  const knows = (v: Unit) => agents(b).some((a) => a.knownBy?.includes(v.pod));
  for (const v of house) {
    if (!active(v) || v.post) continue;
    if (lastStand) v.rally = { ...muster };
    if (!v.rally || (v.alerted && knows(v))) continue;
    if (distance(v, v.rally) > FIND_BODIES || v.rally.z !== v.z) {
      v.suspect = { ...v.rally, turn: b.turn };
      continue;
    }
    // There: where a pod fell, the bodies are found (its pod is alerted); at the muster point, it holds.
    const bodies = house.some(
      (u) => !active(u) && u.z === v.z && distance(u, v) <= FIND_BODIES + 1,
    );
    if (bodies && !v.alerted) events.push(...alertPod(b, v.pod, v.rally));
    if (!lastStand) delete v.rally;
  }
  return events;
}

/**
 * The whole enemy side acts. An alerted pod acts as one (after Gears Tactics: docs/design/
 * tactical.md, Pods move as one): its members plan their moves together, move at the same time,
 * then each attacks with what it has left. Anyone else acts alone, unit by unit.
 */
export function enemyTurn(b: Battle): BattleEvent[] {
  const events: BattleEvent[] = [];
  const done = new Set<string>();
  const ready = (u: Unit) => active(u) && !asleep(b, u) && !done.has(u.id); // by day, a circadian-locked house sleeps
  newTurn(b);
  events.push(...rollCall(b));
  for (const e of enemies(b)) {
    if (b.result) break;
    if (!ready(e)) continue;
    const pod = e.alerted
      ? enemies(b).filter((u) => u.pod === e.pod && u.alerted && ready(u))
      : [e];
    for (const u of pod) {
      done.add(u.id);
      rise(b, u);
    }
    events.push(...(pod.length > 1 ? podTurn(b, pod) : alone(b, e)));
  }
  for (const d of patrolDrones(b)) if (!b.result) events.push(...patrol(b, d));
  if (!b.result) events.push(...calm(b));
  return events;
}

/**
 * A patrol drone's turn: it looks, then flies its loop (drones.ts patrolRoute) as far as its TU go,
 * on to the next waypoint each time it gets within a tile of one. What it sees, the house knows
 * (movement.ts look).
 */
function patrol(b: Battle, d: Unit): BattleEvent[] {
  const events = look(b, d);
  const route = d.route ?? [];
  if (!route.length) return events;
  const r = reach(b, d, d.tu);
  // The next waypoint it can get nearer to (one it's at, or can't get nearer, it passes on).
  for (let tries = 0; tries < route.length; tries++) {
    const goal = route[(d.leg ?? 0) % route.length]!;
    const far = (p: Pt3) => distance(p, goal) + Math.abs(p.z - goal.z);
    let best: { p: Pt3; far: number; cost: number } | null = null;
    for (const [i, cost] of r.cost) {
      const p = fromIdx(b.map, i);
      const f = far(p);
      if (!best || f < best.far || (f === best.far && cost < best.cost)) best = { p, far: f, cost };
    }
    if (!best || far(d) <= 1 || best.far >= far(d)) {
      d.leg = ((d.leg ?? 0) + 1) % route.length;
      continue;
    }
    const path = pathTo(b, r, best.p);
    if (!path?.length) return events;
    d.tu -= best.cost;
    return [...events, ...walk(b, d, path)];
  }
  return events;
}

/** What it sees as it starts (a concealed agent in its sight is found), and what it heard. */
function wakeUp(b: Battle, e: Unit): BattleEvent[] {
  const events = look(b, e);
  takeIn(b, e);
  // A wave knows where it's going: the nearest of the team, or a freed prisoner.
  if (e.wave) hunt(b, e);
  return events;
}

/** One enemy's turn on its own. */
function alone(b: Battle, e: Unit): BattleEvent[] {
  const events = wakeUp(b, e);
  if (!e.alerted) return [...events, ...unaware(b, e)];
  return [...events, ...act(b, e)];
}

const melee = (e: Unit) => isFeral(e) || !!WEAPONS[e.weapon].melee;
const act = (b: Battle, e: Unit) => (melee(e) ? feral(b, e) : gunner(b, e));

/**
 * An alerted pod's turn. Each member, in turn, picks the move it would make before attacking
 * (plannedMove), with the tiles already picked by the others taken; then they all move at once
 * (moveTogether); then each attacks with the time it has left. A member with no move planned
 * (one about to reload, patch itself, fall back, bend a mind, or strike) acts as it would alone.
 */
function podTurn(b: Battle, pod: Unit[]): BattleEvent[] {
  const events: BattleEvent[] = [];
  for (const u of pod) {
    if (b.result) return events;
    events.push(...wakeUp(b, u));
  }
  events.push(...orderPod(b, pod, goals(b)));
  const moves: GroupMove[] = [];
  const home = new Map<string, Pt3>();
  for (const u of pod) {
    if (!active(u)) continue;
    const m = plannedMove(b, u);
    if (!m) continue;
    moves.push({ u, path: m.path, cost: m.cost });
    // Stand it where it's going while the others plan: nobody else picks that tile.
    home.set(u.id, { x: u.x, y: u.y, z: u.z });
    Object.assign(u, m.path.at(-1)!);
  }
  for (const m of moves) Object.assign(m.u, home.get(m.u.id)!);
  if (moves.length) events.push(...moveTogether(b, moves, b.turn * 10000 + pod[0]!.pod));
  const moved = new Set(moves.map((m) => m.u.id));
  for (const u of pod) {
    if (b.result) break;
    if (!active(u)) continue;
    if (!moved.has(u.id)) events.push(...act(b, u));
    else events.push(...(melee(u) ? (claw(b, u) ?? []) : gunner(b, u, true)));
  }
  return events;
}

/**
 * The move an alerted unit makes before it attacks, planned with its pod (null: none, or it
 * acts on its own). A gunner with an agent in sight: to a clearly better spot that leaves a
 * shot (a familiar shoots from where it stands). With nobody in sight: closing on where they
 * were seen. A feral: from cover to cover toward them, unless it can strike this turn.
 */
/** It stops to use its IFAK: badly hurt with no one in sight, or bleeding to death (whoever's watching). */
const patchesUp = (b: Battle, e: Unit) =>
  (!!e.haemorrhage || (e.hp < e.maxHp / 2 && !visibleFoes(b, e).length)) && !!healPlan(e, "medkit");

function plannedMove(b: Battle, e: Unit): { path: Pt3[]; cost: number } | null {
  if (e.post || shaken(b, e)) return null;
  if (melee(e)) {
    if (clawPlan(b, e) || bender(b, e)) return null;
    return feralStep(b, e);
  }
  const w = WEAPONS[e.weapon];
  if (w.clip && e.ammo <= 0) return null;
  if (patchesUp(b, e)) return null;
  const familiar = e.tier === "familiar";
  const snap = attackCost(e);
  const foes = visibleFoes(b, e).filter((f) => f.kind !== "hostage" || f.side === "agent");
  if (foes.length) {
    if (familiar || e.tu < snap * 2) return null;
    const target = bestTarget(b, e, e);
    if ((!target || target.chance < bendBelow(b, e)) && bender(b, e)) return null;
    const care = careOf(b, e);
    const best = bestSpot(b, e, spotBudget(b, e, snap), care);
    return best && best.score > score(b, e, e, care) + stayFor(b, e) ? best : null;
  }
  const budget = huntBudget(b, e, e.tu - snap);
  if (budget < TU_PER_TILE) return null;
  const to = familiar && !e.wave ? [] : huntTo(b, e);
  return to.length ? approachTo(b, e, to, budget) : null;
}

/** What it heard becomes a place to look (a familiar won't chase gunfire); a stale one is given up. */
function takeIn(b: Battle, e: Unit) {
  if (e.heard && e.heard.turn >= b.turn - 1) {
    if (!(e.heard.loud && e.tier === "familiar"))
      e.suspect = { x: e.heard.x, y: e.heard.y, z: e.heard.z, turn: e.heard.turn };
    delete e.heard;
  }
  if (e.suspect && e.suspect.turn < b.turn - SUSPECT_TURNS) delete e.suspect;
}

/**
 * At the end of the enemy's turn, alerted pods that have seen and heard
 * nothing for CALM_AFTER turns (this one and the last) stand down, unless
 * they know of an agent still, or the house has lost anyone (none does then).
 */
function calm(b: Battle): BattleEvent[] {
  const events: BattleEvent[] = [];
  // Once the house has lost anyone, nobody stands down.
  const hurt = (u: Unit) => !u.alive || u.captured || u.torpor > 0 || u.hp < u.maxHp;
  if (b.units.some((u) => u.side === "enemy" && hurt(u))) return events;
  const pods = new Set(
    enemies(b)
      .filter((e) => e.alerted)
      .map((e) => e.pod),
  );
  for (const pod of pods) {
    const all = b.units.filter((u) => u.side === "enemy" && u.pod === pod);
    if (all.some((u) => u.wave)) continue; // a wave never stands down
    if (agents(b).some((a) => a.knownBy?.includes(pod))) continue;
    const last = Math.max(...all.map((u) => u.alertTurn ?? 0));
    if (b.turn - last < CALM_AFTER - 1) continue;
    for (const u of all) {
      u.alerted = false;
      delete u.suspect;
      events.push({ kind: "status", unit: u.id, text: "Stands down", seen: seenByAgents(b, u, u) });
    }
  }
  return events;
}

/** Where the known agents were last seen (where the enemy hunts). */
const goals = (b: Battle): Pt3[] => knownAgents(b).map((a) => a.seenAt ?? a);

/** Who it may shoot or strike: the agents it knows of, and on a feeding (a horde) the town's
 *  people, its prey. */
const marksOf = (b: Battle): Unit[] => [
  ...knownAgents(b),
  ...(b.horde ? b.units.filter((u) => u.prey && active(u)) : []),
];

/** Where it closes in when it has no shot: a wave goes for its quarry (tactical/waves.ts hunt
 *  sets it each turn, wherever that is: on a feeding, the town's people first); anyone else
 *  goes to where the team was last seen. */
const closeOn = (b: Battle, e: Unit): Pt3[] => (e.wave && e.suspect ? [e.suspect] : goals(b));

/** An agent at a spot, as the enemy imagines it: looking every way. */
const watcher = (p: Pt3) => ({ x: p.x, y: p.y, z: p.z, kind: "agent" as const });

/**
 * An enemy that hasn't noticed the team: it goes (half its time) to see what
 * it heard, then looks that way; else wanders a few tiles now and then. A
 * guard at a post only turns to look.
 */
function unaware(b: Battle, e: Unit): BattleEvent[] {
  if (e.suspect) {
    if (e.post) {
      face(e, e.suspect);
      return [];
    }
    return investigate(b, e, Math.floor(e.tu / 2));
  }
  if (e.post) return [];
  if (!battleRng(b).chance(0.4)) return [];
  const r = reach(b, e, 3 * TU_PER_TILE);
  const spots = [...r.cost.keys()].map((i) => fromIdx(b.map, i)).filter((p) => canStand(b, p));
  if (!spots.length) return [];
  const path = pathTo(b, r, spots[Math.floor(battleRng(b).next() * spots.length)]!);
  if (!path?.length) return [];
  e.tu = 0;
  return walk(b, e, path);
}

/** Go toward where it was sent to look, as far as `budget` goes; there, look about and forget it. */
function investigate(b: Battle, e: Unit, budget: number): BattleEvent[] {
  const s = e.suspect!;
  if (distance(e, s) <= 1.5 || (e.x === s.x && e.y === s.y)) {
    delete e.suspect;
    return scan(b, e);
  }
  const step = approachTo(b, e, [s], budget);
  if (!step) {
    delete e.suspect;
    return scan(b, e);
  }
  e.tu -= step.cost;
  const events = walk(b, e, step.path);
  if (active(e)) {
    face(e, s);
    if (distance(e, s) <= 2) delete e.suspect;
  }
  return events;
}

/** Holding its ground, it looks another way (a quarter turn), and keeps a shot for whatever comes. */
function scan(b: Battle, e: Unit): BattleEvent[] {
  e.facing += (battleRng(b).chance(0.5) ? 1 : -1) * (Math.PI / 2);
  if (!WEAPONS[e.weapon].melee && e.tu >= attackCost(e)) e.overwatch = true;
  return look(b, e);
}

/** Hurt past its tier's line: pull back to the reachable spot the known agents see least, farthest from them. */
function retreat(b: Battle, e: Unit): BattleEvent[] {
  const from = goals(b);
  const r = reach(b, e, e.tu);
  let best: { p: Pt3; v: number } | null = null;
  for (const [i] of r.cost) {
    const p = fromIdx(b.map, i);
    if (!canStand(b, p) && !(p.x === e.x && p.y === e.y && p.z === e.z)) continue;
    const seen = from.filter((g) => sees(b, watcher(g), p)).length;
    const far = Math.min(...from.map((g) => distance(g, p)));
    const v = far - seen * 20;
    if (!best || v > best.v) best = { p, v };
  }
  if (!best || (best.p.x === e.x && best.p.y === e.y && best.p.z === e.z)) return [];
  const path = pathTo(b, r, best.p);
  if (!path?.length) return [];
  e.tu = 0;
  return [
    { kind: "status", unit: e.id, text: "Falls back", seen: seenByAgents(b, e, e) },
    ...walk(b, e, path),
  ];
}

/**
 * A frag thrown, if one is worth it: at an operative it sees, 3 to INCENDIARY.range tiles off,
 * where it comes to rest within a tile of them and catches two or more operatives (or one it has
 * under a 35% shot at), and none of its own side, a prisoner or a bystander within a tile more.
 * Null if it carries none, or has no such throw.
 */
function grenade(b: Battle, e: Unit): BattleEvent[] | null {
  if (!stowedOf(e.gear, (x) => x === "frag").length) return null;
  let best: { at: Pt3; n: number } | null = null;
  for (const f of visibleFoes(b, e)) {
    if (f.side !== "agent" || f.kind === "drone") continue;
    if (distance(e, f) > INCENDIARY.range || distance(e, f) < 3) continue;
    if (throwBlocker(b, e, f, "frag")) continue;
    const land = throwPreview(b, e, f).land;
    if (distance(land, f) > 1) continue;
    const caught = blastArea(b, land, FRAG.radius + 1)
      .map((x) => unitAt(b, x.q))
      .filter((u): u is Unit => !!u && active(u));
    if (caught.some((u) => u.side !== "agent" || u.kind === "hostage" || u.kind === "civilian"))
      continue;
    const hit = caught.filter(
      (u) => u.kind === "agent" && distance(u, land) <= FRAG.radius && !isDown(u),
    );
    const worth = hit.length >= 2 || (hit.length === 1 && (bestTarget(b, e, e)?.chance ?? 0) < 35);
    if (worth && (!best || hit.length > best.n)) best = { at: f, n: hit.length };
  }
  if (!best) return null;
  const r = commandThrow(b, e, best.at, "frag");
  return typeof r === "string" ? null : r;
}

/** Hurt past its tier's line, with an agent it knows of in sight? */
const shaken = (b: Battle, e: Unit) => {
  const fallBack = tierOf(e).vampire && !isFeral(e) ? (wayOf(b).fallBack ?? 0) : 0;
  const line = Math.max(tierOf(e).retreat, fallBack);
  return line > 0 && e.hp < e.maxHp * line && goals(b).some((g) => sees(b, watcher(g), e));
};

/**
 * An enemy with a gun, alerted (TU by TU). Reload when empty. With an agent
 * in sight: move first to a clearly better spot (keeping the time for a
 * shot; a familiar doesn't), then fire snap shots while the TU last and the
 * chance is worth it; else hold the rest for reactions. With nobody in
 * sight: close in on where they were seen (a familiar holds), else look
 * where it was sent, else hold and look about.
 */
function gunner(b: Battle, e: Unit, premoved = false): BattleEvent[] {
  // Hurt, with an IFAK and nobody it knows of in sight, or bleeding out: it patches itself up first.
  if (patchesUp(b, e)) {
    const r = commandHeal(b, e, e, "medkit");
    if (typeof r !== "string") return r;
  }
  if (shaken(b, e)) return retreat(b, e);
  const events: BattleEvent[] = [];
  const w = WEAPONS[e.weapon];
  const familiar = e.tier === "familiar";
  const care = careOf(b, e);
  const snap = attackCost(e);
  // Moved already, with its pod: it attacks from there, or holds.
  let moved = premoved;
  for (let guard = 0; e.tu > 0 && active(e) && !b.result && guard < 6; guard++) {
    if (w.clip && e.ammo <= 0) {
      // From what it carries; out of rounds, it can only hold (or fall back).
      const r = commandReload(b, e);
      if (typeof r === "string") return [...events, ...retreat(b, e)];
      events.push(...r);
      continue;
    }
    const foes = visibleFoes(b, e).filter((f) => f.kind !== "hostage" || f.side === "agent");
    if (foes.length) {
      // A frag at two or more of them together (or one it can't hit behind cover).
      const lob = grenade(b, e);
      if (lob) {
        events.push(...lob);
        continue;
      }
      const target = bestTarget(b, e, e);
      // No shot worth taking: a vampire with a will bends a mind instead.
      if ((!target || target.chance < bendBelow(b, e)) && !moved) {
        const bent = dominate(b, e);
        if (bent) return [...events, ...bent];
      }
      // Is there a better place to shoot from, within the time that leaves a shot? (A guard holds its post.)
      if (!moved && !familiar && !e.post && e.tu >= snap * 2) {
        moved = true;
        const here = score(b, e, e, care);
        const best = bestSpot(b, e, spotBudget(b, e, snap), care);
        if (best && best.score > here + stayFor(b, e)) {
          e.tu -= best.cost;
          events.push(...walk(b, e, best.path));
          continue;
        }
      }
      const now = bestTarget(b, e, e);
      // One the side has attacked as often as the difficulty allows this turn: it holds instead.
      if (now && now.chance >= 15 && e.tu >= snap && !capped(b, now.unit)) {
        // Down on a knee to shoot, when that costs it no shot.
        if (Math.floor((e.tu - TU_COST.stance) / snap) === Math.floor(e.tu / snap)) crouch(e, true);
        e.tu -= snap;
        face(e, now.unit);
        tally(b, now.unit);
        events.push(...(!w.melee && !w.tu.snap ? burst(b, e, now.unit) : attack(b, e, now.unit)));
        continue;
      }
      // No shot worth taking: a wave doesn't settle down to wait, it goes on after its quarry; nor
      // does a house that presses on (ways.ts).
      if ((e.wave || wayOf(b).press) && !e.post && e.tu >= snap + TU_PER_TILE) {
        const step = approachTo(b, e, closeOn(b, e), e.tu - snap);
        if (step) {
          moved = true;
          e.tu -= step.cost;
          events.push(...walk(b, e, step.path));
          continue;
        }
      }
      if (e.tu >= snap) e.overwatch = true;
      break;
    }
    if (moved || e.tu < snap + TU_PER_TILE) {
      if (e.tu >= snap) e.overwatch = true;
      break;
    }
    moved = true;
    // Nobody in sight: close in on where they were seen (a familiar won't, unless it came with a
    // wave), else look where it was sent.
    const hunt = e.post || (familiar && !e.wave) ? [] : huntTo(b, e);
    const budget = huntBudget(b, e, e.tu - snap);
    if (hunt.length && budget < TU_PER_TILE) {
      // Lying in wait: it covers where they'd come from.
      events.push(...scan(b, e));
      break;
    }
    if (hunt.length) {
      const step = approachTo(b, e, hunt, budget);
      if (!step) break;
      e.tu -= step.cost;
      events.push(...walk(b, e, step.path));
      continue;
    }
    if (e.suspect && !e.post) {
      events.push(...investigate(b, e, e.tu - snap));
      continue;
    }
    events.push(...scan(b, e));
    break;
  }
  ducks(b, e, snap);
  return events;
}

/** Crouches or stands up (TU_COST.stance), when it can: the AI's own, holding or not. */
function crouch(e: Unit, on: boolean) {
  if (e.crouched === on || !canCrouch(e) || e.tu < TU_COST.stance) return;
  e.tu -= TU_COST.stance;
  e.crouched = on;
}

/** Crouched with nobody it knows of in sight: it stands, to move at a walk. */
function rise(b: Battle, e: Unit) {
  if (e.crouched && !visibleFoes(b, e).length) crouch(e, false);
}

/**
 * Its turn done beside low cover that faces someone it knows of: it ducks behind it, when that
 * leaves the time for a shot it's holding (or it holds none).
 */
function ducks(b: Battle, e: Unit, snap: number) {
  if (e.crouched || !canCrouch(e) || !active(e)) return;
  const behind = knownAgents(b).some(
    (a) => coverAgainst(b.map, e, a.seenAt ?? a).cover === COVER_HALF,
  );
  if (behind && (e.tu - TU_COST.stance >= snap || e.tu < snap)) crouch(e, true);
}

/**
 * The best target from a spot: the highest chance to hit (never through a comrade or the
 * prisoner); by the difficulty (squad.ts CRAFT), the pod's focus and the hurt count for more,
 * and one the side has attacked as often as it may this turn only when there's nobody else.
 */
function bestTarget(b: Battle, e: Unit, from: Pt3): { unit: Unit; chance: number } | null {
  const c = craftOf(b);
  const focus = ordersOf(b, e).focus;
  let best: { unit: Unit; chance: number; value: number } | null = null;
  for (const a of marksOf(b)) {
    if (friendInLine(b, e.side, from, a)) continue;
    if (!sees(b, aimingFrom(e, from), a, a)) continue;
    const o = oddsAgainst(b, e, a, from);
    const value =
      o.chance +
      (o.flanked ? 15 : 0) +
      (a.id === focus ? c.focusBonus : 0) +
      (a.hp < a.maxHp ? c.focusBonus : 0) -
      (capped(b, a) ? 1000 : 0);
    if (!best || value > best.value) best = { unit: a, chance: o.chance, value };
  }
  return best;
}

/** How much better a spot must be for it to move there, with the team in sight: a pod's cover
 *  stays put unless it's much better. */
const stayFor = (b: Battle, e: Unit) => (ordersOf(b, e).part === "cover" ? 25 : 10);

/** Where it closes in with nobody in sight: a flanker round the side first (squad.ts), till
 *  it's there or the team is near; anyone else as closeOn says. */
function huntTo(b: Battle, e: Unit): Pt3[] {
  const o = ordersOf(b, e);
  const to = closeOn(b, e);
  if (o.part !== "flank" || !o.via || !to.length) return to;
  const near = Math.min(...to.map((g) => distance(g, e)));
  return distance(e, o.via) > 2 && near > FLANK_CLOSE ? [o.via] : to;
}

/** What standing in the daylight is worth to a vampire choosing a spot: the bite, and no healing. */
const SUN_SPOT = 15;
const sunlit = (b: Battle, e: Unit, p: Pt3) =>
  e.kind === "vampire" && !traits(b).sunproof && inSun(b, { ...p, kind: e.kind });
/** A late house's vampires (INDOORS_FROM) never step into the daylight: they wait indoors. */
const indoors = (b: Battle, e: Unit) =>
  e.kind === "vampire" && !b.night && (b.threat?.level ?? 1) >= INDOORS_FROM;
const sunCost = (b: Battle, e: Unit, p: Pt3) =>
  sunlit(b, e, p) ? (indoors(b, e) ? 1000 : SUN_SPOT) : 0;

/** How good a spot is: the best shot from it, less how exposed it is (×`care`) to every known agent
 *  who can see it, less the sun's cost to a vampire. */
function score(b: Battle, e: Unit, p: Pt3, care = 1): number {
  return spotValue(b, e, p, care) - sunCost(b, e, p) - wayCost(b, e, p);
}

/**
 * What the house's way (ways.ts) makes of a spot, taken off its worth: bunching up with its pod
 * (the pod's planned spots count: podTurn stands each where it's going), a raider far from the
 * nearest agent, a vampire of the mind too near the team.
 */
function wayCost(b: Battle, e: Unit, p: Pt3): number {
  const way = wayOf(b);
  let cost = 0;
  if (way.spread) {
    const near = b.units.filter(
      (u) =>
        u !== e &&
        u.side === "enemy" &&
        u.pod === e.pod &&
        active(u) &&
        u.z === p.z &&
        distance(u, p) <= SPREAD,
    ).length;
    cost += near * way.spread;
  }
  const to = goals(b);
  if (!to.length) return cost;
  const d = Math.min(...to.map((g) => distance(g, p)));
  if (way.rush && isThrall(e)) cost += way.rush * Math.max(0, d - RUSH_RANGE);
  if (way.stayBack && tierOf(e).vampire)
    cost += way.stayBack.per * Math.max(0, way.stayBack.range - d);
  return cost;
}

function spotValue(b: Battle, e: Unit, p: Pt3, care: number): number {
  const flank =
    (wayOf(b).flank ?? 0) + (ordersOf(b, e).part === "flank" ? craftOf(b).flankBonus : 0);
  let shot = 0;
  let exposure = 0;
  let seen = 0;
  for (const a of knownAgents(b)) {
    if (!sees(b, watcher(a), p)) continue;
    seen++;
    const c = coverAgainst(b.map, p, a);
    exposure += c.flanked || !c.cover ? 30 : 30 - COVER_PENALTY[c.cover]! * 0.6;
    if (sees(b, aimingFrom(e, p), a)) {
      const o = oddsAgainst(b, e, a, p);
      shot = Math.max(shot, o.chance + (o.flanked ? flank : 0));
    }
  }
  if (!seen) return 0;
  return shot - exposure * care;
}

function bestSpot(
  b: Battle,
  e: Unit,
  budget: number,
  care = 1,
): { path: Pt3[]; score: number; cost: number } | null {
  const r = reach(b, e, budget);
  // Each spot as it judges it (misjudged, by the difficulty); it picks among the best few.
  const spots: { i: number; score: number }[] = [];
  for (const [i] of r.cost) {
    const p = fromIdx(b.map, i);
    if (!canStand(b, p) && !(p.x === e.x && p.y === e.y && p.z === e.z)) continue;
    spots.push({ i, score: score(b, e, p, care) + misjudge(b, e, i) });
  }
  if (!spots.length) return null;
  spots.sort((x, y) => y.score - x.score || x.i - y.i);
  const k = Math.min(craftOf(b).pick, spots.length);
  const best = spots[Math.floor(jitter(b, "spot", e.id) * k)]!;
  const to = fromIdx(b.map, best.i);
  const path = pathTo(b, r, to);
  return path && path.length ? { path, score: best.score, cost: tuTo(b, r, to)! } : null;
}

/**
 * A move toward the nearest of `goals`, as far as `budget` TU allow
 * (exported for test bots): the way is planned on the grid across the whole
 * map, then walked as far along it as an any-angle move within the budget
 * reaches.
 */
export function approachTo(
  b: Battle,
  e: Unit,
  goals: Pt3[],
  budget: number,
): { path: Pt3[]; cost: number } | null {
  if (!goals.length || budget <= 0) return null;
  const full = reach(b, e, 9999, false);
  // The cheapest free tile beside a goal, on its level; failing that, the one nearest a goal as the crow flies.
  let goal: { i: number; d: number } | null = null;
  let fallback: { i: number; d: number } | null = null;
  for (const [i, c] of full.cost) {
    const p = fromIdx(b.map, i);
    if (!canStand(b, p) && !(p.x === e.x && p.y === e.y && p.z === e.z)) continue;
    const near = Math.min(...goals.map((a) => distance(a, p)));
    if (goals.some((a) => adjacent(b.map, p, a)) && (!goal || c < goal.d)) goal = { i, d: c };
    if (!fallback || near < fallback.d) fallback = { i, d: near };
  }
  goal ??= fallback;
  if (!goal) return null;
  const way = pathTo(b, full, fromIdx(b.map, goal.i)) ?? [];
  // The farthest tile along the way that a move this turn reaches, and that's free to stand on.
  const near = reach(b, e, budget);
  // Waiting indoors: it goes no further than the last tile before the sun.
  const sun = indoors(b, e) ? way.findIndex((p) => sunlit(b, e, p)) : -1;
  for (let k = (sun < 0 ? way.length : sun) - 1; k >= 0; k--) {
    const p = way[k]!;
    const c = tuTo(b, near, p);
    if (c === undefined || c > budget || !canStand(b, p)) continue;
    const path = pathTo(b, near, p);
    return path?.length ? { path, cost: c } : null;
  }
  return null;
}

/** The agent a vampire with a will would bend now: the weakest-willed it knows of and sees within
 *  reach (null: it can't, or has no one to). */
function bender(b: Battle, e: Unit): Unit | null {
  if (
    e.will <= 0 ||
    isFeral(e) ||
    (e.dominatedOnce && !e.elder) ||
    (e.elder && e.willTurn !== undefined && b.turn - e.willTurn < ELDER_WILL_EVERY) ||
    e.tu < tuCost("aimed")
  )
    return null;
  const marks = knownAgents(b).filter(
    (a) =>
      a.kind !== "drone" &&
      !a.dominated &&
      distance(a, e) <= DOMINATE_RANGE &&
      sees(b, { ...e, facing: undefined }, a),
  );
  return marks.sort((x, y) => x.faith - y.faith)[0] ?? null;
}

/** The odds a vampire's will overcomes an agent's Faith: will + d40 against Faith + d40. */
export function dominateChance(will: number, faith: number): number {
  let wins = 0;
  for (let a = 1; a <= 40; a++) for (let f = 1; f <= 40; f++) if (will + a > faith + f) wins++;
  return wins / 1600;
}

/**
 * A feral (or any vampire with only claws), alerted. Hurt below 30% with an
 * agent in sight of it: it falls back out of sight. An agent it can reach:
 * it closes and strikes while the TU last. Else a mind to bend, once (the
 * elder every other turn). Else it closes on where they were seen, from cover to
 * cover: the reachable spot nearer them that the fewest of them see. With
 * nobody known: it goes to look where it was sent, or holds.
 */
function feral(b: Battle, e: Unit): BattleEvent[] {
  if (shaken(b, e)) return retreat(b, e);
  const struck = claw(b, e);
  if (struck) return struck;
  const bent = dominate(b, e);
  if (bent) return bent;
  if (e.post) return [];
  if (!closeOn(b, e).length) return e.suspect ? investigate(b, e, e.tu) : scan(b, e);
  const step = feralStep(b, e);
  e.tu = 0;
  return step ? walk(b, e, step.path) : [];
}

/** A feral's way toward them: the reachable spot nearer them that the fewest of them see; with
 *  nowhere better under cover, straight at them. It takes the whole turn (`cost`: all its TU). */
function feralStep(b: Battle, e: Unit): { path: Pt3[]; cost: number } | null {
  const to = closeOn(b, e);
  if (!to.length) return null;
  const r = reach(b, e, e.tu);
  const d0 = Math.min(...to.map((g) => distance(g, e)));
  let best: { p: Pt3; v: number } | null = null;
  for (const [i] of r.cost) {
    const p = fromIdx(b.map, i);
    if (!canStand(b, p)) continue;
    const d = Math.min(...to.map((g) => distance(g, p)));
    const seen = to.filter((g) => sees(b, watcher(g), p)).length;
    const v = (d0 - d) * 3 - seen * 12 - sunCost(b, e, p);
    if (!best || v > best.v) best = { p, v };
  }
  if (!best || best.v <= 0) {
    const step = approachTo(b, e, to, e.tu);
    return step ? { path: step.path, cost: e.tu } : null;
  }
  const path = pathTo(b, r, best.p);
  return path?.length ? { path, cost: e.tu } : null;
}

/** Claws: if an agent it knows of is in reach this turn, close and strike while the TU last. */
function claw(b: Battle, e: Unit): BattleEvent[] | null {
  const plan = clawPlan(b, e);
  if (!plan) return null;
  const { best, r } = plan;
  const events: BattleEvent[] = [];
  const blow = tuCost("melee");
  if (best.cost > 0) {
    const path = pathTo(b, r, best.p)!;
    e.tu -= best.cost;
    events.push(...walk(b, e, path));
    if (!active(e) || !active(best.a)) return events;
  }
  while (e.tu >= blow && active(e) && active(best.a) && !b.result) {
    e.tu -= blow;
    tally(b, best.a);
    events.push(...attack(b, e, best.a));
  }
  return events;
}

/** The agent it can strike this turn, and the tile it strikes from (null: none in reach). */
function clawPlan(b: Battle, e: Unit) {
  const blow = tuCost("melee");
  const r = reach(b, e, e.tu - blow);
  // A free tile next to an agent, cheapest first.
  let best: { p: Pt3; a: Unit; cost: number } | null = null;
  for (const a of marksOf(b)) {
    if (adjacent(b.map, e, a)) {
      best = { p: e, a, cost: 0 };
      break;
    }
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const p = { x: a.x + dx, y: a.y + dy, z: a.z };
        if (!dx && !dy) continue;
        const c = tuTo(b, r, p);
        if (c === undefined || !canStand(b, p) || !adjacent(b.map, p, a)) continue;
        // A guard strikes only from beside its post.
        if (
          e.post &&
          (p.z !== e.post.z || Math.max(Math.abs(p.x - e.post.x), Math.abs(p.y - e.post.y)) > 1)
        )
          continue;
        if (!best || c < best.cost) best = { p, a, cost: c };
      }
  }
  if (!best || e.tu < best.cost + blow) return null;
  return { best, r };
}

/**
 * A vampire with a will bends a mind: once a battle (the elder every other
 * turn, ELDER_WILL_EVERY), the weakest-willed agent it knows of and sees
 * within reach. It takes the rest of the turn. Null if it doesn't try.
 */
function dominate(b: Battle, e: Unit): BattleEvent[] | null {
  const mark = bender(b, e);
  if (!mark) return null;
  e.dominatedOnce = true;
  e.willTurn = b.turn;
  e.tu = 0;
  e.hidden = false;
  face(e, mark);
  // Pheromone blockers break a one-compound house's hold outright.
  if (b.mods.blockers && weak(b, "one-compound"))
    return [
      { kind: "status", unit: mark.id, text: "Resists the will", seen: true },
      ...notice(b, "one-compound", e, "Its will breaks on the blockers"),
    ];
  const will = Math.max(0, e.will - (b.mods.will ?? 0));
  const won = battleRng(b).next() < dominateChance(will, mark.faith);
  if (won) {
    mark.dominated = true;
    mark.overwatch = false;
  }
  return [
    { kind: "status", unit: mark.id, text: won ? "Dominated!" : "Resists the will", seen: true },
  ];
}
