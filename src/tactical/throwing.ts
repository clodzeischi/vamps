// A thrown grenade's flight (docs/design/tactical.md, "Throwing"): a lob from
// the hand that falls under gravity, followed a short step at a time through
// the map with the rounds' own tracer (ballistics.ts `trace`, as a rocket: it
// stops at chain-link and passes glass, breaking it). What it meets it bounces
// off: walls, closed doors, props, ceilings and floors, losing speed each time,
// until it comes to rest on a floor. Where there's no floor (a stairwell) it
// falls on to the level below.
//
// No dice: the flight the player is shown is the flight it takes. The thrower
// tries a few lobs, from a high one down to a flat one, and takes the highest
// that lands on the spot clean; if none does (round a corner, under a low
// ceiling, down a stairwell), the one that comes to rest nearest it.
//
// Space is metres, the renderer's frame (x east, y up, z south), as in ballistics.ts.
import { trace, toWorld, type M3 } from "./ballistics";
import { LEVEL_H, SLAB, TILE } from "./map/geometry";
import { inBounds, T, tileAt, type BattleMap, type Pt3 } from "./map/map";
import type { Crossing } from "./rules";

const G = 9.81;
/** The hand, above the thrower's floor. */
const HAND = 1.6;
/** Seconds a step. */
const DT = 0.01;
/** How long a flight is followed at most (seconds). */
const MAX_TIME = 6;
/** Bounces before it is let come to rest at the next floor it meets. */
const MAX_BOUNCES = 6;
/** Off a floor: what's kept of the speed into it, and along it. */
const FLOOR = { bounce: 0.2, slide: 0.25 };
/** Off a wall, a door, a prop, a ceiling. */
const WALL = { bounce: 0.45, slide: 0.8 };
/** Slower than this into a floor (m/s), it stays. */
const REST = 1.4;
/** How far off the spot an opening in a floor above it is tried (tiles), and how many are. */
const WELL = 2;
const MAX_WELL_AIMS = 6;
/** The lobs tried, as the height of the top of the arc over the higher end (metres); the first
 *  scales with the distance (a long throw goes up higher). */
const LOBS = (d: number) => [Math.min(4.5, Math.max(2.2, d * 0.32)), 1.4, 0.8, 0.4, 0.15];

export interface ThrowFlight {
  /** The way it went, from the hand to where it lies. */
  path: M3[];
  /** The tile it comes to rest on. */
  land: Pt3;
  /** How many times it bounced, and how many of those off something other than a floor. */
  bounces: number;
  caroms: number;
  /** Glass it went through (broken). */
  broke: Crossing[];
}

/** A tile a grenade can lie on (not inside a wall, a tall prop or thin air). */
function lies(m: BattleMap, q: Pt3): boolean {
  if (!inBounds(m, q.x, q.y, q.z)) return false;
  const t = tileAt(m, q.x, q.y, q.z);
  return t !== T.WALL && t !== T.HIGH && t !== T.VOID;
}

/** The tile a point is over, on the level whose floor it is on or above. */
const tileOf = (m: BattleMap, p: M3): Pt3 => ({
  x: Math.floor(p.x / TILE),
  y: Math.floor(p.z / TILE),
  z: Math.max(0, Math.min(m.levels - 1, Math.floor((p.y - SLAB + 0.25) / LEVEL_H))),
});

/** One lob, apex `lift` metres over the higher end, followed to where it lies. */
function fly(m: BattleMap, from: Pt3, to: Pt3, lift: number): ThrowFlight {
  const a = toWorld(from, HAND);
  const b = toWorld(to, 0);
  const top = Math.max(a.y, b.y) + lift;
  const up = Math.sqrt(2 * G * (top - a.y));
  const time = up / G + Math.sqrt((2 * (top - b.y)) / G);
  const v = { x: (b.x - a.x) / time, y: up, z: (b.z - a.z) / time };
  const p = { ...a };
  const path: M3[] = [{ ...p }];
  const broke: Crossing[] = [];
  let bounces = 0;
  let caroms = 0;
  let last: Pt3 = lies(m, from) ? { ...from } : { ...to };
  let stuck = 0;
  for (let t = 0; t < MAX_TIME; t += DT) {
    const next = {
      x: p.x + v.x * DT,
      y: p.y + v.y * DT - 0.5 * G * DT * DT,
      z: p.z + v.z * DT,
    };
    v.y -= G * DT;
    const d = { x: next.x - p.x, y: next.y - p.y, z: next.z - p.z };
    const len = Math.hypot(d.x, d.y, d.z);
    if (len < 1e-6) break;
    const dir = { x: d.x / len, y: d.y / len, z: d.z / len };
    const hit = trace(m, p, dir, [], "", true, len);
    broke.push(...hit.broke.filter((c) => !hit.door || c !== hit.door));
    if (hit.out) break;
    if (hit.clear) {
      Object.assign(p, next);
      path.push({ ...p });
      const q = tileOf(m, p);
      if (lies(m, q)) last = q;
      stuck = 0;
      continue;
    }
    // It met something: back to the last point short of it (the tracer stops a step past an edge or
    // into a floor; this step began clear of both), and bounce.
    const back = Math.max(0, Math.hypot(hit.at.x - p.x, hit.at.y - p.y, hit.at.z - p.z) - 0.1);
    p.x += dir.x * back;
    p.y += dir.y * back;
    p.z += dir.z * back;
    path.push({ ...p });
    const n = hit.n;
    const into = v.x * n.x + v.y * n.y + v.z * n.z;
    const floor = n.y > 0.5;
    const k = floor ? FLOOR : WALL;
    if (floor && (-into < REST || bounces >= MAX_BOUNCES)) break;
    // Wedged (inside a prop, in a corner): let it lie.
    if (++stuck > 4) break;
    bounces++;
    if (!floor) caroms++;
    const nx = into * n.x,
      ny = into * n.y,
      nz = into * n.z;
    v.x = (v.x - nx) * k.slide - nx * k.bounce;
    v.y = (v.y - ny) * k.slide - ny * k.bounce;
    v.z = (v.z - nz) * k.slide - nz * k.bounce;
  }
  const q = tileOf(m, p);
  return { path, land: lies(m, q) ? q : last, bounces, caroms, broke };
}

const sameTile = (a: Pt3, b: Pt3) => a.x === b.x && a.y === b.y && a.z === b.z;

/** How far from the spot it lies: a level off counts for a lot. */
const miss = (a: Pt3, b: Pt3) => Math.hypot(a.x - b.x, a.y - b.y) + Math.abs(a.z - b.z) * 6;

/** The throw from `from` (the tile the thrower stands or leans out on) at `to`. */
export function throwFlight(m: BattleMap, from: Pt3, to: Pt3): ThrowFlight {
  const d = Math.hypot(to.x - from.x, to.y - from.y) * TILE;
  // Below the thrower, it can also be tossed into an opening in a floor above the spot (a
  // stairwell, a light well), over it or a tile or two off, to drop the rest of the way.
  const aims = [to];
  const near: (Pt3 & { d: number })[] = [];
  for (let z = to.z + 1; z <= from.z; z++)
    for (let dy = -WELL; dy <= WELL; dy++)
      for (let dx = -WELL; dx <= WELL; dx++) {
        const q = { x: to.x + dx, y: to.y + dy, z };
        if (!inBounds(m, q.x, q.y, z) || tileAt(m, q.x, q.y, z) !== T.VOID) continue;
        if (tileAt(m, q.x, q.y, z - 1) === T.VOID && z - 1 > to.z) continue; // not the lowest opening
        near.push({ ...q, d: Math.hypot(dx, dy) + (z - to.z) * 0.01 });
      }
  near.sort((a, b) => a.d - b.d);
  for (const q of near.slice(0, MAX_WELL_AIMS)) aims.push({ x: q.x, y: q.y, z: q.z });
  let best: ThrowFlight | null = null;
  for (const aim of aims)
    for (const lift of LOBS(d)) {
      const f = fly(m, from, aim, lift);
      if (sameTile(f.land, to) && f.caroms === 0) return f;
      if (!best || miss(f.land, to) < miss(best.land, to)) best = f;
    }
  return best!;
}
