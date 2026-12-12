// The set-ups the auto-combat is fitted on and tested against (autodata.test.ts,
// autocombat.test.ts): a team, its kit and stats, a site, house, threat level, gameplay, hour
// and ground, each from a number; and the battle for one, built the campaign's way
// (tactical/campaign.ts battleForMission).
import { agentAim, agentTu, type SquadMember, type Battle } from "./battle";
import { newSkirmish, kitArmour } from "./setup";
import { generateMap, type SiteSize } from "./map/mapgen";
import type { Setting } from "./map/map";
import { LOADOUTS, roleGear, type LoadoutId } from "./loadouts";
import { rng } from "../sim/core/rng";
import { SITE_KINDS } from "../sim/missions/common";
import { threatFor } from "./threat";
import type { DifficultyId } from "../data/difficulty";

const HOUSES = ["ashgrove", "huaca", "carcassonne", "sahel", "jade", "nullarbor"];
const LOADOUT_IDS: LoadoutId[] = ["lowvis", "light", "heavy", "endgame"];
type Gameplay = "raid" | "rescue" | "escape" | "horde";

/** One battle's set-up, from its number. */
export function condition(i: number) {
  const r = rng({ rng: 1 + i * 7919 });
  const roll = r.next();
  const gameplay: Gameplay =
    roll < 0.6 ? "raid" : roll < 0.75 ? "rescue" : roll < 0.87 ? "escape" : "horde";
  const site: "nest" | "den" | "haven" | "lair" =
    gameplay === "raid" ? r.pick(["nest", "nest", "den", "den", "haven", "lair"] as const) : "nest";
  const k = SITE_KINDS[site];
  const scale = 0.75 + r.next() * 0.65;
  const night = r.chance(0.5);
  // A rescue's guards are the campaign's (sim/missions/plays.ts rescueThreat): two thralls, and a
  // vampire by night.
  const thralls =
    gameplay === "rescue" ? Math.round(2 * scale) : Math.max(1, Math.round(k.thralls * scale));
  const vampires =
    gameplay === "rescue"
      ? night
        ? 1
        : 0
      : Math.max(site === "nest" ? 0 : 1, Math.round(k.vampires * scale));
  const teamSize =
    site === "lair"
      ? r.int(6, 8)
      : site === "haven"
        ? r.int(4, 6)
        : site === "den" || gameplay === "horde"
          ? r.int(3, 6)
          : r.int(2, 4);
  const fallen = r.int(0, 4);
  return {
    gameplay,
    site,
    thralls,
    vampires,
    teamSize,
    loadout: r.pick(LOADOUT_IDS),
    combat: r.int(35, 80),
    vitality: r.int(35, 65),
    faith: r.int(40, 85),
    hurt: r.chance(0.2),
    fallen,
    level: threatFor(fallen),
    guards: fallen > 0 && r.chance(0.5) ? 0.34 : 0,
    night,
    moon: r.next(),
    setting:
      site === "lair"
        ? ("lair" as Setting)
        : r.pick(["urban", "urban", "rural", "industrial", "apartments"] as Setting[]),
    bloodline: r.pick(HOUSES),
    difficulty: r.pick(["novice", "inquisitor", "inquisitor", "grand"] as DifficultyId[]),
    seed: 1000 + i,
  };
}
export type Condition = ReturnType<typeof condition>;

export function squadFor(c: Condition): SquadMember[] {
  const roles = LOADOUTS[c.loadout].roles;
  return Array.from({ length: c.teamSize }, (_, n) => {
    const { gear } = roleGear(roles[n % roles.length]!);
    const hp = c.hurt && n % 2 ? Math.round(c.vitality * 0.7) : c.vitality;
    return {
      id: `a${n}`,
      name: `A${n}`,
      aim: agentAim(c.combat),
      hp,
      maxHp: c.vitality,
      faith: c.faith,
      tradecraft: 50,
      insight: 45,
      gear,
      armour: kitArmour(gear),
      tu: agentTu(c.combat),
    };
  });
}

/** The battle for a set-up (the campaign's way: tactical/campaign.ts battleForMission). */
export function battleFor(c: Condition): Battle {
  const size: SiteSize = c.site;
  const waves = c.gameplay === "escape" || c.gameplay === "horde";
  const map = generateMap({
    setting: c.setting,
    size,
    seed: c.seed,
    thralls: waves ? 0 : c.thralls,
    vampires: waves ? 0 : c.vampires,
    civilians: c.gameplay === "horde" ? 12 : 0,
    ...(c.gameplay === "escape" ? { start: c.teamSize } : {}),
    ...(c.gameplay === "horde" ? { horde: true } : {}),
    basement: size !== "nest" || c.seed % 2 === 0,
    layout:
      (c.gameplay === "rescue" || c.gameplay === "escape") && size !== "lair" ? "long" : "square",
    bloodline: c.bloodline,
  });
  return newSkirmish(map, c.seed, {
    bloodline: c.bloodline,
    night: c.night,
    moon: c.moon,
    kit: c.loadout === "lowvis" ? "plainclothes" : "tactical",
    difficulty: c.difficulty,
    threat: { level: c.level, fallen: c.fallen },
    guards: c.guards,
    squad: squadFor(c),
    loot: size === "lair" ? 5 : 2,
    hostage: c.gameplay === "rescue",
    ...(c.gameplay === "escape" ? { escape: true } : {}),
    ...(c.gameplay === "horde" ? { horde: true } : {}),
  });
}
