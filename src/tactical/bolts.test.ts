// The standard bolt (docs/design/inventory.md, Rounds): a broadhead that cuts through soft armour,
// and a person it wounds bleeds to death unless it uses an IFAK.
import { describe, expect, it } from "vitest";
import { emptyMap, setTile, T, type Pt3 } from "./map/map";
import { agents, DEFAULT_OPTIONS, type Battle } from "./battle";
import { wound } from "./harm";
import { newSkirmish } from "./setup";
import { endTurn } from "./turns";
import { fireOf } from "./rules";

const P = (x: number, y: number, z = 0): Pt3 => ({ x, y, z });

/** An agent who can't be hurt and holds no fire; one thrall, with an IFAK or without. */
function setup(ifak: boolean): Battle {
  const m = emptyMap(12, 12, 1, 0, "urban", 1);
  for (let y = 0; y < 12; y++)
    for (let x = 0; x < 12; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
  m.spawns = [{ ...P(8, 8), side: "thrall" }];
  m.lz = Array.from({ length: 9 }, () => P(1, 1));
  const b = newSkirmish(m, 5, { ...DEFAULT_OPTIONS, night: false });
  b.units = b.units.filter((u) => u.side !== "agent" || u.id === "a0");
  const a = agents(b)[0]!;
  Object.assign(a, { ...P(1, 1), hp: 999, maxHp: 999, tu: 0 });
  const t = thrall(b);
  Object.assign(t, { hp: 30, maxHp: 30, armour: 0, tier: "thrall" });
  t.gear.stowed = ifak ? [{ item: "medkit", in: "pocket0", x: 0, y: 0 }] : [];
  return b;
}
const thrall = (b: Battle) => b.units.find((u) => u.kind === "thrall")!;
const bolt = fireOf("crossbow", "bolt-standard");

describe("the standard bolt", () => {
  it("a thrall it wounds bleeds to death over its next two turns", () => {
    const b = setup(false);
    const t = thrall(b);
    wound(b, agents(b)[0]!, t, 6, false, bolt);
    expect(t.haemorrhage).toBeGreaterThan(0);
    const cut = t.hp;
    endTurn(b);
    expect(t.alive).toBe(true);
    expect(t.hp).toBeLessThan(cut);
    endTurn(b);
    expect(t.alive).toBe(false);
  });

  it("one with an IFAK uses it at once and lives", () => {
    const b = setup(true);
    const t = thrall(b);
    wound(b, agents(b)[0]!, t, 6, false, bolt);
    endTurn(b);
    expect(t.haemorrhage).toBeFalsy();
    endTurn(b);
    expect(t.alive).toBe(true);
  });

  it("other bolts don't cut so, and armour counts less against the broadhead", () => {
    const b = setup(false);
    const t = thrall(b);
    const a = agents(b)[0]!;
    t.armour = 10;
    const coated = wound(b, a, t, 20, false, fireOf("crossbow", "bolt-coated")).hit.damage;
    expect(t.haemorrhage).toBeFalsy();
    t.hp = 30;
    expect(wound(b, a, t, 20, false, bolt).hit.damage).toBeGreaterThan(coated);
  });
});
