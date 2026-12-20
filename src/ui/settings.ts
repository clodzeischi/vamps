// Per-browser preferences. Storage can be unavailable (private mode, blocked
// site data), so every access is guarded and defaults always work.
import type { LoadoutId } from "../tactical/loadouts";
import type { DifficultyId } from "../data/difficulty";
import { BLOODLINES } from "../data/bloodlines";
import type { KeyBindings } from "./keys";

/** What a skirmish is: the mission type drives the map, the site and the win. */
export type SkirmishMission =
  "nest" | "den" | "lair" | "dud" | "escape" | "rescue" | "feeding" | "defence";
/** The missions a skirmish can be (docs/design/levels.md, Gameplays). */
export const SKIRMISH_MISSIONS_BUILT: readonly SkirmishMission[] = [
  "nest",
  "den",
  "lair",
  "dud",
  "escape",
  "rescue",
  "feeding",
  "defence",
];

/** How many operatives go in, by the size of the job (user, 2026-12-17): a nest a few, a lair the
 *  full team of eight (tactical/loadouts.ts MAX_TEAM). */
export const SKIRMISH_TEAM: Record<SkirmishMission, number> = {
  nest: 3,
  dud: 3,
  escape: 4,
  den: 5,
  rescue: 5,
  feeding: 6,
  defence: 6,
  lair: 8,
};

/** The skirmish set up in the main menu; fixed once the battle starts. */
export interface SkirmishSetup {
  mission: SkirmishMission;
  /** The team's loadout (tactical/loadouts.ts). Every team comes by road. */
  kit: LoadoutId;
  /** The ground; a hospital or a supermarket is a town's, the vampires holding it. Not for a lair. */
  environment: "urban" | "rural" | "apartments" | "industrial" | "hospital" | "store";
  night: boolean;
  winter: boolean;
  /** Drizzle and puddles (never with winter). */
  rain: boolean;
  /** At night. */
  moon: "new" | "half" | "full";
  bloodline: string;
  /** How far thralls see, how far gunfire carries (the campaign's difficulties). */
  difficulty: DifficultyId;
  /** What the enemy carries (tactical/threat.ts): I to VI, as if that many houses less one had fallen. */
  threat: SkirmishThreat;
}

export type SkirmishThreat = "1" | "2" | "3" | "4" | "5" | "6";

/** The lit share of each moon. */
export const MOONLIGHT = { new: 0, half: 0.5, full: 1 };

export const DEFAULT_SKIRMISH: SkirmishSetup = {
  mission: "den",
  kit: "heavy",
  environment: "urban",
  night: true,
  winter: false,
  rain: false,
  moon: "half",
  bloodline: "carcassonne",
  difficulty: "inquisitor",
  threat: "1",
};

export interface Settings {
  bloom: boolean;
  /** 0..1; 0 is off. Scales every sound. */
  masterVolume: number;
  /** 0..1; 0 is off. */
  musicVolume: number;
  /** 0..1; 0 is off. Clicks, dispatch cues, gunfire and blows. */
  sfxVolume: number;
  /** 0..1; 0 is off. The battlescape's loops: rain, wind, traffic, wildlife. */
  ambientVolume: number;
  /** Battlescape keys the player changed (the rest are the defaults, ui/keys.ts). */
  keys: Partial<KeyBindings>;
  /** The last skirmish set up, so the menu remembers it. */
  skirmish: SkirmishSetup;
}

const KEY = "vamps.settings.v1";
const DEFAULTS: Settings = {
  bloom: true,
  masterVolume: 0.8,
  musicVolume: 0.6,
  sfxVolume: 0.7,
  ambientVolume: 0.5,
  keys: {},
  skirmish: DEFAULT_SKIRMISH,
};

/** The choices still on offer; anything else (an older version's) goes back to the default. */
const CHOICES = {
  mission: SKIRMISH_MISSIONS_BUILT,
  environment: ["urban", "rural", "apartments", "industrial", "hospital", "store"],
  bloodline: BLOODLINES.map((b) => b.id),
  kit: ["lowvis", "light", "heavy", "endgame"],
  moon: ["new", "half", "full"],
  difficulty: ["novice", "inquisitor", "grand"],
  threat: ["1", "2", "3", "4", "5", "6"],
} as const;
function skirmishFrom(x: Partial<SkirmishSetup> | null | undefined): SkirmishSetup {
  // Only the fields still in the setup: an older version's others are dropped.
  const out = { ...DEFAULT_SKIRMISH };
  for (const k of Object.keys(out) as (keyof SkirmishSetup)[])
    if (x && x[k] !== undefined) Object.assign(out, { [k]: x[k] });
  for (const k of Object.keys(CHOICES) as (keyof typeof CHOICES)[])
    if (!(CHOICES[k] as readonly string[]).includes(out[k]))
      Object.assign(out, { [k]: DEFAULT_SKIRMISH[k] });
  for (const k of ["winter", "rain", "night"] as const) out[k] = !!out[k];
  return out;
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS;
    const s = JSON.parse(raw) as Partial<Settings>;
    const volume = (v: unknown, d: number) => (typeof v === "number" && v >= 0 && v <= 1 ? v : d);
    return {
      ...DEFAULTS,
      bloom: s.bloom !== false,
      masterVolume: volume(s.masterVolume, DEFAULTS.masterVolume),
      musicVolume: volume(s.musicVolume, DEFAULTS.musicVolume),
      sfxVolume: volume(s.sfxVolume, DEFAULTS.sfxVolume),
      ambientVolume: volume(s.ambientVolume, DEFAULTS.ambientVolume),
      keys: { ...s.keys },
      skirmish: skirmishFrom(s.skirmish),
    };
  } catch {
    return DEFAULTS;
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* not persisted; fine */
  }
}
