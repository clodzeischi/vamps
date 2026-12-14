// Our bases attacked (docs/design/levels.md, Defence): a house with a found
// lair striking a base (sim/intel/networks.ts assaultBase), or the fall of
// Padova (story.ts theFall). With the tactical layer on and someone at home to
// defend it, the attack waits for the player: command it on the battlescape,
// or leave it to the defenders (the auto-combat, as before). Either way the
// same code settles it, from the same random state; a fought battle hands it
// who died, how hurt the rest are, how many waves were held and which staff
// got out by the roof.
import { merge, type Adversary } from "../../tactical/adversary";
import { issueBest } from "../people/equipment";
import {
  addLog,
  post,
  type GameState,
  type Installation,
  type PendingDefence,
} from "../core/state";
import { isDeployed, remember } from "../core/state";
import type { FightResult } from "../missions/combat";
import { tactical } from "../missions/tactical";

/** What a defence fought on the battlescape hands back. */
export interface DefenceOutcome {
  /** Held (the last wave beaten). */
  won: boolean;
  turns: number;
  /** Agents killed (left behind, if the base is given up). */
  dead: string[];
  /** Health left, as a share of full, of each agent who lived. */
  health: Record<string, number>;
  /** Waves beaten. */
  waves: number;
  /** Staff who got out by the roof; staff killed. */
  staffOut: string[];
  staffDead: string[];
  /** The fall: the Perfecti Sample carried onto the helipad by an operator who got out. */
  sampleOut?: boolean;
  thrallsKilled: number;
  vampiresKilled: number;
  /** What the team learned of the enemy's ranks (tactical/adversary.ts). */
  adversary?: Adversary;
}

/** Everyone at the base fit to fight (not out in the field). */
export const defendersOf = (s: GameState, base: Installation) =>
  s.agents.filter((a) => a.baseId === base.id && !isDeployed(s, a) && a.hp > 0);

/** The enemy at the gate: everyone at home takes the best the armoury has before they fight. */
export function armDefenders(s: GameState, base: Installation) {
  for (const a of defendersOf(s, base)) issueBest(s, a.id, "tactical");
}

/**
 * Holds an attack on a base for the player, if the battlescape is on, there's
 * someone to defend it, and no other is waiting. True: it's held (the caller
 * stops; it is settled later, from this random state).
 */
export function holdDefence(
  s: GameState,
  kind: PendingDefence["kind"],
  bloodline: string,
  base: Installation,
  text: { title: string; body: string },
): boolean {
  if (!tactical.on || s.defence || !defendersOf(s, base).length) return false;
  armDefenders(s, base);
  s.defence = { kind, baseId: base.id, bloodline, rng: s.rng };
  post(s, {
    kind: "defence",
    title: text.title,
    body: text.body,
    regionId: base.regionId,
    pos: base.pos,
    refId: base.id,
  });
  addLog(s, text.title, "bad");
  return true;
}

/** The fought battle as the auto-combat's result; the survivors' wounds as they were left. */
export function foughtResult(s: GameState, o: DefenceOutcome): FightResult {
  for (const a of s.agents) {
    if (o.dead.includes(a.id) || o.health[a.id] === undefined) continue;
    a.hp = Math.max(1, Math.round(a.vitality * o.health[a.id]!));
  }
  return {
    won: o.won,
    rounds: o.turns,
    dead: [...o.dead],
    wounded: Object.entries(o.health)
      .filter(([, h]) => h < 0.75)
      .map(([id]) => id),
    thrallsKilled: o.thrallsKilled,
    vampiresKilled: o.vampiresKilled,
  };
}

/**
 * The staff after a fought defence: the dead are gone; if the base is lost,
 * those who got out go to the refuge and the rest burned with it. Returns how
 * many got out (of those there).
 */
export function settleStaff(
  s: GameState,
  base: Installation,
  o: DefenceOutcome,
  lost: boolean,
  refuge: Installation | null,
): { out: number; of: number } {
  const there = s.staff.filter((p) => p.baseId === base.id && !p.arriveAt);
  const gone = new Set(o.staffDead);
  if (lost)
    for (const p of there)
      if (o.staffOut.includes(p.id) && refuge) {
        p.baseId = refuge.id;
        delete p.lostWith;
      } else gone.add(p.id);
  for (const p of s.staff)
    if (gone.has(p.id)) remember(s, p, base.name, o.staffDead.includes(p.id) ? "killed" : "lost");
  s.staff = s.staff.filter((p) => !gone.has(p.id));
  return { out: there.filter((p) => o.staffOut.includes(p.id)).length, of: there.length };
}

/** The attack waiting for the player, settled without them. */
export function autoResolveDefence(s: GameState): string | null {
  return settle(s, null);
}

/** The attack the player fought: settled with what happened. */
export function finishDefence(s: GameState, o: DefenceOutcome): string | null {
  return settle(s, o);
}

function settle(s: GameState, o: DefenceOutcome | null): string | null {
  const d = s.defence;
  if (!d) return "No attack waiting.";
  const base = s.installations.find((i) => i.id === d.baseId);
  if (o?.adversary) merge(s.adversary, o.adversary);
  s.rng = d.rng;
  delete s.defence;
  s.events = s.events.filter((e) => e.kind !== "defence");
  if (!base) return null;
  // The settling code lives with what starts it (networks.ts, story.ts), which register it here.
  settlers[d.kind](s, d.bloodline, base, o);
  return null;
}

/** Filled in by networks.ts and story.ts (they import this file; this can't import them). */
export const settlers: Record<
  PendingDefence["kind"],
  (s: GameState, bloodline: string, base: Installation, o: DefenceOutcome | null) => void
> = {
  assault: () => {},
  raid: () => {},
  fall: () => {},
};
