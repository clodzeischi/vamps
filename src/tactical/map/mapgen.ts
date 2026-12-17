// Battle maps (docs/design/levels.md), seeded: the same request always gives
// the same map.
//
// Every map is assembled from blocks (blockgen.ts): roads
// first, as the dividers, then lots along them, each taking a block turned
// to face its road; the best of twenty candidates by approach, cover,
// sightlines and height. A lair is its house's own block, the town round it.
//
// Every walkable tile must be reachable from the landing zone (blockgen.ts checks).
import { rng } from "../../sim/core/rng";
import { type BattleMap, type Pt, type Pt3, type Setting } from "./map";
import { blockMap, lairBlock, lairBlocks, targetPlacement, type Layout } from "./blockgen";
import { baseBlock, type BaseLayout } from "./basegen";
import { turnPt } from "./blocks";
import type { BlockData } from "./blocks";
import { LANDMARKS, U } from "./blockbank";
import { spawnsFor, nodeSpawns, lightsFor, shutDoors } from "./spawns";

export type SiteSize = "nest" | "den" | "haven" | "lair";

export interface MapRequest {
  setting: Setting;
  size: SiteSize;
  seed: number;
  thralls: number;
  vampires: number;
  civilians?: number;
  /** Prefer a hideout with a basement for the vampires (true) or without (false); default: any. */
  basement?: boolean;
  /** Snow on the ground (the look only). */
  winter?: boolean;
  /** Rain: drizzle and puddles (the look only; snow wins if both). */
  rain?: boolean;
  /** A town's recognisable building, made the hideout (the vampires, any prisoner). */
  landmark?: "hospital" | "store";
  /** "long": the 4 × 7 map of an extraction (a rescue: in at one end, the prisoner at the other). */
  layout?: Layout;
  /** Whose site it is: a lair is that house's own block (lairBlock). */
  bloodline?: string;
  /**
   * A dud (docs/design/levels.md): the hideout stands empty, its vampire layer
   * gone, and this many things left behind lie in its rooms to be searched.
   */
  evidence?: number;
  /** A den: its phones and laptops, this many places in the hideout's rooms, above the vampires' floor. */
  devices?: number;
  /** An escape: this many places for the team to start, in an alley by the meeting place (the hideout). */
  start?: number;
  /** A horde (a feeding): no hideout; any block stands in the town (stamped without its vampire layer). */
  horde?: boolean;
  /** Churches belong where this is (the region's, data/regions.json); default true. */
  churches?: boolean;
  /** A defence: our base, built from its floor plan (basegen.ts), in a corner of a town. */
  base?: BaseLayout;
}

/** Units a side of a square block map: 5 (40 tiles) for a nest, 6 (48) for a den or haven, 7 (56) round a lair. */
const UNITS: Record<SiteSize, number> = { nest: 5, den: 6, haven: 6, lair: 7 };
/** The long map (an extraction): 4 units wide, this long. */
const LONG = 7;
/** Apartments are tall, every building storeys to clear: their maps are a unit smaller a side, and
 *  the long map shorter, so going door to door doesn't become a chore (user, 2026-12-12). */
const TALL_LESS = 1;
const TALL_LONG = 5;
const tall = (setting: Setting) => setting === "apartments";
/** Units a side of a square map, and the long map's length, for a setting. */
const unitsOf = (setting: Setting, size: SiteSize) => UNITS[size] - (tall(setting) ? TALL_LESS : 0);
const lengthOf = (setting: Setting) => (tall(setting) ? TALL_LONG : LONG);
/** A map's width and height in tiles. */
export const mapDims = (setting: Setting, size: SiteSize, layout: Layout = "square") => {
  if (setting === "lair") return { w: UNITS.lair * U, h: UNITS.lair * U };
  if (layout === "long") return { w: 4 * U, h: lengthOf(setting) * U };
  return { w: unitsOf(setting, size) * U, h: unitsOf(setting, size) * U };
};
/** A square map's side in tiles. */
export const mapSize = (setting: Setting, size: SiteSize) => mapDims(setting, size).w;

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export const rw = (r: Rect) => r.x1 - r.x0 + 1;
export const rh = (r: Rect) => r.y1 - r.y0 + 1;
export const inset = (r: Rect, d: number): Rect => ({
  x0: r.x0 + d,
  y0: r.y0 + d,
  x1: r.x1 - d,
  y1: r.y1 - d,
});
export const centre = (r: Rect): Pt => ({
  x: Math.floor((r.x0 + r.x1) / 2),
  y: Math.floor((r.y0 + r.y1) / 2),
});
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const overlaps = (a: Rect, b: Rect, margin = 0) =>
  a.x0 - margin <= b.x1 && b.x0 - margin <= a.x1 && a.y0 - margin <= b.y1 && b.y0 - margin <= a.y1;

/** A building as placed: where its rooms are on each level, for spawns. */
export interface Building {
  rect: Rect;
  /** Levels of its storeys (ground first), then its roof. */
  storeys: number[];
  roof: number;
  basement: number | null;
  /** Room interiors (shared by every storey). */
  rooms: Rect[];
  basementRooms: Rect[];
  stair: Pt;
}

/** A battle map for the request. */
export function generateMap(req: MapRequest): BattleMap {
  if (req.base) return baseMap(req, req.base);
  if (req.setting !== "lair") return fromBlocks(req);
  // The house's lair (any, by the seed, when no house is named: the gallery, tests).
  const all = lairBlocks();
  const own = (req.bloodline && lairBlock(req.bloodline)) || all[req.seed % all.length];
  if (!own) throw new Error(`No lair drawn for ${req.bloodline ?? "any house"}`);
  return lairFromBlocks(req, own);
}

const TERRAIN = {
  urban: "light",
  rural: "rural",
  apartments: "dense",
  industrial: "industrial",
} as const;

/** A house's lair from its block: in a corner of a map of its terrain; the spawns from its nodes. */
function lairFromBlocks(req: MapRequest, lair: BlockData): BattleMap {
  const terrain = lair.terrains[0]!;
  const { m, buildings, nodes } = blockMap({
    seed: req.seed,
    terrain,
    size: UNITS.lair,
    layout: "lair",
    target: "lair",
    lair,
    churches: req.churches,
  });
  const r = rng({ rng: (req.seed ^ 0x5bd1e995) >>> 0 });
  m.winter = !!req.winter;
  m.rain = !m.winter && !!req.rain;
  m.spawns = nodeSpawns(m, r, req, nodes, buildings);
  m.lights = [...m.lights, ...lightsFor(m, r)];
  shutDoors(m, r);
  return m;
}

/**
 * Our base in a corner of a town, as a lair is (its front on the road): the
 * extraction zone the helipad on its roof, the team in its core and lobby,
 * its rooms (by kind) for the battle; nobody else there (they come as waves).
 */
function baseMap(req: MapRequest, layout: BaseLayout): BattleMap {
  const { block, info } = baseBlock(layout);
  const bm = blockMap({
    seed: req.seed,
    terrain: "light",
    size: UNITS.lair,
    layout: "lair",
    target: "lair",
    lair: block,
    churches: req.churches,
  });
  const { m } = bm;
  const at = targetPlacement(bm);
  const dz = m.ground - block.below;
  const P = (p: Pt3): Pt3 => {
    const q = turnPt(p.x, p.y, block.w, block.h, at.r);
    return { x: at.x0 + q.x, y: at.y0 + q.y, z: p.z + dz };
  };
  const r = rng({ rng: (req.seed ^ 0x5bd1e995) >>> 0 });
  m.winter = !!req.winter;
  m.rain = !m.winter && !!req.rain;
  m.spawns = [];
  m.lz = info.lz.map(P);
  m.start = info.start.map(P);
  m.baseRooms = info.rooms.map((room) => {
    const a = P({ x: room.x0, y: room.y0, z: room.z }),
      b = P({ x: room.x1, y: room.y1, z: room.z });
    return {
      kind: room.kind,
      z: a.z,
      x0: Math.min(a.x, b.x),
      y0: Math.min(a.y, b.y),
      x1: Math.max(a.x, b.x),
      y1: Math.max(a.y, b.y),
    };
  });
  m.lights = [...m.lights, ...lightsFor(m, r)];
  shutDoors(m, r);
  return m;
}

/** A map from blocks. */
function fromBlocks(req: MapRequest): BattleMap {
  const terrain = TERRAIN[req.setting as keyof typeof TERRAIN];
  const { m, buildings } = blockMap({
    seed: req.seed,
    terrain,
    size: unitsOf(req.setting, req.size),
    length: lengthOf(req.setting),
    layout: req.layout ?? "square",
    target: req.size === "lair" ? "haven" : req.size,
    targetId:
      req.landmark && (terrain === "light" || terrain === "dense")
        ? LANDMARKS[req.landmark]
        : undefined,
    basement: req.basement,
    empty: req.evidence !== undefined || !!req.horde,
    churches: req.churches,
  });
  const r = rng({ rng: (req.seed ^ 0x5bd1e995) >>> 0 });
  m.winter = !!req.winter;
  m.rain = !m.winter && !!req.rain;
  m.spawns = spawnsFor(m, r, req, buildings);
  m.lights = [...m.lights, ...lightsFor(m, r)];
  shutDoors(m, r);
  return m;
}
