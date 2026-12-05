import { describe, expect, it } from "vitest";
import { emptyMap, setTile, T, type BattleMap } from "../../../tactical/map/map";
import { agents, DEFAULT_OPTIONS, type SkirmishOptions } from "../../../tactical/battle";
import { newSkirmish } from "../../../tactical/setup";
import { characterOf } from "../../../render/battle/figures";
import { unitSpecs } from "./battleSetup";

function field(): BattleMap {
  const m = emptyMap(16, 16, 2, 0, "urban", 1);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
  m.spawns = [{ x: 8, y: 12, z: 0, side: "thrall" }];
  m.lz = Array.from({ length: 9 }, () => ({ x: 3, y: 3, z: 0 }));
  return m;
}

const looks = (kit: SkirmishOptions["kit"]) => {
  const b = newSkirmish(field(), 5, { ...DEFAULT_OPTIONS, arrival: "jet", kit });
  const specs = unitSpecs(b, undefined, [], false);
  expect(agents(b).length).toBeGreaterThan(1);
  expect(new Set(agents(b).map((u) => u.name.slice(0, 3))).size).toBeGreaterThan(1); // brothers and sisters
  return agents(b).map((u) => ({ u, c: characterOf(specs.find((s) => s.id === u.id)!) }));
};

describe("agents' figures", () => {
  it("a plate carrier dresses them tactical; a sister is drawn as a woman", () => {
    for (const { u, c } of looks("tactical")) {
      expect(u.gear.armour).toBe("tactical-vest");
      expect(c).toBe(u.name.startsWith("Sr.") ? "operator_opscore_f" : "operator_opscore_m");
    }
  });

  it("a soft vest (or none) dresses them low-vis", () => {
    for (const { u, c } of looks("plainclothes"))
      expect(c).toBe(u.name.startsWith("Sr.") ? "operator_lowvis_f" : "operator_lowvis_m");
    for (const { c } of looks("civilian")) expect(c.startsWith("operator_lowvis_")).toBe(true);
  });
});
