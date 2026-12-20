// Research and engineering. Research is one queue for the Order: every
// scientist works the top topic it can (sim/base/science.ts). Engineering is a
// queue at each base: all its engineers work the top job (sim/base/engineering.ts),
// drawing materials as they go. Material for research
// (remains, a captive) must be at a base with a laboratory and a scientist;
// material for engineering (a free hangar) at the base doing the work. What
// is learned is known everywhere.
import { itemSpace, storageFree } from "./storage";
import { lehmannOn } from "../../data/lehmann";
import { AIRCRAFT, reachOf, type AircraftKind } from "../../data/aircraft";
import { VITALITY_CAP } from "../../data/agents";
import type { StaffRole } from "../../data/installations";
import type { KitId } from "../../data/kit";
import {
  PROJECTS,
  RESEARCH_EFFECTS,
  projectById,
  type Need,
  type ProjectDef,
  type ProjectKind,
} from "../../data/research";
import type { CombatMods } from "../missions/combat";
import {
  engineeringQueue,
  growEngineers,
  queueDays,
  queuedAt,
  teamOn,
  topOfQueue,
  unitsOf,
} from "./engineering";
import {
  acquireAircraft,
  advisorOf,
  aircraftAt,
  freeCells,
  hangarsOf,
  staffAt,
  staffAtWork,
} from "../people/personnel";
import { requirementOf, growAptitudes, growth } from "../people/aptitudes";
import { changeSupport } from "../economy/economy";
import { genealogyLead, tagLead } from "../intel/intel";
import { APTITUDE_CAP } from "../../data/aptitudes";
import {
  holdsVampireMaterial,
  holdsFeralSample,
  labReady,
  studyBase,
  studyWords,
  holdsMaterial,
  isMaterialNeed,
  materialWords,
  researchDays,
  researchTeam,
  topOfResearch,
  sampleNeedHouse,
} from "./science";
import {
  addLog,
  housesFallen,
  isCraftDeployed,
  isReady,
  post,
  type ActiveProject,
  type Aircraft,
  type Captive,
  type GameState,
  type Installation,
  readyBase,
} from "../core/state";
import { addStock, stockAt } from "../people/equipment";
import {
  ITEM_IDS,
  ITEMS,
  PERFECTI_SAMPLE,
  SAMPLE_HOUSES,
  sampleId,
  sampleOf,
  type ItemId,
  type SampleHouse,
} from "../../data/equipment";

/** Takes `share` of a sample the need names: from the one already opened at the base, or a new one
 *  from its stock (a refined vampire's before an elder's). False if there is none to open. */
function useSample(base: Installation, need: Need, share: number): boolean {
  const house = sampleNeedHouse(need);
  if (!house && need !== "vampire-material") return true;
  // An elder's blood is never used up by the workshops: the Provirus needs every one (user).
  const kinds = need.startsWith("elder:") ? (["elder"] as const) : (["vampire"] as const);
  const left = (base.sampleUse ??= {});
  if ((left[need] ?? 0) < share - 1e-9) {
    // Vampire material for a workshop: any tissue sample.
    const id = house
      ? kinds.map((k) => sampleId(k, house as SampleHouse)).find((x) => stockAt(base, x) > 0)
      : ITEM_IDS.find((x) => x !== PERFECTI_SAMPLE && spareSample(x) && stockAt(base, x) > 0);
    if (!id) return false;
    addStock(base, id, -1);
    left[need] = (left[need] ?? 0) + 1;
  }
  left[need] = left[need]! - share;
  if (left[need]! < 1e-9) delete left[need];
  return true;
}

/** A sample the workshops may use up: any but an elder's. */
const spareSample = (id: string) => !!sampleOf(id) && sampleOf(id)!.kind !== "elder";

/** Material a workshop job can draw on at a base: a sample (of the house it names), never an elder's. */
function holdsSpare(base: Installation, need: Need): boolean {
  const house = sampleNeedHouse(need);
  if (need.startsWith("elder:") || !(house || need === "vampire-material"))
    return holdsMaterial(base, need);
  return Object.entries(base.armoury ?? {}).some(
    ([k, n]) => (n ?? 0) > 0 && spareSample(k) && (!house || sampleOf(k)!.house === house),
  );
}

/** Its prerequisites are done: every one it requires, and enough of any it needs some of. */
export const prereqsMet = (s: GameState, p: ProjectDef) =>
  p.requires.every((r) => researched(s, r)) &&
  (!p.item || housesFallen(s) >= (ITEMS[p.item].afterFall ?? 0)) &&
  (!p.requiresAny ||
    p.requiresAny.of.filter((r) => researched(s, r)).length >= anyNeeded(s, p.requiresAny));

/** How many of a topic's "any of" it needs, on this difficulty. */
export const anyNeeded = (s: GameState, any: { n: number; grand?: number }) =>
  s.difficulty === "grand" && any.grand !== undefined ? any.grand : any.n;

export const researched = (s: GameState, id: string) =>
  s.research.done.includes(id) || s.engineering.done.includes(id);

export const staffKind = (kind: ProjectKind): StaffRole =>
  kind === "research" ? "scientist" : "engineer";
const readyBases = (s: GameState) =>
  s.installations.filter((b) => b.kind === "base" && isReady(s, b));
const defOf = (a: ActiveProject) => projectById(a.projectId);

/** Projects under way, optionally at one base and of one kind. */
export function projectsAt(s: GameState, baseId?: string, kind?: ProjectKind): ActiveProject[] {
  return s.projects.filter(
    (a) => (!baseId || a.baseId === baseId) && (!kind || defOf(a)?.kind === kind),
  );
}

/** Scientists (engineers) across the Order. */
export function staffSummary(s: GameState, kind: ProjectKind) {
  const k = staffKind(kind);
  return { total: readyBases(s).reduce((t, b) => t + staffAt(s, b, k), 0) };
}

/** Days until a project is done, with its queue ahead of it worked first at today's team. */
export function runDays(s: GameState, a: ActiveProject): number {
  const p = defOf(a);
  if (!p) return Infinity;
  return p.kind === "engineering" ? queueDays(s, a) : researchDays(s, a);
}

// ----- Captives -----

export const allCaptives = (s: GameState) =>
  readyBases(s).flatMap((b) => (b.captives ?? []).map((c) => ({ base: b, captive: c })));

/** Puts a captive in a free cell at a base; false if there's no room. */
export function holdCaptive(
  s: GameState,
  base: Installation,
  kind: Captive["kind"],
  bloodline: string,
  city: string,
  regionId?: string,
  siteId?: string,
): boolean {
  if (freeCells(base, s) <= 0) return false;
  (base.captives ??= []).push({
    id: `captive-${s.nextId++}`,
    kind,
    bloodline,
    takenAt: s.time,
    city,
    ...(regionId ? { regionId } : {}),
    ...(siteId ? { siteId } : {}),
  });
  return true;
}

export function findCaptive(s: GameState, captiveId: string) {
  return allCaptives(s).find((x) => x.captive.id === captiveId);
}

export const questioning = (s: GameState, captiveId: string) =>
  s.projects.some((a) => a.captiveId === captiveId) ||
  s.interrogations.some((x) => x.captiveId === captiveId);

/** Vampires can be destroyed; thralls are human, and can't be. */
export function executeBlocker(s: GameState, captiveId: string): string | null {
  const held = findCaptive(s, captiveId);
  if (!held) return "No such captive.";
  if (held.captive.kind !== "vampire")
    return "Thralls are human. The Order does not execute the living.";
  if (questioning(s, captiveId)) return "It is being questioned. Abandon the interrogation first.";
  return null;
}

/** Destroys a captive vampire: fire and sunlight. A tissue sample is taken first (to the stores),
 *  so one taken alive is never worth less than one destroyed in the field; the body is burned. */
export function executeCaptive(s: GameState, captiveId: string): string | null {
  const why = executeBlocker(s, captiveId);
  if (why) return why;
  const { base, captive } = findCaptive(s, captiveId)!;
  base.captives = (base.captives ?? []).filter((c) => c !== captive);
  const sampled = captive.bloodline in SAMPLE_HOUSES;
  if (sampled) {
    addStock(base, sampleId("vampire", captive.bloodline as SampleHouse), 1);
    genealogyLead(s, captive.bloodline);
  }
  addLog(
    s,
    `The vampire taken in ${captive.city} was destroyed at ${base.name}.${sampled ? " A tissue sample went to the stores." : ""}`,
  );
  return null;
}

export function releaseBlocker(s: GameState, captiveId: string): string | null {
  const held = findCaptive(s, captiveId);
  if (!held) return "No such captive.";
  if (held.captive.kind !== "thrall") return "A vampire is never released.";
  if (questioning(s, captiveId))
    return "They are being questioned. Abandon the interrogation first.";
  return null;
}

/** Hands a thrall over to a convent hospital, freeing the cell. */
export function releaseCaptive(s: GameState, captiveId: string): string | null {
  const why = releaseBlocker(s, captiveId);
  if (why) return why;
  const { base, captive } = findCaptive(s, captiveId)!;
  base.captives = (base.captives ?? []).filter((c) => c !== captive);
  addLog(s, `The thrall taken in ${captive.city} was handed to a convent hospital.`);
  // Pastoral theology: met by a priest who understands, they go home and speak well of us.
  if (researched(s, "pastoral-theology") && captive.regionId)
    changeSupport(s, captive.regionId, RESEARCH_EFFECTS.releasedThrall);
  // Tracking tags: it goes home, and may take us with it.
  if (tagLead(s, captive.bloodline))
    addLog(s, `The tagged thrall from ${captive.city} went home. We know where.`, "good");
  return null;
}

/** A captive at this base of this kind that nobody is questioning yet (longest held first). */
function freeCaptive(s: GameState, base: Installation, kind: Captive["kind"]): Captive | undefined {
  const taken = new Set([
    ...s.projects.map((a) => a.captiveId).filter(Boolean),
    ...s.interrogations.map((x) => x.captiveId),
  ]);
  return (base.captives ?? [])
    .filter((c) => c.kind === kind && !taken.has(c.id))
    .sort((a, b) => a.takenAt - b.takenAt)[0];
}

/** Hangars at this base not filled and not promised to a jet being built. */
function freeHangars(s: GameState, base: Installation): number {
  const building = projectsAt(s, base.id)
    .filter((a) => a.projectId === "build-jet")
    .reduce((t, a) => t + unitsOf(a), 0);
  return hangarsOf(base) - aircraftAt(s, base.id).length - building;
}

/** Aircraft of a kind at this base without a fitting (fuel tanks, a surgical module), and not promised
 *  to a job fitting one already. */
function unfitted(
  s: GameState,
  base: Installation,
  kind: AircraftKind,
  fit: "tanks" | "surgery",
): Aircraft[] {
  const job = `${kind}-${fit}`;
  const promised = projectsAt(s, base.id)
    .filter((a) => a.projectId === job)
    .reduce((t, a) => t + unitsOf(a), 0);
  return aircraftAt(s, base.id)
    .filter((a) => a.kind === kind && !a[fit])
    .slice(promised);
}

export function needMet(s: GameState, base: Installation, need: Need | undefined): boolean {
  switch (need) {
    case undefined:
      return true;
    case "vampire-material":
      return labReady(s, base) && holdsVampireMaterial(base);
    case "feral-sample":
      return labReady(s, base) && holdsFeralSample(base);
    default:
      // A house's sample: held at the base (a laboratory's topics check for the lab themselves).
      return holdsMaterial(base, need);
    case "thrall-captive":
      return labReady(s, base) && !!freeCaptive(s, base, "thrall");
    case "vampire-captive":
      return labReady(s, base) && !!freeCaptive(s, base, "vampire");
    case "free-hangar":
      return freeHangars(s, base) > 0;
    case "jet-tanks":
      return unfitted(s, base, "jet", "tanks").length > 0;
    case "jet-surgery":
      return unfitted(s, base, "jet", "surgery").length > 0;
  }
}

/** Whether some ready base has what this project needs (a sample, a captive, a hangar). */
export const needMetSomewhere = (s: GameState, p: ProjectDef) =>
  !p.needs || readyBases(s).some((b) => needMet(s, b, p.needs));

/** What a project needs, in words. */
export const needWords = (need: Need): string =>
  isMaterialNeed(need) ? materialWords(need) : NEED_WORDS[need as FixedNeed];

type FixedNeed = Exclude<Need, `sample:${string}` | `elder:${string}` | "elders">;
const NEED_WORDS: Record<FixedNeed, string> = {
  "vampire-material":
    "Needs a tissue sample or a captive vampire at a base with a laboratory and a scientist.",
  "thrall-captive": "Needs a captive thrall held at a base with a laboratory and a scientist.",
  "vampire-captive": "Needs a captive vampire held at a base with a laboratory and a scientist.",
  "free-hangar": "Needs a free hangar at the base.",
  "jet-tanks": "Needs a jet without fuel tanks at the base.",
  "jet-surgery": "Needs a jet without a surgical module at the base.",
  "feral-sample":
    "Needs a feral vampire's tissue sample at a base with a laboratory and a scientist.",
};

/** Projects the player can see: prerequisites done, not finished, not already running (unless repeatable). */
export function visibleProjects(s: GameState, kind: ProjectKind): ProjectDef[] {
  return PROJECTS.filter(
    (p) =>
      p.kind === kind &&
      (p.repeatable || (!researched(s, p.id) && !s.projects.some((a) => a.projectId === p.id))) &&
      prereqsMet(s, p),
  );
}

/** Why a project can't be queued (research: the base matters only for a captive to question), or null. */
export function projectBlocker(s: GameState, id: string, baseId?: string): string | null {
  const p = projectById(id);
  if (!p) return "No such project.";
  return p.kind === "engineering"
    ? queueBlocker(s, id, baseId ?? "", 1)
    : researchBlocker(s, id, baseId);
}

const isCaptiveNeed = (p: ProjectDef) =>
  p.needs === "thrall-captive" || p.needs === "vampire-captive";

/** Why a topic can't go into the research queue, or null. A captive's questioning names its base. */
export function researchBlocker(s: GameState, id: string, baseId?: string): string | null {
  const p = projectById(id);
  if (!p || p.kind !== "research") return "No such topic.";
  if (!p.repeatable && researched(s, p.id)) return "Already done.";
  if (!p.repeatable && s.projects.some((a) => a.projectId === p.id)) return "Already in the queue.";
  if (!prereqsMet(s, p)) return "Not yet understood.";
  if (isCaptiveNeed(p)) {
    const base = baseId ? readyBase(s, baseId) : undefined;
    if (!base) return "Choose the base holding the captive.";
    if (!freeCaptive(s, base, p.needs === "thrall-captive" ? "thrall" : "vampire"))
      return needWords(p.needs!);
    if (!labReady(s, base)) return `Needs a laboratory and a scientist at ${base.name}.`;
  } else if (studyBase(s, p) === undefined) return studyWords(p);
  if (!staffAtWork(s, "scientist").length) return "No scientists.";
  return null;
}

/** Puts a topic at the bottom of the research queue (a captive's questioning: the captive at that base). */
export function queueResearch(s: GameState, id: string, baseId?: string): string | null {
  const why = researchBlocker(s, id, baseId);
  if (why) return why;
  const p = projectById(id)!;
  const a: ActiveProject = {
    id: `proj-${s.nextId++}`,
    projectId: id,
    baseId: "",
    progress: 0,
    startedAt: s.time,
  };
  if (isCaptiveNeed(p)) {
    const base = readyBase(s, baseId!)!;
    a.baseId = base.id;
    a.captiveId = freeCaptive(s, base, p.needs === "thrall-captive" ? "thrall" : "vampire")!.id;
  }
  s.projects.push(a);
  addLog(s, `${p.name} goes into the research queue.`);
  return null;
}

/** Most of one thing a single order can ask for. */
export const MAX_QUANTITY = 99;

// ----- Feeder items (data/research.ts FEEDERS): taken from the armoury when ordered -----

const inputLines = (p: ProjectDef) => Object.entries(p.inputs ?? {}) as [ItemId, number][];

/** "one HK416", "2 IFAK": what a unit of the job is made from. */
export const inputWords = (p: ProjectDef) =>
  inputLines(p)
    .map(([id, n]) => `${n === 1 ? "one" : n} ${ITEMS[id].name}`)
    .join(" and ");

/** Why the armoury can't feed `qty` units, or null. */
function inputsShort(base: Installation, p: ProjectDef, qty: number): string | null {
  const short = inputLines(p).find(([id, n]) => stockAt(base, id) < n * qty);
  if (!short) return null;
  const [id, n] = short;
  const have = Math.floor(stockAt(base, id) / n);
  return have
    ? `Only enough ${ITEMS[id].name} at ${base.name} for ${have}.`
    : `Made from ${inputWords(p)}: none in the armoury at ${base.name}.`;
}

/** Takes (or, with a negative count, gives back) the feeders for so many units. */
function drawInputs(base: Installation, p: ProjectDef, qty: number) {
  for (const [id, n] of inputLines(p)) addStock(base, id, -n * qty);
}

/** Why `qty` of an engineering job can't be queued at a base, or null. */
export function queueBlocker(s: GameState, id: string, baseId: string, qty = 1): string | null {
  const p = projectById(id);
  if (!p || p.kind !== "engineering") return "No such job.";
  if (!p.repeatable && researched(s, p.id)) return "Already done.";
  if (!p.repeatable && s.projects.some((a) => a.projectId === p.id)) return "Already in a queue.";
  if (!prereqsMet(s, p)) return "Not yet understood.";
  const base = readyBase(s, baseId);
  if (!base) return "No operational base there.";
  if (!Number.isInteger(qty) || qty < 1 || qty > (p.repeatable ? MAX_QUANTITY : 1))
    return p.repeatable ? `Between 1 and ${MAX_QUANTITY}.` : "Only one.";
  if (p.needs === "free-hangar") {
    const free = freeHangars(s, base);
    if (free < qty)
      return free <= 0
        ? NEED_WORDS["free-hangar"]
        : `Only ${free} free hangar${free === 1 ? "" : "s"} at ${base.name}.`;
  } else if (isMaterialNeed(p.needs) && !holdsSpare(base, p.needs))
    return p.needs === "vampire-material"
      ? `Needs a tissue sample at ${base.name}.`
      : `${materialWords(p.needs).replace(/ at a base with .*$/, "")} at ${base.name}.`;
  else if (!needMet(s, base, p.needs)) return needWords(p.needs!);
  const short = inputsShort(base, p, qty);
  if (short) return short;
  if (!staffAtWork(s, "engineer", base.id).length) return `No engineers at ${base.name}.`;
  return null;
}

/** Puts `qty` of an engineering job in a base's queue: at the bottom, or onto the order for the same
 *  thing already there. Materials are drawn as it's worked. */
export function queueJob(s: GameState, id: string, baseId: string, qty = 1): string | null {
  const why = queueBlocker(s, id, baseId, qty);
  if (why) return why;
  const p = projectById(id)!;
  const base = readyBase(s, baseId)!;
  drawInputs(base, p, qty);
  const order = p.repeatable ? queuedAt(s, baseId, id) : undefined;
  if (order) {
    order.count = unitsOf(order) + qty;
    addLog(
      s,
      `${base.name}: ${qty} more ${p.name.toLowerCase()} on the order (${order.count} to make).`,
    );
    return null;
  }
  s.projects.push({
    id: `proj-${s.nextId++}`,
    projectId: id,
    baseId,
    progress: 0,
    startedAt: s.time,
    ...(qty > 1 ? { count: qty } : {}),
  });
  addLog(
    s,
    `${base.name}: ${qty > 1 ? `${qty} × ` : ""}${p.name.toLowerCase()} goes into the workshop queue.`,
  );
  return null;
}

/** One line of a workshop's work order: a job and how many. */
export type WorkLine = [projectId: string, qty: number];

/** Why a whole work order can't go in (the first line that can't, with the lines before it counted:
 *  feeders, hangars, storage), or null. */
export function workOrderBlocker(s: GameState, baseId: string, lines: WorkLine[]): string | null {
  if (!lines.length) return "The work order is empty.";
  const trial = structuredClone(s);
  for (const [id, qty] of lines) {
    const why = queueJob(trial, id, baseId, qty);
    if (why) return lines.length > 1 ? `${projectById(id)?.name ?? id}: ${why}` : why;
  }
  return null;
}

/** Puts a whole work order in a base's queue, in order: all of it or none. */
export function queueWorkOrder(s: GameState, baseId: string, lines: WorkLine[]): string | null {
  const why = workOrderBlocker(s, baseId, lines);
  if (why) return why;
  for (const [id, qty] of lines) queueJob(s, id, baseId, qty);
  return null;
}

/** Changes how many an order still has to make (at least the one under way). */
export function setQuantity(s: GameState, runId: string, n: number): string | null {
  const a = s.projects.find((x) => x.id === runId);
  const p = a && defOf(a);
  if (!a || !p || p.kind !== "engineering") return "No such job.";
  if (!p.repeatable) return "Only one.";
  if (!Number.isInteger(n) || n < 1) return "At least the one under way; abandon it instead.";
  if (n > MAX_QUANTITY) return `At most ${MAX_QUANTITY}.`;
  if (p.needs === "free-hangar" && n > unitsOf(a)) {
    const base = readyBase(s, a.baseId);
    if (!base || freeHangars(s, base) < n - unitsOf(a)) return "No free hangar for another.";
  }
  const base = readyBase(s, a.baseId);
  if (base && p.inputs) {
    const short = n > unitsOf(a) && inputsShort(base, p, n - unitsOf(a));
    if (short) return short;
    drawInputs(base, p, n - unitsOf(a));
  }
  if (n === 1) delete a.count;
  else a.count = n;
  return null;
}

/** Queues a research topic (the base: where a captive to question is held) or one of an engineering job at a base. */
export function startProject(s: GameState, id: string, baseId?: string): string | null {
  const p = projectById(id);
  return p?.kind === "engineering"
    ? queueJob(s, id, baseId ?? "", 1)
    : queueResearch(s, id, baseId);
}

/** Stops a project. Progress and materials are lost; its staff are free again. */
export function cancelProject(s: GameState, projectRunId: string): string | null {
  const a = s.projects.find((x) => x.id === projectRunId);
  if (!a) return "No such project.";
  s.projects = s.projects.filter((x) => x !== a);
  // The feeders not yet made into anything go back on the shelf.
  const p = defOf(a);
  const base = readyBase(s, a.baseId);
  if (p?.inputs && base) drawInputs(base, p, -unitsOf(a));
  addLog(s, `${p?.name ?? "A project"} abandoned.`);
  return null;
}

// ----- Effects -----

/** What research does to a fight (armour and weapons come from the items each agent carries). */
/** What research and the house's strain bring to an auto-resolved fight. */
export function combatMods(s: GameState, _kit: KitId, house?: string): CombatMods {
  const strain = house ? s.bloodlines[house]?.strain : undefined;
  return {
    ...(strain ? { silver: strain.silver, thinSkin: strain.weaknesses.includes("thin-skin") } : {}),
  };
}

/** Station retrofit: multipliers on SIGINT detection, own region and next door. */
export function sigintBoost(s: GameState): { own: number; neighbour: number } {
  const retro = researched(s, "station-retrofit");
  return {
    own: retro ? RESEARCH_EFFECTS.sigintOwn : 1,
    neighbour: retro ? RESEARCH_EFFECTS.sigintNeighbour : 1,
  };
}

/** Applies a finished project; returns extra lines for the dispatch, or null to wait (no hangar yet). */
function complete(s: GameState, p: ProjectDef, base: Installation): string[] | null {
  const lines: string[] = [];
  switch (p.id) {
    case "haematology":
    case "spiritual-exercises":
      knowledgeEffects(s, p);
      break;
    case "jet-tanks": {
      // The first of its kind at the base without tanks, on the ground.
      const kind = "jet";
      const c = aircraftAt(s, base.id).find(
        (x) => x.kind === kind && !x.tanks && !isCraftDeployed(s, x),
      );
      if (!c) return null; // waiting for one to land
      c.tanks = true;
      c.fuelNm = reachOf(c); // on the ground at our base: filled as they go in
      lines.push(`${c.name} now reaches ${reachOf(c).toLocaleString("en-US")} nm.`);
      break;
    }
    case "jet-surgery": {
      const c = aircraftAt(s, base.id).find(
        (x) => x.kind === "jet" && !x.surgery && !isCraftDeployed(s, x),
      );
      if (!c) return null; // waiting for one to land
      c.surgery = true;
      lines.push(`${c.name} carries a surgical module: the wounded aboard heal on the way.`);
      break;
    }
    case "build-jet": {
      // Its hangar was promised when the job started; it may have been filled since.
      if (aircraftAt(s, base.id).length >= hangarsOf(base)) return null;
      const kind = "jet";
      acquireAircraft(s, base.id, kind, true);
      lines.push(`${s.aircraft.at(-1)!.name} (${AIRCRAFT[kind].name}) is ready at ${base.name}.`);
      break;
    }
  }
  if (!p.repeatable) (p.kind === "research" ? s.research : s.engineering).done.push(p.id);
  return lines;
}

/** What knowing a topic does at once (most effects are read from `researched` when they apply). */
function knowledgeEffects(s: GameState, p: ProjectDef) {
  if (p.id === "spiritual-exercises")
    for (const ag of s.agents)
      ag.aptitudes.faith = Math.min(APTITUDE_CAP, ag.aptitudes.faith + RESEARCH_EFFECTS.faith);
  if (p.id === "haematology")
    for (const ag of s.agents) {
      ag.vitality = Math.min(VITALITY_CAP, ag.vitality + RESEARCH_EFFECTS.vitality);
      ag.hp = Math.min(ag.vitality, ag.hp + RESEARCH_EFFECTS.vitality);
    }
}

/** A research topic learned without the work (bought on the dark web as information): done now,
 *  with its effects, and any project on it stops. */
export function learnTopic(s: GameState, id: string): string | null {
  const p = projectById(id);
  if (!p || p.kind !== "research" || p.repeatable) return "No such topic.";
  if (researched(s, id)) return "We know it already.";
  s.projects = s.projects.filter((a) => a.projectId !== id);
  knowledgeEffects(s, p);
  s.research.done.push(id);
  return null;
}

/** Daily: scientists put their day's work into their projects; finished projects report. The
 *  engineers work by the hour (hourlyWorkshops), so a job shorter than a day still fills its bar;
 *  `workshops` puts a whole day of theirs in at once (the tests' shortcut), else only their growth. */
export function dailyResearch(s: GameState, workshops = true) {
  for (const a of [...s.projects]) {
    const p = defOf(a);
    // Its base is gone (an engineering job, or a captive's questioning).
    if (!p || ((p.kind === "engineering" || a.captiveId) && !readyBase(s, a.baseId)))
      s.projects = s.projects.filter((x) => x !== a);
  }
  dailyScience(s);
  for (const base of readyBases(s)) {
    if (workshops) workshopWork(s, base, 1);
    // A day at the bench teaches them a little, once a day.
    const a = topOfQueue(s, base.id);
    if (a && !a.short && teamOn(s, base, defOf(a)!).rate > 0) growEngineers(s, base, defOf(a)!);
  }
}

/** Hourly: each base's engineers put an hour's work into the top of its queue. */
export function hourlyWorkshops(s: GameState) {
  for (const base of readyBases(s)) workshopWork(s, base, 1 / 24);
}

/** The Order's scientists on the top of the research queue. */
function dailyScience(s: GameState) {
  const a = topOfResearch(s);
  if (!a) return;
  const p = defOf(a)!;
  const { rate } = researchTeam(s, p);
  if (rate <= 0) return;
  a.progress = Math.min(p.points, a.progress + rate);
  growAptitudes(staffAtWork(s, "scientist"), requirementOf(p), growth(s));
  if (a.progress < p.points) return;
  const base =
    (a.captiveId ? readyBase(s, a.baseId) : undefined) ??
    studyBase(s, p) ??
    readyBases(s).find((b) => b.id === staffAtWork(s, "scientist")[0]?.baseId) ??
    readyBases(s)[0];
  if (base) finish(s, a, p, base);
}

/** A base's engineers on the top of its queue: a share of a day's work, its materials, and what's finished. */
function workshopWork(s: GameState, base: Installation, share: number) {
  // Jobs done but waiting (a jet with no free hangar) try again.
  for (const a of engineeringQueue(s, base.id)) if (stalled(a)) unitDone(s, a, defOf(a)!, base);
  const a = topOfQueue(s, base.id);
  if (!a) return;
  const p = defOf(a)!;
  const team = teamOn(s, base, p);
  if (team.rate <= 0) return;
  // The work, carried on into the order's next unit when one is done.
  const gain = Math.min(team.rate * share, p.points * unitsOf(a) - a.progress);
  const spend = Math.round((p.cost * team.waste * gain) / p.points);
  if (spend > s.funds) {
    if (!a.short)
      addLog(
        s,
        `${base.name}: work on ${p.name.toLowerCase()} stops. No money for the materials.`,
        "bad",
      );
    a.short = true;
    return;
  }
  delete a.short;
  s.funds -= spend;
  a.progress += gain;
  while (a.progress >= p.points && s.projects.includes(a)) if (!unitDone(s, a, p, base)) break;
}

/** One unit of an engineering job is made: it goes where it goes, and the order is done when the last
 *  is. False if it has to wait (a jet with no hangar to go to). */
function unitDone(s: GameState, a: ActiveProject, p: ProjectDef, base: Installation): boolean {
  let lines: string[] | null = [];
  if (p.item) {
    // A job that uses up part of a sample: without the sample, it waits.
    // No room in storage: it waits on the bench (said once).
    if (itemSpace(p.item, p.yields ?? 1) > storageFree(s, base)) {
      if (!a.full)
        addLog(s, `${base.name}: ${p.name.toLowerCase()} waits. Storage is full.`, "bad");
      a.full = true;
      return false;
    }
    if (p.consumes && !useSample(base, p.needs!, p.consumes)) return false;
    delete a.full;
    addStock(base, p.item, p.yields ?? 1);
    lines.push(`${stockAt(base, p.item)} in the armoury.`);
  } else lines = complete(s, p, base);
  if (!lines) return false;
  const left = unitsOf(a) - 1;
  if (left > 0) {
    if (left === 1) delete a.count;
    else a.count = left;
    a.progress -= p.points;
    addLog(
      s,
      `${base.name}: one ${p.name.toLowerCase()} done, ${left} to go. ${lines.join(" ")}`,
      "good",
    );
    return true;
  }
  s.projects = s.projects.filter((x) => x !== a);
  post(s, {
    kind: "research",
    scene: "workshop",
    heading: "Workshops",
    title: `Engineering complete: ${p.name}`,
    body: [`At ${base.name}. ${p.findings}`, ...lines].join("\n\n"),
    regionId: base.regionId,
    pos: base.pos,
    refId: base.id, // engineering: "what's next" opens this base's workshops
  });
  return true;
}

/** A research topic is done: a short notice (what it opens), the findings left to its report. */
function finish(s: GameState, a: ActiveProject, p: ProjectDef, base: Installation) {
  if (!complete(s, p, base)) return; // waiting
  s.projects = s.projects.filter((x) => x !== a);
  const opened = (kind: ProjectKind) =>
    visibleProjects(s, kind).some((x) => x.requires.includes(p.id));
  const lines = [
    ...(opened("engineering") ? ["New item available in the workshop."] : []),
    ...(opened("research") ? ["New research available."] : []),
  ];
  // Dr. Lehmann says what it means while she is with us; otherwise the laboratory's plain notice.
  const word = advisorOf(s, "science") ? lehmannOn(p.id) : undefined;
  const notice = lines.length ? lines.join("\n") : "The report is in the research files.";
  post(s, {
    kind: "research",
    ...(word ? { speaker: "science" } : { scene: "lab", heading: "Laboratories" }),
    title: `Research complete: ${p.name}`,
    body: word ? `${word}\n\n${notice}` : notice,
    regionId: base.regionId,
    pos: base.pos,
  });
}

/** A finished project waiting on something (a jet with no free hangar). */
export const stalled = (a: ActiveProject) => {
  const p = defOf(a);
  return !!p && a.progress >= p.points;
};
