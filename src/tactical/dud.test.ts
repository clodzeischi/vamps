// A dud on the battlescape (docs/design/levels.md, Gameplays): the hideout
// empty, what was left behind found by walking onto it, the neighbours as
// witnesses, done when the team has gone.
import { describe, expect, it } from "vitest";
import { emptyMap, setTile, T, type BattleMap, type Pt3 } from "./map/map";
import { agents, DEFAULT_OPTIONS, type Battle } from "./battle";
import { newSkirmish } from "./setup";
import { commandMove } from "./commands";
import { generateMap } from "./map/mapgen";

const P = (x: number, y: number, z = 0): Pt3 => ({ x, y, z });

function setup(): Battle {
  const m: BattleMap = emptyMap(20, 20, 1, 0, "urban", 1);
  for (let y = 0; y < 20; y++)
    for (let x = 0; x < 20; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
  m.spawns = [{ ...P(10, 14), side: "civilian" }];
  m.lz = Array.from({ length: 9 }, () => P(2, 2));
  m.evidence = [P(6, 2), P(12, 12)];
  const b = newSkirmish(m, 3, { ...DEFAULT_OPTIONS, arrival: "jet", dud: true });
  b.units = b.units.filter((u) => u.side !== "agent" || u.id === "a0");
  return b;
}

describe("a dud on the battlescape", () => {
  it("walking onto what was left behind finds it", () => {
    const b = setup();
    const a = agents(b)[0]!;
    Object.assign(a, { x: 2, y: 2, tu: 100 });
    const civ = b.units.find((u) => u.kind === "civilian")!;
    civ.facing = Math.PI / 2; // looking away, down the map
    const ev = commandMove(b, a, P(6, 2));
    expect(typeof ev).not.toBe("string");
    expect(b.evidence![0]!.found).toBe(true);
    expect(b.evidence![1]!.found).toBe(false);
  });

  it("a civilian who sees one of ours is a witness, once", () => {
    const b = setup();
    const a = agents(b)[0]!;
    Object.assign(a, { x: 10, y: 6, tu: 100, sneak: false });
    const civ = b.units.find((u) => u.kind === "civilian")!;
    civ.facing = -Math.PI / 2; // up the map, toward the agent
    commandMove(b, a, P(10, 9));
    commandMove(b, a, P(11, 9));
    expect(b.witnesses).toEqual([civ.id]);
  });

  it("the map: the hideout stands empty, its evidence in its rooms", () => {
    const m = generateMap({
      setting: "urban",
      size: "den",
      seed: 7,
      thralls: 0,
      vampires: 0,
      civilians: 4,
      evidence: 3,
    });
    expect(m.spawns.filter((s) => s.side !== "civilian")).toHaveLength(0);
    expect(m.evidence!.length).toBeGreaterThanOrEqual(2);
    for (const e of m.evidence!) expect(m.tiles[e.z * m.w * m.h + e.y * m.w + e.x]).toBe(T.FLOOR);
  });
});
