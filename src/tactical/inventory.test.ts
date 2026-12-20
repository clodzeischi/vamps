import { describe, expect, it } from "vitest";
import { emptyMap, setTile, T, type BattleMap, type Pt3 } from "./map/map";
import {
  agents,
  DEFAULT_OPTIONS,
  enemies,
  INV_TU,
  modesOf,
  CROUCH,
  RUMMAGE_TU,
  tuCost,
  TU_COST,
  type Battle,
  type Unit,
} from "./battle";
import {
  commandCrouch,
  commandUnload,
  commandHeal,
  commandIncendiary,
  commandReload,
  commandShoot,
  holdForReactions,
  reloadBlocker,
  shotCost,
} from "./commands";
import {
  commandInventory,
  floorNear,
  groundNear,
  inventoryBlocker,
  kitNear,
  setMode,
} from "./inventory";
import { reach, stepSound, tuTo } from "./movement";
import { newSkirmish } from "./setup";
import { WEAPONS } from "./rules";
import { ITEMS } from "../data/equipment";
import {
  emptyGear,
  countOf,
  findSpot,
  fits,
  moveWithin,
  packGear,
  stowedAt,
} from "../sim/people/inventory";

function field(): BattleMap {
  const m = emptyMap(16, 16, 1, 0, "urban", 1);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
  m.lz = [{ x: 0, y: 0, z: 0 }];
  return m;
}
const P = (x: number, y: number, z = 0): Pt3 => ({ x, y, z });

/** One tactical agent at (2, 2), a thrall where asked. */
function duel(enemyAt: Pt3 = P(8, 2)): Battle {
  const m = field();
  m.spawns = [{ ...enemyAt, side: "thrall" }];
  m.lz = Array.from({ length: 9 }, () => P(2, 2));
  const b = newSkirmish(m, 3, { ...DEFAULT_OPTIONS, night: false });
  b.units = b.units.filter((u, i) => u.side !== "agent" || i === 0);
  Object.assign(b.units[0]!, P(2, 2), { maxTu: 100, tu: 100, aim: 200 });
  return b;
}

/** Shoots until it hits (95% each): concealment as it was before each try. */
function hitIt(b: Battle, a: Unit, e: Unit) {
  const concealed = a.concealed;
  for (let i = 1; e.alive && i < 20; i++) {
    b.rng = i * 7919;
    a.concealed = concealed;
    a.tu = 100;
    commandShoot(b, a, e, "aimed");
  }
  expect(e.alive).toBe(false);
}

describe("the inventory grid", () => {
  it("items take width × height cells; long ones don't fit a pocket", () => {
    const { gear } = packGear([]);
    expect(fits(gear, "pistol", "pocket0", 0, 0)).toBe(true);
    expect(fits(gear, "pistol-sd", "pocket0", 0, 0)).toBe(false); // 1 × 3 in a 2 × 2
    expect(fits(gear, "rifle-sd", "pack", 0, 0)).toBe(true); // 2 × 5 in the 4 × 5 backpack
    expect(fits(gear, "rifle-sd", "pack", 0, 1)).toBe(false);
    expect(fits(gear, "rifle", "pack", 3, 0)).toBe(false); // over the edge
  });

  it("packs a loadout: worn items worn, long things in the backpack, small ones in the pockets", () => {
    const { gear, left } = packGear([
      "rifle",
      "rifle-sd",
      "tactical-vest",
      "night-optics",
      "556-ball",
      "incendiary",
      "medkit",
    ]);
    expect(left).toEqual([]);
    expect(gear).toMatchObject({ armour: "tactical-vest", head: "night-optics" });
    expect(gear.weapon).toBe("rifle-sd"); // the biggest goes first, into the hand
    expect(gear.stowed.find((x) => x.item === "rifle")?.in).toBe("pack");
    expect(gear.stowed.find((x) => x.item === "incendiary")?.in).toMatch(/pocket/);
  });

  it("swaps into the hand: what was there goes where the new one came from", () => {
    const { gear } = packGear(["pistol"]);
    gear.stowed.push({ item: "smg", in: "pack", x: 0, y: 0 });
    expect(moveWithin(gear, { in: "pack", x: 0, y: 2 }, { slot: "weapon" })).toBeNull();
    expect(gear.weapon).toBe("smg");
    expect(stowedAt(gear, "pack", 0, 0)?.item).toBe("pistol");
    // Nowhere for a 2 × 4 where a 1 × 2 was.
    const g2 = packGear(["rifle"]).gear;
    g2.stowed = [{ item: "pistol", in: "pocket0", x: 0, y: 0 }];
    expect(moveWithin(g2, { in: "pocket0", x: 0, y: 0 }, { slot: "weapon" })).toMatch(/No room/);
    expect(findSpot(g2, "rifle-sd")).toEqual({ in: "pack", x: 0, y: 0 });
  });
});

describe("the inventory on the battlescape", () => {
  it("costs time to get things out and put them away, more from the backpack and the ground", () => {
    const b = duel();
    const a = agents(b)[0]!;
    const mag = a.gear.stowed.find((x) => x.item === "556-ball")!;
    expect(mag.in).toMatch(/pocket/);
    const pack = findSpot(a.gear, "556-ball", ["pack"])!;
    expect(commandInventory(b, a, { in: mag.in, x: mag.x, y: mag.y }, pack)).toBeNull();
    expect(a.tu).toBe(100 - INV_TU.pocket - INV_TU.pack);
    // Armour stays on.
    expect(inventoryBlocker(b, a, { slot: "armour" }, pack)).toMatch(/Armour/);
    // Dropped, then picked up again.
    expect(commandInventory(b, a, pack, { floor: "" })).toBeNull();
    expect(b.floor).toHaveLength(1);
    expect(floorNear(b, a)).toHaveLength(1);
    expect(commandInventory(b, a, { floor: b.floor[0]!.id }, pack)).toBeNull();
    expect(b.floor).toHaveLength(0);
  });

  it("reloads from the rounds carried (slower from the backpack), and not without any", () => {
    const b = duel();
    const a = agents(b)[0]!;
    a.ammo = 0;
    const rounds = () => countOf(a.gear, "556-ball");
    const had = rounds();
    expect(commandReload(b, a)).not.toBeTypeOf("string");
    expect(a.ammo).toBe(WEAPONS.rifle.clip);
    expect(rounds()).toBe(had - WEAPONS.rifle.clip);
    expect(a.tu).toBe(100 - TU_COST.reload);
    // Only a few rounds, in the backpack: the rummage costs more, and the gun takes what there is.
    a.gear.stowed = a.gear.stowed.filter((x) => x.item !== "556-ball");
    a.gear.stowed.push({ item: "556-ball", in: "pack", x: 3, y: 0, count: 5 });
    a.ammo = 0;
    a.tu = 100;
    commandReload(b, a);
    expect(a.tu).toBe(100 - TU_COST.reload - RUMMAGE_TU);
    expect(a.ammo).toBe(5);
    expect(a.gear.stowed.some((x) => x.item === "556-ball")).toBe(false);
    a.ammo = 0;
    expect(reloadBlocker(a)).toMatch(/No 5\.56 mm rounds left/);
  });

  it("tops up with the round loaded; a dry gun takes the round last loaded, else any that fits", () => {
    const b = duel();
    const a = agents(b)[0]!;
    a.gear.stowed = [
      { item: "556-ap", in: "pocket0", x: 0, y: 0, count: 40 },
      { item: "556-ball", in: "pocket1", x: 0, y: 0, count: 20 },
      { item: "556-ball", in: "pack", x: 0, y: 0, count: 20 },
    ];
    a.loaded = "556-ball";
    a.lastLoaded = "556-ball";
    a.ammo = 3;
    commandReload(b, a);
    expect(a.ammo).toBe(WEAPONS.rifle.clip);
    // Topped up with 27 of the same: the first stack and 7 of the next.
    expect(countOf(a.gear, "556-ball")).toBe(40 - (WEAPONS.rifle.clip - 3));
    // None of its type left and the gun not dry: unload first.
    a.gear.stowed = a.gear.stowed.filter((x) => x.item !== "556-ball");
    a.ammo = 2;
    a.tu = 100;
    expect(reloadBlocker(a)).toMatch(/unload/);
    expect(commandUnload(b, a)).not.toBeTypeOf("string");
    expect(a.ammo).toBe(0);
    expect(countOf(a.gear, "556-ball")).toBe(2); // back as a stack
    // Dry: the round last loaded first, then any that fits.
    a.gear.stowed = a.gear.stowed.filter((x) => x.item !== "556-ball");
    commandReload(b, a);
    expect(a.loaded).toBe("556-ap");
  });

  it("a round dragged onto the gun in hand is the one it fires: the Montségur silencer silences Agnes", () => {
    const b = duel(P(6, 2));
    const a = agents(b)[0]!;
    const v = enemies(b)[0]!;
    Object.assign(v, { kind: "vampire", agnes: true });
    a.gear.stowed = [
      { item: "crossbow", in: "pack", x: 0, y: 0, ammo: 0 },
      { item: "montsegur-silencer", in: "pocket0", x: 0, y: 0, count: 3 },
    ];
    expect(commandInventory(b, a, { in: "pack", x: 0, y: 0 }, { slot: "weapon" })).toBeNull();
    expect(commandInventory(b, a, { in: "pocket0", x: 0, y: 0 }, { slot: "weapon" })).toBeNull();
    expect(a.loaded).toBe("montsegur-silencer");
    for (let i = 1; i < 20 && !v.silenced; i++) {
      b.rng = i * 7919;
      a.tu = 100;
      commandShoot(b, a, v, "aimed");
      if (!a.ammo) {
        a.ammo = 1;
        a.gear.ammo = 1;
      }
      expect(a.loaded).toBe("montsegur-silencer");
    }
    expect(v.silenced).toBe(true);
  });

  it("stacks: a Shift-drag splits off the remainder over 40; a merge stops at 160; other rounds don't stack", () => {
    const g = emptyGear();
    g.stowed = [
      { item: "9mm-ball", in: "pocket0", x: 0, y: 0, count: 100 },
      { item: "9mm-ball", in: "pocket0", x: 1, y: 0, count: 150 },
      { item: "9mm-silver", in: "pocket1", x: 0, y: 0, count: 20 },
    ];
    // 100: the first split is 20, then 40s.
    expect(
      moveWithin(g, { in: "pocket0", x: 0, y: 0 }, { in: "pack", x: 0, y: 0 }, true),
    ).toBeNull();
    expect(stowedAt(g, "pack", 0, 0)!.count).toBe(20);
    expect(stowedAt(g, "pocket0", 0, 0)!.count).toBe(80);
    // Merged into the 150: it takes 10, the rest stays put.
    expect(moveWithin(g, { in: "pack", x: 0, y: 0 }, { in: "pocket0", x: 1, y: 0 })).toBeNull();
    expect(stowedAt(g, "pocket0", 1, 0)!.count).toBe(160);
    expect(stowedAt(g, "pack", 0, 0)!.count).toBe(10);
    // Silver onto ball: back where it was.
    expect(moveWithin(g, { in: "pocket1", x: 0, y: 0 }, { in: "pocket0", x: 0, y: 0 })).toMatch(
      /don't stack/,
    );
    expect(stowedAt(g, "pocket1", 0, 0)!.count).toBe(20);
    // Onto an empty Glock: it loads, the rest stays.
    g.weapon = "pistol";
    expect(moveWithin(g, { in: "pocket1", x: 0, y: 0 }, { slot: "weapon" })).toBeNull();
    expect(g).toMatchObject({ ammo: WEAPONS.pistol.clip, loaded: "9mm-silver" });
    expect(stowedAt(g, "pocket1", 0, 0)!.count).toBe(20 - WEAPONS.pistol.clip);
    // Ball onto a gun holding silver: no.
    expect(moveWithin(g, { in: "pocket0", x: 0, y: 0 }, { slot: "weapon" })).toMatch(/unload/);
  });

  it("fires bursts with a rifle: several rounds, each less likely, for its own cost", () => {
    const b = duel();
    const a = agents(b)[0]!;
    expect(modesOf(a)).toEqual(["snap", "aimed", "burst"]);
    expect(setMode(a, "burst")).toBeNull();
    const e = enemies(b)[0]!;
    Object.assign(e, { hp: 500, maxHp: 500 });
    const ammo = a.ammo;
    const res = commandShoot(b, a, e, "burst");
    expect(res).not.toBeTypeOf("string");
    expect((res as { kind: string }[]).filter((x) => x.kind === "shot")).toHaveLength(
      WEAPONS.rifle.burst,
    );
    expect(a.ammo).toBe(ammo - WEAPONS.rifle.burst);
    expect(a.tu).toBe(100 - shotCost(a, "burst"));
    // Each round says it's one of a burst, and from what (the view plays them as one, with the gun's sound).
    for (const x of res as { kind: string; burst?: boolean; weapon?: string }[])
      if (x.kind === "shot") expect([x.burst, x.weapon]).toEqual([true, "rifle"]);
    // A machine gun: a longer burst from a bigger box.
    Object.assign(a, { weapon: "m249", ammo: WEAPONS.m249.clip, tu: 100 });
    a.gear.weapon = "m249";
    // It fires bursts only: a snap shot asked of it is a burst.
    expect(modesOf(a)).toEqual(["burst"]);
    expect(setMode(a, "snap")).not.toBeNull();
    const mg = commandShoot(b, a, e, "snap") as { kind: string }[];
    expect(mg.filter((x) => x.kind === "shot")).toHaveLength(WEAPONS.m249.burst);
    expect(a.ammo).toBe(WEAPONS.m249.clip - WEAPONS.m249.burst);
    expect(a.tu).toBe(100 - shotCost(a, "burst"));
    // A shotgun has no burst.
    a.gear.weapon = "shotgun";
    a.weapon = "shotgun";
    expect(modesOf(a)).not.toContain("burst");
  });

  it("a suppressed kill keeps the shooter concealed; a loud one doesn't", () => {
    for (const weapon of ["rifle-sd", "rifle"] as const) {
      const b = duel();
      const a = agents(b)[0]!;
      a.concealed = true;
      Object.assign(a, { weapon, ammo: 8 });
      const e = enemies(b)[0]!;
      Object.assign(e, { hp: 1, maxHp: 1 });
      hitIt(b, a, e);
      expect(!!a.concealed).toBe(weapon === "rifle-sd");
    }
  });

  it("a fallen thrall drops its gun, to pick up and use", () => {
    const b = duel(P(3, 2));
    const a = agents(b)[0]!;
    const e = enemies(b)[0]!;
    const gun = e.gear.weapon!;
    Object.assign(e, { hp: 1, maxHp: 1 });
    hitIt(b, a, e);
    b.result = null; // as if others were left to fight
    const f = floorNear(b, a).find((x) => x.item === gun)!;
    expect(f).toBeTruthy();
    expect(f.ours).toBe(false);
    // Into the hand: the carbine there goes down on the ground in its place.
    expect(commandInventory(b, a, { floor: f.id }, { slot: "weapon" })).toBeNull();
    expect(a.gear.weapon).toBe(gun);
    expect(b.floor.some((x) => x.item === "rifle" && x.ours)).toBe(true);
  });

  it("a downed teammate's kit is in reach of one beside them, to take", () => {
    const m = field();
    m.spawns = [{ ...P(12, 12), side: "thrall" }];
    m.lz = Array.from({ length: 9 }, () => P(2, 2));
    const b = newSkirmish(m, 3, { ...DEFAULT_OPTIONS, night: false });
    const [a, d] = agents(b);
    Object.assign(a!, P(2, 2), { tu: 100, maxTu: 100 });
    Object.assign(d!, P(3, 2), { hp: 0, bleeding: 3 });
    const gun = d!.gear.weapon!;
    const rounds = d!.ammo;
    const stowed = d!.gear.stowed.length;
    const [g] = kitNear(b, a!).filter((x) => x.item === gun);
    expect(g!.ammo).toBe(rounds);
    expect(groundNear(b, a!)).toHaveLength(stowed + 1);
    // Out of their hand into ours: ours goes down; their gun, its rounds with it, is ours.
    expect(commandInventory(b, a!, { floor: g!.id }, { slot: "weapon" })).toBeNull();
    expect(a!.gear.weapon).toBe(gun);
    expect(a!.ammo).toBe(rounds);
    expect(d!.gear.weapon).toBeUndefined();
    expect(kitNear(b, a!)).toHaveLength(stowed);
    // Out of reach, or on their feet, it's theirs.
    Object.assign(a!, P(6, 2));
    expect(kitNear(b, a!)).toHaveLength(0);
    Object.assign(a!, P(2, 2));
    Object.assign(d!, { hp: 10, bleeding: 0 });
    expect(kitNear(b, a!)).toHaveLength(0);
  });

  it("throws an incendiary from a pocket, or slower from the backpack", () => {
    const b = duel();
    const a = agents(b)[0]!;
    const g = a.gear.stowed.find((x) => x.item === "incendiary")!;
    a.gear.stowed = a.gear.stowed.filter((x) => x !== g);
    a.gear.stowed.push({ item: "incendiary", in: "pack", x: 3, y: 4 });
    commandIncendiary(b, a, P(8, 8));
    expect(a.tu).toBe(100 - tuCost("throw") - RUMMAGE_TU);
    expect(countOf(a.gear, "incendiary")).toBe(0);
  });

  it("an IFAK patches the agent or one next to them, as often as it has uses", () => {
    const { heals, uses } = ITEMS.medkit as { heals: number; uses: number };
    const b = duel();
    const a = agents(b)[0]!;
    a.hp = 5;
    a.maxHp = 100;
    for (let k = 1; k <= uses; k++) {
      expect(commandHeal(b, a, a)).not.toBeTypeOf("string");
      expect(a.hp).toBe(5 + heals * k);
      a.tu = 100;
    }
    expect(countOf(a.gear, "medkit")).toBe(0);
    expect(commandHeal(b, a, a)).toMatch(/No trauma kit/);
  });
});

describe("crouching and reaction fire", () => {
  it("crouched, each step costs half again and is heard only on the next tile", () => {
    const b = duel(P(15, 15));
    const a = agents(b)[0]!;
    a.tradecraft = 40; // a step heard 3 tiles off
    const walk = tuTo(b, reach(b, a), P(2, 6))!;
    expect(stepSound(a)).toBe(3);
    a.crouched = true;
    expect(tuTo(b, reach(b, a), P(2, 6))).toBe(walk * CROUCH.move);
    expect(stepSound(a)).toBe(1);
  });

  it("crouching and standing up take time; without it, the agent stays as it is", () => {
    const b = duel();
    const a = agents(b)[0]!;
    expect(commandCrouch(b, a, true)).toEqual([]);
    expect(a.crouched).toBe(true);
    expect(a.tu).toBe(100 - TU_COST.stance);
    a.tu = TU_COST.stance - 1;
    expect(commandCrouch(b, a, false)).toMatch(/TU/);
    expect(a.crouched).toBe(true);
  });

  it("crouched and unfound, an agent holds its fire through the enemy's turn; found, it reacts", () => {
    const b = duel();
    const a = agents(b)[0]!;
    a.crouched = true;
    a.concealed = true;
    holdForReactions(b);
    expect(a.overwatch).toBe(false);
    a.concealed = false;
    holdForReactions(b);
    expect(a.overwatch).toBe(true);
  });

  it("at the end of the turn, agents with time and rounds hold them for reaction fire; not without rounds", () => {
    const b = duel();
    const a = agents(b)[0]!;
    holdForReactions(b);
    expect(a.overwatch).toBe(true);
    a.overwatch = false;
    a.ammo = 0;
    holdForReactions(b);
    expect(a.overwatch).toBe(false);
    a.ammo = 8;
    a.tu = 1;
    holdForReactions(b);
    expect(a.overwatch).toBe(false);
  });
});
