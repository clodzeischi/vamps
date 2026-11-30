// Sedatives (docs/design/tactical.md, Taking them alive): a thrall put to
// sleep and taken; a vampire held in torpor; a den's phones and laptops.
import { describe, expect, it } from "vitest";
import { emptyMap, setTile, T, type BattleMap, type Pt3 } from "./map/map";
import { agents, DEFAULT_OPTIONS, enemies, TU_COST, VAMPIRE_SEDATION, type Battle } from "./battle";
import { commandCapture, commandInject, injectBlocker } from "./commands";
import { sedate, wound } from "./harm";
import { newSkirmish } from "./setup";
import { checkEnd } from "./turns";
import { fireOf } from "./rules";
import { battleOutcome } from "./campaign";
import { countOf } from "../sim/people/inventory";

const P = (x: number, y: number, z = 0): Pt3 => ({ x, y, z });

function field(): BattleMap {
  const m = emptyMap(12, 12, 2, 0, "urban", 1);
  for (let y = 0; y < 12; y++)
    for (let x = 0; x < 12; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
  return m;
}

/** One agent at (3, 3) with both sedatives in a pocket; a thrall at (4, 3) and a vampire at (3, 4). */
function setup(): Battle {
  const m = field();
  m.spawns = [
    { ...P(4, 3), side: "thrall" },
    { ...P(3, 4), side: "vampire" },
  ];
  m.lz = Array.from({ length: 9 }, () => P(0, 0));
  const b = newSkirmish(m, 5, {
    ...DEFAULT_OPTIONS,
    arrival: "jet",
    night: false,
    bloodline: "huaca",
  });
  b.units = b.units.filter((u) => u.side !== "agent" || u.id === "a0");
  Object.assign(b.units[0]!, P(3, 3));
  const a = agents(b)[0]!;
  a.gear.stowed = [
    { item: "sedative", in: "pocket0", x: 0, y: 0 },
    { item: "vampire-sedative", in: "pocket1", x: 0, y: 0 },
  ];
  a.tu = 80;
  return b;
}
const thrall = (b: Battle) => b.units.find((u) => u.kind === "thrall")!;
const vampire = (b: Battle) => b.units.find((u) => u.kind === "vampire")!;

describe("sedatives", () => {
  it("put a thrall to sleep: out of the fight, taken alive with a hand free, used up", () => {
    const b = setup();
    const [a, t] = [agents(b)[0]!, thrall(b)];
    expect(commandInject(b, a, t, "sedative")).not.toBeTypeOf("string");
    expect(t.sedated).toBe(true);
    expect(a.tu).toBe(80 - TU_COST.inject);
    expect(countOf(a.gear, "sedative")).toBe(0);
    expect(enemies(b)).not.toContain(t); // nothing left to fight in it
    expect(commandCapture(b, a, t)).not.toBeTypeOf("string");
    expect(t.captured).toBe(true);
  });

  it("the thralls' sedative is burned off by a vampire; the vampires' holds one badly hurt, slows a fresh one", () => {
    const b = setup();
    const v = vampire(b);
    expect(sedate(b, v, "thrall").map((e) => e.kind === "status" && e.text)).toEqual([
      "Burns it off",
    ]);
    expect(v.torpor).toBe(0);
    sedate(b, v, "vampire");
    expect(v.torpor).toBe(0);
    expect(v.slowed).toBe(VAMPIRE_SEDATION.slow);
    v.hp = Math.floor(v.maxHp * VAMPIRE_SEDATION.below);
    sedate(b, v, "vampire");
    expect(v.torpor).toBeGreaterThan(VAMPIRE_SEDATION.longer);
    const was = v.torpor;
    sedate(b, v, "vampire");
    expect(v.torpor).toBe(was + VAMPIRE_SEDATION.longer); // held under
  });

  it("a sedative bolt puts a thrall it hits to sleep", () => {
    const b = setup();
    const [a, t] = [agents(b)[0]!, thrall(b)];
    t.hp = 30;
    wound(b, a, t, 4, false, fireOf("crossbow", "bolt-sedative"));
    expect(t.sedated).toBe(true);
    expect(injectBlocker(b, a, t, "sedative")).toBe("Get next to it first"); // nothing more to do to it
  });

  it("with a win, the thralls still asleep are taken alive; the den's phones count when picked up", () => {
    const b = setup();
    const [a, t, v] = [agents(b)[0]!, thrall(b), vampire(b)];
    commandInject(b, a, t, "sedative");
    v.alive = false;
    b.devices = [{ id: "d0", ...P(9, 9), found: true, seen: true }];
    checkEnd(b);
    expect(b.result).toBe("won");
    const o = battleOutcome(b);
    expect(o.thrallsTaken).toBe(1);
    expect(o.devices).toBe(1);
  });
});
