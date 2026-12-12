// The fast auto-combat used until the tactical layer exists (team skill: sim/people/skill.ts).
//
// A fight is a few rounds of fire. Agents shoot first (with any advantage the
// approach bought them), then thralls and vampires strike back. Faith blunts
// a vampire's attacks; each agent's weapon and armour (sim/people/equipment.ts, as
// the kit lets them carry it) decide firepower and protection; incendiaries
// are thrown first, at vampires if there are any. An agent who goes
// down may die. Bullets only put a vampire into torpor, but a team that wins
// the field finishes the job with fire.
import { AMMO, isAmmo } from "../../data/ammo";
import { calibreOf } from "../people/inventory";
import type { ItemId } from "../../data/equipment";
import { SILVER } from "../../data/strains";
import { agentArmour, agentFirepower, carried, useUp } from "../people/equipment";
import { cloneGear } from "../people/inventory";
import { rng, type Rng } from "../core/rng";
import type { Agent } from "../core/state";

export { teamSkill } from "../people/skill";

export interface Threat {
  thralls: number;
  vampires: number;
  /** The threat level (tactical/threat.ts), I if left out: each level above I makes foes tougher and hit harder. */
  level?: number;
}

/** What each threat level above I adds to a foe's health and harm in the auto-combat. Tune. */
export const LEVEL_STRENGTH = 0.1;

/** What research adds to a fight (sim/base/research.ts). */
export interface CombatMods {
  /** Multiplies damage dealt to vampires. */
  vampireDamage?: number;
  /** Taken off a vampire's chance to hit. */
  vampireHit?: number;
  /** The house's silver multiplier (its strain). */
  silver?: number;
  /** The house burns like straw: fire does half as much again. */
  thinSkin?: boolean;
}

/** An agent carrying silver rounds for their gun loads them against vampires. */
const firesSilver = (a: Agent) => {
  const c = carried(a);
  const cal = calibreOf(c.weapon);
  const silver = (x: ItemId) => isAmmo(x) && AMMO[x].calibre === cal && AMMO[x].class === "silver";
  return (
    !!cal && ((!!c.gear.loaded && silver(c.gear.loaded)) || c.stowed.some((x) => silver(x.item)))
  );
};

export interface FightResult {
  won: boolean;
  rounds: number;
  /** Agent ids. */
  dead: string[];
  wounded: string[];
  thrallsKilled: number;
  vampiresKilled: number;
}

const THRALL = { hp: 22, hit: 0.4, dmg: [6, 13] as const };
const VAMPIRE = { hp: 80, hit: 0.62, dmg: [14, 26] as const };
/** An incendiary's burn in the auto-combat (twice that to a vampire). */
const INCENDIARY_DAMAGE = 18;
/** An M67's harm to each of the two it catches (a vampire shrugs off a quarter). */
const FRAG_DAMAGE = 22;

/**
 * Resolves a fight. Mutates the agents' hp. `advantage` (−0.3..0.3) is added
 * to the team's hit chance and taken off the enemy's for the first two rounds:
 * surprise, daylight, a good plan.
 */
export function fight(
  r: Rng,
  agents: readonly Agent[],
  threat: Threat,
  advantage: number,
  mods: CombatMods = {},
): FightResult {
  // Each agent's own weapon and armour.
  const firepower = new Map(agents.map((a) => [a.id, agentFirepower(a)]));
  const silver = new Map(
    agents.map((a) => [a.id, firesSilver(a) ? SILVER.vampire * (mods.silver ?? 1) : 1]),
  );
  const armourOf = new Map(agents.map((a) => [a.id, Math.min(0.8, agentArmour(a))]));
  const strength = 1 + LEVEL_STRENGTH * ((threat.level ?? 1) - 1);
  const foes = [
    ...Array.from({ length: threat.thralls }, () => ({ hp: THRALL.hp * strength, vampire: false })),
    ...Array.from({ length: threat.vampires }, () => ({
      hp: VAMPIRE.hp * strength,
      vampire: true,
    })),
  ];
  // Incendiaries go first: at the vampires (fire burns them twice as hard), or at whoever is there.
  for (const a of agents) {
    for (const x of carried(a)
      .stowed.filter((y) => y.item === "incendiary")
      .map((y) => y.item)) {
      const live = foes.filter((f) => f.hp > 0);
      if (!live.length) break;
      const target = live.find((f) => f.vampire) ?? r.pick(live);
      target.hp -= INCENDIARY_DAMAGE * (target.vampire ? (mods.thinSkin ? 3 : 2) : 1);
      useUp(a as Agent, x);
    }
  }
  // Grenades next: at the thralls bunched together (two caught by each), then whoever is left.
  for (const a of agents) {
    for (const x of carried(a)
      .stowed.filter((y) => y.item === "frag")
      .map((y) => y.item)) {
      const live = foes.filter((f) => f.hp > 0).sort((p, q) => +p.vampire - +q.vampire);
      if (!live.length) break;
      for (const target of live.slice(0, 2)) target.hp -= FRAG_DAMAGE * (target.vampire ? 0.75 : 1);
      useUp(a as Agent, x);
    }
  }
  let thrallsKilled = foes.filter((f) => !f.vampire && f.hp <= 0).length;
  let vampiresKilled = foes.filter((f) => f.vampire && f.hp <= 0).length;
  const down = new Set<string>();
  const standing = () => agents.filter((a) => !down.has(a.id));
  let rounds = 0;
  let won = false;

  while (rounds < 10) {
    rounds++;
    const adv = rounds <= 2 ? advantage : 0;
    for (const a of standing()) {
      const live = foes.filter((f) => f.hp > 0);
      if (!live.length) break;
      // Thralls stand in front; the team shoots what is closest.
      const target = live.find((f) => !f.vampire && r.chance(0.7)) ?? r.pick(live);
      const hit = Math.min(0.95, Math.max(0.1, 0.3 + a.aptitudes.combat / 180 + adv));
      if (r.chance(hit)) {
        target.hp -=
          r.int(10, 20) *
          firepower.get(a.id)! *
          (target.vampire ? (mods.vampireDamage ?? 1) * silver.get(a.id)! : 1);
        if (target.hp <= 0) target.vampire ? vampiresKilled++ : thrallsKilled++;
      }
    }
    if (foes.every((f) => f.hp <= 0)) {
      won = true;
      break;
    }
    for (const f of foes) {
      if (f.hp <= 0) continue;
      const targets = standing();
      if (!targets.length) break;
      const t = r.pick(targets);
      const def = f.vampire ? VAMPIRE : THRALL;
      const hit = Math.max(
        0.1,
        def.hit - adv - (f.vampire ? t.aptitudes.faith / 300 + (mods.vampireHit ?? 0) : 0),
      );
      if (r.chance(hit)) {
        t.hp -= r.int(def.dmg[0], def.dmg[1]) * strength * (1 - armourOf.get(t.id)!);
        if (t.hp <= 0) down.add(t.id);
      }
    }
    // Break off when half the team is down, or everyone is.
    if (
      down.size === agents.length ||
      (rounds >= 2 && down.size * 2 >= agents.length && down.size > 0)
    )
      break;
  }

  const dead: string[] = [];
  const wounded: string[] = [];
  for (const a of agents) {
    if (down.has(a.id)) {
      // Left behind if the team lost the field; otherwise carried out, maybe in time.
      const dies = !won ? r.chance(0.6) : a.hp <= -12 || r.chance(0.3);
      if (dies) {
        dead.push(a.id);
        continue;
      }
      a.hp = 1;
    }
    a.hp = Math.max(1, a.hp); // standing, if only just
    if (a.hp < a.vitality * 0.75) wounded.push(a.id);
  }
  return { won, rounds, dead, wounded, thrallsKilled, vampiresKilled };
}

/** Share of fights like this the team wins, by simulation on copies (doesn't touch the game's RNG). */
export function winChance(
  agents: readonly Agent[],
  threat: Threat,
  advantage: number,
  seed = 1,
  mods: CombatMods = {},
): number {
  const r = rng({ rng: seed });
  const trials = 60;
  let wins = 0;
  for (let i = 0; i < trials; i++) {
    const copies = agents.map((a) => ({
      ...a,
      ...(a.gear ? { gear: cloneGear(a.gear) } : {}),
    }));
    if (fight(r, copies, threat, advantage, mods).won) wins++;
  }
  return wins / trials;
}
