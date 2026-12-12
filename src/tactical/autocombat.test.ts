// The auto-combat (docs/design/tactical.md, Auto-combat; autocombat.ts): odds that follow the
// strength of each side, and outcomes that look like a fight was had: neither everything spent
// on an easy job, nor a hard one walked away from unscathed.
import { describe, expect, it } from "vitest";
import { rng } from "../sim/core/rng";
import type { Gear } from "../sim/people/inventory";
import { ITEMS, type ItemId } from "../data/equipment";
import { autoOdds, autoResolve } from "./autocombat";
import { battleFor, condition, type Condition } from "./autoscenes";

/** A heavy tactical team of four, good shots, against a nest by day, at the start of the war. */
const easy = (i: number): Condition => ({
  ...condition(i),
  gameplay: "raid",
  site: "nest",
  thralls: 3,
  vampires: 1,
  teamSize: 4,
  loadout: "heavy",
  combat: 65,
  vitality: 55,
  hurt: false,
  fallen: 0,
  level: 1,
  guards: 0,
  night: false,
});

/** A light tactical team of four against a den by night, late in the war (threat V, guards). */
const hard = (i: number): Condition => ({
  ...easy(i),
  site: "den",
  thralls: 5,
  vampires: 3,
  loadout: "light",
  combat: 50,
  vitality: 45,
  fallen: 4,
  level: 5,
  guards: 0.34,
  night: true,
});

/** Grenades, or a kit's uses left. */
const count = (g: Gear, item: ItemId) =>
  g.stowed
    .filter((x) => x.item === item)
    .reduce((t, x) => t + (x.ammo ?? ITEMS[item].uses ?? 1), 0);

function sample(make: (i: number) => Condition, n: number) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const b = battleFor(make(i));
    const had = Object.fromEntries(
      b.units.filter((u) => u.kind === "agent").map((u) => [u.id, structuredClone(u.gear)]),
    );
    const o = autoResolve(b, rng({ rng: 77 + i }));
    out.push({ o, had });
  }
  return out;
}

describe("auto-combat", () => {
  it("the odds follow the strength of each side, and add up", () => {
    const e = autoOdds(battleFor(easy(1)));
    const h = autoOdds(battleFor(hard(1)));
    expect(e.won).toBeGreaterThan(0.75);
    expect(h.won).toBeLessThan(e.won - 0.3);
    expect(e.edge).toBeGreaterThan(h.edge);
    for (const o of [e, h]) expect(o.won + o.withdrew + o.lost).toBeCloseTo(1, 6);
  });

  it("the same battle left to the team goes the same way", () => {
    const a = autoResolve(battleFor(hard(3)), rng({ rng: 5 }));
    const b = autoResolve(battleFor(hard(3)), rng({ rng: 5 }));
    expect(b).toEqual(a);
  });

  it("an easy job costs something, never everything", () => {
    const runs = sample(easy, 30);
    const won = runs.filter((r) => r.o.won).length;
    expect(won).toBeGreaterThanOrEqual(24);
    let frags = 0,
      fragsHad = 0,
      everything = 0,
      someUsed = 0;
    for (const { o, had } of runs)
      for (const [id, g] of Object.entries(o.gear ?? {})) {
        const before = count(had[id]!, "frag") + count(had[id]!, "incendiary");
        const after = count(g, "frag") + count(g, "incendiary");
        frags += after;
        fragsHad += before;
        if (before && !after) everything++;
        if (after < before) someUsed++;
      }
    // Most of the grenades come home; somebody throws one now and then; few empty their pouches.
    expect(frags / fragsHad).toBeGreaterThan(0.55);
    expect(someUsed).toBeGreaterThan(0);
    expect(everything / Object.keys(runs[0]!.had).length / runs.length).toBeLessThan(0.3);
  }, 60_000);

  it("a hard one hurts: wounds, the dead, kits used", () => {
    const runs = sample(hard, 30);
    let lostHealth = 0,
      survivors = 0,
      dead = 0,
      kits = 0,
      kitsHad = 0;
    for (const { o, had } of runs) {
      dead += o.dead.length;
      for (const [id, h] of Object.entries(o.health)) {
        lostHealth += 1 - h;
        survivors++;
        kits += count(had[id]!, "medkit") - count(o.gear![id]!, "medkit");
        kitsHad += count(had[id]!, "medkit");
      }
    }
    expect(dead / runs.length).toBeGreaterThan(1);
    expect(lostHealth / Math.max(1, survivors)).toBeGreaterThan(0.12);
    expect(kits / Math.max(1, kitsHad)).toBeGreaterThan(0.08);
  }, 60_000);
});
