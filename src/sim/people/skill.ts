// Skill checks: one curve for every roll of our agents against a difficulty
// (a mission's plays, cover-ups and asset jobs, turning a thrall). The margin
// is the team's skill less the difficulty, plus any edge (intel, for a play);
// each point of margin is SKILL_SLOPE-th of the chance, and nothing is ever
// certain either way.
import type { OperatorAptitude } from "../../data/aptitudes";
import { KIT, type KitId } from "../../data/kit";
import type { Agent } from "../core/state";

/** Points of margin per +100% chance. */
const SKILL_SLOPE = 50;

/** The chance a check passes at this margin: an even chance at 0, between 5% and 95%. */
export const skillChance = (margin: number) =>
  Math.min(0.95, Math.max(0.05, 0.5 + margin / SKILL_SLOPE));

/** A team's skill on one aptitude, in parts: the people, the kit's bonus, the crowd's. */
export interface TeamSkillParts {
  /** The people alone: the best member counts 60%, the average 40%. */
  people: number;
  best: number;
  average: number;
  /** The kit's bonus or penalty (0 off-screen). */
  kit: number;
  /** A crowd: hard to hide (tradecraft, past two), easy to fight with (combat). */
  crowd: number;
  total: number;
}

/**
 * How good a team is at something: its best member counts most, the rest
 * help, so adding someone better than the team never lowers the people's
 * part. In the field (with a kit) the kit adds its bonus, a crowd is hard to
 * hide and easy to fight with; off-screen work (no kit) is the people alone.
 */
export function teamSkillParts(
  agents: readonly Agent[],
  stat: OperatorAptitude,
  kit?: KitId,
): TeamSkillParts {
  const n = agents.length;
  if (!n) return { people: 0, best: 0, average: 0, kit: 0, crowd: 0, total: 0 };
  const vals = agents.map((a) => a.aptitudes[stat]);
  const best = Math.max(...vals);
  const average = vals.reduce((a, b) => a + b, 0) / n;
  const people = best * 0.6 + average * 0.4;
  let kitPart = 0,
    crowd = 0;
  if (kit) {
    kitPart = KIT[kit].bonus[stat] ?? 0;
    if (stat === "tradecraft") crowd = -4 * Math.max(0, n - 2);
    if (stat === "combat") crowd = 4 * Math.min(4, n - 1);
  }
  return { people, best, average, kit: kitPart, crowd, total: people + kitPart + crowd };
}

/** A team's skill on one aptitude (teamSkillParts' total). */
export const teamSkill = (agents: readonly Agent[], stat: OperatorAptitude, kit?: KitId): number =>
  teamSkillParts(agents, stat, kit).total;
