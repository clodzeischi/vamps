import { describe, expect, it } from "vitest";
import { rng } from "../sim/core/rng";
import { dress, HARDENING, HEAVY, MAX_THREAT, PRESETS, presetFor, threatFor } from "./threat";
import { newSkirmish, vestArmour } from "./setup";
import { agents, DEFAULT_OPTIONS, enemies, inSun, TIERS, type Battle, type Unit } from "./battle";
import { emptyMap, setTile, T, type BattleMap, type Pt3 } from "./map/map";
import { endTurn } from "./turns";
import { stowAnywhere, stowedOf } from "../sim/people/inventory";

/** An open 20 × 20 floor, a level above it for roofs. */
function field(): BattleMap {
  const m = emptyMap(20, 20, 2, 0, "urban", 1);
  for (let y = 0; y < 20; y++)
    for (let x = 0; x < 20; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
  return m;
}

/** The team at `us`, the enemy at `them`, by day, at a threat level. */
function fight(
  m: BattleMap,
  us: Pt3[],
  them: { p: Pt3; side: "thrall" | "vampire" }[],
  level: number,
): Battle {
  m.spawns = them.map((f) => ({ ...f.p, side: f.side }));
  m.lz = Array.from({ length: 9 }, () => us[0]!);
  const b = newSkirmish(m, 5, {
    ...DEFAULT_OPTIONS,
    night: false,
    familiars: 0,
    threat: { level, fallen: level - 1 },
  });
  b.units = b.units.filter((u) => u.side !== "agent" || +u.id.slice(1) < us.length);
  us.forEach((p, i) => Object.assign(b.units[i]!, p, { concealed: false }));
  return b;
}

const frags = (u: Unit) => stowedOf(u.gear, (x) => x === "frag").length;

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
    expect(vested.armour).toBe(TIERS.thrall.armour + vestArmour(PRESETS.soldier.vest));
    expect(vested.aim).toBe(TIERS.thrall.aim + HARDENING.people.aim * 4);
    expect(b.threat).toEqual({ level: 5, fallen: 4 });
  });

  it("the first house is taken by surprise: no vests, nothing heavy, not even its guards or elder", () => {
    const at = { level: 1, fallen: 0 };
    for (const house of ["huaca", "nullarbor", "sahel"])
      for (const tier of ["thrall", "vampire", "guard", "elder"] as const) {
        const kit = draws(200, (r) => dress(r, tier, house, at, r.pick(TIERS[tier].weapons)));
        expect(kit.every((d) => !d.vest && !HEAVY.includes(d.weapon) && !d.frags)).toBe(true);
      }
  });

  it("from the fourth house thralls carry frags, not before", () => {
    const at = { level: 4, fallen: 3 };
    const kit = draws(300, (r) => dress(r, "thrall", "huaca", at, "smg"));
    expect(kit.some((d) => d.frags)).toBe(true);
    const early = draws(300, (r) => dress(r, "thrall", "huaca", { level: 3, fallen: 2 }, "smg"));
    expect(early.some((d) => d.frags)).toBe(false);
  });

  it("a thrall lobs a frag at operatives bunched together, never with one of its own beside them", () => {
    const P = (x: number, y: number): Pt3 => ({ x, y, z: 0 });
    const lob = (friend: boolean) => {
      const them: { p: Pt3; side: "thrall" }[] = [{ p: P(4, 10), side: "thrall" }];
      if (friend) them.push({ p: P(11, 12), side: "thrall" });
      const b = fight(field(), [P(10, 10), P(11, 10)], them, 4);
      const t = enemies(b)[0]!;
      t.gear.stowed = [];
      stowAnywhere(t.gear, "frag");
      t.alerted = true;
      t.facing = 0;
      for (const a of agents(b)) a.hp = a.maxHp = 200;
      const hp = agents(b).map((a) => a.hp);
      endTurn(b);
      return { left: frags(t), hurt: agents(b).filter((a, i) => a.hp < hp[i]!).length };
    };
    expect(lob(false)).toEqual({ left: 0, hurt: 2 });
    expect(lob(true).left).toBe(1);
  });

  it("a late house's vampires wait out the day indoors; an early one's come out to hunt", () => {
    const outAfter = (level: number) => {
      const m = field();
      for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) setTile(m, x, y, 1, T.FLOOR, "roof");
      const b = fight(
        m,
        [{ x: 16, y: 16, z: 0 }],
        [{ p: { x: 2, y: 2, z: 0 }, side: "vampire" }],
        level,
      );
      const v = enemies(b)[0]!;
      v.alerted = true;
      v.suspect = { x: 16, y: 16, z: 0, turn: b.turn };
      agents(b)[0]!.hp = agents(b)[0]!.maxHp = 500;
      let out = false;
      for (let t = 0; t < 4 && !b.result; t++) {
        endTurn(b);
        out ||= inSun(b, v);
      }
      return out;
    };
    expect(outAfter(1)).toBe(true);
    expect(outAfter(6)).toBe(false);
  });

  it("the last house flies a patrol drone round its hideout: what it sees, the house knows", () => {
    const m = emptyMap(40, 40, 2, 0, "urban", 1);
    for (let y = 0; y < 40; y++)
      for (let x = 0; x < 40; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
    const home = { x: 20, y: 20, z: 0 };
    const at = (level: number) => {
      const b = fight(
        m,
        [{ x: 2, y: 2, z: 0 }],
        [
          { p: home, side: "vampire" },
          { p: { x: 21, y: 20, z: 0 }, side: "thrall" },
        ],
        level,
      );
      for (const e of enemies(b)) e.facing = Math.PI / 2; // looking away
      return b;
    };
    expect(at(5).units.some((u) => u.kind === "drone")).toBe(false);
    const b = at(6);
    const drone = b.units.find((u) => u.kind === "drone" && u.side === "enemy")!;
    expect(drone).toBeDefined();
    expect(enemies(b)).not.toContain(drone);
    // It flies its loop.
    const from = { x: drone.x, y: drone.y };
    endTurn(b);
    expect(drone.x !== from.x || drone.y !== from.y).toBe(true);
    // An operative hidden near the drone's loop: within a few turns it's found, and the house is up.
    const a = agents(b)[0]!;
    Object.assign(a, { x: drone.x + 3, y: drone.y, concealed: true, hp: 500, maxHp: 500 });
    for (let t = 0; t < 3 && a.concealed; t++) endTurn(b);
    expect(a.concealed).toBe(false);
    expect(enemies(b).every((e) => e.alerted)).toBe(true);
    // It only looks: with the rest of them down, the fight is won with it still flying.
    for (const e of enemies(b)) e.alive = false;
    endTurn(b);
    expect(b.result).toBe("won");
    expect(drone.alive).toBe(true);
  });
});
