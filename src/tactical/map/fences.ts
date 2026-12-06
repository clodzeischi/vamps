// Fences stand on the borders between tiles, like walls (docs/design/levels.md):
// a fence piece is drawn over a row of tiles, and each of its tiles puts the
// fence on the edge the piece faces. The tiles themselves stay open ground.
//
// Corners are closed from the pieces' facing. Where a run's last tile faces
// out past the end of a run at right angles to it (pieces facing away from
// what they enclose), the corner gets a one-tile piece along that run; where
// a run's last tile sticks out beyond a run it meets (pieces facing in), that
// tile is left off. Either way two runs meet at a grid corner.
import {
  E,
  edgeAt,
  inBounds,
  setEdge,
  tileAt,
  T,
  type BattleMap,
  type EdgeKind,
  type Furniture,
  type FurnitureKind,
} from "./map";

/** An edge: from tile (x, y) on level z one step (dx, dy) (rules.ts's Crossing). */
interface Crossing {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
}

/** The pieces that are fences (gates included: a gate piece is a closed fence). */
export const FENCE_KINDS: ReadonlySet<string> = new Set([
  "chainlink_fence",
  "chainlink_barbed",
  "chainlink_torn",
  "picket_fence",
  "picket_gate",
  "privacy_fence",
  "rail_fence",
  "barbed_fence",
  "farm_gate",
  "railing_low",
]);
export const isFence = (k: FurnitureKind) => FENCE_KINDS.has(k);
/** The edge a fence makes (map.ts EDGE_INFO): boards, low wood, wire, or a metal railing. */
export function fenceEdge(k: FurnitureKind): EdgeKind {
  switch (k) {
    case "privacy_fence":
      return E.BOARDS;
    case "picket_fence":
    case "picket_gate":
    case "rail_fence":
      return E.FENCE;
    case "barbed_fence":
      return E.BARBED;
    case "farm_gate":
    case "railing_low":
      return E.RAIL;
    default:
      return E.WIRE; // chain-link
  }
}

/** A fence piece's edges: each of its tiles' side it faces. */
function pieceEdges(f: Furniture): Crossing[] {
  const out: Crossing[] = [];
  for (let y = f.y; y < f.y + f.h; y++)
    for (let x = f.x; x < f.x + f.w; x++) out.push({ x, y, z: f.z, dx: f.dx, dy: f.dy });
  return out;
}
const same = (a: Crossing, b: Crossing) =>
  a.z === b.z &&
  ((a.x === b.x && a.y === b.y && a.dx === b.dx && a.dy === b.dy) ||
    (a.x + a.dx === b.x && a.y + a.dy === b.y && a.dx === -b.dx && a.dy === -b.dy));

/**
 * The whole fence an edge belongs to: a fence breaks a piece at a time (both
 * its tiles). An edge no fence piece stands on is its own.
 */
export function fenceAround(m: BattleMap, c: Crossing): Crossing[] {
  for (const f of m.furniture)
    if (f.z === c.z && isFence(f.kind)) {
      const edges = pieceEdges(f);
      if (edges.some((e) => same(e, c))) return edges;
    }
  return [c];
}

type Side = readonly [number, number];
interface FenceTile {
  x: number;
  y: number;
  z: number;
  kind: FurnitureKind;
  side: Side;
}
const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
const perpendicular = (a: Side, b: Side) => a[0] * b[0] + a[1] * b[1] === 0;
function add(tiles: Map<string, FenceTile[]>, t: FenceTile) {
  const k = key(t.x, t.y, t.z);
  const list = tiles.get(k);
  if (list) list.push(t);
  else tiles.set(k, [t]);
}

/**
 * Lays the fences of `furniture` on the map's edges and returns the furniture
 * as drawn: every other piece as it was, the fences cut to the runs that made
 * an edge (a corner tile left off, an edge a wall already holds) and the
 * one-tile corner pieces added. An edge already holding something (a wall, a
 * door) keeps it.
 */
export function layFences(m: BattleMap, furniture: readonly Furniture[]): Furniture[] {
  const out: Furniture[] = [];
  const tiles = new Map<string, FenceTile[]>();
  for (const f of furniture) {
    if (!isFence(f.kind)) {
      out.push(f);
      continue;
    }
    for (let y = f.y; y < f.y + f.h; y++)
      for (let x = f.x; x < f.x + f.w; x++)
        add(tiles, { x, y, z: f.z, kind: f.kind, side: [f.dx, f.dy] });
  }
  /** A fence tile at t + d running the way `ok` allows. */
  const near = (t: FenceTile, d: Side, ok: (s: Side) => boolean) =>
    tiles.get(key(t.x + d[0], t.y + d[1], t.z))?.find((n) => ok(n.side));
  const same = (a: Side) => (b: Side) => a[0] === b[0] && a[1] === b[1];
  const runs = (t: FenceTile, d: Side, side: Side) => near(t, d, same(side));
  const kept: FenceTile[] = [];
  for (const t of [...tiles.values()].flat()) {
    const s = t.side;
    const across = (b: Side) => perpendicular(b, s);
    // Facing out: a run at right angles behind this tile is carried on to the corner here.
    const behind = near(t, [-s[0], -s[1]], across);
    if (behind) kept.push({ ...t, kind: behind.kind, side: behind.side });
    // Facing in: a run at right angles in front, and this tile is the end of its own run past it.
    const ahead = near(t, s, across);
    if (ahead) {
      const toward = ahead.side;
      if (!runs(t, [-toward[0], -toward[1]], s)) continue;
    }
    kept.push(t);
  }
  // The edges; a tile whose edge holds something else draws nothing there.
  const drawn: FenceTile[] = [];
  for (const t of kept) {
    if (!inBounds(m, t.x, t.y, t.z) || tileAt(m, t.x, t.y, t.z) === T.VOID) continue;
    const e = edgeAt(m, t.x, t.y, t.z, t.side[0], t.side[1]);
    if (e !== E.NONE && e !== fenceEdge(t.kind)) continue;
    setEdge(m, t.x, t.y, t.z, t.side[0], t.side[1], fenceEdge(t.kind), "fence");
    drawn.push(t);
  }
  return [...out, ...pieces(drawn)];
}

/** Fence tiles back into pieces: runs of one kind and facing, two tiles a piece at most. */
function pieces(tiles: FenceTile[]): Furniture[] {
  const out: Furniture[] = [];
  const left = new Map(tiles.map((t) => [`${key(t.x, t.y, t.z)},${t.side}`, t]));
  // Along a piece: across the way it faces.
  const along = (t: FenceTile): Side => (t.side[0] ? [0, 1] : [1, 0]);
  const sorted = [...tiles].sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x);
  for (const t of sorted) {
    const k = `${key(t.x, t.y, t.z)},${t.side}`;
    if (!left.has(k)) continue;
    left.delete(k);
    const [ax, ay] = along(t);
    const nk = `${key(t.x + ax, t.y + ay, t.z)},${t.side}`;
    const n = left.get(nk);
    const two = !!n && n.kind === t.kind;
    if (two) left.delete(nk);
    const len = two ? 2 : 1;
    out.push({
      x: t.x,
      y: t.y,
      z: t.z,
      w: ax ? len : 1,
      h: ay ? len : 1,
      kind: t.kind,
      dx: t.side[0],
      dy: t.side[1],
    });
  }
  return out;
}
