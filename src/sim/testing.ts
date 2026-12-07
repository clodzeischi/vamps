// Test helpers: dressing a team for a posture without going through the armoury.
import type { KitId } from "../data/kit";
import type { Aircraft, GameState } from "./core/state";
import { send, sendBlocker } from "./missions/flight";
import { acquireAircraft } from "./people/personnel";
import { standardIssue } from "./people/equipment";
import { emptyGear, loadFrom, stowAnywhere, stowRounds, type Gear } from "./people/inventory";

/** A rifle, a tactical vest and a helmet, rounds, an incendiary and a trauma kit. */
export function tacticalIssue(): Gear {
  const g: Gear = { weapon: "rifle", armour: "tactical-vest", helmet: "helmet", stowed: [] };
  stowRounds(g, "556-ball", 90);
  const s = g.stowed.find((x) => x.item === "556-ball");
  if (s) loadFrom(g, s);
  stowAnywhere(g, "incendiary");
  stowAnywhere(g, "medkit");
  return g;
}

/** Dresses these operatives for a posture: nothing (civilian), standard issue (plainclothes), or tactical. */
export function dressFor(s: GameState, ids: readonly string[], kit: KitId) {
  for (const a of s.agents)
    if (ids.includes(a.id))
      a.gear =
        kit === "civilian"
          ? emptyGear()
          : kit === "plainclothes"
            ? standardIssue()
            : tacticalIssue();
}

/** A team for a test: who boards which aircraft, for which target (at the aircraft's base). */
export interface TeamPlan {
  target: { kind: "lead" | "site"; id: string };
  baseId?: string;
  aircraftId: string;
  agentIds: string[];
}
/** Boards the team at the aircraft's base and flies it to the target (as the flight screen does). */
export const sendTeam = (s: GameState, p: TeamPlan) => send(s, p.aircraftId, p.target, p.agentIds);
export const teamBlocker = (s: GameState, p: TeamPlan) =>
  sendBlocker(s, p.aircraftId, p.target, p.agentIds);

/** A new aircraft of ours at a base, on the ground there. */
export function addAircraft(s: GameState, baseId: string): Aircraft {
  acquireAircraft(s, baseId, "jet", true);
  return s.aircraft.at(-1)!;
}
