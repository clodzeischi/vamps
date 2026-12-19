// The intelligence section's queue (docs/design/intelligence.md, "The section").
//
// The player tasks the analysts in order: "find a facilitator in South China,
// then look for Perfecti targets". The whole section works the top task it can;
// a task with nothing to work on today (no sign of unfound activity in its
// scope) passes the effort down to the next. Finite tasks (a source
// requirement, investigating a lead) leave the queue when they are done;
// targeting is open-ended, so new tasks go in above it.
import { BLOODLINES, bloodlineById } from "../../data/bloodlines";
import { regionById } from "../../data/regions";
import { isDestroyed, isDormant } from "../campaign/bloodlines";
import {
  addLog,
  leadById,
  post,
  type GameState,
  type SectionTask,
  type TargetScope,
} from "../core/state";
import { type AssetKind } from "./humint";
import {
  addEvidence,
  caseOf,
  FIND_POINTS,
  findable,
  findOne,
  FIX_POINTS,
  investigateBlocker,
  MAX_EVIDENCE,
  sectionPace,
  watched,
} from "./intel";
import { announceLead } from "./operations";
import {
  candidate,
  REQUIREMENT_LEADS,
  REQUIREMENT_POINTS,
  requirementBlocker,
  requirementWords,
} from "./requirements";
import { staffAtWork } from "../people/personnel";
import {
  aptitudeName,
  dropLapsedSpecialists,
  findSpecialist,
  roleName,
  TALENT_LEADS,
  talentPoints,
} from "../people/talent";
import { withArticle } from "./humint";
import { APTITUDES, type Aptitude, type Role } from "../../data/aptitudes";

/** Points one result of a task costs: a lead found, a candidate, a specialist, a piece of evidence. */
export function taskPoints(t: SectionTask): number {
  if (t.kind === "talent") return talentPoints(t.role);
  return { target: FIND_POINTS, source: REQUIREMENT_POINTS, lead: FIX_POINTS }[t.kind];
}

/** Why a task can't use the section's effort today (it passes down the queue), or null. */
export function idleWhy(s: GameState, t: SectionTask): string | null {
  if (t.kind === "target") {
    if (t.scope.kind === "house") {
      if (isDestroyed(s, t.scope.id)) return "The house is destroyed.";
      if (isDormant(s, t.scope.id)) return "The house is dormant while the Vatican is held.";
    }
    return findable(s, t.scope).length ? null : "No sign of unfound activity there right now.";
  }
  if (t.kind === "lead") return investigateBlocker(s, t.leadId);
  return null;
}

/** "Targeting: Perfecti (all homelands)" · "Find a support agent in South China" · "Investigate: Night orderly, Milan". */
export function taskWords(s: GameState, t: SectionTask): string {
  if (t.kind === "target")
    return t.scope.kind === "house"
      ? `Targeting: ${bloodlineById(t.scope.id)?.short ?? t.scope.id} (all homelands)`
      : `Targeting: ${regionById(t.scope.id)?.name ?? t.scope.id}`;
  if (t.kind === "source") return `Find ${requirementWords(t)}`;
  if (t.kind === "talent") return `Find ${talentWords(t.role, t.aptitude)}`;
  return `Investigate: ${leadById(s, t.leadId)?.title ?? "a lead"}`;
}

/** "a scientist strong in Biology". */
export const talentWords = (role: Role, aptitude: Aptitude) =>
  `${withArticle(roleName(role).toLowerCase())} strong in ${aptitudeName(role, aptitude)}`;

/** The task the section is working now: the first that can use its effort. */
export const activeTask = (s: GameState): SectionTask | undefined =>
  s.section.tasks.find((t) => !idleWhy(s, t));

/** New finite tasks go in above the open-ended targeting, so they get worked. */
function enqueue(s: GameState, t: SectionTask) {
  const tasks = s.section.tasks;
  const at = t.kind === "target" ? tasks.length : tasks.findIndex((x) => x.kind === "target");
  tasks.splice(at < 0 ? tasks.length : at, 0, t);
}

/** Tasks the section with targeting a house or a region. */
export function addTarget(s: GameState, scope: TargetScope): string | null {
  if (scope.kind === "house" ? !BLOODLINES.some((b) => b.id === scope.id) : !regionById(scope.id))
    return "Nowhere we know.";
  if (scope.kind === "house" && isDestroyed(s, scope.id)) return "That house is destroyed.";
  if (
    s.section.tasks.some(
      (t) => t.kind === "target" && t.scope.kind === scope.kind && t.scope.id === scope.id,
    )
  )
    return "Already in the queue.";
  enqueue(s, { id: `task-${s.nextId++}`, kind: "target", scope: { ...scope }, points: 0 });
  return null;
}

/** Tasks the section with finding a source of a kind in a region ("a HUMINT lead in Paris"). */
export function addSource(s: GameState, asset: AssetKind, regionId: string): string | null {
  const why = requirementBlocker(asset, regionId);
  if (why) return why;
  if (
    s.section.tasks.some((t) => t.kind === "source" && t.asset === asset && t.regionId === regionId)
  )
    return "Already in the queue.";
  enqueue(s, { id: `task-${s.nextId++}`, kind: "source", asset, regionId, found: 0, points: 0 });
  return null;
}

/** Tasks the section with finding specialists: people of a role strong in one aptitude. */
export function addTalent(s: GameState, role: Role, aptitude: Aptitude): string | null {
  if (!APTITUDES[role]?.some((a) => a.id === aptitude)) return "Not one of that role's aptitudes.";
  if (
    s.section.tasks.some((t) => t.kind === "talent" && t.role === role && t.aptitude === aptitude)
  )
    return "Already in the queue.";
  enqueue(s, { id: `task-${s.nextId++}`, kind: "talent", role, aptitude, found: 0, points: 0 });
  return null;
}

/** Tasks the section with investigating a lead. */
export function addInvestigation(s: GameState, leadId: string): string | null {
  const why = investigateBlocker(s, leadId);
  if (why) return why;
  if (!staffAtWork(s, "analyst").length) return "We have no analysts. Hire some at a base.";
  if (s.section.tasks.some((t) => t.kind === "lead" && t.leadId === leadId))
    return "Already in the queue.";
  enqueue(s, { id: `task-${s.nextId++}`, kind: "lead", leadId, points: 0 });
  return null;
}

/** The lead's task in the queue, if it has one. */
export const leadTask = (s: GameState, leadId: string) =>
  s.section.tasks.find((t) => t.kind === "lead" && t.leadId === leadId);

/** Takes a task off the queue; its progress is lost. */
export function removeTask(s: GameState, taskId: string): string | null {
  if (!s.section.tasks.some((t) => t.id === taskId)) return "No such task.";
  s.section.tasks = s.section.tasks.filter((t) => t.id !== taskId);
  return null;
}

/** Moves a task to a place in the queue (0 is the top). */
export function placeTask(s: GameState, taskId: string, to: number): string | null {
  const tasks = s.section.tasks;
  const from = tasks.findIndex((t) => t.id === taskId);
  if (from < 0) return "No such task.";
  const [t] = tasks.splice(from, 1);
  tasks.splice(Math.max(0, Math.min(tasks.length, to)), 0, t!);
  return null;
}

/** Days to the task's next result if the section worked it from now, or null with no analysts. */
export function taskEta(s: GameState, t: SectionTask): number | null {
  const rate = sectionPace(s, t.kind).rate;
  return rate > 0 ? Math.max(0, taskPoints(t) - t.points) / rate : null;
}

/** Works one task with the day's effort (a share of a day). Returns the share left over if it finished. */
function work(s: GameState, t: SectionTask, share: number): number {
  const rate = sectionPace(s, t.kind).rate;
  if (rate <= 0) return 0;
  t.points += rate * share;
  const cost = taskPoints(t);
  if (t.kind === "target") {
    while (t.points >= cost) {
      t.points -= cost;
      if (!findOne(s, t.scope)) {
        t.points = 0;
        break;
      }
    }
    return 0;
  }
  if (t.kind === "source") {
    while (t.points >= cost && t.found < REQUIREMENT_LEADS) {
      t.points -= cost;
      announceLead(s, candidate(s, t));
      t.found++;
    }
    if (t.found < REQUIREMENT_LEADS) return 0;
    post(s, {
      kind: "info",
      title: "Requirement met",
      body: `The section has put forward ${REQUIREMENT_LEADS} candidates for ${requirementWords(t)}. Make contact, or task the section again.`,
      regionId: t.regionId,
    });
    return finish(s, t, rate);
  }
  if (t.kind === "talent") {
    while (t.points >= cost && t.found < TALENT_LEADS) {
      t.points -= cost;
      findSpecialist(s, t.role, t.aptitude, sectionPace(s).on("osint"));
      t.found++;
    }
    return t.found < TALENT_LEADS ? 0 : finish(s, t, rate);
  }
  const lead = leadById(s, t.leadId);
  let found = 0;
  while (lead && t.points >= cost && s.leads.includes(lead)) {
    t.points -= cost;
    if (!addEvidence(s, lead)) break;
    found++;
  }
  if (lead && found && s.leads.includes(lead)) watched(s, lead);
  const c = lead && s.leads.includes(lead) ? caseOf(s, lead) : undefined;
  if (c && c.evidence.length < MAX_EVIDENCE) return 0;
  if (c) addLog(s, `Nothing more to learn about ${lead!.title} without going there.`);
  return finish(s, t, rate);
}

/** A finished task leaves the queue; what it hadn't used goes on down. */
function finish(s: GameState, t: SectionTask, rate: number): number {
  s.section.tasks = s.section.tasks.filter((x) => x !== t);
  return Math.max(0, t.points) / rate;
}

/** Daily: the section works its queue, top first. Leads gone, and cases with no leads left, are closed. */
export function dailySection(s: GameState) {
  const live = new Set(s.leads.map((l) => l.id));
  s.section.tasks = s.section.tasks.filter((t) => t.kind !== "lead" || live.has(t.leadId));
  let share = 1;
  for (const t of [...s.section.tasks]) {
    if (share <= 1e-9) break;
    if (!s.section.tasks.includes(t) || idleWhy(s, t)) continue;
    share = work(s, t, share);
  }
  const cases = new Set(s.leads.map((l) => l.caseId));
  s.cases = s.cases.filter((c) => cases.has(c.id));
  dropLapsedSpecialists(s);
}
