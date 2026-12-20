// The guidance (docs/design/story.md, "Guidance"): the prelude's coaching, in role, from the
// cardinal and Padova's two advisors. Guidance, never control: nothing is locked, nothing waits
// on it. Each step is a word from one of them when the player reaches a point where the game is
// hard to read (a screen opened for the first time, a goal met), and some leave secondary
// objectives on the list. An advisor who has left the Order says nothing. A step in the chain plays when the one before it
// is done, or a few days after it anyway, so a player who goes their own way isn't left
// waiting. The player can turn it off at the start (StoryState.guidance); the story's own
// beats (story.ts) play either way.
import { regionById } from "../../data/regions";
import type { ItemId } from "../../data/equipment";
import { post, type Advisor, type GameState, type Lead } from "../core/state";
import { advisorOf } from "../people/personnel";
import { DAY, HOUR } from "../core/time";
import { researched } from "../base/research";
import { stockAt, gearOf } from "../people/equipment";
import { countOf } from "../people/inventory";
import { templateById } from "./coverupTemplates";
import { AGNES } from "./bloodlines";
import type { Objective } from "./objectives";

/** Where the cardinal suggests the first informant. */
export const FRANCE = "france_benelux";
/** Padova's SIGINT centre covers Italy; a station anywhere else in Europe closes a gap. */
const PADOVA_REGION = "italy";
/** At least this long between two of his words, so they don't pile up. */
const GAP = 12 * HOUR;
/** A met goal stays on the list, ticked, this long at most. */
const TICK_SHOWN = 2 * DAY;

interface Goal {
  id: string;
  text: string;
  tip: string;
  done: (s: GameState) => boolean;
}

interface Step {
  id: string;
  /** The step before it in the chain: this one waits for it to have played. */
  after?: string;
  /** Plays when this holds (and `after` has played)... */
  ready: (s: GameState) => boolean;
  /** ...or this many days after `after` played, whatever the player has done. */
  orAfterDays?: number;
  /** Act I only (the rest can come at any time). */
  actOne?: boolean;
  /** Who says it (the cardinal if unset). An advisor who has left: the step passes in silence,
   *  unless `orCardinal`, when the cardinal says it in his own words (the body gets who speaks). */
  speaker?: Advisor;
  orCardinal?: boolean;
  title: string;
  body: (s: GameState, voice: Advisor | "cardinal") => string;
  goals?: Goal[];
}

const made = (s: GameState, item: ItemId) =>
  s.projects.some((p) => p.projectId === `make-${item}`) ||
  s.installations.some((i) => stockAt(i, item) > 0) ||
  s.agents.some((a) => countOf(gearOf(a), item) > 0);

/** A lead a team could be sent to: not a person to meet. */
const actionable = (l: Lead) => l.kind !== "source" && l.kind !== "double";
const firstLead = (s: GameState) =>
  s.leads.find((l) => l.via !== "volunteer" && actionable(l) && !l.missionId);

const GOALS: Record<string, Goal> = {
  station: {
    id: "station",
    text: "Build a SIGINT station elsewhere in Europe",
    tip: "Right-click land in another European region and choose New SIGINT station. A station collects in its region for the section.",
    done: (s) =>
      s.installations.some(
        (i) =>
          (i.kind === "sigint" || i.kind === "base") &&
          i.regionId !== PADOVA_REGION &&
          regionById(i.regionId)?.group === "Europe",
      ),
  },
  informant: {
    id: "informant",
    text: "Task the section: a source agent in France & Benelux",
    tip: "Intelligence (4): a source requirement. The section puts forward two candidates to meet.",
    done: (s) =>
      s.section.tasks.some((t) => t.kind === "source" && t.regionId === FRANCE) ||
      s.leads.some((l) => l.regionId === FRANCE && l.via !== "volunteer" && !actionable(l)) ||
      s.assets.some((a) => a.regionId === FRANCE),
  },
  suppressed: {
    id: "suppressed",
    text: "Convert two H&K 416s to suppressed rifles",
    tip: "Bases (1) › the base's Workshops. Each suppressed rifle is converted from a plain one in the base's stores.",
    done: (s) => made(s, "rifle-sd"),
  },
  archives: {
    id: "archives",
    text: "Research the Vatican Digital Archives",
    tip: "Research (3): Vatican Digital Archives I.",
    done: (s) =>
      researched(s, "archives-1") || s.projects.some((p) => p.projectId === "archives-1"),
  },
  biopsy: {
    id: "biopsy",
    text: "Have the workshop make a biopsy kit",
    tip: "Bases (1) › the base's Workshops. Issue it to an operator on any team that may meet her house.",
    done: (s) => made(s, "biopsy-kit"),
  },
};

const STEPS: Step[] = [
  {
    // Played with the briefing (story.ts), which sends us to the laboratory.
    id: "start",
    ready: () => false,
    actOne: true,
    title: "",
    body: () => "",
    goals: [GOALS.archives!],
  },
  {
    id: "science",
    after: "start",
    ready: (s) => seen(s, "research"),
    orAfterDays: 2,
    actOne: true,
    speaker: "science",
    title: "The laboratory",
    body: (s) =>
      `Hello! Anna Lehmann, head of research. Welcome to the laboratory. Mind the cables; we are still unpacking.\n\n` +
      `The short version: research is how we stop losing people. Everything we learn in here ends up in a magazine, a vest or a medic's bag, and I would like every one of your operators to come back through that door. We work in four fields: Biology, Psychology, Physics and Humanities. Each proposal lists the ones it draws on, so hire with that in mind. The right scientist in the right field saves weeks.\n\n` +
      `I would start with the Vatican Digital Archives. Eight hundred years of inquisitors' notes, and nobody has ever been able to search them properly. I suspect they knew more than we do, which is a little embarrassing for us, but useful.` +
      (advisorOf(s, "engineering")
        ? `\n\nYou should also meet Matteo Conti, who runs the workshops. Anything we work out, he builds.`
        : ""),
  },
  {
    id: "workshop",
    after: "science",
    ready: (s) => seen(s, "workshops"),
    orAfterDays: 2,
    actOne: true,
    speaker: "engineering",
    title: "The workshops",
    body: () =>
      `Matteo Conti. I keep the workshops running.\n\n` +
      `Here we can rapidly prototype new designs, improve our existing weapons and equipment, or build anything else for the mission.\n\n` +
      `Our projects fall into four broad categories: Ballistics, Avionics, Electronics and Chemistry. A ballistics expert will help build ammunition and weapons faster.\n\n` +
      `Some projects are to build new things, other projects are to improve existing items. May I suggest that if you intend to deploy an armed team into a European city, you convert some of your H&K 416 rifles into suppressed variants? ` +
      `You probably don't want to wake up the whole town.`,
    goals: [GOALS.suppressed!],
  },
  {
    id: "intel",
    after: "workshop",
    ready: (s) => met(s, "suppressed"),
    orAfterDays: 3,
    actOne: true,
    title: "Intelligence",
    body: () =>
      `Before I took this job, I ran the Order's intelligence branch. I know the work well, and I will be glad to advise you.\n\n` +
      `Agnes is an adversary like no other. It is safe to assume that she is the oldest, wisest, and most dangerous creature on Earth. She has tremendous resources and resolve.\n\n` +
      `The intelligence section works on tasks one at a time. You can tell them to work a specific target, or to build a pool of potential sources in a region. Each task draws on expertise in its own discipline: investigating leads, for example, leans heavily on counterintelligence.\n\n` +
      `To find her you will need every intelligence tool we have, from SIGINT to human sources. Find her before she finds us. Begin by building a network in France and Benelux. ` +
      `Also look at our SIGINT coverage and consider building another station in Europe.`,
    goals: [GOALS.informant!, GOALS.station!],
  },
  {
    id: "nest",
    ready: (s) => s.sites.some((x) => x.bloodline === AGNES && x.kind === "nest"),
    actOne: true,
    title: "Handle it quietly",
    body: (s) => {
      const nest = s.sites.find((x) => x.bloodline === AGNES && x.kind === "nest");
      return (
        `A nest of hers${nest ? ` in ${nest.city}` : ""}: the first of her people within our reach in a very long time. Send a small team, four operators in plain clothes with weapons they can hide, and handle it quietly.\n\n` +
        `Time your assault carefully. A strike by day risks exposing the team; a strike by night is dangerous, because they are awake and hunting.`
      );
    },
  },
  {
    id: "lead",
    ready: (s) => !!firstLead(s),
    actOne: true,
    title: "Reading a lead",
    body: (s) => {
      const l = firstLead(s);
      return (
        `The section has its first lead${l ? `, in ${l.city}` : ""}. Every lead carries the analysts' confidence estimate: the chance that it is real.\n\n` +
        `Every lead is time-sensitive, but it is sometimes worth the time to develop one further. The analysts may find that it is false and spare you the exposure.`
      );
    },
  },
  {
    id: "biopsy",
    ready: (s) => researched(s, "archives-1"),
    actOne: true,
    speaker: "science",
    orCardinal: true,
    title: "Bring one back",
    body: (_s, voice) =>
      (voice === "science"
        ? `I was up half the night with the Montségur registers. The inquisitors were so close! They described all of it correctly and had no way to explain any of it. We do. Bring me a piece of one and I can tell you what they are, and what puts them down for good.\n\nPlease be careful getting it. Whatever bit those guards in 1244 still bites.\n\n`
        : `The laboratory reports that the vampire condition appears to have a defined set of biological characteristics that can be studied and understood. They are requesting a tissue sample.\n\n`) +
      `Bring back a tissue sample using a biopsy kit, or a live specimen.`,
    goals: [GOALS.biopsy!],
  },
  {
    id: "month",
    ready: (s) => s.lastReport !== null,
    title: "The first month's accounts",
    body: () =>
      `The month's accounts are in the Ledger. The Holy See's stipend keeps a single base running and not much more. The rest comes from the regions, and depends on their support: it rises when we protect people, and falls when we fail them or when we are seen.\n\n` +
      `If the Order ends three months running in debt, the Holy See will close it. Manage your resources wisely.`,
  },
  {
    id: "coverup",
    ready: (s) => s.coverUps.some((c) => !!templateById(c.template)),
    title: "Keeping it quiet",
    body: () =>
      `Sometimes this war spills into public view. When it does, we may have a chance to change the story that is told about it.\n\n` +
      `Secrecy is the Order's most important armor. If it fails completely, everything we do becomes public and the war becomes an open one, on terms we do not choose. Protect it as much as you can.`,
  },
];

/** A goal met (noted the hour it first was, so it stays met). */
const met = (s: GameState, id: string) => s.story.guided[`goal:${id}`] !== undefined;
/** A screen the player has opened (noteVisit). */
const seen = (s: GameState, place: Place) => s.story.guided[`seen:${place}`] !== undefined;

/** The screens whose first opening an advisor answers. */
export type Place = "research" | "workshops";

/** The guidance's first step, with the briefing. */
export function startGuidance(s: GameState) {
  if (s.story.guidance) s.story.guided.start = s.time;
}

/** The player opened a screen: its advisor's word comes now, if it is due. */
export function noteVisit(s: GameState, place: Place) {
  if (seen(s, place)) return;
  s.story.guided[`seen:${place}`] = s.time;
  hourlyGuidance(s, true);
}

/** Hourly: the next word, if one is due; and goals met are noted. `now`: the player has just
 *  opened a screen, so the gap between two words doesn't hold it back. */
export function hourlyGuidance(s: GameState, now = false) {
  const g = s.story.guided;
  if (!s.story.guidance || s.story.exposed) return;
  for (const goal of Object.values(GOALS))
    if (g[`goal:${goal.id}`] === undefined && goal.done(s)) g[`goal:${goal.id}`] = s.time;
  const last = Math.max(...Object.entries(g).map(([k, t]) => (k.includes(":") ? -Infinity : t)));
  if (!now && s.time < last + GAP) return;
  for (const step of STEPS) {
    if (g[step.id] !== undefined || (step.actOne && s.story.act !== 1)) continue;
    const prior = step.after === undefined ? null : g[step.after];
    if (prior === undefined) continue;
    const due =
      step.ready(s) ||
      (prior !== null &&
        step.orAfterDays !== undefined &&
        s.time >= prior + step.orAfterDays * DAY);
    if (!due) continue;
    g[step.id] = s.time;
    const voice = step.speaker && advisorOf(s, step.speaker) ? step.speaker : "cardinal";
    if (step.speaker && voice === "cardinal" && !step.orCardinal) continue; // they have left us
    post(s, { kind: "story", speaker: voice, title: step.title, body: step.body(s, voice) });
    return; // one at a time
  }
}

/** The guidance's secondary objectives, in Act I only: each from its step until it is met and
 *  then the next step has played, or a couple of days have passed (so the tick shows a while). */
export function guidanceObjectives(s: GameState): Objective[] {
  const g = s.story.guided;
  if (!s.story.guidance || s.story.act !== 1) return [];
  const out: Objective[] = [];
  for (const step of STEPS) {
    if (g[step.id] === undefined || !step.goals) continue;
    const next = STEPS.find((x) => x.after === step.id);
    const moved = next && g[next.id] !== undefined;
    for (const goal of step.goals) {
      const at = g[`goal:${goal.id}`];
      if (at !== undefined && (moved || s.time >= at + TICK_SHOWN)) continue;
      out.push({
        text: goal.text,
        tip: goal.tip,
        optional: true,
        ...(at !== undefined ? { state: "done" as const } : {}),
      });
    }
  }
  return out;
}
