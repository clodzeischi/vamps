// Drones (docs/design/tactical.md, Drones): an operative launches a recon or an
// FPV drone onto a free tile beside them, and from then it is a unit of its own,
// flown like an operative with TU of its own. It flies wherever there's air:
// over a floor, or over open ground a level up (to clear a fence, a car or a
// wall, it climbs); never through a wall, a closed door, a window or glass, as it
// can't open them. Climbing or dropping a level costs TU. It sees with a thermal
// camera, all round, whatever the light. It never attacks. A recon drone flies to
// the end of the fight and is recovered; an FPV goes off like a Carl Gustav
// round on touching an enemy, or at the end of its second turn wherever it is.
import { stowedOf, type Stowed } from "../sim/people/inventory";
import { ITEMS, type ItemId } from "../data/equipment";
import { fireOf } from "./rules";
import {
  idx,
  inBounds,
  neighbours,
  postAt,
  T,
  tileAt,
  walkable,
  edgeFree,
  type BattleMap,
  type Pt3,
} from "./map/map";
import {
  active,
  battleRng,
  DRONE,
  enemies,
  hostile,
  onMap,
  RUMMAGE_TU,
  tileIndex,
  TU_PER_TILE,
  unitAt,
  type Battle,
  type BattleEvent,
  type DroneKind,
  type ShotHit,
  type Unit,
} from "./battle";
import { unit } from "./setup";
import type { Reach } from "./movement";
import { blastArea, wound } from "./harm";
import { noise } from "./movement";
import { wreckVehicles } from "./setup";
import { breakEdges, brittleAround, doorsAround, smash } from "./doors";
import { checkEnd } from "./turns";

/** What a drone says to any order but flying (it can't shoot, open, carry or use anything). */
export const DRONE_ONLY = "A drone only flies and looks";

/** The item each drone is launched from. */
export const DRONE_ITEM: Record<DroneKind, ItemId> = {
  recon: "recon-drone",
  fpv: "fpv-drone",
};
export const DRONE_NAME: Record<DroneKind, string> = { recon: "Matrice", fpv: "FPV drone" };
export type Launchable = "recon-drone" | "fpv-drone";
/** Worn on the head to fly a drone by hand (the video link): without it, no launch. */
export const UAS_GOGGLES: ItemId = "uas-goggles";
export const droneOf = (item: Launchable): DroneKind => (item === "recon-drone" ? "recon" : "fpv");

/** Air a drone can be in: a tile someone could stand on, or open air over the ground (not earth). */
export const flyable = (m: BattleMap, x: number, y: number, z: number) =>
  inBounds(m, x, y, z) &&
  (walkable(m, x, y, z) || (tileAt(m, x, y, z) === T.VOID && z >= m.ground));

/** The level of the floor straight under a drone at (x, y, z): its own tile's if that's a floor, else
 *  the first one down (the ground at the lowest). */
export function floorUnder(m: BattleMap, x: number, y: number, z: number): number {
  while (z > m.ground && tileAt(m, x, y, z) === T.VOID) z--;
  return z;
}

/** One step on a level to any of the 8 neighbours, as a walk's (canStep) but through air too. */
function flyStep(m: BattleMap, x: number, y: number, z: number, dx: number, dy: number): boolean {
  if (!flyable(m, x + dx, y + dy, z)) return false;
  if (!dx || !dy) return edgeFree(m, x, y, z, dx, dy);
  return (
    flyable(m, x + dx, y, z) &&
    flyable(m, x, y + dy, z) &&
    edgeFree(m, x, y, z, dx, 0) &&
    edgeFree(m, x + dx, y, z, 0, dy) &&
    edgeFree(m, x, y, z, 0, dy) &&
    edgeFree(m, x, y + dy, z, dx, 0) &&
    !postAt(m, x + Math.max(dx, 0), y + Math.max(dy, 0), z)
  );
}

const DIRS8 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

/**
 * Where a drone can go in one step: the eight round it on its level, a level
 * up where there's no ceiling over it, a level down where there's no floor
 * under it, and up or down a stairwell as anyone can.
 */
export function flyNeighbours(m: BattleMap, p: Pt3): Pt3[] {
  const out: Pt3[] = [];
  for (const [dx, dy] of DIRS8)
    if (flyStep(m, p.x, p.y, p.z, dx, dy)) out.push({ x: p.x + dx, y: p.y + dy, z: p.z });
  if (tileAt(m, p.x, p.y, p.z + 1) === T.VOID && flyable(m, p.x, p.y, p.z + 1))
    out.push({ x: p.x, y: p.y, z: p.z + 1 });
  if (tileAt(m, p.x, p.y, p.z) === T.VOID && flyable(m, p.x, p.y, p.z - 1))
    out.push({ x: p.x, y: p.y, z: p.z - 1 });
  if (walkable(m, p.x, p.y, p.z))
    for (const q of neighbours(m, p))
      if (q.z !== p.z && !out.some((o) => o.x === q.x && o.y === q.y && o.z === q.z)) out.push(q);
  return out;
}

/** A drone's step in TU: by the distance flown on a level; DRONE.climb up or down. */
const flyCost = (a: Pt3, b: Pt3) =>
  a.z !== b.z
    ? DRONE.climb + Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) * TU_PER_TILE
    : (a.x !== b.x && a.y !== b.y ? 1.5 : 1) * TU_PER_TILE;

/** Where a drone can fly within `budget` TU (a Dijkstra flood; every unit blocks its tile). */
export function flyReach(b: Battle, u: Unit, budget = u.tu): Reach {
  const m = b.map;
  const cost = new Map<number, number>();
  const prev = new Map<number, number>();
  const start = idx(m, u.x, u.y, u.z);
  cost.set(start, 0);
  const blocked = new Set<number>();
  for (const o of b.units) if (onMap(o) && o !== u) blocked.add(idx(m, o.x, o.y, o.z));
  const open: [number, number][] = [[0, start]];
  while (open.length) {
    open.sort((a, c) => c[0] - a[0]);
    const [c, i] = open.pop()!;
    if (c > (cost.get(i) ?? Infinity)) continue;
    const p = { x: i % m.w, y: Math.floor(i / m.w) % m.h, z: Math.floor(i / (m.w * m.h)) };
    for (const n of flyNeighbours(m, p)) {
      const j = idx(m, n.x, n.y, n.z);
      if (blocked.has(j)) continue;
      const nc = c + flyCost(p, n);
      if (nc > budget + 1e-6 || nc >= (cost.get(j) ?? Infinity) - 1e-9) continue;
      cost.set(j, nc);
      prev.set(j, i);
      open.push([nc, j]);
    }
  }
  return { cost, prev };
}

/** Can a drone end a flight here: air, and nobody there. */
export const canHover = (b: Battle, p: Pt3) => flyable(b.map, p.x, p.y, p.z) && !unitAt(b, p);

/** The drone it would launch (pockets first) and what that costs. */
function launchPlan(u: Unit, item: Launchable): { at: Stowed; cost: number } | null {
  const at = stowedOf(u.gear, (x) => x === item)[0];
  return at ? { at, cost: DRONE.launch + (at.in === "pack" ? RUMMAGE_TU : 0) } : null;
}

/** The tiles beside an operative a drone can be launched onto. */
export function launchTiles(b: Battle, u: Unit): Pt3[] {
  return DIRS8.filter(([dx, dy]) => flyStep(b.map, u.x, u.y, u.z, dx, dy))
    .map(([dx, dy]) => ({ x: u.x + dx, y: u.y + dy, z: u.z }))
    .filter((p) => !unitAt(b, p));
}

export function launchBlocker(b: Battle, u: Unit, p: Pt3, item: Launchable): string | null {
  if (b.result) return "The battle is over";
  if (u.kind !== "agent") return "Only an operative launches a drone";
  const plan = launchPlan(u, item);
  if (!plan) return item === "recon-drone" ? "No Matrice left" : "No FPV drones left";
  if (u.gear.head !== UAS_GOGGLES) return `Needs ${ITEMS[UAS_GOGGLES].name}`;
  if (u.overwatch) return "Holding for reaction fire";
  if (u.tu < plan.cost) return `Needs ${plan.cost} TU (${u.tu} left)`;
  if (!launchTiles(b, u).some((q) => q.x === p.x && q.y === p.y && q.z === p.z))
    return "Launch onto a free tile beside the operative";
  return null;
}

/** Launches a drone onto the tile beside the operative: a unit of ours from now on, with its own TU. */
export function commandLaunch(
  b: Battle,
  u: Unit,
  p: Pt3,
  item: Launchable,
): BattleEvent[] | string {
  const why = launchBlocker(b, u, p, item);
  if (why) return why;
  const plan = launchPlan(u, item)!;
  u.tu -= plan.cost;
  u.gear.stowed = u.gear.stowed.filter((x) => x !== plan.at);
  const kind = droneOf(item);
  const n = b.units.filter((x) => x.kind === "drone").length + 1;
  const d = unit({
    id: `drone-${n}`,
    kind: "drone",
    side: "agent",
    name: `${DRONE_NAME[kind]} ${n}`,
    x: p.x,
    y: p.y,
    z: p.z,
    hp: DRONE.hp,
    maxHp: DRONE.hp,
    aim: 0,
    maxTu: DRONE.tu,
    armour: 0,
    weapon: "knife",
    // Nothing to bend: domination is for minds.
    faith: 100,
    alerted: true,
    concealed: u.concealed,
    facing: Math.atan2(p.y - u.y, p.x - u.x),
    drone: kind,
    pilot: u.id,
    // Its first turn is this one: it goes off at the end of the next.
    ...(kind === "fpv" ? { fuse: b.turn + DRONE.fpvTurns - 1 } : {}),
  });
  b.units.push(d);
  return [
    {
      kind: "status",
      unit: u.id,
      text: `${DRONE_NAME[kind]} up`,
      seen: true,
      cue: kind === "fpv" ? "drone-fpv" : "drone-recon",
    },
    { kind: "move", unit: d.id, path: [{ ...p }], seen: true },
  ];
}

/** Does a drone at `d` touch `e`: beside it on its level (nothing between), or straight over it with
 *  open air between. */
export function touches(m: BattleMap, d: Pt3, e: Pt3): boolean {
  if (d.x === e.x && d.y === e.y)
    return Math.abs(d.z - e.z) === 1 && tileAt(m, d.x, d.y, Math.max(d.z, e.z)) === T.VOID;
  const dx = e.x - d.x,
    dy = e.y - d.y;
  return d.z === e.z && Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && flyStep(m, d.x, d.y, d.z, dx, dy);
}

/** An FPV touching an enemy (it flew into it, or the enemy came to it) goes off. */
export function contact(b: Battle, mover: Unit): BattleEvent[] {
  if (!active(mover)) return [];
  const fpvs =
    mover.drone === "fpv"
      ? [mover]
      : b.units.filter((d) => d.drone === "fpv" && active(d) && hostile(d, mover));
  for (const d of fpvs) {
    const foes = d === mover ? enemies(b).filter((e) => active(e)) : [mover];
    if (foes.some((e) => touches(b.map, d, e))) return detonate(b, d);
  }
  return [];
}

/** The 84 mm high-explosive round an FPV carries: its harm and its blast's reach. */
const WARHEAD = { weapon: "rpg", round: "84mm-he" } as const;

/**
 * An FPV goes off: a Carl Gustav round's blast where it is (over open air, where
 * it comes down), the same harm in full on its tile and less a ring or two out,
 * not through walls, ours too. The ground burns a turn; glass, fences and doors
 * in reach go. Loud.
 */
export function detonate(b: Battle, d: Unit): BattleEvent[] {
  d.alive = false;
  d.tu = 0;
  let at: Pt3 = { x: d.x, y: d.y, z: d.z };
  while (at.z > b.map.ground && tileAt(b.map, at.x, at.y, at.z) === T.VOID)
    at = { ...at, z: at.z - 1 };
  const f = fireOf(WARHEAD.weapon, WARHEAD.round);
  const blastF = { ...f, class: f.blast?.class ?? "blast" };
  const radius = 2;
  const reach = blastArea(b, at, radius);
  // The tile it's in counts even in the air (a blast on a ledge, a stairwell).
  if (!reach.some((x) => x.q.x === at.x && x.q.y === at.y)) reach.push({ q: at, d: 0 });
  const r = battleRng(b);
  const hits: ShotHit[] = [];
  const after: BattleEvent[] = [];
  for (const { q, d: ring } of reach) {
    const v = unitAt(b, q);
    if (!v || !active(v)) continue;
    const raw = r.int(f.damage[0], f.damage[1]) * [1, 0.65, 0.35][Math.min(2, ring)]!;
    const res = wound(b, d, v, Math.max(1, Math.round(raw)), false, blastF);
    hits.push(res.hit);
    after.push(...res.events);
  }
  const tiles = reach.map((x) => x.q);
  for (const q of tiles) b.fire[tileIndex(b, q)] = Math.max(b.fire[tileIndex(b, q)] ?? 0, 1);
  wreckVehicles(b.map, tiles);
  return [
    { kind: "blast", unit: d.id, at, tiles, seen: true, hits },
    { kind: "death", unit: d.id, text: "Detonated" },
    ...breakEdges(b, brittleAround(b, tiles, "blast"), at),
    ...smash(b, doorsAround(b, tiles), at),
    ...noise(b, at),
    ...after,
    ...checkEnd(b),
  ];
}

/** The end of our turn: an FPV whose last turn this was goes off where it is. */
export function fusesOut(b: Battle): BattleEvent[] {
  const events: BattleEvent[] = [];
  for (const d of b.units)
    if (d.drone === "fpv" && active(d) && (d.fuse ?? Infinity) <= b.turn && !b.result)
      events.push(...detonate(b, d));
  return events;
}

/** A recon drone still flying at the end: recovered with the team (unless the fight is lost). */
export const dronesRecovered = (b: Battle): ItemId[] =>
  b.result === "lost"
    ? []
    : b.units
        .filter((u) => u.drone === "recon" && u.side === "agent" && u.alive)
        .map(() => DRONE_ITEM.recon);

/**
 * An enemy patrol drone's loop (threat.ts DRONES_FROM): eight waypoints on a ring `radius` tiles
 * round `centre` (the hideout), each the nearest open air a level over the ground (else on it),
 * kept two tiles in from the map's edge.
 */
export function patrolRoute(m: BattleMap, centre: Pt3, radius: number): Pt3[] {
  const out: Pt3[] = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const x = Math.round(centre.x + Math.cos(a) * radius);
    const y = Math.round(centre.y + Math.sin(a) * radius);
    const cx = Math.max(2, Math.min(m.w - 3, x));
    const cy = Math.max(2, Math.min(m.h - 3, y));
    let best: Pt3 | null = null;
    for (let r = 0; r <= 4 && !best; r++)
      for (let dy = -r; dy <= r && !best; dy++)
        for (let dx = -r; dx <= r && !best; dx++)
          for (const z of [m.ground + 1, m.ground])
            if (!best && flyable(m, cx + dx, cy + dy, z) && inBounds(m, cx + dx, cy + dy, z))
              best = { x: cx + dx, y: cy + dy, z };
    if (best && !out.some((p) => p.x === best!.x && p.y === best!.y && p.z === best!.z))
      out.push(best);
  }
  return out;
}
