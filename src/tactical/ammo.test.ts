import { describe, expect, it } from "vitest";
import { emptyMap, setTile, T, type BattleMap, type Pt3 } from "./map/map";
import { agents, DEFAULT_OPTIONS, enemies, type Battle, type Unit } from "./battle";
import { newSkirmish } from "./setup";
import { charBody, resistanceOf, wound } from "./harm";
import { endTurn } from "./turns";
import { fireOf, WEAPONS } from "./rules";
import { AMMO, TORPOR_BURN } from "../data/ammo";

const P = (x: number, y: number, z = 0): Pt3 => ({ x, y, z });

function field(): BattleMap {
  const m = emptyMap(16, 16, 2, 0, "urban", 1);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
  return m;
}

function setup(): Battle {
  const m = field();
  m.spawns = [
    { ...P(8, 3), side: "vampire" },
    { ...P(8, 6), side: "thrall" },
  ];
  m.lz = Array.from({ length: 9 }, () => P(3, 3));
  const b = newSkirmish(m, 5, {
    ...DEFAULT_OPTIONS,
    night: true,
    bloodline: "ashgrove",
  });
  b.units = b.units.filter((u) => u.side !== "agent" || u.id === "a0");
  return b;
}
const vamp = (b: Battle) => b.units.find((u) => u.kind === "vampire")!;
const thrall = (b: Battle) => b.units.find((u) => u.kind === "thrall")!;

describe("rounds through guns", () => {
  it("a gun multiplies a round's damage and spread, never making it truer", () => {
    for (const w of Object.values(WEAPONS)) {
      if (!w.calibre) continue;
      expect(w.dmgMul!).toBeGreaterThanOrEqual(1);
      expect(w.spreadMul!).toBeGreaterThanOrEqual(1);
    }
    // The same 7.62: tighter through the M110 than the M240B; match tighter still, and harder.
    expect(fireOf("m110", "762-ball").spread).toBeLessThan(fireOf("m240b", "762-ball").spread);
    expect(fireOf("m110", "762-match").spread).toBeLessThan(fireOf("m110", "762-ball").spread);
    expect(fireOf("m110", "762-match").damage[1]).toBeGreaterThan(
      fireOf("m110", "762-ball").damage[1],
    );
    // A hit rolls 50–150% of the round's damage × the gun's.
    const d = AMMO["9mm-ball"].damage * WEAPONS.pistol.dmgMul!;
    expect(fireOf("pistol", "9mm-ball").damage).toEqual([Math.round(d * 0.5), Math.round(d * 1.5)]);
    // A round of another calibre isn't what the gun fires.
    expect(fireOf("pistol", "556-ap").ammo!.id).toBe("9mm-ball");
  });
});

describe("damage and resistance", () => {
  const hit = (round: Parameters<typeof fireOf>[1], t: (b: Battle) => Unit, armour = 0) => {
    const b = setup();
    const a = agents(b)[0]!;
    a.weapon = "pistol";
    a.loaded = round;
    const u = t(b);
    u.armour = armour;
    u.hp = u.maxHp = 500;
    return wound(b, a, u, 20, false).hit.damage;
  };

  it("hollow-point hits people harder but armour counts double; armour-piercing the reverse", () => {
    expect(hit("9mm-hp", thrall)).toBe(20);
    expect(hit("9mm-hp", thrall, 6)).toBe(20 - 12);
    expect(hit("9mm-ap", thrall, 6)).toBe(20 - 2);
    expect(hit("9mm-ball", thrall, 6)).toBe(20 - 6);
  });

  it("a .338 gets through plate that 7.62 barely scratches", () => {
    const plated = (gun: "m110" | "cadex", round: "762-ball" | "338-ball") => {
      const b = setup();
      const a = agents(b)[0]!;
      a.weapon = gun;
      a.loaded = round;
      const u = vamp(b);
      u.tier = "guard";
      u.armour = 14;
      u.hp = u.maxHp = 500;
      const [lo, hi] = fireOf(gun, round).damage;
      return wound(b, a, u, (lo + hi) / 2, false).hit.damage;
    };
    expect(plated("cadex", "338-ball")).toBeGreaterThanOrEqual(3 * plated("m110", "762-ball"));
  });

  it("bullets do half to a vampire; silver does more to it and half to a person", () => {
    expect(hit("9mm-ball", vamp)).toBe(10);
    expect(hit("9mm-silver", vamp)).toBe(25);
    expect(hit("9mm-silver", thrall)).toBe(10);
  });

  it("every body resists from one table; an elder more than a vampire", () => {
    const b = setup();
    const v = vamp(b);
    expect(resistanceOf(b, v, "ballistic")).toBe(0.5);
    v.tier = "elder";
    expect(resistanceOf(b, v, "ballistic")).toBe(0.6);
    expect(resistanceOf(b, thrall(b), "uv")).toBe(1);
  });
});

describe("torpor, fire, regeneration and IFAKs", () => {
  it("a body in torpor burns to ash only once fire has done it enough", () => {
    const b = setup();
    const v = vamp(b);
    v.hp = 0;
    v.torpor = 2;
    // Vampires take fire double: 8 harm is 16, short of the line; another 8 is past it.
    charBody(b, v, 8);
    expect(v.alive).toBe(true);
    charBody(b, v, 8);
    expect(16 * 2).toBeGreaterThanOrEqual(TORPOR_BURN);
    expect(v).toMatchObject({ alive: false, burnt: true });
  });

  it("vampires regenerate each turn; people don't", () => {
    const b = setup();
    const v = vamp(b);
    const t = thrall(b);
    v.hp = 20;
    t.hp = 10;
    agents(b)[0]!.ammo = 0;
    endTurn(b);
    expect(v.hp).toBe(24);
    expect(t.hp).toBeLessThanOrEqual(10 + 10); // only an IFAK, if it has one
  });

  it("a hurt thrall with an IFAK and nobody in sight patches itself", () => {
    const b = setup();
    b.units = b.units.filter((u) => u.kind !== "vampire"); // nobody to end it first
    const t = thrall(b);
    t.gear.stowed = [{ item: "medkit", in: "pocket0", x: 0, y: 0 }];
    t.hp = 5;
    t.alerted = true;
    t.facing = 0; // away from the agent
    agents(b)[0]!.ammo = 0;
    const ev = endTurn(b);
    expect(ev.some((e) => e.kind === "status" && e.unit === t.id && /Patched/.test(e.text))).toBe(
      true,
    );
    expect(t.hp).toBe(15);
    expect(enemies(b)).toContain(t);
  });
});
