// Movement: where a unit can reach for its TU, paths, walking, and being spotted on the way.
import {
  idx,
  inBounds,
  indoors,
  neighbours,
  shutBetween,
  walkable,
  type BattleMap,
  type Pt3,
} from "./map/map";
import { cellsAlong, flat, walkLine } from "./map/path";
import { adjacent, distance, lineOfSight, WEAPONS } from "./rules";
import {
  type Battle,
  type Unit,
  burning,
  traits,
  onMap,
  TU_PER_TILE,
  DRONE,
  CROUCH,
  TU_COST,
  unitAt,
  type BattleEvent,
  enemies,
  active,
  seenByAgents,
  hostile,
  sees,
  reactCost,
  reactMode,
  detects,
  agents,
  asleep,
  notice,
  friendInLine,
  spotEvidence,
  unitProfile,
  surveyStep,
} from "./battle";
import type { DifficultyId } from "../data/difficulty";
import { openDoor } from "./doors";
import { attack, burst } from "./harm";
import { contact, flyReach } from "./drones";

export interface Reach {
  /** TU to reach each tile index. */
  cost: Map<number, number>;
  /** Where the straight leg into each tile starts (any-angle: not always a neighbour). */
  prev: Map<number, number>;
}

/**
 * A step between neighbours, in tiles: 1 straight, 1.5 diagonal; 2 up or down
 * a stair tile, 3 a climb; a flight of stairs (foot to head, 3 or more tiles
 * apart) its length and one more.
 */
const stepCost = (a: Pt3, b: Pt3) => {
  if (a.z === b.z) return a.x !== b.x && a.y !== b.y ? 1.5 : 1;
  const d = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  return d === 0 ? 2 : d >= 3 ? d + 1 : 3;
};

/** May this unit step onto this tile? Enemies keep out of fire; vampires keep out of the UV, and by
 *  day keep indoors until they're hunting (then the sun bites and they don't heal, but they come). */
function allowed(b: Battle, u: Unit, p: Pt3): boolean {
  if (u.side === "enemy" && burning(b, p)) return false;
  if (u.kind === "vampire" && b.uv?.[idx(b.map, p.x, p.y, p.z)]) return false;
  if (u.kind === "vampire" && !u.alerted && !b.night && !traits(b).sunproof && !indoors(b.map, p))
    return false;
  return true;
}

/**
 * Where a unit can walk within `budget` TU: Theta*, a Dijkstra flood whose
 * legs run straight from a tile's parent wherever the walk is clear, so
 * costs are the distance really walked, not a zigzag across tile centres.
 * Every other unit on the map blocks its tile, friend or foe; vampires walk as anyone does (no
 * climbing: up and down only by the stairs). `anyAngle` off
 * gives the plain grid flood (cheaper, for the AI's long-range plans).
 */
export function reach(b: Battle, u: Unit, budget = u.tu, anyAngle = true): Reach {
  // A drone flies (drones.ts).
  if (u.kind === "drone") return flyReach(b, u, budget);
  const m = b.map;
  const cost = new Map<number, number>();
  const prev = new Map<number, number>();
  const start = idx(m, u.x, u.y, u.z);
  cost.set(start, 0);
  const blocked = new Set<number>();
  for (const o of b.units) if (onMap(o) && o !== u) blocked.add(idx(m, o.x, o.y, o.z));
  const tile = TU_PER_TILE * (u.crouched ? CROUCH.move : 1);
  // May a straight walk pass over a tile? Asked many times of each, so remembered (0: not asked yet, 1: no, 2: yes).
  const asked = new Uint8Array(m.w * m.h * m.levels);
  const clear = Array.from({ length: m.levels }, (_, z) => (x: number, y: number) => {
    if (!inBounds(m, x, y, z)) return false;
    const i = idx(m, x, y, z);
    return (
      (asked[i] ||=
        walkable(m, x, y, z) && !blocked.has(i) && allowed(b, u, { x, y, z }) ? 2 : 1) === 2
    );
  });
  const open = new Heap();
  open.push(0, start);
  while (open.size) {
    const [c, i] = open.pop();
    if (c > (cost.get(i) ?? Infinity)) continue;
    const p = fromIdx(m, i);
    const pi = prev.get(i);
    const par = pi === undefined ? null : fromIdx(m, pi);
    for (const n of neighbours(m, p)) {
      const j = idx(m, n.x, n.y, n.z);
      if (blocked.has(j) || !allowed(b, u, n)) continue;
      // Straight from the parent, if the walk is clear and on one level; else via this tile.
      let from = i,
        nc = c + stepCost(p, n) * tile + (shutBetween(m, p, n) ? TU_COST.door : 0);
      const known = (cost.get(j) ?? Infinity) - 1e-9;
      if (anyAngle && par && par.z === p.z && n.z === p.z) {
        const via = cost.get(pi!)! + flat(par, n) * tile;
        // (The walk itself is the dear part: only looked at when it would matter.)
        if (via <= nc && via <= budget + 1e-6 && via < known && walkLine(m, par, n, clear[n.z]!))
          ((from = pi!), (nc = via));
      }
      if (nc > budget + 1e-6 || nc >= known) continue;
      cost.set(j, nc);
      prev.set(j, from);
      open.push(nc, j);
    }
  }
  return { cost, prev };
}

/** A binary min-heap of (cost, tile index), for Dijkstra on the bigger maps. */
class Heap {
  private readonly k: number[] = [];
  private readonly v: number[] = [];
  get size() {
    return this.k.length;
  }
  push(key: number, val: number) {
    const { k, v } = this;
    let i = k.length;
    k.push(key);
    v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p]! <= key) break;
      k[i] = k[p]!;
      v[i] = v[p]!;
      i = p;
    }
    k[i] = key;
    v[i] = val;
  }
  pop(): [number, number] {
    const { k, v } = this;
    const top: [number, number] = [k[0]!, v[0]!];
    const lk = k.pop()!,
      lv = v.pop()!;
    if (k.length) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1,
          r = l + 1;
        let m = i;
        let mk = lk;
        if (l < k.length && k[l]! < mk) ((m = l), (mk = k[l]!));
        if (r < k.length && k[r]! < mk) m = r;
        if (m === i) break;
        k[i] = k[m]!;
        v[i] = v[m]!;
        i = m;
      }
      k[i] = lk;
      v[i] = lv;
    }
    return top;
  }
}

export function fromIdx(m: BattleMap, i: number): Pt3 {
  const x = i % m.w;
  const y = Math.floor(i / m.w) % m.h;
  const z = Math.floor(i / (m.w * m.h));
  return { x, y, z };
}

/** The way to a tile: the corner points of its straight legs (not the start), or null if out of reach. */
export function pathTo(b: Battle, r: Reach, to: Pt3): Pt3[] | null {
  const m = b.map;
  let i = idx(m, to.x, to.y, to.z);
  if (!r.cost.has(i)) return null;
  const out: Pt3[] = [];
  while (r.prev.has(i)) {
    out.unshift(fromIdx(m, i));
    i = r.prev.get(i)!;
  }
  return out;
}

/** TU a reached tile costs (rounded up: what a move there takes), or undefined out of reach. */
export const tuTo = (b: Battle, r: Reach, p: Pt3): number | undefined => {
  const c = r.cost.get(idx(b.map, p.x, p.y, p.z));
  return c === undefined ? undefined : Math.ceil(c - 1e-6);
};

/** Every tile a walk along these legs enters, in order, each marked if it's a corner of the path. */
export function tilesAlong(from: Pt3, path: Pt3[]): { p: Pt3; corner: boolean }[] {
  const out: { p: Pt3; corner: boolean }[] = [];
  let prev = from;
  for (const q of path) {
    const cells = cellsAlong(prev, q);
    cells.forEach((c, k) => out.push({ p: c, corner: k === cells.length - 1 }));
    prev = q;
  }
  return out;
}

/** The TU a path costs from `from` (straight legs by distance; stairs and climbs by their step). */
function pathCost(from: Pt3, path: Pt3[]): number {
  let c = 0,
    prev = from;
  for (const p of path) {
    c += (p.z === prev.z ? flat(prev, p) : stepCost(prev, p)) * TU_PER_TILE;
    prev = p;
  }
  return c;
}

/** Can a unit end a move here (walkable, nobody standing or lying there)? */
export const canStand = (b: Battle, p: Pt3) =>
  inBounds(b.map, p.x, p.y, p.z) && walkable(b.map, p.x, p.y, p.z) && !unitAt(b, p);

export const face = (u: Unit, to: Pt3) => {
  if (to.x !== u.x || to.y !== u.y) u.facing = Math.atan2(to.y - u.y, to.x - u.x);
};

/**
 * Walks a unit along a path (straight legs), tile by tile. Reaction fire comes
 * at it as it comes into view, while the watcher has the TU for a snap shot
 * (once per watcher per move); a hit can stop it dead. Enemies who spot an
 * agent wake up. An agent who sees an enemy the team hadn't seen stops on
 * that tile; given `charged` (the TU the whole move was paid), the TU of the
 * rest of the way come back.
 */
export function walk(
  b: Battle,
  u: Unit,
  path: Pt3[],
  charged?: number,
  /** Who has already fired at it on this move (moveTogether walks a move a tile at a time). */
  fired = new Set<string>(),
): BattleEvent[] {
  const events: BattleEvent[] = [];
  const start: Pt3 = { x: u.x, y: u.y, z: u.z };
  const walked: Pt3[] = [];
  const known =
    u.side === "agent"
      ? new Set(
          enemies(b)
            .filter((e) => active(e) && seenByAgents(b, e, e))
            .map((e) => e.id),
        )
      : null;
  let seg: Pt3[] = [];
  const seen = (p: Pt3) => u.side === "agent" || seenByAgents(b, p, u);
  let segSeen = seen(u);
  const flush = () => {
    if (seg.length)
      events.push({
        kind: "move",
        unit: u.id,
        path: seg,
        seen: segSeen,
        ...(u.crouched ? { crouched: true } : {}),
      });
    seg = [];
    segSeen = seen(u);
  };
  let at: Pt3 = start,
    shown: Pt3 = start,
    doors = 0;
  const same = (a: Pt3, c: Pt3) => a.x === c.x && a.y === c.y && a.z === c.z;
  // Where the team last heard this unit's steps (unseen), for one marker at the end.
  let heardAt: Pt3 | null = null;
  for (const { p, corner } of tilesAlong(u, path)) {
    // A closed door on the way: walk up to it, open it, go on.
    if (shutBetween(b.map, at, p)) {
      const last = seg.at(-1) ?? shown;
      if (!same(last, at)) (seg.push({ ...at }), walked.push({ ...at }));
      shown = seg.at(-1) ?? shown;
      flush();
      events.push(...openDoor(b, u, { ...at, dx: p.x - at.x, dy: p.y - at.y }));
      doors++;
    }
    at = p;
    face(u, p);
    u.x = p.x;
    u.y = p.y;
    u.z = p.z;
    if (corner) (seg.push({ ...p }), walked.push({ ...p }));
    if (seen(p)) segSeen = true;
    // Reaction fire from the other side.
    for (const w of b.units) {
      if (fired.has(w.id) || !active(w) || !w.overwatch || !hostile(w, u) || !sees(b, w, u, u))
        continue;
      const melee = !!WEAPONS[w.weapon].melee;
      if (melee ? !adjacent(b.map, w, u) : WEAPONS[w.weapon].clip && w.ammo <= 0) continue;
      // Not through a friend (or the prisoner).
      if (!melee && friendInLine(b, w.side, w, u)) continue;
      if (!corner) seg.push({ ...p });
      shown = p;
      flush();
      fired.add(w.id);
      // In the mode last chosen, at its cost: an aimed shot, or a whole burst.
      const mode = reactMode(w);
      w.tu -= reactCost(w);
      if (w.tu < reactCost(w)) w.overwatch = false;
      events.push(
        ...(mode === "burst" && WEAPONS[w.weapon].burst
          ? burst(b, w, u, true)
          : attack(b, w, u, true, mode === "burst" ? "snap" : mode)),
      );
      if (!active(u)) return events;
    }
    // An FPV touching an enemy goes off: it flew into one, or one walked into it.
    const touched = contact(b, u);
    if (touched.length) {
      if (!corner) seg.push({ ...p });
      shown = p;
      flush();
      events.push(...touched);
      if (!active(u)) return events;
    }
    if (u.side === "agent") events.push(...wakeWhoSpots(b, u));
    else events.push(...look(b, u));
    if (sound(b, p, stepSound(u), u)) heardAt = p;
    // A dud's leavings, a den's phones and laptops: an agent stepping on them takes them (no time: as they pass).
    if (u.kind === "agent" && (b.evidence || b.devices)) {
      spotEvidence(b, u);
      const at = (e: { x: number; y: number; z: number; found: boolean }) =>
        !e.found && e.x === p.x && e.y === p.y && e.z === p.z;
      const ev = b.evidence?.find(at) ?? b.devices?.find(at);
      if (ev) {
        if (!corner) seg.push({ ...p });
        shown = p;
        flush();
        ev.found = true;
        const phones = b.devices?.includes(ev);
        events.push({
          kind: "status",
          unit: u.id,
          text: phones ? "Took their phones" : "Found something",
          seen: true,
        });
      }
    }
    // An agent with free hands picks up a crate on the way.
    if (u.kind === "agent" && !u.carrying) {
      const crate = b.loot.find((l) => !l.by && l.x === p.x && l.y === p.y && l.z === p.z);
      if (crate) {
        if (!corner) seg.push({ ...p });
        shown = p;
        flush();
        crate.by = u.id;
        u.carrying = true;
        events.push({ kind: "status", unit: u.id, text: "Picked up a crate", seen: true });
      }
    }
    // Contact: an enemy comes into the team's view. Stop here.
    const spotted =
      known && enemies(b).find((e) => active(e) && !known.has(e.id) && seenByAgents(b, e, e));
    if (spotted && (p.x !== path.at(-1)!.x || p.y !== path.at(-1)!.y || p.z !== path.at(-1)!.z)) {
      const moves = events.filter(
        (e): e is Extract<BattleEvent, { kind: "move" }> => e.kind === "move",
      );
      const last = seg.at(-1) ?? moves.at(-1)?.path.at(-1);
      if (!last || last.x !== p.x || last.y !== p.y || last.z !== p.z) seg.push({ ...p });
      walked.push({ ...p });
      flush();
      if (charged !== undefined) {
        const used = Math.ceil(
          pathCost(start, walked) * (u.crouched ? CROUCH.move : 1) + doors * TU_COST.door - 1e-6,
        );
        u.tu += Math.max(0, charged - used);
      }
      events.push({ kind: "status", unit: u.id, text: "Contact", seen: true });
      return events;
    }
  }
  flush();
  if (heardAt) events.push(heardEvent(heardAt));
  return events;
}

/** A move made with others (moveTogether): who, the way, and the TU it was charged. */
export interface GroupMove {
  u: Unit;
  path: Pt3[];
  cost: number;
}

/**
 * Several units move at once (a pod into position: docs/design/tactical.md, Pods move as one).
 * Each is charged its move first; then the moves advance together, a tile each in turn, so
 * reaction fire, sight and sound happen in a fair order. One hit (it lost health on its way)
 * stops where it is and gets the TU of the way it didn't walk back; the rest go on. One whose next
 * tile is taken waits; after waiting MAX_WAIT rounds it stops there. Every move event carries
 * `group`, so the playback shows them together.
 */
export function moveTogether(b: Battle, moves: readonly GroupMove[], group: number): BattleEvent[] {
  const MAX_WAIT = 2;
  const events: BattleEvent[] = [];
  const legs = moves.map((m) => {
    m.u.tu -= m.cost;
    return {
      ...m,
      cells: tilesAlong(m.u, m.path).map((c) => c.p),
      k: 0,
      start: { x: m.u.x, y: m.u.y, z: m.u.z },
      walked: [] as Pt3[],
      doors: 0,
      waited: 0,
      done: false,
      fired: new Set<string>(),
    };
  });
  type Leg = (typeof legs)[number];
  const stop = (l: Leg) => {
    l.done = true;
    if (l.k >= l.cells.length || !active(l.u)) return;
    const used = pathCost(l.start, l.walked) + l.doors * TU_COST.door;
    l.u.tu += Math.max(0, Math.floor(l.cost - used));
  };
  while (legs.some((l) => !l.done)) {
    for (const l of legs) {
      if (l.done) continue;
      if (b.result || !active(l.u)) {
        l.done = true;
        continue;
      }
      const next = l.cells[l.k];
      if (!next) {
        l.done = true;
        continue;
      }
      const taken = b.units.some(
        (o) => o !== l.u && active(o) && o.x === next.x && o.y === next.y && o.z === next.z,
      );
      if (taken) {
        if (++l.waited > MAX_WAIT) stop(l);
        continue;
      }
      const hp = l.u.hp;
      for (const ev of walk(b, l.u, [next], undefined, l.fired)) {
        if (ev.kind === "move") ev.group = group;
        if (ev.kind === "door") l.doors++;
        events.push(ev);
      }
      l.walked.push(next);
      l.k++;
      if (l.u.hp < hp) stop(l);
    }
  }
  return events;
}

/** Enemies who see this agent find it (out of concealment); an unaware one wakes its pod. */
export function wakeWhoSpots(b: Battle, a: Unit): BattleEvent[] {
  surveyStep(b, a);
  const events: BattleEvent[] = [];
  // A civilian who sees one of ours is a witness: secrecy after, by the highest profile they saw.
  if (b.witnesses)
    for (const c of b.units) {
      if (c.kind !== "civilian" || !detects(b, c, a)) continue;
      const p = unitProfile(a);
      b.witnessProfile ??= {};
      b.witnessProfile[c.id] = Math.max(b.witnessProfile[c.id] ?? 0, p);
      if (b.witnesses.includes(c.id)) continue;
      b.witnesses.push(c.id);
      events.push({ kind: "status", unit: a.id, text: "Seen by a civilian", seen: true });
    }
  for (const e of enemies(b)) {
    if (!detects(b, e, a)) continue;
    events.push(...reveal(b, a, [e.pod]));
    if (!e.alerted) events.push(...alertPod(b, e.pod));
  }
  return events;
}

/** What an enemy sees of the team: every agent in its sight is found, and an unaware enemy's pod wakes. */
export function look(b: Battle, e: Unit): BattleEvent[] {
  surveyStep(b, e);
  if (e.side !== "enemy" || !active(e)) return [];
  const found = agents(b).filter((a) => detects(b, e, a));
  if (!found.length) return [];
  e.alertTurn = b.turn;
  // A patrol drone radios what it sees: every pod of the house learns of them, and wakes.
  if (e.kind === "drone") {
    const pods = [...new Set(enemies(b).map((u) => u.pod))];
    const events = found.flatMap((a) => reveal(b, a, pods));
    for (const pod of pods)
      if (enemies(b).some((u) => u.pod === pod && !u.alerted)) events.push(...alertPod(b, pod));
    return events;
  }
  const events = found.flatMap((a) => reveal(b, a, [e.pod]));
  if (!e.alerted) events.push(...alertPod(b, e.pod));
  return events;
}

/**
 * The pods in `pods` learn of agent `a` (they saw it, or heard or felt what
 * it did): it's out of concealment, and they last knew where it was now. No
 * pods, no harm: what nobody saw or heard gives nothing away.
 */
export function reveal(b: Battle, a: Unit, pods: number[]): BattleEvent[] {
  if (!pods.length || a.side !== "agent") return [];
  a.knownBy = [...new Set([...(a.knownBy ?? []), ...pods])];
  a.seenTurn = b.turn;
  a.seenAt = { x: a.x, y: a.y, z: a.z };
  if (!a.concealed) return [];
  a.concealed = false;
  return [{ kind: "status", unit: a.id, text: "Spotted!", seen: true }];
}

/**
 * An agent gives itself away by what it does at `at` (a shot, a throw): the
 * pods of every enemy that sees it, hears it (within `radius`), or is struck
 * by it learn of it.
 */
export function expose(
  b: Battle,
  a: Unit,
  at: Pt3,
  radius: number,
  struck: (Unit | null | undefined)[] = [],
): BattleEvent[] {
  const pods = enemies(b)
    .filter((e) => active(e) && (detects(b, e, a) || (radius > 0 && hears(b, e, at, radius))))
    .map((e) => e.pod);
  for (const t of struck) if (t?.side === "enemy") pods.push(t.pod);
  return reveal(b, a, pods);
}

/** Turns an agent must go unseen and unheard to be hidden again. */
export const HIDE_AFTER = 2;

/**
 * Found agents hide again: once every pod that knew of one is dead (bodies in
 * torpor still count: they rise), or once no enemy has seen or heard it for
 * HIDE_AFTER whole turns.
 */
export function rehide(b: Battle): BattleEvent[] {
  const events: BattleEvent[] = [];
  const pods = new Set(enemies(b).map((e) => e.pod));
  for (const a of agents(b)) {
    if (a.concealed || !a.knownBy) continue;
    a.knownBy = a.knownBy.filter((p) => pods.has(p));
    const stale = b.turn - (a.seenTurn ?? b.turn) > HIDE_AFTER;
    if (a.knownBy.length && !stale) continue;
    a.concealed = true;
    delete a.knownBy;
    delete a.seenTurn;
    delete a.seenAt;
    events.push({ kind: "status", unit: a.id, text: "Hidden again", seen: true });
  }
  return events;
}

/** A pod is alerted (or kept so): `at`, if given, is where it goes to look. */
export function alertPod(b: Battle, pod: number, at?: Pt3): BattleEvent[] {
  const events: BattleEvent[] = [];
  for (const e of enemies(b)) {
    if (e.pod !== pod || asleep(b, e)) continue;
    e.alertTurn = b.turn;
    if (at) e.suspect = { x: at.x, y: at.y, z: at.z, turn: b.turn };
    if (e.alerted) continue;
    e.alerted = true;
    events.push({ kind: "status", unit: e.id, text: "Alerted", seen: seenByAgents(b, e, e) });
  }
  return events;
}

/**
 * A comrade is hit or drops: every enemy that sees it happen is alerted, its
 * pod with it, and goes to look where it fell (a silent kill seen is no secret).
 */
export function witness(b: Battle, victim: Unit): BattleEvent[] {
  if (victim.side !== "enemy") return [];
  const events: BattleEvent[] = [];
  for (const e of enemies(b))
    if (e !== victim && active(e) && sees(b, e, victim)) events.push(...alertPod(b, e.pod, victim));
  return events;
}

// ---------------------------------------------------------------------------
// Sounds: everyone hears what's made within its reach (muffled where there's
// no line to it). The team is shown where it heard someone it can't see, not
// who; an enemy remembers where it last heard one of the team; a loud sound
// (unsuppressed gunfire, a blast) wakes every pod that hears it.

/** How far sounds carry, in tiles. Gunfire and blasts carry as far as the difficulty says (LOUD). */
export const SOUND = {
  /** A step: a thrall's, an agent's (less with Tradecraft: −1 a 40); a vampire's is soft. */
  step: 4,
  vampireStep: 2,
  /** Crouched: heard only next to the unit. */
  crouched: 1,
  /** A blow, a door. */
  blow: 3,
  door: 3,
  /** Through walls and floors, a sound carries this share as far. */
  muffled: 0.6,
};
export const LOUD: Record<DifficultyId, number> = { novice: 20, inquisitor: 25, grand: 30 };
export const loudness = (b: Battle) => LOUD[b.difficulty ?? "inquisitor"];

/** How far a unit's step is heard. */
export function stepSound(u: Unit): number {
  if (u.kind === "drone") return DRONE.sound;
  if (u.crouched) return SOUND.crouched;
  if (u.kind === "vampire") return SOUND.vampireStep;
  if (u.kind === "agent") return SOUND.step - Math.floor(Math.max(0, u.tradecraft) / 40);
  return SOUND.step;
}

/** Whether a sound of `radius` made at `at` reaches `p`. */
export const hears = (b: Battle, p: Pt3, at: Pt3, radius: number) => {
  const d = distance(p, at);
  return d <= radius * SOUND.muffled || (d <= radius && lineOfSight(b.map, p, at));
};

/**
 * A sound made at `at` (by `by`, if anyone in particular). The team marks
 * where it heard someone it doesn't see (b.heard); enemies note where they
 * heard one of the team (Unit.heard). True if the team heard `by` unseen.
 */
export function sound(b: Battle, at: Pt3, radius: number, by?: Unit, loud = false): boolean {
  if (radius <= 0) return false;
  let marked = false;
  if (by && by.side !== "agent" && !seenByAgents(b, by, by))
    if (agents(b).some((a) => hears(b, a, at, radius))) {
      (b.heard ??= {})[by.id] = { x: at.x, y: at.y, z: at.z };
      marked = true;
    }
  if (by?.side === "agent")
    for (const e of enemies(b))
      if (active(e) && hears(b, e, at, radius)) {
        e.heard = { x: at.x, y: at.y, z: at.z, turn: b.turn, ...(loud ? { loud } : {}) };
        if (e.alerted) e.alertTurn = b.turn;
      }
  return marked;
}

/** The marker for a sound the team heard (where, not who). */
export const heardEvent = (at: Pt3): BattleEvent => ({ kind: "heard", at: { ...at } });

/**
 * A loud sound (unsuppressed gunfire, a blast, a flashbang): heard far, and
 * every pod that hears it wakes; all but familiars (who won't chase gunfire)
 * go to look.
 */
export function noise(b: Battle, at: Pt3, by?: Unit): BattleEvent[] {
  const events: BattleEvent[] = [];
  const radius = loudness(b);
  if (sound(b, at, radius, by, true)) events.push(heardEvent(at));
  for (const e of enemies(b)) {
    if (!active(e) || e === by || !hears(b, e, at, radius)) continue;
    if (!e.alerted && asleep(b, e)) {
      events.push(...notice(b, "circadian", e, "Sleeps through it"));
      continue;
    }
    if (!e.alerted) events.push(...alertPod(b, e.pod));
    e.alertTurn = b.turn;
    if (e.tier !== "familiar") e.suspect = { x: at.x, y: at.y, z: at.z, turn: b.turn };
  }
  return events;
}
