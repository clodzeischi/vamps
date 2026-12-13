// Our base as a battle map (docs/design/levels.md, Defence): built from the
// base's own floor plan (sim/base/building.ts) out of the room templates
// (src/data/blocks/room-*.json, drafted in scripts/blocks/base.ts).
//
// The compound is one 32 × 32 block: a chain-link fence with lights round it,
// a military checkpoint at the front gate, a back gate; the office building in
// the middle, 24 × 24, a basement and two floors, each a 3 × 3 grid of 8 × 8
// cells round the core (the stairs, every floor to the roof). A ring of eight
// rooms a floor, each its template turned to face out; a line of two or three
// of a kind along a side is one long room (synergy). Unbuilt: an office. The
// ground floor's front middle is the lobby, its back middle the security hall:
// the only two ways in at street level, and every ground-floor room opens onto
// them or the core. Upstairs and in the basement, doors between neighbouring
// rooms and into the core (a fusion or SIGINT room has one door: doorsOf).
// Windows in the outer walls, and a helipad on the roof (the way out of the fall).
import { BANK } from "./blockbank";
import {
  edgeIndex,
  newBlock,
  turnDir,
  turnPt,
  turnRect,
  type BlockData,
  type Turn,
} from "./blocks";
import { furnitureSize, type Pt3 } from "./map";

/** A room as the campaign has it (sim/base/building.ts Room). */
export interface BaseRoom {
  kind: string;
  floor: number;
  slot: number;
}
export interface BaseLayout {
  rooms: BaseRoom[];
}

/** A room as built: its kind and where it is (block levels and tiles, or the map's once placed). */
export interface BuiltRoom {
  kind: string;
  z: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** What the battle needs to know of the base beyond its block. */
export interface BaseInfo {
  rooms: BuiltRoom[];
  /** The helipad on the roof: the extraction zone (3 × 3, the middle fifth). */
  lz: Pt3[];
  /** Where the team stands when they come: the core and the lobby, on the ground floor. */
  start: Pt3[];
}

/** The block's size; the building's corner in it; a cell's side. */
const SIZE = 32;
const BX = 4;
const BY = 3;
const CELL = 8;
/** Levels: basement, ground floor, first floor, the roof, the stair house's roof. */
const LV = { basement: 0, ground: 1, first: 2, roof: 3, top: 4 } as const;
const levelOf = (floor: number) => floor + 1;

/** Slot → grid cell (x left to right, y front to back), as sim/base/building.ts SLOT_XY. */
const SLOT_XY: [number, number][] = [
  [0, 0],
  [1, 0],
  [2, 0],
  [2, 1],
  [2, 2],
  [1, 2],
  [0, 2],
  [0, 1],
];
/** The sides of a floor (slots), front, right, back, left; and the turn that faces a template out of each. */
const SIDES: { slots: number[]; r: Turn }[] = [
  { slots: [0, 1, 2], r: 2 },
  { slots: [2, 3, 4], r: 1 },
  { slots: [4, 5, 6], r: 0 },
  { slots: [6, 7, 0], r: 3 },
];
/** Room kinds that make a long room in a line (sim/base/building.ts NO_SYNERGY aside). */
const LINES = new Set([
  "quarters",
  "lab",
  "workshop",
  "fusion",
  "containment",
  "sigint",
  "bsl4",
  "chapel",
  "tradecraft",
  "combat",
]);

/** A cell's corner tile in the block: the front of the building is the block's south. */
const cellAt = (slot: number) => {
  const [gx, gy] = SLOT_XY[slot]!;
  return { x: BX + gx * CELL, y: BY + (2 - gy) * CELL };
};

const template = (id: string): BlockData => {
  const t = BANK.find((b) => b.id === id);
  if (!t) throw new Error(`base: no room template ${id}`);
  return t;
};

/** A line of rooms on one floor, drawn as one template. */
interface Group {
  kind: string;
  floor: number;
  slots: number[];
  r: Turn;
}

/** A floor's rooms grouped: lines of three along a side, then pairs, the rest alone. */
function groups(rooms: BaseRoom[], floor: number): Group[] {
  const kind = new Map<number, string>();
  for (let slot = 0; slot < 8; slot++) kind.set(slot, "office");
  for (const r of rooms) if (r.floor === floor) kind.set(r.slot, r.kind);
  if (floor === 0) {
    kind.set(1, "lobby");
    kind.set(5, "security");
  }
  const used = new Set<number>();
  const out: Group[] = [];
  const free = (s: number[]) => s.every((x) => !used.has(x));
  const same = (s: number[]) => s.every((x) => kind.get(x) === kind.get(s[0]!));
  for (const side of SIDES)
    if (free(side.slots) && same(side.slots) && LINES.has(kind.get(side.slots[0]!)!)) {
      side.slots.forEach((x) => used.add(x));
      out.push({ kind: kind.get(side.slots[0]!)!, floor, slots: side.slots, r: side.r });
    }
  for (const side of SIDES)
    for (const pair of [side.slots.slice(0, 2), side.slots.slice(1)])
      if (free(pair) && same(pair) && LINES.has(kind.get(pair[0]!)!)) {
        pair.forEach((x) => used.add(x));
        out.push({ kind: kind.get(pair[0]!)!, floor, slots: pair, r: side.r });
      }
  for (let slot = 0; slot < 8; slot++)
    if (!used.has(slot))
      out.push({
        kind: kind.get(slot)!,
        floor,
        slots: [slot],
        r: SIDES.find((s) => s.slots.includes(slot))!.r,
      });
  return out;
}

class Builder {
  b: BlockData;
  /** Per level, the tiles furniture (or the stairs) stands on. */
  taken: Set<number>[];
  constructor() {
    this.b = newBlock(
      {
        id: "base",
        name: "Our base",
        terrains: ["light"],
        type: "structure",
        entrances: ["s"],
        targets: [],
        notes: "Built for the battle from the base's floor plan (tactical/map/basegen.ts).",
      },
      SIZE,
      SIZE,
      1,
      4,
    );
    this.taken = this.b.lv.map(() => new Set());
  }
  i = (x: number, y: number) => y * SIZE + x;
  floor(z: number, x: number, y: number, f: string) {
    this.b.lv[z]!.floor[this.i(x, y)] = f;
  }
  fill(z: number, x0: number, y0: number, x1: number, y1: number, f: string) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.floor(z, x, y, f);
  }
  obj(z: number, x: number, y: number, o: string) {
    this.b.lv[z]!.obj[this.i(x, y)] = o;
  }
  edge(z: number, x: number, y: number, dx: number, dy: number, kind: string) {
    const e = edgeIndex(SIZE, x, y, dx, dy);
    this.b.lv[z]![e.list][e.i] = kind;
  }
  edgeOf(z: number, x: number, y: number, dx: number, dy: number) {
    const e = edgeIndex(SIZE, x, y, dx, dy);
    return this.b.lv[z]![e.list][e.i]!;
  }
  piece(kind: string, x: number, y: number, z: number, dx: number, dy: number) {
    const [len, depth] = furnitureSize(kind);
    const [w, h] = dy ? [len, depth] : [depth, len];
    this.b.furniture.push({ x, y, z, w, h, kind, dx, dy });
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) this.taken[z]!.add(this.i(xx, yy));
  }
  /** A tile nothing stands on (furniture or a prop). */
  clear(z: number, x: number, y: number) {
    return !this.taken[z]!.has(this.i(x, y)) && !this.b.lv[z]!.obj[this.i(x, y)];
  }
  inBuilding = (x: number, y: number) =>
    x >= BX && y >= BY && x < BX + 3 * CELL && y < BY + 3 * CELL;

  /** A template laid into the block at (x0, y0), turned r; its floor walled as the building's. */
  paste(t: BlockData, x0: number, y0: number, z: number, r: Turn) {
    const L = t.lv[t.below]!;
    for (let y = 0; y < t.h; y++)
      for (let x = 0; x < t.w; x++) {
        const p = turnPt(x, y, t.w, t.h, r);
        const skin = (L.floor[y * t.w + x] || "indoor").split("/")[0]!;
        this.floor(z, x0 + p.x, y0 + p.y, `${skin}/concrete/plaster`);
        const o = L.obj[y * t.w + x];
        if (o) this.obj(z, x0 + p.x, y0 + p.y, o);
        for (const [dx, dy] of [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ] as const) {
          const e = edgeIndex(t.w, x, y, dx, dy);
          const k = L[e.list][e.i];
          if (!k) continue;
          const d = turnDir(dx, dy, r);
          this.edge(z, x0 + p.x, y0 + p.y, d.x, d.y, k);
        }
      }
    for (const f of t.furniture) {
      const q = turnRect(f.x, f.y, f.w, f.h, t.w, t.h, r),
        d = turnDir(f.dx, f.dy, r);
      this.b.furniture.push({
        ...f,
        x: x0 + q.x,
        y: y0 + q.y,
        w: q.w,
        h: q.h,
        z,
        dx: d.x,
        dy: d.y,
      });
      for (let yy = 0; yy < q.h; yy++)
        for (let xx = 0; xx < q.w; xx++) this.taken[z]!.add(this.i(x0 + q.x + xx, y0 + q.y + yy));
    }
    for (const l of t.lights) {
      const p = turnPt(l.x, l.y, t.w, t.h, r);
      this.b.lights.push({ ...l, x: x0 + p.x, y: y0 + p.y, z });
    }
  }

  /**
   * A door on the edge between two runs of tiles (a and b, side by side, the
   * same length): on the pair nearest the middle with nothing standing on
   * either side. Returns the tile on a's side, or null if every one is blocked.
   */
  doorBetween(z: number, a: Pt3[], dx: number, dy: number, kind = "door"): Pt3 | null {
    const mid = (a.length - 1) / 2;
    const order = a
      .map((p, k) => ({ p, k }))
      .sort((u, v) => Math.abs(u.k - mid) - Math.abs(v.k - mid));
    for (const { p } of order) {
      const q = { x: p.x + dx, y: p.y + dy };
      const outside = !this.inBuilding(q.x, q.y);
      if (!this.clear(z, p.x, p.y) || (!outside && !this.clear(z, q.x, q.y))) continue;
      this.edge(z, p.x, p.y, dx, dy, kind);
      return p;
    }
    return null;
  }
}

/** The run of tiles along a cell's side (inside it), and the step out across that side. */
function cellSide(
  slot: number | "core",
  side: "n" | "e" | "s" | "w",
): { run: Pt3[]; d: [number, number] } {
  const c = slot === "core" ? { x: BX + CELL, y: BY + CELL } : cellAt(slot);
  const run: Pt3[] = [];
  for (let k = 0; k < CELL; k++)
    run.push(
      side === "n"
        ? { x: c.x + k, y: c.y, z: 0 }
        : side === "s"
          ? { x: c.x + k, y: c.y + CELL - 1, z: 0 }
          : side === "w"
            ? { x: c.x, y: c.y + k, z: 0 }
            : { x: c.x + CELL - 1, y: c.y + k, z: 0 },
    );
  const d: Record<string, [number, number]> = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
  return { run, d: d[side]! };
}

/** Which side of slot a faces slot b across (they're neighbours round the ring), or of the core. */
function facing(a: number | "core", b: number | "core"): "n" | "e" | "s" | "w" {
  const at = (s: number | "core") => (s === "core" ? { x: BX + CELL, y: BY + CELL } : cellAt(s));
  const p = at(a),
    q = at(b);
  return q.x > p.x ? "e" : q.x < p.x ? "w" : q.y > p.y ? "s" : "n";
}

/** Rooms with one way in (what the Order knows is kept behind a single door). */
const ONE_DOOR = new Set(["fusion", "sigint"]);
const MIDDLE = [1, 3, 5, 7];
/** The ground floor's halls (sim/base/building.ts HALLS): a corner room opens onto the one beside it. */
const HALL_OF: Record<number, number> = { 0: 1, 2: 1, 4: 5, 6: 5 };

/**
 * Where a floor's doors go, as (slot, the slot or core across): one a side at most.
 * The ground floor: every room has one door, onto the spine (a middle room's onto the core, a
 * corner's onto the lobby or the security hall beside it), and the halls open onto the core.
 * Upstairs and the basement: a door between neighbours round the ring and from each middle room
 * into the core, but a fusion or SIGINT room has one door only (onto the core if it can, else onto
 * a neighbour that isn't one); then any room left with no way to the core gets one.
 */
export function doorsOf(floor: number, of: (slot: number) => Group): [number, number | "core"][] {
  const groups = [...new Set([0, 1, 2, 3, 4, 5, 6, 7].map(of))];
  const toCore = (g: Group) => MIDDLE.find((s) => g.slots.includes(s));
  if (floor === 0)
    return groups.map((g) => {
      const m = toCore(g);
      return m !== undefined ? [m, "core"] : [g.slots[0]!, HALL_OF[g.slots[0]!]!];
    });
  // The ring's borders: (slot, next slot) where two rooms meet.
  const borders: [number, number][] = [];
  for (let s = 0; s < 8; s++) if (of(s) !== of((s + 1) % 8)) borders.push([s, (s + 1) % 8]);
  const one = (g: Group) => ONE_DOOR.has(g.kind);
  const doors: [number, number | "core"][] = [];
  // The single-door rooms first: their one door.
  for (const g of groups.filter(one)) {
    const m = toCore(g);
    if (m !== undefined) doors.push([m, "core"]);
    else {
      const mine = borders.filter(([a, b]) => of(a) === g || of(b) === g);
      const pick = mine.find(([a, b]) => !one(of(a) === g ? of(b) : of(a))) ?? mine[0];
      if (pick) doors.push(pick);
    }
  }
  // The rest: every border and core side neither of whose rooms is a single-door room.
  for (const [a, b] of borders) if (!one(of(a)) && !one(of(b))) doors.push([a, b]);
  for (const s of MIDDLE) if (!one(of(s))) doors.push([s, "core"]);
  // Anyone shut in (between single-door rooms, away from the core): a door to a room that's reached.
  const reached = () => {
    const seen = new Set<Group | "core">(["core"]);
    for (let grew = true; grew;) {
      grew = false;
      for (const [a, b] of doors) {
        const u = of(a),
          v = b === "core" ? "core" : of(b);
        if (seen.has(u) !== seen.has(v)) {
          seen.add(u);
          seen.add(v);
          grew = true;
        }
      }
    }
    return seen;
  };
  for (let seen = reached(); groups.some((g) => !seen.has(g)); seen = reached()) {
    // A border between a room reached and one not, through an ordinary room if there is one.
    const open = borders.filter(([a, b]) => seen.has(of(a)) !== seen.has(of(b)));
    const pick = open.find(([a, b]) => !one(of(a)) && !one(of(b))) ?? open[0];
    if (!pick) break;
    doors.push(pick);
  }
  return doors;
}

/** The base's block and what the battle needs of it. */
export function baseBlock(layout: BaseLayout): { block: BlockData; info: BaseInfo } {
  const B = new Builder();
  const g = LV.ground;
  // ---- The grounds: paving inside a chain-link fence, the checkpoint at the front gate, a back gate.
  B.fill(g, 0, 0, SIZE - 1, SIZE - 1, "pavement");
  // Barbed chain-link round the edge, two tiles a panel, facing in; the front gate (four tiles)
  // and the back gate (two) left open.
  for (let k = 0; k < SIZE; k += 2) {
    if (k !== 14 && k !== 16) B.piece("chainlink_barbed", k, SIZE - 1, g, 0, -1);
    if (k !== 14) B.piece("chainlink_barbed", k, 0, g, 0, 1);
  }
  for (let k = 1; k < SIZE - 1; k += 2) {
    B.piece("chainlink_barbed", 0, k, g, 1, 0);
    B.piece("chainlink_barbed", SIZE - 1, k, g, -1, 0);
  }
  // The checkpoint: the guard's booth beside the gate, the barrier arm across it, a chicane of blocks inside.
  B.piece("guard_booth", 12, SIZE - 2, g, 0, -1);
  B.piece("boom_barrier", 18, SIZE - 2, g, 0, -1);
  B.piece("concrete_barrier", 13, SIZE - 3, g, 0, -1);
  B.piece("concrete_barrier", 17, SIZE - 4, g, 0, -1);
  // Cars in the yard, lights round the fence.
  B.b.vehicles.push(
    { x: 4, y: SIZE - 4, z: g, w: 3, h: 2, kind: "car", front: 1, under: "pavement", paint: -1 },
    { x: 23, y: SIZE - 4, z: g, w: 3, h: 2, kind: "suv", front: -1, under: "pavement", paint: -1 },
  );
  for (const [x, y] of [
    [1, 1],
    [SIZE - 2, 1],
    [1, SIZE - 2],
    [SIZE - 2, SIZE - 2],
    [1, 15],
    [SIZE - 2, 15],
    [8, SIZE - 2],
    [23, SIZE - 2],
    [10, 1],
    [21, 1],
  ] as const)
    B.b.lights.push({ x, y, z: g });

  // ---- The building: the core on every floor, the rooms round it.
  const core = { x: BX + CELL, y: BY + CELL };
  for (const z of [LV.basement, LV.ground, LV.first])
    B.fill(z, core.x, core.y, core.x + CELL - 1, core.y + CELL - 1, "tile/concrete/plaster");
  // The stairs, basement to roof, in the core's back right; the hall round them.
  const sx = core.x + 4,
    sy = core.y + 1;
  for (let z: number = LV.basement; z < LV.roof; z++) {
    const up = (z - LV.basement) % 2 === 0;
    B.b.flights.push(
      up
        ? { x: sx, y: sy + 1, z, w: 1, h: 2, kind: "indoor", dx: 0, dy: -1 }
        : { x: sx + 1, y: sy + 1, z, w: 1, h: 2, kind: "indoor", dx: 0, dy: 1 },
    );
    for (let y = sy; y < sy + 4; y++) for (let x = sx; x < sx + 3; x++) B.taken[z]!.add(B.i(x, y));
  }
  for (const z of [LV.basement, LV.ground, LV.first]) {
    B.b.lights.push({ x: core.x + 2, y: core.y + 5, z, ceiling: true });
  }
  // The roof: over the whole building; the stair house over the stairs, its door onto the roof; the helipad.
  B.fill(LV.roof, BX, BY, BX + 3 * CELL - 1, BY + 3 * CELL - 1, "roof");
  B.fill(LV.roof, sx, sy, sx + 2, sy + 3, "concrete/concrete/plaster");
  B.fill(LV.top, sx, sy, sx + 2, sy + 3, "roof");
  B.edge(LV.roof, sx, sy, 0, -1, "door");
  const pad = { x: BX + 11, y: BY + 19 };
  const lz: Pt3[] = [];
  for (const [dx, dy] of [
    [-1, -1],
    [0, -1],
    [1, -1],
    [-1, 0],
    [0, 0],
    [1, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
  ] as const)
    lz.push({ x: pad.x + dx, y: pad.y + dy, z: LV.roof });
  for (const p of lz) B.floor(LV.roof, p.x, p.y, "concrete");
  B.b.lights.push(
    { x: pad.x - 2, y: pad.y - 2, z: LV.roof },
    { x: pad.x + 2, y: pad.y + 2, z: LV.roof },
  );
  B.piece("satellite_dish", BX + 2, BY + 2, LV.roof, 0, 1);
  B.piece("cooling_unit", BX + 20, BY + 3, LV.roof, 0, 1);
  B.piece("cooling_unit", BX + 21, BY + 3, LV.roof, 0, 1);

  // ---- The rooms, floor by floor: each group its template, turned to face out.
  const rooms: BuiltRoom[] = [];
  const groupOf = new Map<string, Group>();
  for (const floor of [-1, 0, 1]) {
    const z = levelOf(floor);
    for (const gr of groups(layout.rooms, floor)) {
      const n = gr.slots.length;
      const t = template(n === 1 ? `room-${gr.kind}` : `room-${gr.kind}-${n}`);
      const cells = gr.slots.map(cellAt);
      const x0 = Math.min(...cells.map((c) => c.x)),
        y0 = Math.min(...cells.map((c) => c.y));
      B.paste(t, x0, y0, z, gr.r);
      const x1 = Math.max(...cells.map((c) => c.x)) + CELL - 1,
        y1 = Math.max(...cells.map((c) => c.y)) + CELL - 1;
      rooms.push({ kind: gr.kind, z, x0, y0, x1, y1 });
      for (const s of gr.slots) groupOf.set(`${floor}:${s}`, gr);
    }
    // Walls between neighbouring rooms round the ring (not inside a long room), and between each
    // middle room and the core; doors where doorsOf puts them.
    const of = (slot: number) => groupOf.get(`${floor}:${slot}`)!;
    const wall = (a: number, b: number | "core") => {
      const { run, d } = cellSide(a, facing(a, b));
      for (const p of run) B.edge(z, p.x, p.y, d[0], d[1], "wall");
    };
    for (let slot = 0; slot < 8; slot++)
      if (of(slot) !== of((slot + 1) % 8)) wall(slot, (slot + 1) % 8);
    for (const slot of [1, 3, 5, 7]) wall(slot, "core");
    for (const [a, b] of doorsOf(floor, of)) {
      const { run, d } = cellSide(a, facing(a, b));
      B.doorBetween(z, run, d[0], d[1]);
    }
  }
  // Windows in the outer walls (ground and first floors), at the same places in every cell (1, 5, 6).
  for (const z of [LV.ground, LV.first])
    for (let slot = 0; slot < 8; slot++)
      for (const side of ["n", "e", "s", "w"] as const) {
        const { run, d } = cellSide(slot, side);
        if (B.inBuilding(run[0]!.x + d[0], run[0]!.y + d[1])) continue;
        for (const k of [1, 5, 6]) {
          const p = run[k]!;
          if (!B.edgeOf(z, p.x, p.y, d[0], d[1])) B.edge(z, p.x, p.y, d[0], d[1], "window");
        }
      }
  // The two ways in at street level: the lobby's sliding doors at the front; the security hall's door at the back.
  const front = cellSide(1, "s");
  for (const k of [3, 4]) {
    const p = front.run[k]!;
    B.edge(g, p.x, p.y, 0, 1, "slide");
  }
  {
    const { run, d } = cellSide(5, "n");
    // Not where a window is.
    const spots = run.filter((_, k) => ![1, 5, 6].includes(k));
    B.doorBetween(g, spots, d[0], d[1]);
  }

  // ---- Where the team starts: the clear floor of the core and the lobby, ground floor.
  const start: Pt3[] = [];
  const lobby = rooms.find((r) => r.kind === "lobby")!;
  for (const r of [{ x0: core.x, y0: core.y, x1: core.x + CELL - 1, y1: core.y + CELL - 1 }, lobby])
    for (let y = r.y0; y <= r.y1; y++)
      for (let x = r.x0; x <= r.x1; x++) if (B.clear(g, x, y)) start.push({ x, y, z: g });
  return { block: B.b, info: { rooms, lz, start } };
}
