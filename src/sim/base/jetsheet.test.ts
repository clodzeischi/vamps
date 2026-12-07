// The jet's sheet: one change at a time (board, get off, stow kit, all of a kind), and an operative
// aboard a jet at home reaching into both the armoury and its hold.
import { describe, expect, it } from "vitest";
import { newCampaign } from "../campaign/campaign";
import { fromArmoury, gearOf, kitStores, stockAt, toArmoury } from "../people/equipment";
import { holdCells, movablePeople, stow, stowMost, toggleAboard } from "./transfers";

function home() {
  const s = newCampaign("inquisitor", 3);
  const jet = s.aircraft[0]!;
  const base = s.installations.find((b) => b.id === jet.baseId)!;
  return { s, jet, base };
}

describe("the jet's sheet", () => {
  it("boards and lets off one at a time", () => {
    const { s, jet, base } = home();
    const a = movablePeople(s, base.id).find((x) => x.kind === "agent")!.p;
    expect(toggleAboard(s, jet.id, a.id)).toBeNull();
    expect(jet.aboard).toEqual([a.id]);
    expect(toggleAboard(s, jet.id, a.id)).toBeNull();
    expect(jet.aboard).toEqual([]);
  });

  it("stows kit from the armoury into the hold and back, rounds by the stack, as much as fits", () => {
    const { s, jet, base } = home();
    base.armoury = { ...base.armoury, rifle: 10, "9mm-ball": 500 };
    // Six rifles fit the 12 x 6 hold; asked for ten, it takes six.
    expect(stowMost(s, jet.id, "rifle", 10)).toBe(6);
    expect(stow(s, jet.id, "rifle", 6)).toBeNull();
    expect(stockAt(base, "rifle")).toBe(4);
    expect(stow(s, jet.id, "rifle", 1)).toMatch(/fit/);
    // 500 rounds are four stacks: four cells, not five hundred of anything.
    expect(stow(s, jet.id, "9mm-ball", 500)).toBeNull();
    expect(holdCells(jet.kind, jet.cargo!.items).used).toBe(6 * 8 + 4);
    // All of a kind back in one go.
    expect(stow(s, jet.id, "9mm-ball", -500)).toBeNull();
    expect(stockAt(base, "9mm-ball")).toBe(500);
    expect(jet.cargo!.items!["9mm-ball"]).toBeUndefined();
  });

  it("an operative aboard at home reaches the armoury and the hold", () => {
    const { s, jet, base } = home();
    const a = movablePeople(s, base.id).find((x) => x.kind === "agent")!.p;
    base.armoury = { ...base.armoury, helmet: 2 };
    expect(toggleAboard(s, jet.id, a.id)).toBeNull();
    expect(stow(s, jet.id, "helmet", 1)).toBeNull();
    const at = kitStores(s, a.id);
    expect(typeof at === "string" ? at : at.stores.map((x) => x.id)).toEqual(["armoury", jet.id]);
    // The helmet from the hold onto their head, then back to the armoury.
    expect(fromArmoury(s, a.id, "helmet", { slot: "helmet" }, jet.id)).toBeNull();
    expect(jet.cargo?.items?.helmet).toBeUndefined();
    expect(gearOf(a).helmet).toBe("helmet");
    expect(toArmoury(s, a.id, { slot: "helmet" }, "armoury")).toBeNull();
    expect(stockAt(base, "helmet")).toBe(2);
  });
});
