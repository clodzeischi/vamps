// How each house fights (docs/design/tactical.md, Threat: house identities). The kit comes from
// threat.ts HOUSE_TILT; this is the behaviour the AI (ai.ts) layers on it. Small numbers: a
// house should play differently, not be a different game.
import type { Battle, Unit } from "./battle";

export interface HouseWay {
  /** Multiplies how much its people (`people`) and its vampires (`vampires`) value cover. */
  care?: { people?: number; vampires?: number };
  /** Added to a spot's worth when the shot from it takes a target in the flank. */
  flank?: number;
  /** Taken off a spot's worth for each of its pod within SPREAD tiles: it comes from several sides. */
  spread?: number;
  /** Thralls: taken off a spot's worth for each tile beyond RUSH_RANGE from the nearest agent. */
  rush?: number;
  /** Vampires: keep at least `range` tiles off the team, `per` a tile nearer; and bend a mind
   *  when the best shot is under `bendBelow`. */
  stayBack?: { range: number; per: number; bendBelow: number };
  /** Thralls: with nobody in sight, half the pod advances while the other half covers it. */
  bound?: boolean;
  /** Alerted with nobody in sight, it holds and covers unless an agent it knows of is this near. */
  hold?: number;
  /** With the team in sight but no shot worth taking, it presses on instead of waiting. */
  press?: boolean;
  /** Vampires fall back when hurt below this share of their health (over their tier's line). */
  fallBack?: number;
}

/** How near a comrade has to be for a spot to count as bunched up. */
export const SPREAD = 3;
/** How near a raider wants to be: shotgun range. */
export const RUSH_RANGE = 3;

export const HOUSE_WAYS: Record<string, HouseWay> = {
  // The congregation: they move as a crowd and spill round the sides.
  ashgrove: { care: { people: 0.8 }, flank: 20, spread: 12 },
  // They won't stay down: a vampire pulls back to rise again rather than die.
  huaca: { fallBack: 0.5 },
  // The mind: vampires stay back and bend minds; thralls hold and cover each other.
  carcassonne: {
    care: { people: 1.3 },
    stayBack: { range: 8, per: 4, bendBelow: 50 },
    bound: true,
  },
  // The raiders: thralls run at the nearest operative from several sides.
  sahel: { care: { people: 0.4 }, rush: 6, spread: 15 },
  // The ambush: they wait unseen until the team is close.
  jade: { care: { people: 1.5, vampires: 1.3 }, hold: 8 },
  // The heavy hand: they trust their armour and the daylight, and press on across the open.
  nullarbor: { care: { people: 0.5, vampires: 0.7 }, press: true },
};

export const wayOf = (b: Battle): HouseWay => HOUSE_WAYS[b.bloodline] ?? {};

/** A thrall, as the house ways mean it (not a familiar, an elite guard or a vampire). */
export const isThrall = (e: Unit) =>
  (e.tier ?? (e.kind === "vampire" ? "vampire" : "thrall")) === "thrall";
