import { describe, expect, it } from "vitest";
import { rng } from "../sim/core/rng";
import { dress, HARDENING, MAX_THREAT, PRESETS, presetFor, threatFor } from "./threat";
import { newSkirmish } from "./setup";
import { DEFAULT_OPTIONS, enemies, TIERS } from "./battle";
import { emptyMap, setTile, T, type BattleMap } from "./map/map";

const draws = <T>(n: number, f: (r: ReturnType<typeof rng>) => T): T[] => {
  const r = rng({ rng: 7 });
  return Array.from({ length: n }, () => f(r));
};

describe("threat", () => {
  it("the level is I at the start, one more for each house fallen, up to the cap", () => {
    for (const fallen of [0, 1, 2, 4, 5, 9])
      expect(threatFor(fallen)).toBe(Math.min(MAX_THREAT, 1 + fallen));
  });

  it("at threat I a thrall carries a pistol or an SMG, no vest; at V no street thrall is left", () => {
    const low = draws(200, (r) => dress(r, "thrall", "huaca", { level: 1, fallen: 0 }, "smg"));
    expect(new Set(low.map((d) => d.weapon))).toEqual(new Set(["pistol", "smg"]));
    expect(low.every((d) => !d.vest && d.hp === 0 && d.aim === 0)).toBe(true);
    const high = draws(400, (r) => presetFor(r, "thrall", "huaca", { level: 5, fallen: 4 }));
    expect(high).not.toContain("street");
    expect(new Set(high)).toEqual(new Set(["soldier", "heavy", "rocketeer"]));
  });

  it("each house fallen hardens every unit a little", () => {
    const [d] = draws(1, (r) => dress(r, "elder", "huaca", { level: 3, fallen: 2 }, "rifle"));
    expect(d).toMatchObject({
      weapon: "rifle",
      hp: HARDENING.vampires.hp * 2,
      aim: HARDENING.vampires.aim * 2,
      tu: HARDENING.vampires.tu * 2,
    });
  });

  it("a house fights its own way: Jade's guns are suppressed, Sahel's thralls run with shotguns", () => {
    const jade = draws(100, (r) => dress(r, "thrall", "jade", { level: 2, fallen: 1 }, "smg"));
    expect(jade.every((d) => d.weapon.endsWith("-sd"))).toBe(true);
    const sahel = draws(100, (r) => dress(r, "thrall", "sahel", { level: 2, fallen: 0 }, "smg"));
    expect(sahel.every((d) => d.weapon.startsWith("shotgun"))).toBe(true);
    expect(sahel.every((d) => d.tu === 8)).toBe(true);
  });

  it("the Perfecti have the nastiest toys: a .338 where any other house carries the M110", () => {
    const at = { level: 3, fallen: 2 };
    const perfecti = draws(300, (r) => dress(r, "vampire", "carcassonne", at, "rifle").weapon);
    expect(perfecti).toContain("cadex");
    expect(perfecti).not.toContain("m110");
    for (const house of ["huaca", "ashgrove", "sahel", "jade", "nullarbor"])
      expect(draws(300, (r) => dress(r, "vampire", house, at, "rifle").weapon)).not.toContain(
        "cadex",
      );
  });

  it("the Nullarbor Kin bring heavy kit a level early", () => {
    const kin = draws(300, (r) => presetFor(r, "thrall", "nullarbor", { level: 2, fallen: 1 }));
    expect(kin).toContain("heavy");
    const others = draws(300, (r) => presetFor(r, "thrall", "huaca", { level: 2, fallen: 1 }));
    expect(others).not.toContain("heavy");
  });

  it("on the battlescape the kit is worn: a vest counts as armour and lies on the body", () => {
    const m: BattleMap = emptyMap(30, 30, 2, 0, "urban", 1);
    for (let y = 0; y < 30; y++)
      for (let x = 0; x < 30; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
    m.lz = [{ x: 1, y: 1, z: 0 }];
    m.spawns = Array.from({ length: 12 }, (_, i) => ({
      x: 20 + (i % 4),
      y: 10 + Math.floor(i / 4),
      z: 0,
      side: "thrall" as const,
    }));
    const b = newSkirmish(m, 3, {
      ...DEFAULT_OPTIONS,
      bloodline: "huaca",
      familiars: 0,
      threat: { level: 5, fallen: 4 },
    });
    const foes = enemies(b);
    expect(foes.every((u) => u.weapon !== "pistol" && u.weapon !== "smg")).toBe(true);
    const vested = foes.find((u) => u.gear?.armour === PRESETS.soldier.vest)!;
    expect(vested.armour).toBe(TIERS.thrall.armour + 3);
    expect(vested.aim).toBe(TIERS.thrall.aim + HARDENING.people.aim * 4);
    expect(b.threat).toEqual({ level: 5, fallen: 4 });
  });
});
