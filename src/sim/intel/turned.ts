// What PR assets do to a house's media pressure. (Turning a thrall is an interrogation now:
// sim/intel/interrogation.ts.)
import { type GameState } from "../core/state";
import { hasAsset, PR_MEDIA_DAMPING } from "./humint";

/** How much of a bloodline media hit lands in a region (PR assets blunt it). */
export const mediaDamping = (s: GameState, regionId: string) =>
  hasAsset(s, regionId, "pr") ? PR_MEDIA_DAMPING : 1;
