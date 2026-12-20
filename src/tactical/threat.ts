// How hard the enemy comes (docs/design/tactical.md, Threat): mostly better kit,
// a little more of it. All keyed to the houses fallen:
// * Hardening: each house destroyed (Agnes's aside) adds a little health, aim
//   and time to every unit of the houses still standing.
// * Presets: the threat level (I at the start, +1 a house fallen, at most VI)
//   decides what a thrall or a vampire carries: a street thrall's pistol up to
//   a heavy's M240B or a rocketeer's RPG, a vest, a marksman's M110. The figure
//   stays the same; the kit in its hands says what it is.
// * Numbers: a few more people (thralls and familiars) a level (peopleAt).
// * Craft: the house fights cleverer from level II, and again at IV (squad.ts craftOf).
// * Frags from level IV (FRAG_CHANCE).
// Each house tilts the mix toward its way of fighting (HOUSE_TILT).
import type { ItemId } from "../data/equipment";
import type { Rng } from "../sim/core/rng";
import type { WeaponId } from "./rules";
import type { Tier } from "./battle";

/** The last level: Carcassonne, with every other house fallen. */
export const MAX_THREAT = 6;

/** The threat level for so many houses fallen. */
export const threatFor = (fallen: number) => Math.max(1, Math.min(MAX_THREAT, 1 + fallen));

/** The people (thralls and familiars) a site holds added each threat level above I, as a share. Tune. */
export const PEOPLE_PER_LEVEL = 0.1;

/** A site's people at a threat level: so many at level I, a tenth more each level above it. */
export const peopleAt = (people: number, level: number) =>
  Math.round(people * (1 + PEOPLE_PER_LEVEL * (Math.max(1, level) - 1)));

/** The threat levels from which the enemy plays one difficulty's craft cleverer (squad.ts craftOf). */
export const CRAFT_STEPS = [2, 4];

/** What each house fallen adds to every unit of the houses still standing. Tune. */
export const HARDENING = {
  people: { hp: 2, aim: 3, tu: 1 },
  vampires: { hp: 3, aim: 3, tu: 1 },
} as const;

export type PresetId =
  "street" | "soldier" | "heavy" | "rocketeer" | "vampire" | "marksman" | "armoured";

export interface Preset {
  /** Shown on the unit's card (left out: the tier's name). */
  name?: string;
  weapons: WeaponId[];
  /** Worn: its armour counts, and it lies on the ground when the unit falls. */
  vest?: ItemId;
  /** Health and time added. */
  hp?: number;
  tu?: number;
  /** The chance of an IFAK (left out: the tier's). */
  ifak?: number;
}

export const PRESETS: Record<PresetId, Preset> = {
  street: { weapons: ["pistol", "smg", "smg"] },
  soldier: {
    weapons: ["rifle", "rifle", "shotgun", "shotgun-semi"],
    vest: "uhmwpe-vest",
    ifak: 0.8,
  },
  heavy: { name: "Heavy thrall", weapons: ["m249", "m240b"], vest: "stf-vest", hp: 15 },
  rocketeer: { name: "Rocketeer", weapons: ["rpg"], vest: "uhmwpe-vest" },
  vampire: { weapons: ["rifle", "rifle", "shotgun-semi"] },
  marksman: { name: "Vampire marksman", weapons: ["m110"] },
  armoured: { name: "Armoured vampire", weapons: ["m249"], vest: "heavy-plate" },
};

/**
 * The thralls' mix by threat level, a level a house fallen (user, 2026-12-20): the first house is
 * taken by surprise (street thralls, no armour, nothing heavy); the second has soldiers in light
 * vests; heavies from the third, rocketeers from the fourth; by the last (Carcassonne) no street
 * thralls are left.
 */
const THRALL_MIX: Record<number, Partial<Record<PresetId, number>>> = {
  1: { street: 1 },
  2: { street: 0.55, soldier: 0.45 },
  3: { street: 0.3, soldier: 0.5, heavy: 0.2 },
  4: { street: 0.15, soldier: 0.45, heavy: 0.25, rocketeer: 0.15 },
  5: { soldier: 0.5, heavy: 0.3, rocketeer: 0.2 },
  6: { soldier: 0.45, heavy: 0.3, rocketeer: 0.25 },
};
/** The vampires' mix by threat level: plain until the third house, then marksmen, then plate. */
const VAMPIRE_MIX: Record<number, Partial<Record<PresetId, number>>> = {
  1: { vampire: 1 },
  2: { vampire: 1 },
  3: { vampire: 0.65, marksman: 0.35 },
  4: { vampire: 0.45, marksman: 0.3, armoured: 0.25 },
  5: { vampire: 0.35, marksman: 0.3, armoured: 0.35 },
  6: { vampire: 0.3, marksman: 0.35, armoured: 0.35 },
};

/** The heavy weapons: nobody carries one below HEAVY_FROM (an elite guard or the elder picks again). */
export const HEAVY: WeaponId[] = ["m249", "m240b", "rpg", "m110"];
export const HEAVY_FROM = 3;

/** The chance a thrall (not a street thrall or a familiar) carries a frag, by threat level: from the
 *  fourth house they throw, so the team can't bunch up. */
/** From this threat level its vampires sit out the day indoors, alerted or not: they wait for the
 *  team to come in rather than cook in the street (ai.ts). */
export const INDOORS_FROM = 5;

/** From this threat level (the last house) drones patrol the ground round the hideout. */
export const DRONES_FROM = 6;

export const FRAG_CHANCE: Record<number, number> = { 4: 0.3, 5: 0.45, 6: 0.6 };

/** Each house's way of fighting, as kit (docs/design/tactical.md, House identities). */
export interface HouseTilt {
  /** Weights multiplied into the mix (a preset not yet in it stays out). */
  weight?: Partial<Record<PresetId, number>>;
  /** Threat levels early for the mix (its heavy kit comes sooner). */
  early?: number;
  /** Weapons swapped for the house's own (a shotgun for a rifle, a suppressed gun for a loud one). */
  swap?: Partial<Record<WeaponId, WeaponId>>;
  /** Time added to its thralls (and familiars). */
  thrallTu?: number;
  /** The share of its vampires (not the elder) that come feral, fed or not. */
  ferals?: number;
}

export const HOUSE_TILT: Record<string, HouseTilt> = {
  // They won't stay down: ferals in the mix (and they rise sooner: traits.ts).
  huaca: { ferals: 0.34 },
  // The congregation: many cheap thralls.
  ashgrove: { weight: { street: 2, heavy: 0.5, rocketeer: 0.5 } },
  // The mind: few thralls, well armed; marksmen, and the nastiest kit there is (a .338 for the M110).
  carcassonne: { weight: { street: 0.5, soldier: 1.5, marksman: 1.5 }, swap: { m110: "cadex" } },
  // The raiders: fast thralls with shotguns.
  sahel: {
    swap: { rifle: "shotgun-semi", pistol: "shotgun", smg: "shotgun", m110: "shotgun-semi" },
    thrallTu: 8,
  },
  // The ambush: silent weapons.
  jade: {
    swap: {
      pistol: "pistol-sd",
      smg: "smg-sd",
      rifle: "rifle-sd",
      m110: "m110-sd",
      shotgun: "smg-sd",
      "shotgun-semi": "rifle-sd",
    },
  },
  // The heavy hand: the best kit money buys, a level early.
  nullarbor: { early: 1, weight: { heavy: 1.5, rocketeer: 1.5, armoured: 1.5 } },
};

export const tiltOf = (house: string): HouseTilt => HOUSE_TILT[house] ?? {};

/** What a battle's enemy is up against: the threat level and the houses fallen. */
export interface ThreatState {
  level: number;
  fallen: number;
}

/** What an enemy of this tier comes as. */
export interface Dress {
  name?: string;
  weapon: WeaponId;
  vest?: ItemId;
  hp: number;
  aim: number;
  tu: number;
  ifak?: number;
  /** Frag grenades carried. */
  frags?: number;
}

/** The preset a thrall or a vampire comes as (null: the tier's own kit). */
export function presetFor(r: Rng, tier: Tier, house: string, t: ThreatState): PresetId | null {
  const mixes = tier === "thrall" ? THRALL_MIX : tier === "vampire" ? VAMPIRE_MIX : null;
  if (!mixes) return null;
  const tilt = tiltOf(house);
  // Even the heavy hand is taken by surprise: its kit comes early from the second house on.
  const level = t.level <= 1 ? 1 : Math.min(MAX_THREAT, t.level + (tilt.early ?? 0));
  const mix = mixes[level]!;
  const weights = (Object.entries(mix) as [PresetId, number][]).map(
    ([id, w]) => [id, w * (tilt.weight?.[id] ?? 1)] as const,
  );
  return r.weighted(weights);
}

/**
 * How an enemy comes dressed: its preset (thralls and vampires), the house's own weapons, and
 * the hardening for the houses fallen. `weapon` is the tier's pick, kept when no preset applies.
 */
export function dress(r: Rng, tier: Tier, house: string, t: ThreatState, weapon: WeaponId): Dress {
  const id = presetFor(r, tier, house, t);
  const p = id ? PRESETS[id] : null;
  const tilt = tiltOf(house);
  const own = p ? r.pick(p.weapons) : weapon;
  // Below HEAVY_FROM an elite guard or the elder with a heavy weapon takes a rifle instead.
  const picked = t.level < HEAVY_FROM && HEAVY.includes(own) ? "rifle" : own;
  const frags = tier === "thrall" && id && id !== "street" && r.chance(FRAG_CHANCE[t.level] ?? 0);
  const vampire = tier !== "familiar" && tier !== "thrall";
  const h = vampire ? HARDENING.vampires : HARDENING.people;
  return {
    ...(p?.name ? { name: p.name } : {}),
    weapon: tilt.swap?.[picked] ?? picked,
    ...(p?.vest ? { vest: p.vest } : {}),
    hp: (p?.hp ?? 0) + h.hp * t.fallen,
    aim: h.aim * t.fallen,
    tu: (p?.tu ?? 0) + h.tu * t.fallen + (vampire ? 0 : (tilt.thrallTu ?? 0)),
    ...(p?.ifak !== undefined ? { ifak: p.ifak } : {}),
    ...(frags ? { frags: 1 } : {}),
  };
}
