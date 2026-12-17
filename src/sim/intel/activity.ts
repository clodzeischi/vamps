// Vampire activity as the Order assesses it: a per-region tally of what we
// have seen (leads, true or false; network sites found; operations we missed,
// known afterwards by the support they cost; the houses' media campaigns),
// fading with a half-life of a month. What we can put to a house (a site, a
// missed operation, a campaign: never a lead, which doesn't say whose it is)
// is kept by house too. Never what the houses really do: the globe's
// activity overlay shows our picture, errors and all.
import type { GameState } from "../core/state";

export const ACTIVITY_HALF_LIFE_DAYS = 30;
const DAILY_FADE = Math.pow(0.5, 1 / ACTIVITY_HALF_LIFE_DAYS);
/** Where the overlay is at its deepest. */
export const ACTIVITY_FULL = 4;

/** Something seen in a region: a lead 1, a site found 1, a lair 2, a missed operation 1, a media
 *  campaign 1; `house`: whose it is, when we know. */
export function noteActivity(s: GameState, regionId: string, weight = 1, house?: string) {
  const r = s.regions[regionId];
  if (!r) return;
  r.activity = (r.activity ?? 0) + weight;
  if (house) (r.activityBy ??= {})[house] = (r.activityBy[house] ?? 0) + weight;
}

export function dailyActivity(s: GameState) {
  for (const r of Object.values(s.regions)) {
    if (!r.activity) continue;
    r.activity *= DAILY_FADE;
    if (r.activity < 0.02) delete r.activity;
    for (const [h, w] of Object.entries(r.activityBy ?? {}))
      if (w * DAILY_FADE < 0.02) delete r.activityBy![h];
      else r.activityBy![h] = w * DAILY_FADE;
    if (r.activityBy && !Object.keys(r.activityBy).length) delete r.activityBy;
  }
}

/** The houses we can put a region's activity to, most first, with their share of it (0..1). */
export const activityHouses = (
  s: GameState,
  regionId: string,
): { house: string; share: number }[] => {
  const r = s.regions[regionId];
  if (!r?.activity || !r.activityBy) return [];
  return Object.entries(r.activityBy)
    .map(([house, w]) => ({ house, share: Math.min(1, w / r.activity!) }))
    .sort((a, b) => b.share - a.share);
};

/** 0..1 for the overlay. */
export const activityShade = (s: GameState, regionId: string) =>
  Math.min(1, (s.regions[regionId]?.activity ?? 0) / ACTIVITY_FULL);
