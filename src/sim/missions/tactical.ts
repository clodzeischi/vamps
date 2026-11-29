// The tactical layer's switch (docs/design/tactical.md), on its own so that
// anything may read it without importing the plays (and what they import).
//
// When it's on, a play that comes to a fight stops there: the mission holds a
// PendingBattle and posts a "battle" event (an attack on a base, a "defence"
// event: sim/campaign/defence.ts). The player commands the fight, or
// auto-resolves it; then the play is run again from the same random state,
// with the fight's result in place of the auto-combat, so the rest (debrief,
// intel, captives) follows as before. Off in tests and the batch simulator.
export const tactical = { on: false };
