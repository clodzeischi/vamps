// The Adversary (adversary.ts): fighting a rank is how its numbers are learned; no autopsy.
import { describe, expect, it } from "vitest";
import { rng } from "../sim/core/rng";
import { newCampaign } from "../sim/campaign/campaign";
import { autoResolve } from "./autocombat";
import { playTactician } from "./tactician";
import { battleOutcome } from "./campaign";
import { battleFor, condition } from "./autoscenes";
import { merge, type Adversary } from "./adversary";
import { TIERS } from "./battle";

const fight = (i: number) =>
  battleFor({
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
    night: true,
  });

describe("the adversary", () => {
  it("records what a fight shows of each rank, and nothing the team didn't see", () => {
    const all: Adversary = {};
    for (let i = 0; i < 3; i++) {
      const b = fight(i);
      playTactician(b);
      merge(all, battleOutcome(b).adversary ?? {});
    }
    const thrall = all.thrall!;
    expect(thrall.seen).toBeGreaterThan(0);
    expect(thrall.hp[0]).toBeGreaterThanOrEqual(TIERS.thrall.hp[0]);
    // People take bullets in full; vampires half of it.
    expect(thrall.response.ballistic).toEqual([1, 1]);
    expect(thrall.armour?.[0]).toBe(0);
    const v = all.vampire ?? all.feral;
    expect(v).toBeDefined();
    if (v!.response.ballistic) expect(v!.response.ballistic[1]).toBeLessThan(1);
    // No rank appears that wasn't there.
    expect(all.elder).toBeUndefined();
    expect(all.guard).toBeUndefined();
  }, 30_000);

  it("a fight left to the team records whom it met, not how they took a hit", () => {
    const o = autoResolve(fight(0), rng({ rng: 90 }));
    expect(o.adversary?.thrall?.seen).toBeGreaterThan(0);
    expect(o.adversary?.thrall?.response).toEqual({});
  });

  it("a new campaign knows nothing of them", () => {
    expect(newCampaign("inquisitor", 3).adversary).toEqual({});
  });
});
