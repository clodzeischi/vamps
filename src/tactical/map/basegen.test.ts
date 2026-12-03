// Our base as a battle map (docs/design/levels.md, Defence): built from the
// floor plan, it passes the editor's checks whatever the plan.
import { describe, expect, it } from "vitest";
import { baseBlock, type BaseRoom } from "./basegen";
import { compile } from "./blocks";
import { blockIssues } from "../../editor/checks";
import { walkable } from "./map";

const PADOVA: BaseRoom[] = [
  { kind: "storage", floor: -1, slot: 0 },
  { kind: "fusion", floor: -1, slot: 1 },
  { kind: "sigint", floor: 1, slot: 3 },
  { kind: "quarters", floor: 0, slot: 3 },
  { kind: "lab", floor: 0, slot: 5 },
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

  it("a line of three of a kind is one long room", () => {
    const { info } = baseBlock({ rooms: BUSY });
    const labs = info.rooms.filter((r) => r.kind === "lab");
    expect(labs).toHaveLength(1);
    expect(labs[0]!.x1 - labs[0]!.x0 + 1).toBe(24);
  });
});
