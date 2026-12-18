// The jet's sheet: one change at a time (board, get off, stow kit, all of a kind), and an operative
// aboard a jet at home reaching into both the armoury and its hold.
import { describe, expect, it } from "vitest";
import { newCampaign } from "../campaign/campaign";
import {
  fromArmoury,
  gearOf,
  issueBest,
  kitStores,
  standardIssue,
  stockAt,
  toArmoury,
} from "../people/equipment";
import {
  arrangeBlocker,
  arrangeHold,
  holdCells,
  holdMoveBlocker,
  holdOf,
  movablePeople,
  moveInHold,
  packHold,
  refitBlocker,
  refitSeats,
  seatsOf,
  stow,
  stowMost,
  toggleAboard,
} from "./transfers";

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

  it("boards nobody who is aboard another jet: they get off that one first", () => {
    const { s, jet, base } = home();
    const other = { ...jet, id: "second", name: "Second", aboard: [] as string[] };
    s.aircraft.push(other);
    const a = movablePeople(s, base.id).find((x) => x.kind === "agent")!.p;
    expect(toggleAboard(s, jet.id, a.id)).toBeNull();
    expect(toggleAboard(s, other.id, a.id)).toMatch(/off it first/);
    expect(jet.aboard).toEqual([a.id]);
    expect(other.aboard).toEqual([]);
    expect(toggleAboard(s, jet.id, a.id)).toBeNull();
    expect(toggleAboard(s, other.id, a.id)).toBeNull();
    expect(other.aboard).toEqual([a.id]);
  });

  it("stows kit from the armoury into the hold and back, rounds by the stack, as much as fits", () => {
    const { s, jet, base } = home();
    base.armoury = { ...base.armoury, rifle: 10, "9mm-ball": 500 };
    // Eight rifles fit a new jet's 16 x 6 hold; asked for ten, it takes eight.
    expect(stowMost(s, jet.id, "rifle", 10)).toBe(8);
    expect(stow(s, jet.id, "rifle", 8)).toBeNull();
    expect(stockAt(base, "rifle")).toBe(2);
    expect(stow(s, jet.id, "rifle", 1)).toMatch(/fit/);
    // 500 rounds are four stacks: four cells, not five hundred of anything.
    expect(stow(s, jet.id, "9mm-ball", 500)).toBeNull();
    expect(holdCells(jet, jet.cargo!.items).used).toBe(8 * 8 + 4);
    // All of a kind back in one go.
    expect(stow(s, jet.id, "9mm-ball", -500)).toBeNull();
    expect(stockAt(base, "9mm-ball")).toBe(500);
    expect(jet.cargo!.items!["9mm-ball"]).toBeUndefined();
  });

  it("keeps each crate where it was put: dropped on a cell, moved, taken out, through a refit", () => {
    const { s, jet, base } = home();
    base.armoury = { ...base.armoury, rifle: 10 };
    const at = () =>
      packHold(jet, jet.cargo?.items)
        .laid.map((l) => `${l.x},${l.y}`)
        .sort();
    // Rifles are 2 x 4: one dropped at (12, 2), one where it lands, none on top of another.
    expect(stow(s, jet.id, "rifle", 1, { x: 12, y: 2 })).toBeNull();
    expect(stow(s, jet.id, "rifle", 1, { x: 13, y: 0 })).toBe("No room there.");
    expect(stow(s, jet.id, "rifle", 1)).toBeNull();
    expect(at()).toEqual(["0,0", "12,2"]);
    // Moved within the hold; not off its edge.
    expect(holdMoveBlocker(s, jet.id, { x: 12, y: 2 }, { x: 15, y: 0 })).toBe("No room there.");
    expect(moveInHold(s, jet.id, { x: 12, y: 2 }, { x: 14, y: 0 })).toBeNull();
    expect(at()).toEqual(["0,0", "14,0"]);
    // Someone boarding leaves the hold as it is; the one taken out leaves the other in place.
    const a = movablePeople(s, base.id).find((x) => x.kind === "agent")!.p;
    expect(toggleAboard(s, jet.id, a.id)).toBeNull();
    expect(stow(s, jet.id, "rifle", -1, { x: 0, y: 0 })).toBeNull();
    expect(at()).toEqual(["14,0"]);
    // A seat back: the rightmost empty columns go, and the rifle closes up with them.
    expect(refitSeats(s, jet.id, 3)).toBeNull();
    expect(holdOf(jet)).toEqual([12, 6]);
    expect(at()).toEqual(["10,0"]);
  });

  it("away from base the hold can be rearranged, but nothing loaded, and not during the operation", () => {
    const { s, jet, base } = home();
    base.armoury = { ...base.armoury, rifle: 2 };
    expect(stow(s, jet.id, "rifle", 1, { x: 12, y: 2 })).toBeNull();
    jet.at = { kind: "field", city: "Lyon", regionId: "france_benelux" };
    expect(stow(s, jet.id, "rifle", 1)).toMatch(/away/);
    expect(moveInHold(s, jet.id, { x: 12, y: 2 }, { x: 0, y: 0 })).toBeNull();
    s.missions.push({ craftIds: [jet.id], option: "now" } as (typeof s.missions)[number]);
    expect(holdMoveBlocker(s, jet.id, { x: 0, y: 0 }, { x: 12, y: 2 })).toMatch(/fight/);
  });

  it("trades seats for hold space, a 4 x 6 block a seat, only in the hangar", () => {
    const { s, jet, base } = home();
    expect([seatsOf(jet), holdOf(jet)]).toEqual([12, [16, 6]]);
    expect(refitSeats(s, jet.id, 10)).toBeNull();
    expect([seatsOf(jet), holdOf(jet)]).toEqual([6, [40, 6]]);
    expect(refitSeats(s, jet.id, 0)).toBeNull();
    expect([seatsOf(jet), holdOf(jet)]).toEqual([16, [0, 6]]);
    expect(refitBlocker(s, jet.id, -1)).toMatch(/every seat/i);
    expect(refitBlocker(s, jet.id, 17)).toMatch(/every seat/i);
    // Not seats someone sits in, nor hold space kit lies in.
    const six = movablePeople(s, base.id)
      .slice(0, 6)
      .map((x) => x.p.id);
    for (const id of six) expect(toggleAboard(s, jet.id, id)).toBeNull();
    expect(refitBlocker(s, jet.id, 11)).toMatch(/taken/);
    expect(refitSeats(s, jet.id, 10)).toBeNull();
    base.armoury = { ...base.armoury, rifle: 10 };
    expect(stow(s, jet.id, "rifle", 10)).toBeNull(); // 2 x 4 each: ten fill 20 x 4 of the 40 x 6
    expect(refitBlocker(s, jet.id, 4)).toMatch(/hold/);
    expect(refitBlocker(s, jet.id, 5)).toBeNull();
    // Away from its hangar, the cabin stays as it is.
    jet.at = null;
    expect(refitBlocker(s, jet.id, 5)).toMatch(/hangar/);
  });

  it("an operative aboard at home reaches the armoury and the hold", () => {
    const { s, jet, base } = home();
    const a = movablePeople(s, base.id).find((x) => x.kind === "agent")!.p;
    base.armoury = { ...base.armoury, "night-optics": 2 };
    expect(toggleAboard(s, jet.id, a.id)).toBeNull();
    expect(stow(s, jet.id, "night-optics", 1)).toBeNull();
    const at = kitStores(s, a.id);
    expect(typeof at === "string" ? at : at.stores.map((x) => x.id)).toEqual(["armoury", jet.id]);
    // The multispectral goggles from the hold onto their head, then back to the armoury.
    expect(fromArmoury(s, a.id, "night-optics", { slot: "head" }, jet.id)).toBeNull();
    expect(jet.cargo?.items?.["night-optics"]).toBeUndefined();
    expect(gearOf(a).head).toBe("night-optics");
    expect(toArmoury(s, a.id, { slot: "head" }, "armoury")).toBeNull();
    expect(stockAt(base, "night-optics")).toBe(2);
  });
});

/** Where each crate lies: "item@x,y", sorted. */
const lying = (jet: Parameters<typeof packHold>[0] & { cargo?: { items?: object } }) =>
  packHold(jet, (jet.cargo?.items ?? {}) as Parameters<typeof packHold>[1])
    .laid.map((l) => `${l.p.item}@${l.x},${l.y}`)
    .sort();

describe("the hold, put in order and rearranged (user)", () => {
  it("Optimize packs everything from the left; Sort lays like with like, a kind to its columns", () => {
    const { s, jet, base } = home();
    base.armoury = { ...base.armoury, rifle: 2, "night-optics": 2 };
    expect(arrangeBlocker(s, jet.id, "optimize")).toBe("The hold is empty.");
    stow(s, jet.id, "night-optics", 1, { x: 6, y: 4 });
    stow(s, jet.id, "rifle", 1, { x: 10, y: 0 });
    stow(s, jet.id, "night-optics", 1, { x: 1, y: 0 });
    stow(s, jet.id, "rifle", 1, { x: 14, y: 2 });
    expect(arrangeHold(s, jet.id, "optimize")).toBeNull();
    expect(lying(jet)).toEqual(["night-optics@0,4", "night-optics@2,4", "rifle@0,0", "rifle@2,0"]);
    expect(arrangeHold(s, jet.id, "sort")).toBeNull();
    expect(lying(jet)).toEqual(["night-optics@4,0", "night-optics@4,2", "rifle@0,0", "rifle@2,0"]);
  });

  it("a crate dropped on another changes places with it", () => {
    const { s, jet, base } = home();
    base.armoury = { ...base.armoury, rifle: 1, "night-optics": 1 };
    stow(s, jet.id, "night-optics", 1, { x: 0, y: 0 });
    stow(s, jet.id, "rifle", 1, { x: 4, y: 0 });
    expect(moveInHold(s, jet.id, { x: 0, y: 0 }, { x: 4, y: 1 })).toBeNull();
    expect(lying(jet)).toEqual(["night-optics@4,0", "rifle@0,0"]);
  });

  it("from the loadout, a piece lies where it's dropped; a swap leaves the outgoing where the incoming lay", () => {
    const { s, jet, base } = home();
    const a = movablePeople(s, base.id).find((x) => x.kind === "agent")!.p;
    a.gear = { ...standardIssue(), stowed: [] };
    delete a.gear.head;
    base.armoury = { ...base.armoury, "tactical-vest": 1, "night-optics": 2 };
    expect(toggleAboard(s, jet.id, a.id)).toBeNull();
    stow(s, jet.id, "tactical-vest", 1, { x: 6, y: 0 });
    // The tactical vest from the hold onto them: the soft vest lies where it was.
    expect(
      fromArmoury(s, a.id, "tactical-vest", { slot: "armour" }, jet.id, { x: 6, y: 0 }),
    ).toBeNull();
    expect(gearOf(a).armour).toBe("tactical-vest");
    expect(lying(jet)).toEqual(["soft-vest@6,0"]);
    // Their vest dropped on the soft vest in the hold: the two change places.
    expect(toArmoury(s, a.id, { slot: "armour" }, jet.id, { x: 6, y: 1 })).toBeNull();
    expect(gearOf(a).armour).toBe("soft-vest");
    expect(lying(jet)).toEqual(["tactical-vest@6,0"]);
    // Dropped on an empty cell, it lies there, not in the next gap.
    stow(s, jet.id, "night-optics", 2, { x: 0, y: 0 });
    expect(
      fromArmoury(s, a.id, "night-optics", { slot: "head" }, jet.id, { x: 0, y: 0 }),
    ).toBeNull();
    expect(toArmoury(s, a.id, { slot: "head" }, jet.id, { x: 12, y: 4 })).toBeNull();
    expect(lying(jet).filter((x) => x.startsWith("night-optics"))).toContain("night-optics@12,4");
  });

  it("Tactical kit takes the best from the jet's hold when the armoury has none", () => {
    const { s, jet, base } = home();
    const a = movablePeople(s, base.id).find((x) => x.kind === "agent")!.p;
    a.gear = { ...standardIssue(), stowed: [] };
    delete a.gear.head;
    for (const x of ["tactical-vest", "heavy-plate", "night-optics", "stf-vest"] as const)
      delete base.armoury![x];
    base.armoury = { ...base.armoury, "tactical-vest": 1, "night-optics": 1 };
    expect(toggleAboard(s, jet.id, a.id)).toBeNull();
    stow(s, jet.id, "tactical-vest", 1, { x: 6, y: 0 });
    stow(s, jet.id, "night-optics", 1, { x: 0, y: 0 });
    expect(issueBest(s, a.id, "tactical")).toBeNull();
    expect(gearOf(a).armour).toBe("tactical-vest");
    expect(gearOf(a).head).toBe("night-optics");
    // The soft vest went back where the tactical one lay.
    expect(lying(jet)).toContain("soft-vest@6,0");
  });

  it("Tactical kit takes what the jet's hold has before anything better in the armoury", () => {
    const { s, jet, base } = home();
    const a = movablePeople(s, base.id).find((x) => x.kind === "agent")!.p;
    a.gear = { ...standardIssue(), stowed: [] };
    base.armoury = { ...base.armoury, "heavy-plate": 2, "tactical-vest": 1 };
    expect(toggleAboard(s, jet.id, a.id)).toBeNull();
    stow(s, jet.id, "tactical-vest", 1, { x: 6, y: 0 });
    expect(issueBest(s, a.id, "tactical")).toBeNull();
    expect(gearOf(a).armour).toBe("tactical-vest");
    expect(stockAt(base, "heavy-plate")).toBe(2);
  });

  it("lifting a crate takes that one, not another of its kind", () => {
    const { s, jet, base } = home();
    const a = movablePeople(s, base.id).find((x) => x.kind === "agent")!.p;
    a.gear = { ...standardIssue(), stowed: [] };
    delete a.gear.head;
    base.armoury = { ...base.armoury, "night-optics": 2 };
    expect(toggleAboard(s, jet.id, a.id)).toBeNull();
    stow(s, jet.id, "night-optics", 1, { x: 0, y: 0 });
    stow(s, jet.id, "night-optics", 1, { x: 8, y: 0 });
    expect(
      fromArmoury(s, a.id, "night-optics", { slot: "head" }, jet.id, { x: 8, y: 0 }),
    ).toBeNull();
    expect(lying(jet)).toEqual(["night-optics@0,0"]);
  });
});
