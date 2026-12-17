// What the block editor flags as you work: a block that would break a map or
// read wrong. Each issue names its tile when it has one (click to go there).
import { blockedDoorways, splitRooms } from "../gallery/checks";
import {
  doorUnit,
  E,
  edgeAt,
  edgeOpen,
  edgeSkinAt,
  flightEnds,
  reachable,
  skinAt,
  T,
  tileAt,
  walkable,
  furnitureCover,
  furnitureSkin,
  indoors,
  type BattleMap,
  isFenceEdge,
} from "../tactical/map/map";
import { isFence } from "../tactical/map/fences";
import { pieceLabel } from "../tactical/map/pieces";
import { LAIR_NODES, type BlockMeta, type BlockNode, type Side } from "../tactical/map/blocks";

export interface BlockIssue {
  text: string;
  x?: number;
  y?: number;
  z?: number;
}

const SIDE_NAME: Record<Side, string> = { n: "north", e: "east", s: "south", w: "west" };

export function blockIssues(m: BattleMap, meta: BlockMeta, nodes: BlockNode[]): BlockIssue[] {
  const out: BlockIssue[] = [];
  const g = m.ground;
  // Reached from the street: from the front (the south row, on the road) at street level. Not
  // from the other sides: what's next door there may be a hedge or a wall.
  const seen = new Uint8Array(m.tiles.length);
  const front = Array.from({ length: m.w }, (_, x) => ({ x, y: m.h - 1 }));
  for (const p of front) {
    const i = (g * m.h + p.y) * m.w + p.x;
    if (seen[i] || !walkable(m, p.x, p.y, g)) continue;
    const r = reachable(m, { ...p, z: g });
    for (let k = 0; k < r.length; k++) if (r[k]) seen[k] = 1;
  }
  let lost = 0;
  for (let z = 0; z < m.levels; z++)
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++) {
        if (!walkable(m, x, y, z) || seen[(z * m.h + y) * m.w + x]) continue;
        // A roof with no stair up is out of reach by design.
        if (skinAt(m, x, y, z) === "roof") continue;
        if (lost++ < 6) out.push({ text: "Can't be reached from the street", x, y, z });
      }
  if (lost > 6) out.push({ text: `…and ${lost - 6} more tiles out of reach` });
  // The street level is all ground: a tile with none is a hole (but the open air over a cellar's stair).
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++)
      if (tileAt(m, x, y, g) === T.VOID && !(g > 0 && tileAt(m, x, y, g - 1) === T.FLIGHT))
        out.push({ text: "No ground here: a hole at street level", x, y, z: g });
  // Stairs: a floor to step on at the foot and off at the head, nothing in the way.
  for (const f of m.flights ?? [])
    for (const { foot, head } of flightEnds(f)) {
      if (!walkable(m, foot.x, foot.y, foot.z) || !edgeOpen(m, foot.x, foot.y, foot.z, f.dx, f.dy))
        out.push({ text: "Stairs: nowhere to step on at the foot", ...foot });
      if (
        !walkable(m, head.x, head.y, head.z) ||
        !edgeOpen(m, head.x, head.y, head.z, -f.dx, -f.dy)
      )
        out.push({ text: "Stairs lead nowhere (no floor at the head, a level up)", ...head });
    }
  for (const f of m.furniture) {
    // A piece with no cover is dressing: nothing to break, nothing to get to.
    const cover = furnitureCover(f.kind),
      name = pieceLabel(f.kind).toLowerCase();
    // Fences stand on edges (fences.ts): their tiles stay open ground.
    if (cover === "none" || isFence(f.kind)) continue;
    let whole = true;
    for (let y = f.y; y < f.y + f.h; y++)
      for (let x = f.x; x < f.x + f.w; x++)
        if (
          tileAt(m, x, y, f.z) !== (cover === "high" ? T.HIGH : T.LOW) ||
          skinAt(m, x, y, f.z) !== furnitureSkin(f.kind)
        )
          whole = false;
    if (!whole) out.push({ text: `The ${name} is broken`, x: f.x, y: f.y, z: f.z });
    let open = false;
    for (let y = f.y; y < f.y + f.h; y++)
      for (let x = f.x; x < f.x + f.w; x++) {
        const fx = x + f.dx,
          fy = y + f.dy;
        const front = fx < f.x || fy < f.y || fx >= f.x + f.w || fy >= f.y + f.h;
        // Facing off the block: onto whatever is next door (the road, on the front).
        const off = fx < 0 || fy < 0 || fx >= m.w || fy >= m.h;
        if (
          front &&
          (off || walkable(m, fx, fy, f.z)) &&
          edgeAt(m, x, y, f.z, f.dx, f.dy) === E.NONE
        )
          open = true;
      }
    if (!open)
      out.push({
        text: `Nobody can get to the ${name} (its front is blocked)`,
        x: f.x,
        y: f.y,
        z: f.z,
      });
  }
  for (const p of windowsAtJunctions(m))
    out.push({ text: "A window at a corner or where an inside wall meets it", ...p });
  for (const p of blockedRollerDoors(m)) out.push(p);
  // Roller and sliding doors come two tiles wide (the model is one door over both).
  for (const d of m.doorStyles ?? [])
    if (doorUnit(m, d.x, d.y, d.z, d.dx, d.dy).w !== 2)
      out.push({
        text: `A ${d.style === "slide" ? "sliding" : "roller"} door one tile wide: they come two wide`,
        x: d.x,
        y: d.y,
        z: d.z,
      });
  // (Lamps by a door are fine in a block: they are fittings, not posts.)
  for (const p of blockedDoorways(m))
    if (p.text.startsWith("prop"))
      out.push({ text: "A prop stands in a doorway", x: p.x, y: p.y, z: p.z });
  for (const p of splitRooms(m))
    out.push({
      text: "Props cut this room in two: it can't be crossed from door to door",
      x: p.x,
      y: p.y,
      z: p.z,
    });
  for (const n of nodes)
    if (!walkable(m, n.x, n.y, n.z))
      out.push({ text: `A ${n.role} node on a tile nobody can stand on`, x: n.x, y: n.y, z: n.z });
  // Entrances: the front (south) always, out onto the street level; any other side ticked likewise.
  if (!meta.entrances.includes("s"))
    out.push({ text: "The front (south, on the road) must be an entrance: tick it" });
  for (const s of meta.entrances) {
    const along = s === "n" || s === "s" ? m.w : m.h;
    const at = (k: number) => ({
      x: s === "n" || s === "s" ? k : s === "w" ? 0 : m.w - 1,
      y: s === "e" || s === "w" ? k : s === "n" ? 0 : m.h - 1,
    });
    if (
      !Array.from({ length: along }, (_, k) => at(k)).some(
        (p) => walkable(m, p.x, p.y, g) && seen[(g * m.h + p.y) * m.w + p.x],
      )
    )
      out.push({
        text: `Its ${SIDE_NAME[s]} side is an entrance, but nobody can walk out there at street level`,
      });
  }
  if (!meta.terrains.length) out.push({ text: "No terrain: no map will use it" });
  const strikes = meta.targets.filter((t) => ["nest", "den", "haven", "feeding"].includes(t));
  if (strikes.length && !nodes.some((n) => n.role === "vampire" || n.role === "elder"))
    out.push({ text: `A ${strikes[0]} target needs a vampire node` });
  if (meta.targets.includes("haven") && !nodes.some((n) => n.role === "elder"))
    out.push({ text: "A haven needs an elder node" });
  if (meta.targets.includes("lair")) {
    const count = (role: string) => nodes.filter((n) => n.role === role).length;
    if (count("elder") !== 1) out.push({ text: "A lair needs one elder node, in its hall" });
    if (count("vampire") < LAIR_NODES.vampires)
      out.push({ text: `A lair needs ${LAIR_NODES.vampires} vampire nodes` });
    if (count("thrall") + count("patrol") < LAIR_NODES.thralls)
      out.push({ text: `A lair needs ${LAIR_NODES.thralls} thrall or patrol nodes` });
    if (!meta.bloodline) out.push({ text: "A lair needs its house (bloodline)" });
  }
  if (meta.targets.includes("rescue") && !nodes.some((n) => n.role === "prisoner"))
    out.push({ text: "A rescue target needs a prisoner node" });
  if (meta.targets.length && !nodes.some((n) => n.role === "thrall"))
    out.push({ text: "A target block needs thrall nodes" });
  for (const p of doorsOnCorners(m))
    out.push({ text: "A door on a corner: the corner trim would cover it", ...p });
  return out;
}

/** Facade skins that get corner trim (render/battle/LevelLayer.ts, dressLevel). */
const TRIMMED = new Set(["brick", "plaster", "clinic", "stone", "none"]);

/**
 * Doors on a building's outside corner, where the facade's
 * corner trim (quoins) would stand over them: one of the four tiles round a
 * grid point indoors, an outside wall on both its sides. A wall two tiles
 * long or less (a narrow porch) can't put its door anywhere else. (Windows
 * at a corner: windowsAtJunctions.)
 */
export function doorsOnCorners(m: BattleMap): { x: number; y: number; z: number }[] {
  const out: { x: number; y: number; z: number }[] = [];
  const inside = (x: number, y: number, z: number) =>
    x >= 0 &&
    y >= 0 &&
    x < m.w &&
    y < m.h &&
    tileAt(m, x, y, z) !== T.VOID &&
    indoors(m, { x, y, z });
  const trimmed = (x: number, y: number, z: number, dx: number, dy: number) => {
    const k = edgeAt(m, x, y, z, dx, dy);
    return k !== E.NONE && k !== E.GLASS && TRIMMED.has(edgeSkinAt(m, x, y, z, dx, dy));
  };
  for (let z = m.ground; z < m.levels; z++)
    for (let vy = 0; vy <= m.h; vy++)
      for (let vx = 0; vx <= m.w; vx++) {
        const rooms = [
          [vx - 1, vy - 1],
          [vx, vy - 1],
          [vx - 1, vy],
          [vx, vy],
        ].filter(([x, y]) => inside(x!, y!, z));
        if (rooms.length !== 1) continue;
        const [x, y] = rooms[0] as [number, number];
        const dx = vx === x ? -1 : 1,
          dy = vy === y ? -1 : 1;
        if (!trimmed(x, y, z, dx, 0) || !trimmed(x, y, z, 0, dy)) continue;
        for (const [ex, ey] of [
          [dx, 0],
          [0, dy],
        ] as const) {
          const k = edgeAt(m, x, y, z, ex, ey);
          if (k !== E.DOOR && k !== E.SHUT) continue;
          // Along the wall, away from the corner: a wall of two tiles or less is all corner.
          const sx = ex ? 0 : -dx,
            sy = ex ? -dy : 0;
          const onWall = (k: number) =>
            inside(x + k * sx, y + k * sy, z) &&
            !inside(x + k * sx + ex, y + k * sy + ey, z) &&
            edgeAt(m, x + k * sx, y + k * sy, z, ex, ey) !== E.NONE;
          if (!onWall(1) || !onWall(2)) continue;
          out.push({ x, y, z });
        }
      }
  return out;
}

/** A wall of some kind on this edge (a wall, a door, a window, glass). */
const walled = (m: BattleMap, x: number, y: number, z: number, dx: number, dy: number) => {
  const e = edgeAt(m, x, y, z, dx, dy);
  return e !== E.NONE && e !== E.RAIL && !isFenceEdge(e);
};

/**
 * Windows whose frame meets another wall at an end: a corner of the building,
 * or an inside wall butting into it (half the window behind its end).
 */
export function windowsAtJunctions(m: BattleMap): { x: number; y: number; z: number }[] {
  const out: { x: number; y: number; z: number }[] = [];
  for (let z = 0; z < m.levels; z++)
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++)
        for (const [dx, dy] of [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ] as const) {
          if (edgeAt(m, x, y, z, dx, dy) !== E.WINDOW) continue;
          // From the room's side only (the tile with a floor or roof over it), so each window once.
          if (
            tileAt(m, x, y, z) === T.VOID ||
            z + 1 >= m.levels ||
            tileAt(m, x, y, z + 1) === T.VOID
          )
            continue;
          // Along the wall: the two ends of this edge. At each, the walls running away from it on this side.
          const [ax, ay] = [dy ? 1 : 0, dx ? 1 : 0];
          for (const s of [-1, 1]) {
            const ex = x + ax * s,
              ey = y + ay * s;
            // The edge between this tile and its neighbour along the wall, and the same edge one tile out.
            const inner = walled(m, x, y, z, ax * s, ay * s);
            const outer = walled(m, x + dx, y + dy, z, ax * s, ay * s);
            // A corner: the wall along doesn't go on past this end.
            const along = walled(m, ex, ey, z, dx, dy);
            if (inner || outer || !along) {
              out.push({ x, y, z });
              break;
            }
          }
        }
  return out;
}

/**
 * Roller doors whose way is blocked: something standing between the door and
 * the vehicle inside, or on the three tiles of the drive outside it.
 */
export function blockedRollerDoors(m: BattleMap): BlockIssue[] {
  const out: BlockIssue[] = [];
  const vehicleAt = (x: number, y: number, z: number) =>
    m.vehicles.some((v) => v.z === z && x >= v.x && x < v.x + v.w && y >= v.y && y < v.y + v.h);
  const solid = (x: number, y: number, z: number) => {
    const t = tileAt(m, x, y, z);
    return t === T.LOW || t === T.HIGH;
  };
  const roofed = (x: number, y: number, z: number) =>
    z + 1 < m.levels && tileAt(m, x, y, z + 1) !== T.VOID;
  for (const d of m.doorStyles ?? []) {
    if (d.style !== "garage") continue;
    const a = { x: d.x, y: d.y },
      b = { x: d.x + d.dx, y: d.y + d.dy };
    const [inside, outside, nx, ny] = roofed(a.x, a.y, d.z)
      ? [a, b, -d.dx, -d.dy]
      : [b, a, d.dx, d.dy];
    // Inward to the first vehicle (or a wall): nothing in the way.
    for (let k = 0, x = inside.x, y = inside.y; k < 8; k++, x += nx, y += ny) {
      if (tileAt(m, x, y, d.z) === T.VOID || vehicleAt(x, y, d.z)) break;
      if (solid(x, y, d.z)) {
        out.push({
          text: "Something stands between a roller door and what drives out of it",
          x,
          y,
          z: d.z,
        });
        break;
      }
      if (walled(m, x, y, d.z, nx, ny)) break;
    }
    for (let k = 0, x = outside.x, y = outside.y; k < 3; k++, x -= nx, y -= ny)
      if (solid(x, y, d.z) && !vehicleAt(x, y, d.z)) {
        out.push({ text: "Something blocks the drive outside a roller door", x, y, z: d.z });
        break;
      }
  }
  return out;
}
