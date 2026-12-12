// The tactical layer's switch (docs/design/tactical.md), on its own so that
// anything may read it without importing the plays (and what they import).
//
// When it's on, a play that comes to a fight stops there: the mission holds a
// PendingBattle and posts a "battle" event (an attack on a base, a "defence"
// event: sim/campaign/defence.ts). The player commands the fight, or
// auto-resolves it; then the play is run again from the same random state,
// with the fight's result in place of the auto-combat, so the rest (debrief,
// intel, captives) follows as before. Off in tests and the batch simulator.
//
// `leave` and `odds`: the battle left to the team, settled as the battle itself
// (tactical/autocombat.ts), and its odds. The game sets them (ui/store.ts); the
// sim doesn't import the battlescape (its maps need the browser's bundler), so
// without them a battle left to the team falls back to the abstract fight
// (combat.ts).
import type { GameState, Mission } from "../core/state";
import type { TacticalOutcome } from "./plays";

export interface LeftToTeam {
  leave: (s: GameState, m: Mission) => TacticalOutcome;
  odds: (s: GameState, m: Mission) => { won: number; withdrew: number; lost: number };
}

export const tactical: { on: boolean; team?: LeftToTeam } = { on: false };
