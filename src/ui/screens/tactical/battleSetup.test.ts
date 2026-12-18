import { describe, expect, it } from "vitest";
import { emptyMap, setTile, T, type BattleMap } from "../../../tactical/map/map";
import { agents, DEFAULT_OPTIONS, type SkirmishOptions } from "../../../tactical/battle";
import { newSkirmish, unit } from "../../../tactical/setup";
import { characterOf } from "../../../render/battle/figures";
import { skirmishFromSetup, unitSpecs, wornLook } from "./battleSetup";
import { DEFAULT_SKIRMISH, SKIRMISH_TEAM, type SkirmishSetup } from "../../settings";
import { MAX_TEAM } from "../../../tactical/loadouts";
import { stowAnywhere } from "../../../sim/people/inventory";
import { commandLaunch, launchTiles } from "../../../tactical/drones";

function field(): BattleMap {
  const m = emptyMap(16, 16, 2, 0, "urban", 1);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
  m.spawns = [{ x: 8, y: 12, z: 0, side: "thrall" }];
  m.lz = Array.from({ length: 9 }, () => ({ x: 3, y: 3, z: 0 }));
  return m;
}

const looks = (kit: SkirmishOptions["kit"]) => {
  const b = newSkirmish(field(), 5, { ...DEFAULT_OPTIONS, kit });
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

  it("staff are drawn as the sex they are; familiars as the familiar", () => {
    const b = newSkirmish(field(), 5, { ...DEFAULT_OPTIONS });
    const staff = (id: string, female: boolean) =>
      unit({
        id,
        kind: "staff",
        side: "neutral",
        name: id,
        x: 1,
        y: 1,
        z: 0,
        hp: 16,
        maxHp: 16,
        aim: 0,
        maxTu: 40,
        armour: 0,
        weapon: "knife",
        female,
      });
    b.units.push(staff("dr-a", true), staff("dr-b", false));
    const look = (id: string) =>
      characterOf(unitSpecs(b, undefined, [], false).find((s) => s.id === id)!);
    expect(look("dr-a")).toBe("civilian_f");
    expect(look("dr-b")).toBe("civilian_m");
    const thrall = b.units.find((u) => u.kind === "thrall")!;
    thrall.tier = "familiar";
    expect(look(thrall.id)).toBe("familiar");
    thrall.tier = "thrall";
    expect(look(thrall.id)).toBe("thrall");
  });

  it("an elder is drawn as their house's elder (Agnes as herself, wherever she turns up)", () => {
    const b = newSkirmish(field(), 5, { ...DEFAULT_OPTIONS, bloodline: "jade" });
    const v = b.units.find((u) => u.kind === "thrall")!;
    v.kind = "vampire";
    v.elder = true;
    const look = () => characterOf(unitSpecs(b, undefined, [], false).find((s) => s.id === v.id)!);
    expect(look()).toBe("elder_jade");
    v.agnes = true;
    expect(look()).toBe("elder_carcassonne");
    v.agnes = false;
    b.bloodline = "ashgrove";
    expect(look()).toBe("elder_ashgrove");
  });

  it("a feral is drawn as the feral (an elder never is)", () => {
    const b = newSkirmish(field(), 5, { ...DEFAULT_OPTIONS, bloodline: "jade" });
    const v = b.units.find((u) => u.kind === "thrall")!;
    v.kind = "vampire";
    v.tier = "feral";
    const look = () => characterOf(unitSpecs(b, undefined, [], false).find((s) => s.id === v.id)!);
    expect(look()).toBe("feral");
    v.elder = true;
    expect(look()).toBe("elder_jade");
  });
});

describe("what agents wear that the figure shows", () => {
  const one = (night: boolean) => {
    const b = newSkirmish(field(), 5, { ...DEFAULT_OPTIONS, kit: "tactical", night });
    const u = agents(b)[0]!;
    u.gear.stowed = [];
    return { b, u };
  };

  it("the multispectral goggles are pushed up by day and lowered at night", () => {
    for (const night of [false, true]) {
      const { b, u } = one(night);
      u.gear.head = "night-optics";
      expect(wornLook(b, u)).toMatchObject({ head: "night-optics", lowered: night });
    }
  });

  it("UAS goggles are pushed up until their drone is in the air", () => {
    const { b, u } = one(false);
    u.gear.head = "uas-goggles";
    stowAnywhere(u.gear, "recon-drone");
    expect(wornLook(b, u).lowered).toBe(false);
    expect(commandLaunch(b, u, launchTiles(b, u)[0]!, "recon-drone")).not.toBeTypeOf("string");
    expect(wornLook(b, u).lowered).toBe(true);
  });

  it("a long gun in the backpack is slung, and the best trauma kit hangs on the belt", () => {
    const { b, u } = one(false);
    stowAnywhere(u.gear, "rpg", undefined, false);
    stowAnywhere(u.gear, "medkit", undefined, false);
    stowAnywhere(u.gear, "trauma-kit-adv", undefined, false);
    expect(wornLook(b, u)).toEqual({ slung: "rpg", belt: "trauma-kit-adv" });
  });
});

describe("a skirmish's team", () => {
  it("grows with the job: a few for a nest, the full eight for a lair", () => {
    const team = (mission: SkirmishSetup["mission"]) =>
      agents(skirmishFromSetup({ ...DEFAULT_SKIRMISH, mission, kit: "endgame" }, 11)).length;
    expect(team("nest")).toBe(SKIRMISH_TEAM.nest);
    expect(team("lair")).toBe(MAX_TEAM);
    expect(team("nest")).toBeLessThan(team("den"));
    expect(team("den")).toBeLessThan(team("lair"));
  }, 60_000); // map generation, past the 5 s default on the CI runner
});
