// Arrival: our aircraft on the ground at a target, the orders put to the player (who goes in, and how),
// and carrying out the choice.
import { rng } from "../core/rng";
import {
  addLog,
  post,
  type Agent,
  type Aircraft,
  type Decision,
  type DecisionOption,
  type GameState,
  type LeadKind,
  type Mission,
  type SceneId,
  leadById,
  missionById,
  siteById,
} from "../core/state";
import { DUSK, HOUR, isNight } from "../core/time";
import { SITE_KINDS } from "./common";
import { playsFor } from "./plays";
import { aboardAt, targetInfo, teamPosture } from "./dispatch";
import { resolve } from "./resolution";

const SITUATIONS: Record<Exclude<LeadKind, "double">, string> = {
  capture: "The target is where we were told he would be. He finishes at two and walks home alone.",
  source: "The source has agreed to meet at a café near the cathedral at nine.",
  surveillance:
    "The building is quiet. Lights on the top floor, blinds down, and a man smoking by the side door who never seems to leave.",
  recovery: "The material is still where it was. For now.",
  feeding:
    "The streets are quiet for now. Too quiet: no one walking a dog, every curtain drawn. Whatever is coming, it comes after dark.",
  rescue:
    "Nothing on the block has changed since the report. If anyone taken is still alive, they are in there.",
};

/** Tells that a meeting is a trap, or look like one. */
const TELLS = [
  "A van has been parked across from the café for two hours. Nobody has got out.",
  "The source chose the table furthest from the windows, and keeps glancing at the kitchen door.",
  "Two men at the bar have nursed the same drinks since we arrived. Neither has touched his phone.",
  "The source's phone has been off since this morning. They say they lost the charger.",
  "The source asked, twice, how many of us would come.",
];

function oddsWord(p: number): DecisionOption["odds"] {
  return p >= 0.7 ? "good" : p >= 0.45 ? "fair" : "poor";
}

function makeDecision(s: GameState, m: Mission): Decision {
  const r = rng(s);
  const agents = aboardAt(s, m);
  let situation: string;
  let warning: string | null = null;
  if (m.dud) {
    const site = siteById(s, m.target.id)!;
    situation = `The ${SITE_KINDS[site.kind].name.toLowerCase()} is dark. No guard at the door, no cars, curtains open on empty rooms: they have moved on, and not long ago. Whatever they left behind may say where.`;
  } else if (m.target.kind === "site") {
    const site = siteById(s, m.target.id)!;
    situation = `${SITE_KINDS[site.kind].description} SIGINT counts about ${site.thralls} thralls and ${site.vampires === 1 ? "one of them" : `${site.vampires} of them`}.`;
  } else {
    const shown = m.leadKind === "double" ? "source" : (m.leadKind ?? "source");
    situation = SITUATIONS[shown];
    if (shown === "source") {
      // A double agent may give itself away to a sharp team; an honest source is sometimes just nervous.
      const insight = Math.max(0, ...agents.map((a) => a.aptitudes.insight));
      const p = m.leadKind === "double" ? 0.25 + m.intel * 0.35 + insight / 300 : 0.15;
      if (r.chance(p)) warning = r.pick(TELLS);
    }
  }
  return { situation, warning, options: decisionOptions(s, m, warning, agents) };
}

/** The plays open to a team on the ground, with their odds for `agents` (everyone aboard, by default). */
export function decisionOptions(
  s: GameState,
  m: Mission,
  warning: string | null,
  agents: Agent[] = aboardAt(s, m),
): DecisionOption[] {
  return playsFor(m)
    .filter((p) => !p.whenWarned || warning)
    .map((p) => ({
      id: p.id,
      label: p.label,
      detail: p.detail,
      odds: p.odds ? oddsWord(p.odds(s, m, agents)) : null,
      ...(p.dark && !isNight(s.time, m.pos.lon)
        ? { closed: `After dark (from ${String(DUSK).padStart(2, "0")}:00 local)` }
        : {}),
    }));
}

/** How a team got in, for the arrival picture: a tactical team jumps from our jet,
 *  anyone else comes through passport control at a quiet airfield. */
function arrivalScene(s: GameState, m: Mission): SceneId {
  return teamPosture(
    s,
    aboardAt(s, m).map((a) => a.id),
  ) === "tactical"
    ? "freefall"
    : "passport";
}

/** "Brother Anselm, Sister Clare and 3 others" */
function teamNames(agents: Agent[]): string {
  const names = agents.map((a) => a.name);
  if (names.length > 3) return `${names.slice(0, 2).join(", ")} and ${names.length - 2} others`;
  return names.length > 1
    ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
    : (names[0] ?? "The team");
}

/** The team is on the ground and waits for orders: who, where, how they got in. */
function postArrival(s: GameState, m: Mission) {
  s.events = s.events.filter((e) => !(e.kind === "arrival" && e.refId === m.id));
  post(s, {
    kind: "arrival",
    scene: arrivalScene(s, m),
    heading: "Begin mission?",
    title: `${teamNames(aboardAt(s, m))} arrived in ${m.city}`,
    body: m.decision!.situation,
    regionId: m.regionId,
    pos: m.pos,
    refId: m.id,
  });
}

/** "Begin mission" for a team holding on the ground: the orders again. */
export function startMission(s: GameState, missionId: string): string | null {
  const m = missionById(s, missionId);
  if (!m?.waiting) return "That team is not waiting.";
  m.waiting = false;
  m.decision = {
    ...m.decision!,
    options: decisionOptions(s, m, m.decision?.warning ?? null),
  };
  postArrival(s, m);
  return null;
}

/** "Not yet": the team holds on the ground, and the clock runs. */
export function holdMission(s: GameState, missionId: string): string | null {
  const m = missionById(s, missionId);
  if (!m?.decision) return "That team is not waiting for orders.";
  s.events = s.events.filter((e) => !(e.kind === "arrival" && e.refId === m.id));
  m.waiting = true;
  return null;
}

/** An aircraft lands at a lead or a site: the team aboard is on the ground there. */
export function arrive(s: GameState, a: Aircraft, to: { kind: "lead" | "site"; id: string }) {
  const t = targetInfo(s, to);
  if (!t) return;
  const joining = t.missionId ? missionById(s, t.missionId) : undefined;
  if (joining) {
    joining.craftIds.push(a.id);
    addLog(
      s,
      `${a.name} on the ground in ${joining.city}: ${aboardAt(s, joining).length} of ours there now.`,
    );
    // Not begun yet: the orders again, with everyone now there.
    if (joining.decision && !joining.option && !joining.battle && !joining.haul) {
      joining.decision = {
        ...joining.decision,
        options: decisionOptions(s, joining, joining.decision.warning),
      };
      if (!joining.waiting) postArrival(s, joining);
    }
    return;
  }
  const m: Mission = {
    id: `mission-${s.nextId++}`,
    target: { ...to },
    craftIds: [a.id],
    agentIds: [],
    kit: "civilian",
    title: t.title,
    city: t.city,
    regionId: t.regionId,
    pos: { ...t.pos },
    bloodline: t.bloodline,
    leadKind: t.leadKind,
    ...(t.trap ? { trap: true as const } : {}),
    ...(t.asset
      ? {
          who: t.who,
          asset: t.asset,
          ...(t.whoFemale !== undefined ? { whoFemale: t.whoFemale } : {}),
        }
      : {}),
    intel: t.intel,
    arrivedAt: s.time,
    decision: null,
    option: null,
    workUntil: 0,
  };
  s.missions.push(m);
  if (to.kind === "lead") leadById(s, to.id)!.missionId = m.id;
  else siteById(s, to.id)!.missionId = m.id;
  // They moved on while the team was on its way: the place stands empty (a dud).
  if (to.kind === "site" && siteById(s, to.id)?.moved) m.dud = true;
  m.decision = makeDecision(s, m);
  postArrival(s, m);
}

/** The player's orders: who goes in (from those aboard; everyone, by default) and how. */
export function decide(
  s: GameState,
  missionId: string,
  optionId: string,
  agentIds?: string[],
): string | null {
  const m = missionById(s, missionId);
  if (!m?.decision) return "That team is not waiting for orders.";
  if (!m.decision.options.some((o) => o.id === optionId)) return "That is not an option here.";
  const play = playsFor(m).find((p) => p.id === optionId);
  if (!play) return "That is not an option here.";
  if (play.dark && !isNight(s.time, m.pos.lon)) return "Only after dark.";
  const aboard = aboardAt(s, m).filter((a) => a.hp > 0);
  const ids = agentIds ?? aboard.map((a) => a.id);
  if (!ids.length) return "Choose who goes in.";
  if (ids.some((id) => !aboard.some((a) => a.id === id))) return "They aren't all aboard.";
  s.events = s.events.filter((e) => !(e.kind === "arrival" && e.refId === m.id));
  m.agentIds = [...ids];
  m.kit = teamPosture(s, ids);
  m.decision = null;
  m.waiting = false;
  const hours = play.hours?.(s, m) ?? 0;
  if (hours > 0) {
    m.option = optionId;
    m.workUntil = s.time + hours * HOUR;
    // The target holds still while the team works it.
    const until = m.workUntil + HOUR;
    const lead = leadById(s, m.target.id);
    if (lead) {
      lead.expiresAt = Math.max(lead.expiresAt, until);
      const op = s.operations.find((o) => o.id === lead.opId);
      if (op) op.endsAt = Math.max(op.endsAt, until);
    }
    const site = siteById(s, m.target.id);
    if (site) site.expiresAt = Math.max(site.expiresAt, until);
    addLog(s, `${m.city}: the team settles in (${hours} h).`);
    return null;
  }
  resolve(s, m, play);
  return null;
}
