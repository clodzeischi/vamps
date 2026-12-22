// The skirmish's loadouts (loadouts.ts).
import { describe, expect, it } from "vitest";
import { emptyMap, setTile, T, type Pt3 } from "./map/map";
import { agents, DEFAULT_OPTIONS } from "./battle";
import { newSkirmish } from "./setup";
import { LOADOUTS, MAX_TEAM, roleGear, roleRound, type LoadoutId } from "./loadouts";
import { ITEMS } from "../data/equipment";
import { WEAPONS } from "./rules";
import { countOf } from "../sim/people/inventory";

const IDS = Object.keys(LOADOUTS) as LoadoutId[];

describe("skirmish loadouts", () => {
  it("everything each of the team carries fits, gun loaded with rounds to spare", () => {
    for (const id of IDS)
      for (const role of LOADOUTS[id].roles) {
        const { gear, left } = roleGear(role);
        expect(left, `${id} ${role.weapon}`).toEqual([]);
        expect(gear.armour).toBe(role.armour);
        expect(gear.head).toBe(role.head);
        expect(ITEMS[gear.weapon!].weapon).toBe(role.weapon);
        if (WEAPONS[role.weapon].calibre) {
          expect(gear.loaded).toBe(roleRound(role) ?? gear.loaded);
          expect(gear.stowed.some((s) => s.item === gear.loaded)).toBe(true);
        }
      }
  });

  it("is what the team carries into the battle", () => {
    const m = emptyMap(20, 20, 2, 0, "urban", 1);
    for (let y = 0; y < 20; y++)
      for (let x = 0; x < 20; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
    m.lz = Array.from({ length: 9 }, (_, i): Pt3 => ({ x: 2 + i, y: 2, z: 0 }));
    const armour: Partial<Record<LoadoutId, number>> = {};
    for (const id of IDS) {
      const b = newSkirmish(m, 3, {
        ...DEFAULT_OPTIONS,
        kit: LOADOUTS[id].posture,
        loadout: id,
        team: MAX_TEAM,
      });
      expect(LOADOUTS[id].roles).toHaveLength(MAX_TEAM);
      expect(agents(b).map((a) => a.weapon)).toEqual(LOADOUTS[id].roles.map((r) => r.weapon));
      armour[id] = agents(b).reduce((s, a) => s + a.armour, 0);
    }
    // Each step up is better protected.
    expect(armour.lowvis!).toBeLessThan(armour.light!);
    expect(armour.light!).toBeLessThan(armour.heavy!);
    expect(armour.heavy!).toBeLessThan(armour.endgame!);
  });

  it("a smaller team is the loadout's first roles", () => {
    const m = emptyMap(20, 20, 2, 0, "urban", 1);
    for (let y = 0; y < 20; y++)
      for (let x = 0; x < 20; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
    m.lz = Array.from({ length: 9 }, (_, i): Pt3 => ({ x: 2 + i, y: 2, z: 0 }));
    const b = newSkirmish(m, 3, { ...DEFAULT_OPTIONS, kit: "tactical", loadout: "heavy", team: 3 });
    expect(agents(b).map((a) => a.weapon)).toEqual(
      LOADOUTS.heavy.roles.slice(0, 3).map((r) => r.weapon),
    );
  });

  it("a backup gun rides in the backpack, loaded, with its spare rounds", () => {
    for (const id of IDS)
      for (const role of LOADOUTS[id].roles.filter((r) => r.backup)) {
        const { gear } = roleGear(role);
        const b = role.backup!;
        const gun = gear.stowed.find((s) => ITEMS[s.item].weapon === b.weapon)!;
        expect(gun.in).toBe("pack");
        expect(gun.ammo).toBe(WEAPONS[b.weapon].clip);
        expect(countOf(gear, gun.loaded!)).toBe(b.spare);
      }
  });

  it("the end-game crossbow loads the silencer built against the house fought", () => {
    const role = LOADOUTS.endgame.roles.find((r) => r.backup?.weapon === "crossbow")!;
    const bow = (house: string) =>
      roleGear(role, house).gear.stowed.find((s) => s.item === "crossbow")!.loaded;
    expect(bow("jade")).toBe("silencer-jade");
    expect(bow("carcassonne")).toBe("silencer-carcassonne");
  });
});
