// The Archive: what the Order has learned, to read (docs/design/story.md, "Elders and
// chronicles"). Only what's been learned: a house's chronicle as its pages come in, the
// write-ups of the lore topics researched, the cardinal's dispatches as they came.
import { ARCHIVE } from "../../data/archive";
import { AGNES, BLOODLINES } from "../../data/bloodlines";
import { LORE } from "../../data/lore";
import { ELDER_BIO_INTEL, ELDER_NAME_INTEL, ELDERS } from "../../data/people";
import { LINEAGES, projectById } from "../../data/research";
import type { GameState } from "../core/state";
import { knowledgeOf } from "../intel/networks";
import { DISPATCHES } from "./story";

/** Agnes's first two entries are known from the start (her history and her name, then her bio). */
const AGNES_KNOWN = ELDER_BIO_INTEL;

/** A file in the Archive: `house:<id>`, `research:<project>` or `dispatch:<n>`. */
export type ArchiveKey =
  "adversary" | `house:${string}` | `research:${string}` | `dispatch:${number}`;

export interface HouseFile {
  id: string;
  /** Its eldest's name is known; their portrait and bio are known. */
  named: boolean;
  told: boolean;
  entries: { title: string; text: string }[];
  /** Where and when it split from the root, once the Provirus (every elder's copy) is read. */
  lineage?: string;
  /** What the elder said when we found the lair. */
  words?: string;
}

/** What we know of a house: its chronicle so far, its Lineage, the elder's words. */
export function houseFile(g: GameState, id: string): HouseFile {
  const level = knowledgeOf(g, id);
  const agnes = id === AGNES;
  const st = g.bloodlines[id];
  return {
    id,
    named: agnes || level >= ELDER_NAME_INTEL,
    told: agnes || level >= ELDER_BIO_INTEL,
    entries: (LORE[id] ?? [])
      .filter((e) => level >= e.at || (agnes && e.at <= AGNES_KNOWN))
      .map(({ title, text }) => ({ title, text })),
    // Each elder's copy is read with the Provirus (data/research.ts), and places its house on the tree.
    lineage: g.research.done.includes("provirus") ? LINEAGES[id] : undefined,
    words: st?.lairId || st?.destroyedAt ? ELDERS[id]?.reveal : undefined,
  };
}

/** The houses with anything on file, in the usual order. */
export const archiveHouses = (g: GameState): HouseFile[] =>
  BLOODLINES.map((b) => houseFile(g, b.id)).filter((f) => f.entries.length > 0);

/** The lore topics researched, in the order they were done. */
export const archiveResearch = (g: GameState): string[] =>
  g.research.done.filter((id) => ARCHIVE[id] && projectById(id));

/** The cardinal's dispatches received so far. */
export const archiveDispatches = (g: GameState) => DISPATCHES.slice(0, g.story.dispatches);

/** Where a research report's "In the Archive" goes, if anywhere: its write-up. */
export function archiveKeyOf(projectId: string): ArchiveKey | null {
  return ARCHIVE[projectId] ? `research:${projectId}` : null;
}

/** The Adversary is on file once the team has met any of them. */
export const hasAdversary = (g: GameState) => Object.keys(g.adversary).length > 0;

/** Every file in the Archive now, first to last as the screen lists them. */
export const archiveKeys = (g: GameState): ArchiveKey[] => [
  ...(hasAdversary(g) ? (["adversary"] as const) : []),
  ...archiveHouses(g).map((f): ArchiveKey => `house:${f.id}`),
  ...archiveResearch(g).map((id): ArchiveKey => `research:${id}`),
  ...archiveDispatches(g).map((_, i): ArchiveKey => `dispatch:${i}`),
];
