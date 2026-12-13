// Our base as a battle map (docs/design/levels.md, Defence): built from the
// floor plan, it passes the editor's checks whatever the plan.
import { describe, expect, it } from "vitest";
import { baseBlock, type BaseRoom } from "./basegen";
import { compile, edgeIndex, type BlockData } from "./blocks";
import { blockIssues } from "../../editor/checks";
import { walkable } from "./map";

const PADOVA: BaseRoom[] = [
  { kind: "storage", floor: -1, slot: 0 },
  { kind: "fusion", floor: -1, slot: 1 },
  { kind: "sigint", floor: 1, slot: 3 },
  { kind: "quarters", floor: 0, slot: 3 },
  { kind: "lab", floor: 0, slot: 6 },
  { kind: "workshop", floor: 1, slot: 5 },
];
// Lines and pairs of a kind on every side, containment, the chapel.
const BUSY: BaseRoom[] = [
  ...[0, 1, 2].map((slot) => ({ kind: "lab", floor: 1, slot })),
  ...[2, 3, 4].map((slot) => ({ kind: "quarters", floor: 0, slot })),
  ...[4, 5].map((slot) => ({ kind: "containment", floor: -1, slot })),
  ...[6, 7, 0].map((slot) => ({ kind: "workshop", floor: -1, slot })),
  { kind: "chapel", floor: 1, slot: 5 },
  { kind: "chapel", floor: 1, slot: 6 },
  { kind: "fusion", floor: 0, slot: 6 },
  { kind: "sigint", floor: 0, slot: 7 },
  { kind: "bsl4", floor: 1, slot: 3 },
  { kind: "combat", floor: -1, slot: 2 },
  { kind: "tradecraft", floor: 1, slot: 7 },
];

describe("the base as a battle map", () => {
  for (const [name, rooms] of [
    ["Padova as it starts", PADOVA],
    ["a busy base", BUSY],
    ["an empty one", []],
  ] as const)
    it(`${name}: passes the editor's checks, every room reached, the helipad on the roof`, () => {
      const { block, info } = baseBlock({ rooms: [...rooms] });
      const m = compile(block);
      expect(
        blockIssues(m, block, block.nodes).map((i) => `${i.text} ${i.x},${i.y},${i.z}`),
      ).toEqual([]);
      expect(info.lz).toHaveLength(9);
      for (const p of info.lz) expect(walkable(m, p.x, p.y, p.z)).toBe(true);
      expect(info.start.length).toBeGreaterThanOrEqual(8);
      // Every room built: 8 cells a floor, in lines or alone.
      for (const z of [0, 1, 2]) {
        const cells = info.rooms
          .filter((r) => r.z === z)
          .reduce((n, r) => n + ((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1)) / 64, 0);
        expect(cells).toBe(8);
      }
    });

  /** Doors (and sliding doors) round a room's edge, inside or out. */
  const doorsRound = (
    b: BlockData,
    r: { z: number; x0: number; y0: number; x1: number; y1: number },
  ) => {
    let n = 0;
    for (let y = r.y0; y <= r.y1; y++)
      for (let x = r.x0; x <= r.x1; x++)
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const q = { x: x + dx, y: y + dy };
          if (q.x >= r.x0 && q.x <= r.x1 && q.y >= r.y0 && q.y <= r.y1) continue;
          const e = edgeIndex(32, x, y, dx, dy);
          const k = b.lv[r.z]![e.list][e.i];
          if (k === "door" || k === "slide") n++;
        }
    return n;
  };

  it("the ground floor: two ways in, front and back; every room one door onto the spine", () => {
    for (const rooms of [PADOVA, BUSY, []]) {
      const { block, info } = baseBlock({ rooms: [...rooms] });
      const ground = info.rooms.filter((r) => r.z === 1);
      expect(ground.map((r) => r.kind)).toContain("security");
      for (const r of ground.filter((x) => x.kind !== "lobby" && x.kind !== "security"))
        expect(doorsRound(block, r), `${r.kind} at ${r.x0},${r.y0}`).toBe(1);
      // The lobby: its sliding doors (two tiles) and the core; the security hall: the back door and
      // the core; a corner room's door into either is counted there too.
      const outside = (r: (typeof ground)[number]) => {
        let n = 0;
        for (let x = r.x0; x <= r.x1; x++)
          for (const [y, dy] of [
            [r.y0, -1],
            [r.y1, 1],
          ] as const) {
            if (y + dy >= 3 && y + dy < 27) continue; // still in the building
            const e = edgeIndex(32, x, y, 0, dy);
            const k = block.lv[1]![e.list][e.i];
            if (k === "door" || k === "slide") n++;
          }
        for (let y = r.y0; y <= r.y1; y++)
          for (const [x, dx] of [
            [r.x0, -1],
            [r.x1, 1],
          ] as const) {
            if (x + dx >= 4 && x + dx < 28) continue;
            const e = edgeIndex(32, x, y, dx, 0);
            const k = block.lv[1]![e.list][e.i];
            if (k === "door" || k === "slide") n++;
          }
        return n;
      };
      const ways = ground.map((r) => [r.kind, outside(r)] as const).filter(([, n]) => n);
      expect(ways.sort()).toEqual([
        ["lobby", 2],
        ["security", 1],
      ]);
    }
  });

  it("upstairs and below: a fusion or SIGINT room has one door, and every room is still reached", () => {
    const rooms: BaseRoom[] = [
      { kind: "sigint", floor: 1, slot: 0 },
      { kind: "fusion", floor: 1, slot: 1 },
      { kind: "lab", floor: 1, slot: 2 },
      { kind: "fusion", floor: -1, slot: 2 },
      { kind: "sigint", floor: -1, slot: 3 },
      { kind: "sigint", floor: -1, slot: 4 },
    ];
    const { block, info } = baseBlock({ rooms });
    const m = compile(block);
    expect(blockIssues(m, block, block.nodes).map((i) => i.text)).toEqual([]);
    for (const r of info.rooms.filter(
      (x) => (x.kind === "fusion" || x.kind === "sigint") && x.z !== 1,
    ))
      expect(doorsRound(block, r), `${r.kind} at ${r.x0},${r.y0},${r.z}`).toBe(1);
  });

  it("a line of three of a kind is one long room", () => {
    const { info } = baseBlock({ rooms: BUSY });
    const labs = info.rooms.filter((r) => r.kind === "lab");
    expect(labs).toHaveLength(1);
    expect(labs[0]!.x1 - labs[0]!.x0 + 1).toBe(24);
  });
});
