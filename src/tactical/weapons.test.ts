// Each weapon's own figures (data/equipment.ts WEAPONS): its fire modes and what each costs, and how
// its cone widens past its effective range.
import { describe, expect, it } from "vitest";
import { WEAPONS } from "../data/equipment";
import { agentTu, modesOf, rangeFactor, weaponTu } from "./battle";

const unit = (weapon: keyof typeof WEAPONS) => ({ weapon });

describe("weapons", () => {
  it("every weapon states its modes, costs and range, consistently", () => {
    for (const w of Object.values(WEAPONS)) {
      expect(w.effectiveRange, w.id).toBeGreaterThan(0);
      if (w.melee) expect(w.tu.strike, w.id).toBeGreaterThan(0);
      else expect(modesOf(unit(w.id)).length, w.id).toBeGreaterThan(0);
      expect(w.tu.burst !== undefined, `${w.id} burst`).toBe(w.burst > 0);
      if (w.maxRange) expect(w.effectiveRange, w.id).toBeLessThanOrEqual(w.maxRange);
    }
  });

  it("a pistol is quicker than a rifle; a machine gun only bursts; an aimed shot costs more", () => {
    expect(weaponTu(unit("pistol"), "snap")).toBeLessThan(weaponTu(unit("rifle"), "snap"));
    expect(modesOf(unit("m249"))).toEqual(["burst"]);
    expect(modesOf(unit("m110"))).toEqual(["snap", "aimed"]);
    expect(weaponTu(unit("m110"), "aimed")).toBeGreaterThan(weaponTu(unit("m110"), "snap"));
  });

  it("a shot costs the same flat fee whoever fires it, so a skilled shooter fires more often", () => {
    const shots = (combat: number) => Math.floor(agentTu(combat) / weaponTu(unit("rifle"), "snap"));
    expect(shots(20)).toBe(2); // 50 TU
    expect(shots(90)).toBe(4); // 85 TU
  });

  it("past its effective range a weapon's cone widens; within it, it doesn't", () => {
    expect(rangeFactor("pistol", 8)).toBe(1);
    expect(rangeFactor("pistol", 16)).toBeCloseTo(2.5);
    expect(rangeFactor("rifle", 16)).toBe(1);
    expect(rangeFactor("m110", 30)).toBe(1);
  });
});
