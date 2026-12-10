// Doors and what breaks: opening doors, breaking glass and fences (map.ts EDGE_INFO).
import { DRONE_ONLY } from "./drones";
import {
  breaks,
  breakDoor,
  doorBroken,
  doorStyleAt,
  doorUnit,
  glassDoor,
  isDoor,
  E,
  edgeAt,
  edgeFree,
  edgeSkinAt,
  EDGE_INFO,
  setEdge,
  walkable,
  type Pt3,
} from "./map/map";
import { type Crossing } from "./rules";
import { fenceAround } from "./map/fences";
import { type Battle, type Unit, type BattleEvent, seenByAgents, TU_COST } from "./battle";
import { type CommandError, holding, short } from "./commands";
import { face, wakeWhoSpots } from "./movement";

/** The same edge, named from its west or north tile (dx, dy ≥ 0). */
export const canonical = (c: Crossing): Crossing =>
  c.dx < 0 || c.dy < 0
    ? { x: c.x + c.dx, y: c.y + c.dy, z: c.z, dx: Math.abs(c.dx), dy: Math.abs(c.dy) }
    : { x: c.x, y: c.y, z: c.z, dx: c.dx, dy: c.dy };

/**
 * Opens a closed door for good (no one shuts it again), the whole of it (a
 * roller or sliding door two tiles wide goes up or apart as one). The team
 * sees it open if an agent sees either side.
 */
export function openDoor(b: Battle, u: Unit, c: Crossing): BattleEvent[] {
  const m = b.map;
  const k = canonical(c);
  const d = doorUnit(m, k.x, k.y, k.z, k.dx, k.dy);
  const more: Crossing[] = [];
  for (let i = 0; i < d.w; i++) {
    const e = { x: d.x + d.ax * i, y: d.y + d.ay * i, z: k.z, dx: k.dx, dy: k.dy };
    if (edgeAt(m, e.x, e.y, e.z, e.dx, e.dy) !== E.SHUT && (e.x !== k.x || e.y !== k.y)) continue;
    setEdge(m, e.x, e.y, e.z, e.dx, e.dy, E.DOOR, edgeSkinAt(m, e.x, e.y, e.z, e.dx, e.dy));
    if (e.x !== k.x || e.y !== k.y) more.push(e);
  }
  const far = { x: c.x + c.dx, y: c.y + c.dy, z: c.z };
  const seen = u.side === "agent" || seenByAgents(b, c) || seenByAgents(b, far);
  return [{ kind: "door", unit: u.id, at: k, ...(more.length ? { more } : {}), seen }];
}

/**
 * Closed doors this unit can open where it stands: one on an edge of its
 * own tile, or, posted up beside a doorway against the wall, one on the
 * next tile along the wall (on the same side).
 */
export function doorsInReach(b: Battle, u: Pt3): Crossing[] {
  const m = b.map;
  const out = new Map<string, Crossing>();
  for (const [ox, oy] of [
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    const t = { x: u.x + ox, y: u.y + oy, z: u.z };
    if ((ox || oy) && (!walkable(m, t.x, t.y, t.z) || !edgeFree(m, u.x, u.y, u.z, ox, oy)))
      continue;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      if (dx * ox + dy * oy !== 0) continue; // beside it: the door faces across the way stepped
      if (edgeAt(m, t.x, t.y, t.z, dx, dy) !== E.SHUT) continue;
      const c = canonical({ ...t, dx, dy });
      out.set(`${c.x},${c.y},${c.z},${c.dx},${c.dy}`, c);
    }
  }
  return [...out.values()];
}

export function commandOpenDoor(b: Battle, u: Unit, c: Crossing): BattleEvent[] | CommandError {
  if (u.kind === "drone") return DRONE_ONLY;
  if (b.result) return "The battle is over";
  const tired = holding(u) ?? short(u, TU_COST.door);
  if (tired) return tired;
  const k = canonical(c);
  if (
    !doorsInReach(b, u).some(
      (d) => d.x === k.x && d.y === k.y && d.z === k.z && d.dx === k.dx && d.dy === k.dy,
    )
  )
    return "No closed door within reach";
  u.tu -= TU_COST.door;
  face(u, { x: k.x + k.dx / 2, y: k.y + k.dy / 2, z: k.z });
  const events = openDoor(b, u, k);
  if (u.side === "agent") events.push(...wakeWhoSpots(b, u));
  return events;
}

/**
 * Breaks edges (a round through or into them, a blast, a fire), struck from
 * `from`: each becomes what its rules say (a window its sill, a glass wall
 * or a fence open ground), a glass door an empty doorway (the whole door,
 * two tiles wide), a fence the whole piece it's part of (both its tiles).
 * Edges that don't break are passed over.
 */
export function breakEdges(b: Battle, struck: Crossing[], from: Pt3): BattleEvent[] {
  if (!struck.length) return [];
  const out = new Map<string, Crossing>();
  for (const c of struck) {
    if (glassDoor(b.map, c.x, c.y, c.z, c.dx, c.dy)) {
      for (const e of breakDoor(b.map, c.x, c.y, c.z, c.dx, c.dy)) out.set(key(e), e);
      continue;
    }
    const k = edgeAt(b.map, c.x, c.y, c.z, c.dx, c.dy);
    const into = EDGE_INFO[k].breaks?.into;
    if (into === undefined) continue;
    for (const p of fenceAround(b.map, c)) {
      if (edgeAt(b.map, p.x, p.y, p.z, p.dx, p.dy) !== k) continue;
      setEdge(b.map, p.x, p.y, p.z, p.dx, p.dy, into, edgeSkinAt(b.map, p.x, p.y, p.z, p.dx, p.dy));
      const e = canonical(p);
      out.set(key(e), e);
    }
  }
  if (!out.size) return [];
  return [{ kind: "break", edges: [...out.values()], from: { x: from.x, y: from.y, z: from.z } }];
}

const key = (c: Crossing) => `${c.x},${c.y},${c.z},${c.dx},${c.dy}`;
const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/**
 * The edges on the sides of these tiles that a fire ("hit") or a blast
 * breaks: glass, windows, shut glass doors, fences (a blast tears wire too).
 */
export function brittleAround(b: Battle, tiles: Pt3[], by: "hit" | "blast"): Crossing[] {
  const out = new Map<string, Crossing>();
  for (const q of tiles)
    for (const [dx, dy] of SIDES)
      if (
        breaks(edgeAt(b.map, q.x, q.y, q.z, dx, dy), by) ||
        glassDoor(b.map, q.x, q.y, q.z, dx, dy)
      ) {
        const c = canonical({ ...q, dx, dy });
        out.set(key(c), c);
      }
  return [...out.values()];
}

/** The doors, open or shut and not yet broken, on the sides of these tiles (a blast's reach). */
export function doorsAround(b: Battle, tiles: Pt3[]): Crossing[] {
  const out = new Map<string, Crossing>();
  for (const q of tiles)
    for (const [dx, dy] of SIDES)
      if (
        isDoor(edgeAt(b.map, q.x, q.y, q.z, dx, dy)) &&
        !doorBroken(b.map, q.x, q.y, q.z, dx, dy)
      ) {
        const c = canonical({ ...q, dx, dy });
        out.set(key(c), c);
      }
  return [...out.values()];
}

/**
 * Breaks doors (a blast, a shotgun's load), struck from `from`: each an open
 * doorway for good, the whole of a door two tiles wide; its glass, if any,
 * shattered with it.
 */
export function smash(b: Battle, doors: Crossing[], from: Pt3): BattleEvent[] {
  const out = new Map<string, Crossing>();
  const glass = new Map<string, Crossing>();
  for (const c of doors) {
    const style = doorStyleAt(b.map, c.x, c.y, c.z, c.dx, c.dy);
    const shut = edgeAt(b.map, c.x, c.y, c.z, c.dx, c.dy) === E.SHUT;
    for (const e of breakDoor(b.map, c.x, c.y, c.z, c.dx, c.dy))
      (style === "slide" && shut ? glass : out).set(key(e), e);
  }
  const at = { x: from.x, y: from.y, z: from.z };
  return [
    ...(out.size ? [{ kind: "smash" as const, doors: [...out.values()], from: at }] : []),
    ...(glass.size ? [{ kind: "break" as const, edges: [...glass.values()], from: at }] : []),
  ];
}
