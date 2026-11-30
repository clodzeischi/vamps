// Spawns and validation: where each side starts, making sure every spawn can be reached, lights, doors shut.
import { type Rng } from "../../sim/core/rng";
import {
  E,
  edgeAt,
  edgeSkinAt,
  idx,
  indoors,
  isDoor,
  isTown,
  setEdge,
  skinAt,
  T,
  tileAt,
  walkable,
  type BattleMap,
  type Light,
  type Pt3,
  type Skin,
  type Spawn,
} from "./map";
import { type MapRequest, type Building, type Rect, dist, centre } from "./mapgen";
import { ORTHO } from "./buildings";
import type { BlockNode } from "./blocks";
import { kerbSlot, kerbFree, OUT, sideTiles } from "./dressing";

// ---------------------------------------------------------------------------
// Spawns and validation

/**
 * Spawns from the target block's nodes (a lair's): the elder at the elder node,
 * vampires at vampire nodes, thralls at thrall and patrol nodes, each node
 * once, in a shuffled order. Whoever is left over (a house that brings extra
 * thralls) is placed by rule (spawnsFor).
 */
export function nodeSpawns(
  m: BattleMap,
  r: Rng,
  req: MapRequest,
  nodes: readonly BlockNode[],
  buildings: Building[],
): Spawn[] {
  const out: Spawn[] = [];
  const taken = new Set<number>();
  const at = (roles: BlockNode["role"][]) =>
    r.shuffle(nodes.filter((n) => roles.includes(n.role) && tileAt(m, n.x, n.y, n.z) === T.FLOOR));
  const put = (n: BlockNode, side: Spawn["side"], elder = false) => {
    taken.add(idx(m, n.x, n.y, n.z));
    out.push({ x: n.x, y: n.y, z: n.z, side, ...(elder ? { elder: true } : {}) });
  };
  const elder = at(["elder"])[0];
  if (elder && req.vampires > 0) put(elder, "vampire", true);
  const vampires = at(["vampire"]).slice(0, Math.max(0, req.vampires - out.length));
  for (const n of vampires) put(n, "vampire");
  const thralls = at(["thrall", "patrol"]).slice(0, req.thralls);
  for (const n of thralls) put(n, "thrall");
  const rest = {
    ...req,
    vampires: req.vampires - out.filter((s) => s.side === "vampire").length,
    thralls: req.thralls - thralls.length,
  };
  return [...out, ...spawnsFor(m, r, rest, buildings, taken)];
}

export function spawnsFor(
  m: BattleMap,
  r: Rng,
  req: MapRequest,
  buildings: Building[],
  taken: Iterable<number> = [],
): Spawn[] {
  const used = new Set<number>([...m.lz.map((p) => idx(m, p.x, p.y, p.z)), ...taken]);
  const lz = m.lz[4] ?? m.lz[0]!;
  // Bare floor, not taken, and not out under the sky above the street (a roof).
  const free = (p: Pt3) =>
    tileAt(m, p.x, p.y, p.z) === T.FLOOR &&
    !used.has(idx(m, p.x, p.y, p.z)) &&
    (p.z <= m.ground || (p.z + 1 < m.levels && tileAt(m, p.x, p.y, p.z + 1) !== T.VOID));
  const inRooms = (rooms: Rect[], z: number): Pt3[] =>
    rooms
      .flatMap((q) => {
        const out: Pt3[] = [];
        for (let y = q.y0; y <= q.y1; y++) for (let x = q.x0; x <= q.x1; x++) out.push({ x, y, z });
        return out;
      })
      .filter(free);
  const take = (from: Pt3[], side: Spawn["side"]): boolean => {
    const ok = from.filter(free);
    if (!ok.length) return false;
    const p = r.pick(ok);
    used.add(idx(m, p.x, p.y, p.z));
    out.push({ ...p, side });
    return true;
  };
  const out: Spawn[] = [];
  // The hideout: farthest from the landing zone.
  const byFar = [...buildings].sort((a, b) => dist(centre(b.rect), lz) - dist(centre(a.rect), lz));
  const hideout = byFar.find((b) => b.basement !== null) ?? byFar[0];
  // Below if there's a basement; else up top (an apartment block: the ground floor, the far end from the roof they land on).
  const vampireSpots = hideout
    ? hideout.basement !== null
      ? inRooms(hideout.basementRooms, hideout.basement)
      : inRooms(
          hideout.rooms,
          m.setting === "apartments" ? hideout.storeys[0]! : hideout.storeys.at(-1)!,
        )
    : [];
  // Anywhere outdoors at least 40% of the map away from the landing zone.
  const outdoors: Pt3[] = [];
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++)
      if (dist({ x, y }, lz) > m.w * 0.4) outdoors.push({ x, y, z: m.ground });
  const hideoutGround = hideout ? inRooms(hideout.rooms, m.ground) : [];
  // Other buildings' rooms; on a site that's all one building (a block, a warehouse), every floor of it.
  const tall = m.setting === "apartments" || m.setting === "industrial";
  const otherRooms = (tall ? byFar.slice(0, 1) : byFar.slice(hideout ? 1 : 0, 3)).flatMap((b) =>
    b.storeys.flatMap((z) => inRooms(b.rooms, z)),
  );

  for (let k = 0; k < req.vampires; k++)
    take(vampireSpots, "vampire") || take(hideoutGround, "vampire") || take(outdoors, "vampire");
  // An apartment block: thralls on any floor of it (each its own pick), never out on the street.
  const anyFloor = () => (hideout ? inRooms(hideout.rooms, r.pick(hideout.storeys)) : []);
  for (let k = 0; k < req.thralls; k++) {
    const pool =
      m.setting === "apartments"
        ? k % 3 === 0
          ? hideoutGround
          : anyFloor()
        : k % 3 === 0
          ? hideoutGround
          : k % 3 === 1
            ? otherRooms
            : outdoors;
    take(pool, "thrall") || take(hideoutGround, "thrall") || take(outdoors, "thrall");
  }
  const anywhere: Pt3[] = [];
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++) if (dist({ x, y }, lz) > 6) anywhere.push({ x, y, z: m.ground });
  for (let k = 0; k < (req.civilians ?? 0); k++) take(anywhere, "civilian");
  // An escape: the team, burned at the meeting, slipped out into an alley beside it: outdoors at
  // street level, close by the meeting place (the hideout), against a wall.
  if (req.start && hideout) {
    const st: Pt3[] = [];
    const c = centre(hideout.rect);
    const g = m.ground;
    const walled = (p: Pt3) => ORTHO.some(([dx, dy]) => edgeAt(m, p.x, p.y, g, dx, dy) !== E.NONE);
    const near: Pt3[] = [];
    for (let y = hideout.rect.y0 - 4; y <= hideout.rect.y1 + 4; y++)
      for (let x = hideout.rect.x0 - 4; x <= hideout.rect.x1 + 4; x++) {
        const p = { x, y, z: g };
        if (x < 0 || y < 0 || x >= m.w || y >= m.h || indoors(m, p) || !free(p)) continue;
        near.push(p);
      }
    const alley = near.filter(walled);
    const pool = (alley.length >= req.start ? alley : near).sort((a, b) => dist(a, c) - dist(b, c));
    for (let k = 0; k < req.start; k++) {
      const ok = pool.filter(free);
      if (!ok.length) break;
      // Together: each next to the last where it can be.
      const last = st.at(-1);
      const p = last ? ok.reduce((a, c) => (dist(c, last) < dist(a, last) ? c : a)) : ok[0]!;
      used.add(idx(m, p.x, p.y, p.z));
      st.push(p);
    }
    m.start = st;
  }
  // A dud: what they left behind, one thing a floor of the hideout, the deepest first (the basement,
  // or the top storey), so the team has to go through the place.
  if (req.evidence && hideout) {
    const floors = [
      ...(hideout.basement !== null && hideout.basement < m.ground
        ? [inRooms(hideout.basementRooms, hideout.basement)]
        : []),
      ...[...hideout.storeys].reverse().map((z) => inRooms(hideout.rooms, z)),
    ].filter((f) => f.length);
    const ev: Pt3[] = [];
    for (let k = 0; k < req.evidence && floors.length; k++) {
      const pool = floors[k % floors.length]!.filter(free);
      if (!pool.length) continue;
      const p = r.pick(pool);
      used.add(idx(m, p.x, p.y, p.z));
      ev.push(p);
    }
    m.evidence = ev;
  }
  // A den: its phones and laptops, in the hideout's rooms above where the vampires sleep, one a floor.
  if (req.devices && hideout) {
    const floors = hideout.storeys.map((z) => inRooms(hideout.rooms, z)).filter((f) => f.length);
    const dv: Pt3[] = [];
    for (let k = 0; k < req.devices && floors.length; k++) {
      const pool =
        floors[(floors.length - 1 - k + floors.length * 4) % floors.length]!.filter(free);
      if (!pool.length) continue;
      const p = r.pick(pool);
      used.add(idx(m, p.x, p.y, p.z));
      dv.push(p);
    }
    m.devices = dv;
  }
  return out;
}

/**
 * Where waves come in (waves.ts): up to n places on the map's edges at street
 * level, roads first, none within `clear` tiles of what's to be avoided (the
 * landing zone, the team's start), as far from each other as they can be.
 */
export function entryPoints(m: BattleMap, avoid: Pt3[], n = 3, clear = 12): Pt3[] {
  const g = m.ground;
  const edge: Pt3[] = [];
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++)
      if ((x === 0 || y === 0 || x === m.w - 1 || y === m.h - 1) && walkable(m, x, y, g))
        edge.push({ x, y, z: g });
  const away = (p: Pt3) => avoid.every((q) => dist(p, q) >= clear);
  let pool = edge.filter(away);
  if (!pool.length) pool = edge;
  const roads = pool.filter((p) => skinAt(m, p.x, p.y, g) === "road");
  if (roads.length) pool = roads;
  const out: Pt3[] = [];
  const far = (p: Pt3, from: Pt3[]) => Math.min(...from.map((q) => dist(p, q)));
  while (out.length < n && pool.length) {
    const from = out.length ? out : avoid;
    const best = from.length
      ? pool.reduce((a, c) => (far(c, from) > far(a, from) ? c : a))
      : pool[0]!;
    if (out.length && far(best, out) < 8) break;
    out.push(best);
    pool = pool.filter((p) => p !== best);
  }
  return out;
}

/** Street lamps along the roads (town); a lamp over every outside door. */
export function lightsFor(m: BattleMap, r: Rng): Light[] {
  const out: Light[] = [];
  const g = m.ground;
  const far = (p: Pt3, d: number) => out.every((q) => Math.hypot(q.x - p.x, q.y - p.y) >= d);
  // Doors to the outside: a lamp on the outdoor side of the doorway.
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++)
      for (const [dx, dy] of ORTHO) {
        if (!isDoor(edgeAt(m, x, y, g, dx, dy)) || tileAt(m, x, y, g + 1) === T.VOID) continue;
        const p = { x: x + dx, y: y + dy, z: g };
        // On the wall over the door (the lit tile is the one outside it).
        if (
          walkable(m, p.x, p.y, g) &&
          tileAt(m, p.x, p.y, g + 1) === T.VOID &&
          far(p, 4) &&
          r.chance(0.7)
        )
          out.push({ ...p, wall: [-dx, -dy] });
      }
  // Street lamps: on the kerb line, evenly spaced (a step aside off a
  // driveway or a corner), clear of a door's lamp.
  if (isTown(m.setting))
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++) {
        const k = kerbSlot(m, x, y);
        if (!k || k.slot !== 0) continue;
        const ax = k.side < 2 ? 1 : 0,
          ay = 1 - ax;
        const at = [
          { x, y },
          { x: x - ax, y: y - ay },
          { x: x + ax, y: y + ay },
        ].find((p) => kerbFree(m, p.x, p.y));
        if (at && far({ ...at, z: g }, 3)) out.push({ ...at, z: g });
      }
  return out;
}

/** Shops, offices, the hospital, the works: floors that aren't a home's. */
const COMMERCIAL_FLOORS = new Set<Skin>(["tile", "concrete"]);

/**
 * Which doors start closed: a door to the outside nearly always (0.9); one
 * inside a shop, the hospital or the works too (0.9); one inside a home or
 * a flat as it was left, more often closed than not (0.6). A double door
 * (doorways side by side) is one door: all shut or all open.
 */
export function shutDoors(m: BattleMap, r: Rng) {
  for (let z = 0; z < m.levels; z++)
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++)
        for (const [dx, dy] of [
          [1, 0],
          [0, 1],
        ] as const) {
          if (edgeAt(m, x, y, z, dx, dy) !== E.DOOR) continue;
          const a = { x, y, z },
            b = { x: x + dx, y: y + dy, z };
          // The doorway beside it along the wall, already decided: the same.
          const prev = edgeAt(m, x - dy, y - dx, z, dx, dy);
          let shut: boolean;
          if (isDoor(prev)) shut = prev === E.SHUT;
          else {
            const outside = indoors(m, a) !== indoors(m, b);
            const shop =
              COMMERCIAL_FLOORS.has(skinAt(m, a.x, a.y, z)) ||
              COMMERCIAL_FLOORS.has(skinAt(m, b.x, b.y, z));
            shut = r.chance(outside || shop ? 0.9 : 0.6);
          }
          if (shut) setEdge(m, x, y, z, dx, dy, E.SHUT, edgeSkinAt(m, x, y, z, dx, dy));
        }
}

/**
 * Floor-to-ceiling glass on a building's outer walls (a shopfront, a
 * penthouse): each plain wall or window edge on these sides of `rect`,
 * level z, becomes glass with this chance (corners left solid).
 */
/** `chance`: a chance per pane, or which panes (by tile) are glass, for the same glazing on every floor. */
export function glaze(
  m: BattleMap,
  r: Rng,
  rect: Rect,
  z: number,
  sides: number[],
  chance: number | ((x: number, y: number) => boolean),
) {
  for (const s of sides) {
    const [dx, dy] = OUT[s]!;
    for (const p of sideTiles(rect, s)) {
      const corner = (p.x === rect.x0 || p.x === rect.x1) && (p.y === rect.y0 || p.y === rect.y1);
      const e = edgeAt(m, p.x, p.y, z, dx, dy);
      if (
        !corner &&
        (e === E.WALL || e === E.WINDOW) &&
        walkable(m, p.x, p.y, z) &&
        (typeof chance === "number" ? r.chance(chance) : chance(p.x, p.y))
      )
        setEdge(m, p.x, p.y, z, dx, dy, E.GLASS, "none");
    }
  }
}
