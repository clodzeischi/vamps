// The cardinal's guidance (docs/design/story.md, "Guidance"): Act I's coaching, in role.
// Guidance, never control: nothing is locked, nothing waits on it. Each step is a word from
// the cardinal when the player reaches a point where the game is hard to read, and some
// leave secondary objectives on the list. A step in the chain plays when the one before it
// is done, or a few days after it anyway, so a player who goes their own way isn't left
// waiting. The player can turn it off at the start (StoryState.guidance); the story's own
// beats (story.ts) play either way.
import { regionById } from "../../data/regions";
import type { ItemId } from "../../data/equipment";
import { post, type GameState, type Lead } from "../core/state";
import { DAY, HOUR } from "../core/time";
import { researched } from "../base/research";
import { stockAt, gearOf } from "../people/equipment";
import { countOf } from "../people/inventory";
import { templateById } from "./coverupTemplates";
import type { Objective } from "./objectives";

/** Where the cardinal sends us first: her trail goes cold in France. */
export const FRANCE = "france_benelux";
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
  title: string;
  body: (s: GameState) => string;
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
    text: "Build a SIGINT station in France & Benelux",
    tip: "Bases (1) › SIGINT stations: Build, then click France on the globe. A station collects in its region for the section.",
    done: (s) =>
      s.installations.some(
        (i) => (i.kind === "sigint" || i.kind === "base") && i.regionId === FRANCE,
      ),
  },
  informant: {
    id: "informant",
    text: "Task the section: an informant in France & Benelux",
    tip: "Intelligence (4): a source requirement. The section puts forward two candidates to meet.",
    done: (s) =>
      s.section.tasks.some((t) => t.kind === "source" && t.regionId === FRANCE) ||
      s.leads.some((l) => l.regionId === FRANCE && l.via !== "volunteer" && !actionable(l)) ||
      s.assets.some((a) => a.regionId === FRANCE),
  },
  suppressed: {
    id: "suppressed",
    text: "Convert two H&K 416s to suppressed rifles",
    tip: "Bases (H) › Workshops. The suppressed rifle is made from the plain one in the armoury.",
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
    tip: "Bases (H) › Workshops. Issue it to someone on any team that may meet her house.",
    done: (s) => made(s, "biopsy-kit"),
  },
};

const STEPS: Step[] = [
  {
    // Played with the briefing (story.ts), which gives the order itself.
    id: "france",
    ready: () => false,
    actOne: true,
    title: "",
    body: () => "",
    goals: [GOALS.station!, GOALS.informant!],
  },
  {
    id: "quiet",
    after: "france",
    ready: (s) => met(s, "station") && met(s, "informant"),
    orAfterDays: 8,
    actOne: true,
    title: "Working quietly",
    body: () =>
      `If we find a Perfecti nest, it will be in a European city: neighbours, cameras, and police who arrive within minutes. Gunfire there is a news story by morning, and a news story is how she learns our names.\n\n` +
      `Have the workshop at Padova convert two of our H&K 416s to suppressed rifles. A suppressed shot that drops its target leaves the team unseen and the rest of the nest asleep.`,
    goals: [GOALS.suppressed!],
  },
  {
    id: "research",
    after: "quiet",
    ready: (s) => met(s, "suppressed"),
    orAfterDays: 3,
    actOne: true,
    title: "The laboratory",
    body: () =>
      `Our scientists need direction as much as our analysts do. Begin with the Vatican Digital Archives: eight hundred years of the Order's files, most of them never read by anyone now alive. Whatever the Church learned at Montségur is in there.\n\n` +
      `The laboratory works the top of its queue first, and its lead scientist sets the pace for everyone else. Pick the lead to suit the work.`,
    goals: [GOALS.archives!],
  },
  {
    id: "lead",
    ready: (s) => !!firstLead(s),
    actOne: true,
    title: "Reading a lead",
    body: (s) => {
      const l = firstLead(s);
      return (
        `The section has its first lead${l ? `, in ${l.city}` : ""}. Read the confidence estimate as a probability, not a verdict: at 60%, four times in ten there is nothing there.\n\n` +
        `The section can develop a lead before we commit anyone, and each piece of evidence moves the estimate one way or the other. But the longer we watch, the likelier they are to notice and move. A raid on an empty building costs us little in plain clothes. In tactical kit it costs us the region's trust and our secrecy.`
      );
    },
  },
  {
    id: "posture",
    after: "lead",
    ready: (s) =>
      s.leads.some(
        (l) => actionable(l) && !l.missionId && regionById(l.regionId)?.group === "Europe",
      ),
    actOne: true,
    title: "Before the team goes",
    body: () =>
      `Before anyone goes, decide how they will look. What they carry sets their posture. Tactical kit wins gunfights and is noticed by everyone. Plainclothes, armed, attracts less attention and loses gunfights. Civilian clothes are for meetings, not fights.\n\n` +
      `In a European city, take the quieter option where the job allows it, and the suppressed rifles once the workshop has them.`,
  },
  {
    id: "biopsy",
    ready: (s) => researched(s, "archives-1"),
    actOne: true,
    title: "Bring one back",
    body: () =>
      `The archives tell us what the inquisitors could not test: whatever she is can be examined in a laboratory. For that we need tissue, and the workshop can now make the kits to take it.\n\n` +
      `When one of her house goes down, in torpor or destroyed, someone takes a sample before anyone burns the body. Burning makes sure it stays dead. A sample tells us what she is. Make sure every team that might meet the Perfecti has someone carrying a kit.`,
    goals: [GOALS.biopsy!],
  },
  {
    id: "month",
    ready: (s) => s.lastReport !== null,
    title: "The first month's accounts",
    body: () =>
      `The month's accounts are in the Ledger. The Holy See's stipend keeps Padova running and not much more. The rest comes from the regions, and depends on their support: it rises when we protect people, and falls when we fail them or when we are seen.\n\n` +
      `If the Order ends three months in debt, the Holy See will close it. Spend on what brings us closer to her.`,
  },
  {
    id: "coverup",
    ready: (s) => s.coverUps.some((c) => !!templateById(c.template)),
    title: "Keeping it quiet",
    body: () =>
      `Something has been seen that should not have been. A cover-up costs money, sometimes an operative's time, and can go wrong; left alone, the story spreads.\n\n` +
      `Secrecy is the Order's protection. If it fails completely, everything we do becomes public and the war becomes an open one, on terms we do not choose. Buy it back while it is cheap.`,
  },
];

/** A goal met (noted the hour it first was, so it stays met). */
const met = (s: GameState, id: string) => s.story.guided[`goal:${id}`] !== undefined;

/** The guidance's first step, with the briefing. */
export function startGuidance(s: GameState) {
  if (s.story.guidance) s.story.guided.france = s.time;
}

/** Hourly: the next word from the cardinal, if one is due; and goals met are noted. */
export function hourlyGuidance(s: GameState) {
  const g = s.story.guided;
  if (!s.story.guidance || s.story.exposed) return;
  for (const goal of Object.values(GOALS))
    if (g[`goal:${goal.id}`] === undefined && goal.done(s)) g[`goal:${goal.id}`] = s.time;
  const last = Math.max(
    ...Object.entries(g).map(([k, t]) => (k.startsWith("goal:") ? -Infinity : t)),
  );
  if (s.time < last + GAP) return;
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
    post(s, { kind: "story", speaker: "cardinal", title: step.title, body: step.body(s) });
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
