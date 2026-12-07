// Battles: a mission's fight played on the battlescape (tactical layer) or auto-resolved.
import { bringHome } from "../people/equipment";
import { PERFECTI_SAMPLE, sampleOf, type ItemId } from "../../data/equipment";
import { stowHaul } from "./haul";
import { winChance } from "./combat";
import { combatMods } from "../base/research";
import { type GameState, type Mission, missionById } from "../core/state";
import { HOUR } from "../core/time";
import { SITE_KINDS, missionAgents } from "./common";
import { type Play, playsFor, type TacticalOutcome } from "./plays";
import { resolve } from "./resolution";
import { suspect } from "../campaign/strains";
import { genealogyLead } from "../intel/intel";

/** What the team is walking into, for the battle event. */
export function battleBrief(s: GameState, m: Mission): string {
  const b = m.battle!;
  if (b.horde)
    return `Night in ${m.city}, and the feeding party is coming in from every side. ${missionAgents(s, m).length} of ours to hold the streets and keep the people alive. Take command, or leave it to the team.`;
  if (b.escape)
    return `It was a setup. The team got out the back of the meeting in ${m.city} into an alley, unseen for now, and the streets are filling with them. ${missionAgents(s, m).length} of ours must get across the town to the car. Take command, or leave it to the team.`;
  if (b.dud)
    return `The ${b.site ? SITE_KINDS[b.site].name.toLowerCase() : "place"} in ${m.city} stands empty. ${missionAgents(s, m).length} of ours go through it. Take command, or leave it to the team.`;
  const foes = `${b.thralls} thrall${b.thralls === 1 ? "" : "s"}${b.vampires ? ` and ${b.vampires === 1 ? "one of them" : `${b.vampires} of them`}` : ""}`;
  const where = b.site
    ? `The ${SITE_KINDS[b.site].name.toLowerCase()} in ${m.city}`
    : `In ${m.city}, it has come to a fight`;
  return `${where}: ${foes}. ${missionAgents(s, m).length} of ours on the ground. Take command, or leave it to the team.`;
}

/** The pending battle's play, for replay. */
function battlePlay(m: Mission): Play | undefined {
  return m.battle ? playsFor(m).find((p) => p.id === m.battle!.optionId) : undefined;
}

/** Let the team fight it out (the auto-combat), and carry on. */
export function autoResolveBattle(s: GameState, missionId: string): string | null {
  const m = missionById(s, missionId);
  const play = m && battlePlay(m);
  if (!m || !play) return "No battle waiting there.";
  s.rng = m.battle!.rng;
  m.battle = undefined;
  s.events = s.events.filter((e) => !(e.kind === "battle" && e.refId === m.id));
  resolve(s, m, play, "auto");
  return null;
}

/** The player fought it: wounds and deaths as they fell, then the mission carries on with that result. */
export function finishBattle(
  s: GameState,
  missionId: string,
  outcome: TacticalOutcome,
): string | null {
  const m = missionById(s, missionId);
  const play = m && battlePlay(m);
  if (!m || !play) return "No battle waiting there.";
  const taken: ItemId[] = [];
  for (const a of missionAgents(s, m)) {
    if (outcome.dead.includes(a.id)) a.hp = 0;
    else a.hp = Math.max(1, Math.round(a.vitality * (outcome.health[a.id] ?? 1)));
    // What they carried out comes home with them; what the kit left behind is still there.
    const fought = outcome.gear?.[a.id];
    if (fought && !outcome.dead.includes(a.id)) {
      // Tissue samples go into the hold, for the laboratories; the rest stays in their kit.
      const samples = fought.stowed.filter((x) => sampleOf(x.item));
      for (const x of samples) {
        taken.push(x.item);
        if (x.item !== PERFECTI_SAMPLE) genealogyLead(s, sampleOf(x.item)!.house);
      }
      bringHome(a, {
        ...fought,
        stowed: fought.stowed.filter((x) => !samples.includes(x)),
      });
    }
  }
  // What was left on the map goes aboard, as room allows.
  const left = stowHaul(s, m, [...taken, ...(outcome.recovered ?? [])]);
  if (left.length) {
    // The debrief lists what went aboard: not what there was no room for.
    const recovered = [...(outcome.recovered ?? [])];
    for (const x of left) {
      const i = recovered.lastIndexOf(x);
      if (i >= 0) recovered.splice(i, 1);
    }
    outcome = { ...outcome, recovered };
  }
  for (const w of outcome.noticed ?? []) suspect(s, m.bloodline, w);
  s.rng = m.battle!.rng;
  m.battle = undefined;
  s.events = s.events.filter((e) => !(e.kind === "battle" && e.refId === m.id));
  resolve(s, m, play, outcome);
  return null;
}

/** The auto-combat's odds for a waiting battle (for the event's buttons). */
export function battleOdds(s: GameState, m: Mission): number {
  const b = m.battle;
  if (!b) return 0;
  // A dud: nothing to fight; the odds are the search's.
  if (b.dud) return battlePlay(m)?.odds?.(s, m, missionAgents(s, m)) ?? 0;
  return winChance(
    missionAgents(s, m),
    { thralls: b.thralls, vampires: b.vampires },
    b.advantage,
    m.agentIds.length + Math.round(m.arrivedAt / HOUR),
    combatMods(s, m.kit, m.bloodline),
  );
}
