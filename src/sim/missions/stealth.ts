// The Jade Court hides (tactical/traits.ts hidden): its people can't be made out beyond a few tiles
// until they strike. What tells the player so before a team goes in, and what answers it:
// multispectral goggles (Multispectral imaging) or a Matrice's thermal camera (bought, flown with the
// DJI goggles).
import { HIDDEN_RANGE, OPTICS_SIGHT } from "../../tactical/battle";
import { traitsOf } from "../../tactical/traits";
import { countOf } from "../people/inventory";
import { gearOf } from "../people/equipment";
import { researched } from "../base/research";
import type { Agent, GameState } from "../core/state";

/** Whether this team can see a hidden house coming: multispectral goggles, or a Matrice and goggles to fly it. */
export function seesHidden(team: Agent[]): boolean {
  const has = (id: Parameters<typeof countOf>[1]) => team.some((a) => countOf(gearOf(a), id) > 0);
  return has("night-optics") || (has("recon-drone") && has("uas-goggles"));
}

/** The warning for a house that hides, with what answers it (null for any other house). */
export function stealthWarning(s: GameState, bloodline: string): string | null {
  if (!traitsOf(bloodline).hidden) return null;
  const sight = researched(s, "image-intensification")
    ? "multispectral goggles"
    : "multispectral goggles (research Multispectral imaging, from a Jade Court sample)";
  return `They can't be made out beyond ${HIDDEN_RANGE} tiles until they strike. ${sight[0]!.toUpperCase()}${sight.slice(1)} or a DJI Matrice 4T's thermal camera finds them at ${OPTICS_SIGHT}.`;
}
