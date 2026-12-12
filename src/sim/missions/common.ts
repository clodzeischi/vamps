// What every stage of a mission shares: the kinds of vampire site, spoils, threat scaling, local time.
import { regionById } from "../../data/regions";
import { type Threat } from "./combat";
import { AGNES } from "../../data/bloodlines";
import { threatFor, type ThreatState } from "../../tactical/threat";
import { type GameState, type Mission, type SiteKind } from "../core/state";
import { HOUR } from "../core/time";

/** Briefing, kit and boarding before wheels-up. */
export const PREP_HOURS = 1;

/** Taking one alive from a won strike: our own transport takes home whoever is
 *  taken; a team on an airline has to get them out some other way. */
export const CAPTURE_CHANCE = {
  aircraft: { vampire: 0.3, thrall: 0.5 },
  carried: { vampire: 0.1, thrall: 0.25 },
} as const;
/** A den burned in the auto-combat: the chance its phones and laptops come out with the team. */
export const DEVICES_CHANCE = 0.6;
/** The capture odds, times this, with a sedative for its kind in the team's kit (at most CAPTURE_MOST). */
export const SEDATED_CAPTURE = 2;
export const CAPTURE_MOST = 0.8;

export const SITE_KINDS: Record<
  SiteKind,
  { name: string; thralls: number; vampires: number; weight: number; description: string }
> = {
  nest: {
    name: "Nest",
    thralls: 3,
    vampires: 1,
    weight: 0.6,
    description: "A fledgling and its keepers: a flat, a basement, a lock-up.",
  },
  den: {
    name: "Den",
    thralls: 4,
    vampires: 2,
    weight: 0.3,
    description: "A working site of the bloodline: feeding, storage, a few of them by day.",
  },
  haven: {
    name: "Haven",
    thralls: 5,
    vampires: 3,
    weight: 0.1,
    description: "Where an elder sleeps. Guarded, and worth it.",
  },
  // Found by climbing the network (sim/intel/networks.ts). A haven is a skirmish size only.
  lair: {
    name: "Lair",
    thralls: 14,
    vampires: 6,
    weight: 0,
    description:
      "The bloodline's heart: its eldest, its guard, its sigil. Burn it and the line dies.",
  },
};

/** The bloodline's money a won strike seizes, by site (docs/design/economy.md: spoils fund the hostage years). */
export const SPOILS: Record<SiteKind, [number, number]> = {
  nest: [70_000, 130_000],
  den: [150_000, 250_000],
  haven: [250_000, 350_000],
  lair: [1_500_000, 2_000_000],
};

export const ceilHour = (t: number) => Math.ceil(t / HOUR) * HOUR;
export const regionName = (id: string) => regionById(id)?.name ?? id;

/** The houses fallen (Agnes's aside) and the threat level they make (tactical/threat.ts). */
export function threatOf(s: GameState): ThreatState {
  const fallen = Object.entries(s.bloodlines).filter(
    ([id, x]) => id !== AGNES && x.destroyedAt !== null,
  ).length;
  return { level: threatFor(fallen), fallen };
}

/**
 * A threat as it stands now: harder means better kit, not more bodies, so the counts stay; the
 * threat level rides along for the auto-combat (stronger foes) and the battlescape (presets).
 */
export function scaled(s: GameState, t: Threat): Threat {
  const level = threatOf(s).level;
  return { thralls: t.thralls, vampires: t.vampires, ...(level > 1 ? { level } : {}) };
}

export const missionAgents = (s: GameState, m: Mission) =>
  s.agents.filter((a) => m.agentIds.includes(a.id));
