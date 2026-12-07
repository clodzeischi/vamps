import { describe, expect, it } from "vitest";
import { FOUNDING_ARMOURY, MEDKIT_HEAL, WEAPONS } from "../../data/equipment";
import { newCampaign } from "../campaign/campaign";
import { winChance } from "../missions/combat";
import { hourlyTransfers } from "../base/transfers";
import { placeOrder, SHIPPING_HOURS } from "../economy/market";
import { HOUR } from "../core/time";
import {
  allGear,
  standardIssue,
  bringHome,
  carried,
  equip,
  fromArmoury,
  gearOf,
  issueBest,
  moveGear,
  returnGear,
  stockAt,
  toArmoury,
  useMedkits,
  agentProfile,
  postureOf,
} from "./equipment";
import { countOf, stowedAt } from "./inventory";
import { dismiss } from "./personnel";
import { rng } from "../core/rng";
import { fight } from "../missions/combat";

/** A campaign with everyone on standard issue and the founding armoury untouched. */
const setup = () => {
  const s = newCampaign("inquisitor", 9);
  const b = s.installations.find((i) => i.kind === "base")!;
  for (const a of s.agents) a.gear = standardIssue();
  b.armoury = { ...FOUNDING_ARMOURY };
  return { s, b, a: s.agents[0]! };
};

describe("per-agent equipment", () => {
  it("starts everyone on standard issue, and Padova with the founding armoury", () => {
    const { s, b } = setup();
    for (const a of s.agents) {
      expect(gearOf(a)).toMatchObject({ weapon: "pistol", armour: "soft-vest" });
      // 80 rounds of 9 mm ball, the pistol loaded from them.
      expect(countOf(gearOf(a), "9mm-ball") + (gearOf(a).ammo ?? 0)).toBe(80);
      expect(gearOf(a).loaded).toBe("9mm-ball");
    }
    expect(b.armoury).toEqual(FOUNDING_ARMOURY);
  });

  it("equips from the armoury and puts back what was there", () => {
    const { s, b, a } = setup();
    expect(equip(s, a.id, "weapon", "rifle")).toBeNull();
    expect(gearOf(a).weapon).toBe("rifle");
    expect(stockAt(b, "rifle")).toBe(FOUNDING_ARMOURY.rifle! - 1);
    expect(stockAt(b, "pistol")).toBe(1); // the pistol went back
    expect(equip(s, a.id, "weapon", "smg")).toMatch(/None/);
    expect(fromArmoury(s, a.id, "incendiary", { in: "pocket1", x: 0, y: 0 })).toBeNull();
    expect(fromArmoury(s, a.id, "medkit", { in: "pocket1", x: 0, y: 0 })).toMatch(/fit/); // the grenade's there
    expect(fromArmoury(s, a.id, "medkit", { in: "pocket1", x: 0, y: 1 })).toBeNull();
    expect(stowedAt(gearOf(a), "pocket1", 1, 1)?.item).toBe("medkit");
    expect(toArmoury(s, a.id, { in: "pocket1", x: 0, y: 0 })).toBeNull();
    expect(countOf(gearOf(a), "incendiary")).toBe(0);
    expect(equip(s, a.id, "armour", "rifle")).toMatch(/doesn't go/);
  });

  it("swapping a worn gun returns its loaded rounds to the armoury", () => {
    const { s, b, a } = setup();
    const ball = stockAt(b, "9mm-ball");
    const inGun = gearOf(a).ammo!;
    expect(inGun).toBeGreaterThan(0);
    expect(equip(s, a.id, "weapon", "rifle")).toBeNull();
    expect(stockAt(b, "pistol")).toBe(1);
    expect(stockAt(b, "9mm-ball")).toBe(ball + inGun);
    expect(gearOf(a).ammo).toBeUndefined();
  });

  it("takes the whole loadout; a knife when nothing is in the hand", () => {
    const { s, a } = setup();
    equip(s, a.id, "weapon", "rifle");
    fromArmoury(s, a.id, "incendiary");
    expect(carried(a)).toMatchObject({ weapon: "rifle", armour: "soft-vest" });
    expect(carried(a).stowed.map((x) => x.item)).toContain("incendiary");
    a.gear = { stowed: [] };
    expect(carried(a)).toMatchObject({ weapon: "knife", armour: null });
  });

  it("issues the best the armoury has for a kit", () => {
    const { s, a } = setup();
    expect(issueBest(s, a.id, "tactical")).toBeNull();
    expect(gearOf(a)).toMatchObject({ weapon: "rifle", armour: "tactical-vest", helmet: "helmet" });
    for (const x of ["incendiary", "medkit"] as const) expect(countOf(gearOf(a), x)).toBe(1);
    // The rifle loaded from the armoury, and two loads more of its rounds.
    expect(gearOf(a)).toMatchObject({ ammo: WEAPONS.rifle.clip, loaded: "556-ball" });
    expect(countOf(gearOf(a), "556-ball")).toBe(2 * WEAPONS.rifle.clip);
    // For plainclothes: the tactical things go back, and nothing better that hides comes out.
    expect(issueBest(s, a.id, "plainclothes")).toBeNull();
    expect(gearOf(a)).toMatchObject({ weapon: "pistol", armour: "soft-vest" });
    expect(gearOf(a).helmet).toBeUndefined();
    expect(countOf(gearOf(a), "incendiary")).toBe(0);
    expect(countOf(gearOf(a), "medkit")).toBe(1);
  });

  it("buys for a base, and a released agent's kit comes back", () => {
    const { s, b, a } = setup();
    s.funds = 10_000;
    expect(placeOrder(s, { items: { rifle: 4 }, info: [], baseId: b.id })).toMatch(/funds/);
    expect(placeOrder(s, { items: { smg: 2 }, info: [], baseId: b.id })).toBeNull();
    expect(stockAt(b, "smg")).toBe(0); // on its way
    s.time += SHIPPING_HOURS * HOUR;
    hourlyTransfers(s);
    expect(stockAt(b, "smg")).toBe(2);
    equip(s, a.id, "weapon", "smg");
    expect(dismiss(s, a.id)).toBeNull();
    expect(stockAt(b, "smg")).toBe(2);
    expect(stockAt(b, "soft-vest")).toBe(1);
  });

  it("fights better kitted, burns incendiaries, and patches wounds with medkits", () => {
    const { s } = setup();
    const team = s.agents.slice(0, 4);
    const threat = { thralls: 4, vampires: 2 };
    const before = winChance(team, threat, 0, 3);
    for (const a of team) issueBest(s, a.id, "tactical");
    expect(winChance(team, threat, 0, 3)).toBeGreaterThan(before);
    // The estimate never touches the real kit; a real fight uses the incendiaries up.
    expect(countOf(gearOf(team[0]!), "incendiary")).toBe(1);
    fight(rng({ rng: 5 }), team, threat, 0);
    expect(team.every((a) => countOf(gearOf(a), "incendiary") === 0)).toBe(true);
    const hurt = team.find((a) => a.hp > 0 && a.hp < a.vitality);
    if (hurt) {
      const hp = hurt.hp;
      expect(useMedkits(s, team)).toBeGreaterThan(0);
      expect(hurt.hp).toBeGreaterThan(hp);
      expect(hurt.hp - hp).toBeLessThanOrEqual(MEDKIT_HEAL * 4);
    }
  });

  it("rearranges kit, swapping what's in the hand", () => {
    const { s, a } = setup();
    fromArmoury(s, a.id, "rifle", { in: "pack", x: 0, y: 0 });
    expect(moveGear(s, a.id, { in: "pack", x: 1, y: 3 }, { slot: "weapon" })).toBeNull();
    expect(gearOf(a).weapon).toBe("rifle");
    expect(stowedAt(gearOf(a), "pack", 0, 0)?.item).toBe("pistol"); // the pistol went where the rifle was
    expect(moveGear(s, a.id, { in: "pocket0", x: 0, y: 0 }, { slot: "armour" })).toMatch(
      /doesn't go/,
    );
  });

  it("brings home what was carried out", () => {
    const { a } = setup();
    const fought = carried(a).gear;
    fought.weapon = "rifle";
    bringHome(a, fought);
    expect(gearOf(a).weapon).toBe("rifle");
  });
});

describe("one loadout, and its profile", () => {
  it("what they carry sets their profile, and the team's posture follows from the highest", () => {
    const { s, b, a } = setup();
    expect(agentProfile(a)).toBe(2); // a pistol and a soft vest
    expect(postureOf([a])).toBe("plainclothes");
    a.gear = { stowed: [] };
    fromArmoury(s, a.id, "medkit");
    expect(agentProfile(a)).toBe(0);
    expect(postureOf([a])).toBe("civilian");
    equip(s, a.id, "weapon", "rifle");
    equip(s, a.id, "armour", "tactical-vest");
    equip(s, a.id, "helmet", "helmet");
    expect(agentProfile(a)).toBe(7);
    expect(postureOf([a, s.agents[1]!])).toBe("tactical");
    // Released: what they carried goes back to the armoury.
    const before = stockAt(b, "rifle");
    returnGear(s, a);
    expect(stockAt(b, "rifle")).toBe(before + 1);
    expect(allGear(a)).toEqual([]);
  });

  it("uses up what was carried", () => {
    const { s, a } = setup();
    fromArmoury(s, a.id, "medkit");
    a.hp = 10;
    useMedkits(s, [a]);
    expect(countOf(gearOf(a), "medkit")).toBe(0);
  });
});
