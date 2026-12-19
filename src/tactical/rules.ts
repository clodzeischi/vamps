import { AMMO, PLAIN, type AmmoDef, type AmmoId, type DamageClass } from "../data/ammo";
// The tactical rules (docs/design/tactical.md): weapons, line of sight and
// directional cover. Plain functions over a map and positions, so the AI can
// ask "what if I stood there?". Shots themselves are ballistic
// (tactical/ballistics.ts): there's no hit chance.
import {
  canStep,
  COVER_FULL,
  COVER_HALF,
  edgeInfo,
  type EdgeInfo,
  tileAt,
  TILE_INFO,
  T,
  type BattleMap,
  type Pt3,
} from "./map/map";

export { WEAPONS, type WeaponDef, type WeaponId } from "../data/equipment";
import { WEAPONS, type WeaponId } from "../data/equipment";

/** What a gun does with a round (its plain one if none, or one of another calibre). */
export interface Fire {
  /** A hit's harm: 50–150% of the round's damage × the gun's (a graze to a good hit). */
  damage: [number, number];
  spread: number;
  pellets?: number;
  pelletSpread?: number;
  blast?: { radius: number; class?: DamageClass };
  class: DamageClass;
  /** How much of the target's armour counts. */
  armour: number;
  /** Fire harm added to a hit (incendiary). */
  fire?: number;
  ignites?: boolean;
  /** Walls a round goes through (armour-piercing 7.62 and .338). */
  walls?: number;
  ammo?: AmmoDef;
}

export function fireOf(w: WeaponId, round?: AmmoId): Fire {
  const d = WEAPONS[w];
  const cal = d.calibre;
  if (!cal) {
    const cls: DamageClass = d.uv ? "uv" : d.coated ? "haemolytic" : "ballistic";
    return { damage: d.damage, spread: d.spread, class: cls, armour: d.uv ? 0 : 1 };
  }
  const a = AMMO[round && AMMO[round]?.calibre === cal ? round : PLAIN[cal]];
  const base = a.damage * (d.dmgMul ?? 1);
  return {
    damage: [Math.max(1, Math.round(base * 0.5)), Math.round(base * 1.5)],
    spread: Math.round(a.spread * (d.spreadMul ?? 1) * 100) / 100,
    ...(a.pellets ? { pellets: a.pellets, pelletSpread: a.pelletSpread } : {}),
    ...(a.blast ? { blast: a.blast } : {}),
    class: a.class,
    armour: a.armour,
    ...(a.fire ? { fire: a.fire } : {}),
    ...(a.ignites ? { ignites: true } : {}),
    ...(a.walls ? { walls: a.walls } : {}),
    ammo: a,
  };
}

// A gun's own figures are with its plain round (what the HUD shows before anything's loaded).
for (const w of Object.values(WEAPONS))
  if (w.calibre) {
    const f = fireOf(w.id);
    w.damage = f.damage;
    w.spread = f.spread;
    if (f.pellets) Object.assign(w, { pellets: f.pellets, pelletSpread: f.pelletSpread });
    else delete w.pellets;
    if (f.blast) w.blast = { radius: f.blast.radius };
    else delete w.blast;
  }

/** How far anyone sees by day, or anything lit at night. */
export const SIGHT = 16;
/** How far a weapon reaches: its own range, else its optic's, else as far as anyone sees. */
export const weaponReach = (id: WeaponId) => {
  const w = WEAPONS[id];
  return w.maxRange ?? Math.max(SIGHT, w.scope ?? 0);
};
/** In the dark below ground, where no moon reaches, how far a human sees what isn't lit. */
export const DARK_SIGHT = 9;
/** At night above ground, the same: from 7 tiles at new moon to 11 at full (`moon`: the lit share). */
export const nightSight = (moon: number) => Math.round(7 + 4 * moon);
/** Vampires see in the dark. */
export const VAMPIRE_SIGHT = 20;
/** How much each kind of cover is worth to the AI when it weighs a spot (a heuristic, not a rule). */
export const COVER_PENALTY = { [COVER_HALF]: 20, [COVER_FULL]: 40 } as Record<number, number>;
/** A round that hits a target with cover, none of it facing the shooter (flanked): this much more crit. */
export const FLANK_CRIT = 40;
/** A level's height in tiles, for distances and sight lines. */
const LEVEL_TILES = 1.5;

export const distance = (a: Pt3, b: Pt3) =>
  Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * LEVEL_TILES);

/** Height of the eyes (and the target's chest) within a level, in level units. */
const EYE = 0.6;

/** What stops a line on an edge: sight, an opaque edge; a throw, also what's over head height and would stop a rocket (chain-link). */
type EdgeStops = (e: EdgeInfo) => boolean;
const stopsSight: EdgeStops = (e) => e.opaque;
/** A thrown grenade clears what stands lower than this (metres). */
const THROW_CLEARS = 2;
const stopsThrow: EdgeStops = (e) =>
  e.opaque || (e.rocket === "stop" && (e.top ?? 0) >= THROW_CLEARS);

/**
 * Whether there's a clear line between two tiles' occupants: nothing opaque
 * on the way (walls on the edges, whole-tile walls, trees; windows and low
 * cover don't block it), and no floor or ceiling crossed where one exists.
 * Passing exactly through a corner, the line is blocked only if both ways
 * round it are.
 */
export function lineOfSight(m: BattleMap, a: Pt3, b: Pt3): boolean {
  return trace(m, a, b, stopsSight);
}

/** A clear throw from a to b: a line of sight that tall chain-link doesn't block either. */
export const throwLine = (m: BattleMap, a: Pt3, b: Pt3) => trace(m, a, b, stopsThrow);

/** An edge a line crosses: from tile (x, y) on level z one step (dx, dy). */
export interface Crossing {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
}

/** lineOfSight's walk; `stops` says which edges block it. */
function trace(m: BattleMap, a: Pt3, b: Pt3, stops: EdgeStops): boolean {
  /** Does what stands on the edge from cell (x0, y0) to the 4-neighbour (x1, y1) stop the line? */
  const opaqueEdge = (x0: number, y0: number, x1: number, y1: number, z: number) =>
    stops(edgeInfo(m, x0, y0, z, x1 - x0, y1 - y0));
  const ax = a.x + 0.5,
    ay = a.y + 0.5,
    az = a.z + EYE;
  const bx = b.x + 0.5,
    by = b.y + 0.5,
    bz = b.z + EYE;
  const steps = Math.ceil(Math.hypot(bx - ax, by - ay, (bz - az) * LEVEL_TILES) * 5) + 1;
  let level = a.z;
  let cx = a.x,
    cy = a.y;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const px = ax + (bx - ax) * t,
      py = ay + (by - ay) * t,
      pz = az + (bz - az) * t;
    const x = Math.floor(px),
      y = Math.floor(py),
      z = Math.floor(pz);
    // Edges crossed on the way from the last cell to this one, on the level the line is at.
    if (x !== cx || y !== cy) {
      const lz = Math.min(level, z);
      if (x !== cx && y !== cy) {
        const viaX = opaqueEdge(cx, cy, x, cy, lz) || opaqueEdge(x, cy, x, y, lz);
        const viaY = opaqueEdge(cx, cy, cx, y, lz) || opaqueEdge(cx, y, x, y, lz);
        if (viaX && viaY) return false;
      } else if (opaqueEdge(cx, cy, x, y, lz)) return false;
      cx = x;
      cy = y;
    }
    if (i === steps) break;
    if (z !== level) {
      // Crossing between levels: blocked by the floor of the upper one, unless it's a stairwell.
      const upper = Math.max(z, level);
      const slab = tileAt(m, x, y, upper) !== T.VOID && tileAt(m, x, y, upper - 1) !== T.STAIRS;
      if (slab) return false;
      level = z;
    }
    if ((x === a.x && y === a.y && z === a.z) || (x === b.x && y === b.y && z === b.z)) continue;
    if (TILE_INFO[tileAt(m, x, y, z)].opaque) return false;
  }
  return true;
}

const DIRS4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/**
 * A lean: a unit behind full cover (a wall, a tree, a truck) on side `cover`
 * leans out one step to `side`, round the cover's end, to look, shoot or
 * throw. Only where the cover ends: the tile leant into must not have the
 * same full cover on that side, and the step must be open.
 */
interface Lean {
  at: Pt3;
  cover: readonly [number, number];
  side: readonly [number, number];
}

export function leans(m: BattleMap, p: Pt3): Lean[] {
  const around = coverAround(m, p);
  const out: Lean[] = [];
  DIRS4.forEach(([dx, dy], i) => {
    if (around[i] !== COVER_FULL) return;
    for (const [sx, sy] of [
      [dy, -dx],
      [-dy, dx],
    ] as const) {
      if (!canStep(m, p.x, p.y, p.z, sx, sy)) continue;
      const at = { x: p.x + sx, y: p.y + sy, z: p.z };
      if (coverAround(m, at)[i]! >= COVER_FULL) continue; // the cover goes on: no end to lean round
      out.push({ at, cover: [dx, dy], side: [sx, sy] });
    }
  });
  return out;
}

/**
 * Where a unit at `a` sees `b` from: `a` itself if the line is clear, else
 * the lean round cover facing `b` with a clear line (the one nearer `b` if
 * both sides have one), else null. Range is the caller's to check.
 */
export function sightPoint(
  m: BattleMap,
  a: Pt3,
  b: Pt3,
  clear: (m: BattleMap, a: Pt3, b: Pt3) => boolean = lineOfSight,
): Pt3 | null {
  if (clear(m, a, b)) return a;
  let best: Pt3 | null = null,
    bestD = Infinity;
  for (const l of leans(m, a)) {
    if ((b.x - a.x) * l.cover[0] + (b.y - a.y) * l.cover[1] <= 0) continue; // only round the cover between
    if (!clear(m, l.at, b)) continue;
    const d = distance(l.at, b);
    if (d < bestD) ((best = l.at), (bestD = d));
  }
  return best;
}

/** Within `sight` (measured from where the unit stands) and seen, directly or leaning out. */
export const canSee = (m: BattleMap, a: Pt3, b: Pt3, sight = SIGHT) =>
  distance(a, b) <= sight && sightPoint(m, a, b) !== null;

/** The cover a tile has from each side (index matches DIRS4): the edge between, or the tile beyond, whichever gives more. */
export function coverAround(m: BattleMap, p: Pt3): number[] {
  return DIRS4.map(([dx, dy]) =>
    Math.max(
      edgeInfo(m, p.x, p.y, p.z, dx, dy).cover,
      TILE_INFO[tileAt(m, p.x + dx, p.y + dy, p.z)].cover,
    ),
  );
}

/**
 * Cover the target has against a shooter: the best piece of cover on a side
 * facing the shooter. Flanked: it has cover, but none of it faces the shooter.
 */
export function coverAgainst(
  m: BattleMap,
  target: Pt3,
  from: Pt3,
): { cover: number; flanked: boolean } {
  const vx = from.x - target.x,
    vy = from.y - target.y;
  const len = Math.hypot(vx, vy);
  const around = coverAround(m, target);
  const any = around.some((c) => c > 0);
  if (len < 0.01) return { cover: 0, flanked: false };
  let best = 0;
  DIRS4.forEach(([dx, dy], i) => {
    // The cover faces the shooter if the shooter is ahead of it, within about 70° of straight on.
    if (around[i]! > best && (vx * dx + vy * dy) / len >= 0.34) best = around[i]!;
  });
  return { cover: best, flanked: any && best === 0 };
}

/** A shot's worth to the AI (tactical/ballistics.ts estimate): the share of rounds that land, and the crit. */
export interface ShotOdds {
  /** Percent of rounds that land, roughly (not shown to the player). */
  chance: number;
  crit: number;
  flanked: boolean;
  inRange: boolean;
}

/** Within arm's reach: one step away on the same level, with no wall, window or prop between (no reaching round a corner either). */
export function adjacent(m: BattleMap, a: Pt3, b: Pt3): boolean {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  if (a.z !== b.z || Math.abs(dx) > 1 || Math.abs(dy) > 1 || (!dx && !dy)) return false;
  return canStep(m, a.x, a.y, a.z, dx, dy);
}

/** A weapon's damage as the player reads it: "18–30", or "8 × 7–11" for a shotgun's pellets. */
export const damageText = (w: { damage: readonly [number, number] | number[]; pellets?: number }) =>
  `${w.pellets ? `${w.pellets} × ` : ""}${w.damage[0]}–${w.damage[1]}`;
