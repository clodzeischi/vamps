// Step 5a's weapons on the battlescape (docs/design/research.md, "Weapons and ammunition",
// "Their senses and sleep"): haemolytic and coated rounds, the crossbow, the flashbang.
import { UV_RESIST } from "../data/ammo";
import { describe, expect, it } from "vitest";
import { emptyMap, setTile, T, type BattleMap, type Pt3 } from "./map/map";
import {
  agents,
  daze,
  DEFAULT_OPTIONS,
  finishCost,
  HAEMOLYTIC,
  FLASHBANG,
  UV_ON_BAND,
  inReach,
  tileIndex,
  sees,
  seenByAgents,
  ISR,
  aimingFrom,
  sightBlocker,
  smoked,
  FERAL_TU,
  isFeral,
  TU_COST,
  type Battle,
} from "./battle";
import type { WeaknessId } from "../data/strains";
import { downed, wound } from "./harm";
import {
  commandBiopsy,
  commandDevice,
  commandFinish,
  commandHeal,
  commandReload,
  commandShoot,
  commandThrow,
} from "./commands";
import { countOf } from "../sim/people/inventory";
import { ITEMS } from "../data/equipment";
import { newSkirmish } from "./setup";
import { endTurn } from "./turns";

const P = (x: number, y: number, z = 0): Pt3 => ({ x, y, z });

function field(): BattleMap {
  const m = emptyMap(14, 14, 2, 0, "urban", 1);
  for (let y = 0; y < 14; y++)
    for (let x = 0; x < 14; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
  return m;
}

/** One agent at (3, 3); a vampire at (8, 3) and a thrall at (8, 5), of a house with these weaknesses. */
function setup(weaknesses: WeaknessId[] = []): Battle {
  const m = field();
  m.spawns = [
    { ...P(8, 3), side: "vampire" },
    { ...P(8, 5), side: "thrall" },
  ];
  m.lz = Array.from({ length: 9 }, () => P(3, 3));
  const b = newSkirmish(m, 5, {
    ...DEFAULT_OPTIONS,
    night: true,
    bloodline: "sahel",
    strain: { silver: 1, weaknesses },
  });
  b.units = b.units.filter((u) => u.side !== "agent" || u.id === "a0");
  Object.assign(b.units[0]!, P(3, 3));
  const v = vamp(b);
  v.hp = v.maxHp = 100;
  v.armour = 0;
  agents(b)[0]!.tu = 80;
  return b;
}
const vamp = (b: Battle) => b.units.find((u) => u.kind === "vampire")!;
const thrall = (b: Battle) => b.units.find((u) => u.kind === "thrall")!;

describe("haemolytic and coated rounds", () => {
  it("a haemolytic hit slows a vampire (more if it clots slowly); one it drops never rises", () => {
    const b = setup();
    const a = agents(b)[0]!;
    a.weapon = "pistol";
    a.loaded = "9mm-haemolytic";
    vamp(b).armour = 0;
    // Haemolytic harm: a vampire's weakness (−100% resistance), double.
    expect(wound(b, a, vamp(b), 20, false).hit.damage).toBe(40);
    expect(vamp(b).slowed).toBe(HAEMOLYTIC.slow);
    const c = setup(["slow-clotting"]);
    const ac = agents(c)[0]!;
    ac.weapon = "pistol";
    ac.loaded = "9mm-haemolytic";
    wound(c, ac, vamp(c), 20, false);
    expect(vamp(c).slowed).toBe(HAEMOLYTIC.slowClotting);
    expect(c.noticed).toEqual(["slow-clotting"]);
    // Dropped: in torpor, and when it would rise it dies.
    wound(b, a, vamp(b), 500, false);
    expect(vamp(b).doomed).toBe(true);
    expect(vamp(b).torpor).toBeGreaterThan(0);
    for (let i = 0; i < 6 && vamp(b).alive; i++) endTurn(b);
    expect(vamp(b).alive).toBe(false);
  });

  it("a coated knife does double to a vampire (haemolytic), a plain one half (ballistic); it doesn't rise", () => {
    const b = setup();
    const a = agents(b)[0]!;
    vamp(b).armour = 0;
    a.weapon = "coated-knife";
    expect(wound(b, a, vamp(b), 10, false).hit.damage).toBe(20);
    a.weapon = "knife";
    expect(wound(b, a, vamp(b), 10, false).hit.damage).toBe(5);
    a.weapon = "coated-knife";
    wound(b, a, vamp(b), 500, false);
    expect(vamp(b).doomed).toBe(true);
  });

  it("an ordinary torpor ends in rising", () => {
    const b = setup();
    downed(b, vamp(b));
    for (let i = 0; i < 6 && vamp(b).torpor > 0; i++) endTurn(b);
    expect(vamp(b).alive).toBe(true);
  });

  it("the crossbow loads coated bolts as well as its own", () => {
    const b = setup();
    const a = agents(b)[0]!;
    a.gear.weapon = "crossbow";
    a.weapon = "crossbow";
    a.ammo = 0;
    a.gear.stowed = [{ item: "bolt-coated", in: "pocket0", x: 0, y: 0, count: 3 }];
    expect(commandReload(b, a)).not.toBeTypeOf("string");
    expect(a.loaded).toBe("bolt-coated");
    expect(a.gear.stowed[0]!.count).toBe(2);
    expect(a.ammo).toBe(1);
  });
});

describe("the flashbang", () => {
  it("cuts the next turn of everyone in reach, ours too, most where it goes off", () => {
    const b = setup();
    const a = agents(b)[0]!;
    Object.assign(a, P(6, 5));
    a.gear.stowed = [{ item: "flashbang", in: "pocket0", x: 0, y: 0 }];
    // On the thrall (8, 5); the vampire (8, 3) and the thrower (6, 5) two tiles off.
    expect(commandThrow(b, a, P(8, 5), "flashbang")).not.toBeTypeOf("string");
    const [t, v] = [thrall(b), vamp(b)];
    expect(t.dazed).toBe(FLASHBANG.tu);
    expect(v.dazed).toBeGreaterThan(0);
    expect(v.dazed).toBeLessThan(t.dazed!);
    expect(a.dazed).toBe(v.dazed);
    t.tu = t.maxTu;
    daze(b, t);
    expect(t.tu).toBe(t.maxTu - FLASHBANG.tu);
    expect(t.dazed).toBeUndefined();
    // The team's own turn starts short too.
    const [c, d] = [setup(), setup()];
    agents(c)[0]!.dazed = 20;
    endTurn(c);
    endTurn(d);
    expect(agents(c)[0]!.tu).toBe(agents(d)[0]!.tu - 20);
  });

  it("costs a photic or an acoustic house's vampires twice as much", () => {
    const plain = setup();
    for (const weakness of ["photic", "acoustic"] as const) {
      const b = setup([weakness]);
      for (const x of [plain, b]) {
        const a = agents(x)[0]!;
        a.gear.stowed = [{ item: "flashbang", in: "pocket0", x: 0, y: 0 }];
        if (!vamp(x).dazed) commandThrow(x, a, P(8, 4), "flashbang");
      }
      // Twice, give or take the rounding.
      expect(Math.abs(vamp(b).dazed! - 2 * vamp(plain).dazed!)).toBeLessThanOrEqual(1);
      expect(thrall(b).dazed).toBe(thrall(plain).dazed);
      expect(b.noticed).toEqual([weakness]);
    }
  });

  it("an M67 hurts everyone in reach, hardest at its centre, and sets nothing alight", () => {
    const b = setup();
    const a = agents(b)[0]!;
    const t = thrall(b);
    t.hp = t.maxHp = 200;
    t.armour = 0;
    vamp(b).hp = vamp(b).maxHp = 200;
    a.gear.stowed = [{ item: "frag", in: "pocket0", x: 0, y: 0 }];
    // On the thrall (8, 5); the vampire (8, 3) two tiles off.
    const ev = commandThrow(b, a, P(8, 5), "frag");
    expect(ev).not.toBeTypeOf("string");
    const centre = 200 - t.hp;
    const edge = 200 - vamp(b).hp;
    expect(centre).toBeGreaterThanOrEqual(20);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(centre);
    expect(Object.values(b.fire).some((n) => n > 0)).toBe(false);
    expect(a.gear.stowed).toEqual([]);
  });
});

describe("the smoke grenade", () => {
  it("screens 3 × 3: no one sees into it, out of it or through it, but what's beside it is felt", () => {
    const b = setup();
    b.night = false;
    const [a, v] = [agents(b)[0]!, vamp(b)];
    a.gear.stowed = [{ item: "smoke", in: "pocket0", x: 0, y: 0 }];
    expect(sees(b, aimingFrom(a), v, v)).toBe(true);
    expect(sees(b, aimingFrom(v), a, a)).toBe(true);
    // Between them, at (6, 3): x 5–7, y 2–4.
    expect(commandThrow(b, a, P(6, 3), "smoke")).not.toBeTypeOf("string");
    expect(a.gear.stowed).toEqual([]);
    for (let y = 2; y <= 4; y++)
      for (let x = 5; x <= 7; x++) expect(smoked(b, P(x, y)), `${x},${y}`).toBe(true);
    expect(smoked(b, P(8, 3))).toBe(false);
    expect(sees(b, aimingFrom(a), v, v)).toBe(false);
    expect(sees(b, aimingFrom(v), a, a)).toBe(false);
    expect(sightBlocker(b, a, v)).toBe("Smoke in the way");
    // Inside it: blind to the open, seen by no one; the one beside it is felt.
    Object.assign(v, P(6, 3));
    expect(sees(b, aimingFrom(v), a, a)).toBe(false);
    expect(sees(b, aimingFrom(a), v, v)).toBe(false);
    Object.assign(a, P(4, 3));
    expect(sees(b, aimingFrom(a), P(5, 3))).toBe(true);
  });

  it("lasts through the enemy's next three turns", () => {
    const b = setup();
    const a = agents(b)[0]!;
    a.gear.stowed = [{ item: "smoke", in: "pocket0", x: 0, y: 0 }];
    commandThrow(b, a, P(5, 3), "smoke");
    endTurn(b);
    endTurn(b);
    expect(smoked(b, P(5, 3))).toBe(true);
    endTurn(b);
    expect(smoked(b, P(5, 3))).toBe(false);
  });
});

describe("the mind and the sleep", () => {
  it("Torpor metabolism makes finishing cheaper", () => {
    const b = setup();
    expect(finishCost(b)).toBe(TU_COST.finish);
    b.mods.finishLess = 2;
    expect(finishCost(b)).toBe(TU_COST.finish - 2);
  });

  it("Discernment: a dominated operative keeps half the turn", () => {
    const b = setup();
    const a = agents(b)[0]!;
    b.units = b.units.filter((u) => u.side === "agent"); // nobody to act in between
    b.units.push({ ...vamp(setup()), torpor: 5 }); // keep the fight going
    a.dominated = true;
    b.mods.discern = true;
    endTurn(b);
    expect(a.tu).toBe(Math.floor(a.maxTu / 2));
  });
});

describe("silencer bolts and Agnes", () => {
  it("a silencer of its own house strips a vampire's armour and keeps it down; another house's does nothing", () => {
    const b = setup();
    const a = agents(b)[0]!;
    a.gear.weapon = "crossbow";
    a.weapon = "crossbow";
    a.ammo = 0;
    a.gear.stowed = [{ item: "silencer-jade", in: "pocket0", x: 0, y: 0, count: 1 }];
    commandReload(b, a);
    expect(a.loaded).toBe("silencer-jade");
    vamp(b).armour = 5;
    wound(b, a, vamp(b), 10, false);
    expect(vamp(b).silenced).toBeUndefined(); // a Sahel vampire
    a.loaded = "silencer-sahel";
    wound(b, a, vamp(b), 10, false);
    expect(vamp(b)).toMatchObject({ silenced: true, doomed: true, armour: 0 });
  });

  it("Agnes heals and rises at once, and can't be finished, until the Montségur silencer finds her", () => {
    const b = setup();
    const a = agents(b)[0]!;
    const v = vamp(b);
    v.agnes = true;
    a.weapon = "crossbow";
    a.loaded = "bolt-coated";
    wound(b, a, v, 500, false); // down, and a coated hit would keep anyone else down
    expect(v.torpor).toBe(1);
    Object.assign(v, { x: 4, y: 3 });
    expect(commandFinish(b, a, v)).toMatch(/Only the Montségur silencer ends her/);
    expect(commandShoot(b, a, v)).toMatch(/Only the Montségur silencer ends her/);
    endTurn(b);
    expect(v.alive).toBe(true);
    expect(v.torpor).toBe(0);
    // Silenced: the Perfecti's silencer doesn't touch her; the Montségur silencer does.
    a.loaded = "silencer-carcassonne";
    wound(b, a, v, 1, false);
    expect(v.silenced).toBeUndefined();
    a.loaded = "montsegur-silencer";
    wound(b, a, v, 500, false);
    expect(v.silenced).toBe(true);
    expect(commandFinish(b, a, v)).not.toBeTypeOf("string");
  });

  it("the Montségur knife silences her too, and the knife or the bolt ends her in torpor", () => {
    // The knife: a hit silences her.
    let b = setup();
    let a = agents(b)[0]!;
    let v = vamp(b);
    v.agnes = true;
    a.weapon = "montsegur-knife";
    wound(b, a, v, 1, false);
    expect(v.silenced).toBe(true);
    // The knife, into her in torpor, unsilenced: she never rises.
    b = setup();
    a = agents(b)[0]!;
    v = vamp(b);
    v.agnes = true;
    a.weapon = "crossbow";
    a.loaded = "bolt-coated";
    wound(b, a, v, 500, false);
    Object.assign(v, { x: 4, y: 3 });
    a.weapon = "montsegur-knife";
    expect(commandFinish(b, a, v)).not.toBeTypeOf("string");
    expect(v.alive).toBe(false);
    // The bolt, shot into her body in torpor from across the room.
    b = setup();
    a = agents(b)[0]!;
    v = vamp(b);
    v.agnes = true;
    wound(b, a, v, 500, false);
    a.weapon = "crossbow";
    a.loaded = "montsegur-silencer";
    a.ammo = 1;
    a.tu = 80;
    expect(commandShoot(b, a, v, "aimed")).not.toBeTypeOf("string");
    expect(v.alive).toBe(false);
    expect(a.ammo).toBe(0);
  });
});

describe("stims and stealth", () => {
  it("a combat stim gives time at once, over the maximum, hurt or not", () => {
    const b = setup();
    const a = agents(b)[0]!;
    a.gear.stowed = [{ item: "combat-stim", in: "pocket0", x: 0, y: 0 }];
    a.tu = a.maxTu;
    expect(commandHeal(b, a, a, "combat-stim")).not.toBeTypeOf("string");
    expect(a.tu).toBeGreaterThan(a.maxTu);
    expect(countOf(a.gear, "combat-stim")).toBe(0);
  });

  it("a hiding house hides its vampires, not its thralls and familiars", () => {
    const m = field();
    m.spawns = [
      { ...P(8, 3), side: "vampire" },
      { ...P(8, 5), side: "thrall" },
    ];
    m.lz = Array.from({ length: 9 }, () => P(3, 3));
    const b = newSkirmish(m, 5, { ...DEFAULT_OPTIONS, bloodline: "jade" });
    expect(vamp(b).hidden).toBe(true);
    expect(thrall(b).hidden).toBe(false);
  });
});

describe("light, fire and serum", () => {
  it("a lumen lamp burns a vampire (×1.6 on its band) through armour, and dazzles people unhurt", () => {
    const hit = (band?: "uva" | "violet") => {
      const b = setup();
      if (band) b.strain!.band = band;
      const a = agents(b)[0]!;
      a.weapon = "lumen-365";
      vamp(b).armour = 10;
      wound(b, a, vamp(b), 20, false);
      return 100 - vamp(b).hp;
    };
    // The Sahel house shrugs off a fifth of UV (UV_RESIST); armour doesn't count.
    const res = 1 - UV_RESIST.sahel!;
    expect(hit()).toBe(Math.round(20 * res));
    expect(hit("uva")).toBe(Math.round(20 * UV_ON_BAND * res));
    expect(hit("violet")).toBe(Math.round(20 * res));
    const b = setup();
    const a = agents(b)[0]!;
    a.weapon = "lumen-365";
    const t = thrall(b);
    const hp = t.hp;
    wound(b, a, t, 30, false);
    expect(t.hp).toBe(hp);
    expect(t.blind).toBe(1);
    // What it drops is ash.
    wound(b, a, vamp(b), 500, false);
    expect(vamp(b)).toMatchObject({ alive: false, burnt: true });
  });

  it("the lamp reaches a few tiles, the lance across a street", () => {
    const b = setup();
    const a = agents(b)[0]!;
    a.weapon = "lumen-405";
    expect(inReach(b, a, vamp(b))).toBe(false); // 5 tiles off
    a.weapon = "excimer-lance";
    expect(inReach(b, a, vamp(b))).toBe(true);
  });

  it("the Sparkle burns vampires for good and turns bodies in torpor to ash", () => {
    const b = setup();
    const a = agents(b)[0]!;
    a.gear.stowed = [{ item: "sparkle", in: "pocket0", x: 0, y: 0 }];
    vamp(b).hp = 10;
    const t = thrall(b);
    const hp = t.hp;
    expect(commandThrow(b, a, P(8, 4), "sparkle")).not.toBeTypeOf("string");
    expect(vamp(b)).toMatchObject({ alive: false, burnt: true });
    expect(t.hp).toBe(hp);
    const c = setup();
    vamp(c).torpor = 2;
    const ac = agents(c)[0]!;
    ac.gear.stowed = [{ item: "sparkle", in: "pocket0", x: 0, y: 0 }];
    commandThrow(c, ac, P(8, 3), "sparkle");
    expect(vamp(c).alive).toBe(false);
  });

  it("magnesium sets the one hit alight", () => {
    const b = setup();
    const a = agents(b)[0]!;
    a.weapon = "shotgun";
    a.loaded = "12g-incendiary";
    wound(b, a, thrall(b), 5, false);
    expect(b.fire[tileIndex(b, thrall(b))]).toBe(1);
  });

  it("haem serum heals at once, then a little a turn for a few turns, then stops", () => {
    const { heals, regen } = ITEMS["haem-serum"] as {
      heals: number;
      regen: { per: number; turns: number };
    };
    const b = setup();
    const a = agents(b)[0]!;
    a.gear.stowed = [{ item: "haem-serum", in: "pocket0", x: 0, y: 0 }];
    a.maxHp = 100;
    a.hp = 10;
    expect(commandHeal(b, a, a, "haem-serum")).not.toBeTypeOf("string");
    expect(a.hp).toBe(10 + heals);
    b.units = b.units.filter((u) => u.side === "agent");
    b.units.push({ ...vamp(setup()), torpor: 9 });
    for (let i = 0; i <= regen.turns; i++) endTurn(b);
    expect(a.hp).toBe(10 + heals + regen.per * regen.turns);
    expect(a.regen).toBeUndefined();
  });
});

describe("sensing gear", () => {
  it("the multispectral goggles see far in the dark, and find a hiding vampire", () => {
    const b = setup();
    const a = agents(b)[0]!;
    const v = vamp(b);
    Object.assign(v, { x: 13, y: 3 });
    b.moon = 0;
    const plain = sees(b, a, v, v);
    a.gear.head = "night-optics";
    expect(plain).toBe(false);
    expect(sees(b, a, v, v)).toBe(true);
    v.hidden = true;
    expect(sees(b, a, v, v)).toBe(true);
    delete a.gear.head;
    expect(sees(b, a, v, v)).toBe(false);
  });

  it("a motion tracker shows enemies within 12 through the turn; a drone watches the open ground", () => {
    const b = setup();
    const a = agents(b)[0]!;
    a.gear.stowed = [{ item: "motion-tracker", in: "pocket0", x: 0, y: 0 }];
    b.moon = 0;
    const v = vamp(b);
    Object.assign(v, { x: 13, y: 9 }); // 11.7 tiles off
    expect(seenByAgents(b, v, v)).toBe(false);
    expect(commandDevice(b, a, "motion-tracker")).not.toBeTypeOf("string");
    expect(seenByAgents(b, v, v)).toBe(true);
    expect(countOf(a.gear, "motion-tracker")).toBe(1); // kept
    b.turn++;
    expect(seenByAgents(b, v, v)).toBe(false);
    a.gear.stowed = [{ item: "isr-drone", in: "pocket0", x: 0, y: 0 }];
    a.tu = 80;
    expect(commandDevice(b, a, "isr-drone")).not.toBeTypeOf("string");
    expect(seenByAgents(b, v, v)).toBe(true);
    b.turn += ISR.turns;
    expect(seenByAgents(b, v, v)).toBe(false);
  });
});

describe("ferals", () => {
  const starving = (feral: number) => {
    const m = field();
    m.spawns = [
      { ...P(8, 3), side: "vampire" },
      { ...P(8, 5), side: "vampire" },
      { ...P(9, 5), side: "vampire", elder: true },
    ];
    m.lz = Array.from({ length: 9 }, () => P(3, 3));
    return newSkirmish(m, 5, {
      ...DEFAULT_OPTIONS,
      night: true,
      bloodline: "sahel",
      feral,
    });
  };

  it("a starving house fields ferals (half, then all but the elder): quicker, no will", () => {
    const vs = (b: Battle) => b.units.filter((u) => u.kind === "vampire");
    expect(vs(starving(0)).filter((u) => u.feral)).toHaveLength(0);
    expect(vs(starving(0.5)).filter((u) => u.feral)).toHaveLength(1);
    const all = vs(starving(1));
    expect(all.filter((u) => u.feral)).toHaveLength(2);
    const [f, r] = [all.find((u) => u.feral)!, vs(starving(0))[0]!];
    expect(f.maxTu).toBe(r.maxTu + FERAL_TU);
    expect(f.will).toBe(0);
    expect(all.find((u) => u.elder)!.feral).toBeUndefined();
  });

  it("a feral's tissue is a feral sample", () => {
    const b = starving(1);
    const v = b.units.find((u) => u.feral)!;
    const a = agents(b)[0]!;
    Object.assign(a, { x: v.x - 1, y: v.y, z: v.z });
    a.tu = 80;
    a.gear.stowed = [{ item: "biopsy-kit", in: "pocket0", x: 0, y: 0 }];
    v.torpor = 2;
    expect(commandBiopsy(b, a, v)).not.toBeTypeOf("string");
    expect(countOf(a.gear, "sample-feral-sahel")).toBe(1);
  });

  it("a chelation bolt makes a vampire feral for three turns", () => {
    const b = setup();
    const a = agents(b)[0]!;
    a.weapon = "crossbow";
    a.loaded = "bolt-chelation";
    a.hp = a.maxHp = 1000; // outlast the turns
    wound(b, a, vamp(b), 5, false);
    expect(isFeral(vamp(b))).toBe(true);
    expect(vamp(b).will).toBe(0);
    a.ammo = 0; // no reaction bolt to make it feral again
    for (let i = 0; i < 3; i++) endTurn(b);
    expect(isFeral(vamp(b))).toBe(false);
  });
});
