// Operatives' ranks (docs/design/geoscape.md, Operatives): recognition, not
// power. A rank is earned by what an operative has learned since enlisting:
// the sum of their four aptitudes' gains over what they joined with. The
// names follow the Templars' Rule (the Retrais), from the squire who serves
// to the seneschal who stands beside the Master; a woman is a dame where a
// man is a knight, as in the Order of Malta.
//
// The steps widen as they climb. Headless campaigns (bots, 30 months) put a
// surviving operative at about +42 after a year (a knight), one in ten at
// +95 (a marshal), the best near +170; the seneschal is meant to be rare.
import type { OperatorAptitude } from "./aptitudes";

export interface Rank {
  /** 0 is the novice. */
  index: number;
  name: string;
  /** For a woman, where it differs. */
  female?: string;
  /** The short form, for tight places (a head bar, a table). */
  short: string;
  /** Aptitude points gained since enlisting to hold it. */
  at: number;
  /** What it was, in a line (the tooltip). */
  about: string;
}

export const RANKS: readonly Rank[] = [
  { index: 0, name: "Novice", short: "Nov", at: 0, about: "Under vows, not yet tried." },
  { index: 1, name: "Squire", short: "Sq", at: 8, about: "Serves and learns beside the knights." },
  {
    index: 2,
    name: "Sergeant",
    short: "Sgt",
    at: 18,
    about: "A serving brother or sister who fights in the line.",
  },
  {
    index: 3,
    name: "Knight",
    female: "Dame",
    short: "Kn",
    at: 30,
    about: "Professed to the Order's full service.",
  },
  {
    index: 4,
    name: "Gonfanonier",
    short: "Gonf",
    at: 44,
    about: "Carries the standard; the team forms on them.",
  },
  {
    index: 5,
    name: "Under-Marshal",
    short: "U-Mar",
    at: 60,
    about: "Keeps the kit and the order of march.",
  },
  {
    index: 6,
    name: "Commander",
    short: "Cmdr",
    at: 80,
    about: "Holds a house of the Order and leads its knights.",
  },
  { index: 7, name: "Marshal", short: "Mar", at: 105, about: "Commands in the field." },
  {
    index: 8,
    name: "Seneschal",
    short: "Sen",
    at: 135,
    about: "Second only to the Master. Few live to it.",
  },
];

/** What an operative has learned since enlisting (never below 0). */
export function gainSince(
  now: Record<OperatorAptitude, number>,
  enlisted: Record<OperatorAptitude, number> | undefined,
): number {
  if (!enlisted) return 0;
  let t = 0;
  for (const k of Object.keys(now) as OperatorAptitude[]) t += now[k] - (enlisted[k] ?? now[k]);
  return Math.max(0, t);
}

/** The rank for that much learned. */
export function rankFor(gain: number): Rank {
  let r = RANKS[0]!;
  for (const x of RANKS) if (gain >= x.at) r = x;
  return r;
}

/** The rank's name for this person. */
export const rankName = (r: Rank, female: boolean) => (female && r.female) || r.name;

/** An operative's rank. */
export const rankOf = (a: {
  aptitudes: Record<OperatorAptitude, number>;
  enlisted?: Record<OperatorAptitude, number>;
}) => rankFor(gainSince(a.aptitudes, a.enlisted));

/** The next rank up and the points it wants, or null at the top. */
export function nextRank(a: {
  aptitudes: Record<OperatorAptitude, number>;
  enlisted?: Record<OperatorAptitude, number>;
}): { rank: Rank; need: number } | null {
  const gain = gainSince(a.aptitudes, a.enlisted);
  const next = RANKS.find((x) => x.at > gain);
  return next ? { rank: next, need: next.at - gain } : null;
}
