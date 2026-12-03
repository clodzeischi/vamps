// Postures: what a team looks like, from the highest profile among them
// (sim/people/equipment.ts postureOf; the secrecy cost is the profile's, sim/missions/dispatch.ts).
// Louder wins fights; quieter opens doors and loses gunfights.
import type { OperatorAptitude } from "./aptitudes";

export type KitId = "civilian" | "plainclothes" | "tactical";

interface KitDef {
  id: KitId;
  name: string;
  description: string;
  /** Damage dealt in a fight (1 = a pistol each). */
  firepower: number;
  /** Share of incoming damage stopped. */
  armour: number;
  /** Added to the team's skill checks. */
  bonus: Partial<Record<OperatorAptitude, number>>;
}

export const KIT: Record<KitId, KitDef> = {
  civilian: {
    id: "civilian",
    name: "Civilian clothes",
    firepower: 0.55,
    armour: 0,
    bonus: { tradecraft: 10, insight: 8 },
    description:
      "Most discreet. Operatives carry no firearms or armour; suited to meetings and surveillance.",
  },
  plainclothes: {
    id: "plainclothes",
    name: "Plainclothes, armed",
    firepower: 0.9,
    armour: 0.15,
    bonus: {},
    description:
      "Concealed sidearms, soft vests and minimal equipment. Low profile, with enough firepower to break contact if compromised.",
  },
  tactical: {
    id: "tactical",
    name: "Tactical",
    firepower: 1.3,
    armour: 0.4,
    bonus: { tradecraft: -20, insight: -10 },
    description:
      "Least discreet. Full tactical equipment and body armour; unmistakably an armed team.",
  },
};

export const KIT_IDS = Object.keys(KIT) as KitId[];
export const isKitId = (k: unknown): k is KitId => typeof k === "string" && k in KIT;
