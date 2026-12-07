// Stage 3 of aircraft as units: kit from the hold away from home, and the surgical module.
import { describe, expect, it } from "vitest";
import { newCampaign } from "../campaign/campaign";
import { advance, dismissEvent } from "../core/clock";
import { isDeployed, type GameState } from "../core/state";
import { DAY, HOUR } from "../core/time";
import { fromArmoury, gearOf, kitAt, stockAt, toArmoury } from "../people/equipment";
import { roomAboard } from "../base/load";
import { tacticalIssue } from "../testing";

/** A jet waiting at an airfield in Milan with two operatives aboard and a crate of rifle rounds. */
function away(seed = 1) {
  const s: GameState = newCampaign("inquisitor", seed);
  s.story.fallAt = 8.64e15;
  const jet = s.aircraft[0]!;
  const crew = s.agents.slice(0, 2);
  for (const a of crew) a.gear = tacticalIssue();
  jet.aboard = crew.map((a) => a.id);
  jet.at = { kind: "field", city: "Milan", regionId: "italy" };
  jet.pos = { lat: 45.46, lon: 9.19 };
  jet.cargo = { captives: [], items: { "556-ball": 60, pistol: 1 } };
  return { s, jet, crew };
}

describe("kit from the hold, away from home", () => {
  it("takes from and puts back into the hold, not the base's armoury", () => {
    const { s, jet, crew } = away();
    const a = crew[0]!;
    expect(isDeployed(s, a)).toBe(true);
    const at = kitAt(s, a.id);
    expect(typeof at === "string" ? at : at.stock.name).toMatch(/hold/);
    const base = s.installations.find((b) => b.id === jet.baseId)!;
    const armoury = stockAt(base, "556-ball");
    expect(fromArmoury(s, a.id, "556-ball")).toBeNull();
    expect(jet.cargo!.items!["556-ball"] ?? 0).toBeLessThan(60);
    expect(stockAt(base, "556-ball")).toBe(armoury);
    // The helmet back into the hold: a crate aboard.
    expect(toArmoury(s, a.id, { slot: "helmet" })).toBeNull();
    expect(gearOf(a).helmet).toBeUndefined();
    expect(jet.cargo!.items!.helmet).toBe(1);
    // Nothing that isn't there.
    expect(fromArmoury(s, a.id, "m249")).toMatch(/None in .*hold/);
  });

  it("refuses what the hold has no room for", () => {
    const { s, jet, crew } = away();
    // Fill the cabin: ten more aboard, and crates to the last quarter seat.
    jet.aboard.push(...Array.from({ length: 10 }, (_, i) => `ghost-${i}`));
    jet.cargo!.items = { "556-ball": 0 };
    delete jet.cargo!.items["556-ball"];
    expect(roomAboard(jet)).toBe(0);
    expect(toArmoury(s, crew[0]!.id, { slot: "helmet" })).toMatch(/No room/);
    expect(gearOf(crew[0]!).helmet).toBeDefined();
  });

  it("is closed while the team is at work, and on a covert job with no aircraft", () => {
    const { s, jet, crew } = away();
    s.missions.push({ craftIds: [jet.id], agentIds: [crew[0]!.id], option: "stakeout" } as never);
    expect(kitAt(s, crew[0]!.id)).toMatch(/at work/);
    expect(typeof kitAt(s, crew[1]!.id)).not.toBe("string");
  });
});

/** Runs the clock, dismissing whatever comes up. */
function run(s: GameState, ms: number) {
  const end = s.time + ms;
  while (s.time < end) {
    while (s.events.length) dismissEvent(s);
    advance(s, end - s.time);
  }
}

describe("the surgical module", () => {
  it("heals the wounded aboard away from home; without it they stay hurt until home", () => {
    const { s, jet, crew } = away();
    for (const a of crew) a.hp = a.vitality / 2;
    run(s, 2 * DAY);
    expect(crew[0]!.hp).toBe(crew[0]!.vitality / 2);
    jet.surgery = true;
    run(s, 12 * HOUR);
    expect(crew[0]!.hp).toBeGreaterThan(crew[0]!.vitality / 2);
  });
});
