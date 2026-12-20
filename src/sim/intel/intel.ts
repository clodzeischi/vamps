// The intelligence section's work (docs/design/intelligence.md): targeting
// (look for signs of activity in a house or a region, which turns up leads)
// and investigating a lead (each piece of evidence builds or breaks its case,
// and some turn up follow-up leads). The queue that orders the work is
// sim/intel/section.ts. Analysts at every base work as one section; each kind
// of task leans on its own aptitudes.
//
// A lead is a sign of a real site, or of nothing. Its case's confidence is
// honest: the prior is the share of real leads from its discipline, and each
// piece of evidence moves it by the likelihood ratio it was drawn with, so a
// lead at 90% is wrong one time in ten. False leads are noise, never planted.
import { priorFactor } from "../campaign/fronts";
import { DISCIPLINE_BOOSTS, RESEARCH_EFFECTS } from "../../data/research";
import { fieldsFerals } from "../campaign/feeding";
import {
  APTITUDE_MIDDLE,
  POINTS_PER_DAY,
  type AnalystAptitude,
  type Requirement,
} from "../../data/aptitudes";
import { staffAtWork } from "../people/personnel";
import { synergy } from "../base/building";
import { bloodlineById } from "../../data/bloodlines";
import { regionById } from "../../data/regions";
import { aptitude, growAptitudes, growth, skillOn } from "../people/aptitudes";
import { sigintRates } from "../core/commands";
import { humintRates } from "./humint";
import { findNetSite, moveSite } from "./networks";
import { announceLead, composeLead, isAlarm, type LeadSource } from "./operations";
import { rng, type Rng } from "../core/rng";
import {
  addLog,
  post,
  type Discipline,
  type Evidence,
  type GameState,
  type IntelCase,
  type Lead,
  type LeadKind,
  type Operation,
  type SectionTaskKind,
  type TargetScope,
  LeadVia,
  leadById,
  installationById,
} from "../core/state";

/** Share of leads that are real, by how they came: the prior every case starts from. */
export const PRIOR: Record<LeadVia, number> = {
  osint: 0.3,
  humint: 0.55,
  volunteer: 0.6,
  sigint: 0.75,
  /** Open war: it happened in front of the cameras. */
  news: 0.95,
};
/** The share of leads that are real, with research: Chronobiology sharpens SIGINT and OSINT. */
export function priorOf(s: GameState, via: LeadVia, house?: string): number {
  const chrono =
    s.research.done.includes("pattern-analysis") && (via === "sigint" || via === "osint");
  // A starving house is sloppy: what we hear of it is real more often.
  const sloppy = house && fieldsFerals(s, house) ? FERAL_LEADS : 0;
  // The counterintelligence front feeds our collection noise (sim/campaign/fronts.ts).
  const ci = via === "sigint" || via === "osint" ? priorFactor(s) : 1;
  return Math.min(0.95, (PRIOR[via] + (chrono ? RESEARCH_EFFECTS.chronobiology : 0) + sloppy) * ci);
}

/** Leads on a house that fields ferals: this much more often real. */
export const FERAL_LEADS = 0.1;

/** Points the section spends to turn up a lead, and to find a piece of evidence. */
export const FIND_POINTS = 6;
export const FIX_POINTS = 3;
/** OSINT works anywhere: its weight against a region's SIGINT and HUMINT collection. */
const OSINT_WEIGHT = 0.25;
/** How much a piece of evidence says (P(for | real)), by discipline, before CI. */
const DIAGNOSTIC: Record<Discipline, number> = { osint: 0.6, humint: 0.65, sigint: 0.8 };
/** CI at 100 adds this much to it (at 0, takes it away); the bounds. */
const CI_DIAGNOSTIC = 0.15;
const DIAGNOSTIC_RANGE: [number, number] = [0.55, 0.9];
/** A case has this much to find; after it, there is nothing more to learn. */
export const MAX_EVIDENCE = 8;
/** A piece of evidence for the case turns up a follow-up lead this often. */
const FOLLOW_UP_CHANCE = 0.2;
/** Watching a real site while we fix its lead: the extra daily chance it notices and moves. */
const WATCH_MOVE = 0.03;

/** Every analyst's four aptitudes count alike toward the section's general pace. */
const SECTION_REQ: Requirement = { osint: 0.25, humint: 0.25, sigint: 0.25, ci: 0.25 };

/**
 * What each kind of task leans on, as a project's requirement: the weights set the task's
 * pace from each analyst's aptitudes. Each aptitude also does something in the work itself:
 * the disciplines decide what collection turns up (targeting, evidence), CI weighs evidence
 * (investigating) and vets candidates (sources: fewer of the house's doubles).
 */
export const TASK_SKILLS: Record<SectionTaskKind, Requirement> = {
  target: { osint: 0.35, sigint: 0.35, humint: 0.2, ci: 0.1 },
  source: { humint: 0.6, ci: 0.25, osint: 0.15 },
  lead: { ci: 0.5, sigint: 0.2, osint: 0.15, humint: 0.15 },
  // Records and publications; CI vets who turns up (user: HUMINT is for running agents).
  talent: { osint: 0.8, ci: 0.2 },
};

/** What research adds to each discipline's productivity (DISCIPLINE_BOOSTS), summed. */
export function disciplineBoost(s: GameState): Partial<Record<AnalystAptitude, number>> {
  const out: Partial<Record<AnalystAptitude, number>> = {};
  for (const [topic, b] of Object.entries(DISCIPLINE_BOOSTS))
    if (s.research.done.includes(topic))
      for (const [d, v] of Object.entries(b))
        out[d as AnalystAptitude] = (out[d as AnalystAptitude] ?? 0) + v;
  return out;
}

/** The section's points a day on a kind of task (or in general), and its skill on one aptitude. */
export function sectionPace(s: GameState, kind?: SectionTaskKind) {
  const people = staffAtWork(s, "analyst");
  const req = kind ? TASK_SKILLS[kind] : SECTION_REQ;
  const total = people.reduce(
    (t, p) => t + skillOn(req, p) * (1 + synergy(installationById(s, p.baseId), "fusion")),
    0,
  );
  const boost = disciplineBoost(s);
  const on = (id: AnalystAptitude) =>
    people.length
      ? (people.reduce((t, p) => t + aptitude(p, id), 0) / people.length) * (1 + (boost[id] ?? 0))
      : 0;
  return { analysts: people.length, rate: POINTS_PER_DAY * (total / APTITUDE_MIDDLE), on };
}

// ---------------------------------------------------------------------------
// Cases and confidence
// ---------------------------------------------------------------------------

export function openCase(s: GameState, real: boolean, prior: number): IntelCase {
  const c: IntelCase = { id: `case-${s.nextId++}`, real, prior, evidence: [] };
  s.cases.push(c);
  return c;
}

export const caseOf = (s: GameState, lead: Lead): IntelCase | undefined =>
  s.cases.find((c) => c.id === lead.caseId);

/** The honest chance a case is real, from its prior and its evidence. */
export function posterior(c: IntelCase): number {
  const odds = (c.prior / (1 - c.prior)) * c.evidence.reduce((t, e) => t * e.lr, 1);
  return odds / (1 + odds);
}

/** What the player is shown: the chance the lead is real. */
export const confidence = (s: GameState, lead: Lead): number => {
  const c = caseOf(s, lead);
  return c ? posterior(c) : 1;
};

/** The truth, for the sim only. */
export const isReal = (s: GameState, lead: Lead): boolean => caseOf(s, lead)?.real ?? true;

/** Channels that can't tell real activity from noise send some noise too: after a real lead with
 *  prior p, a noise lead by the same channel with chance (1 − p) / p, so p stays the true share. */
export function maybeNoise(s: GameState, via: LeadVia, regionId: string, house?: string) {
  const p = priorOf(s, via, house);
  if (rng(s).chance((1 - p) / p)) noiseLead(s, via, regionId);
}

/** A lead about nothing: a story that sounds like the real thing, in a city of the region. */
export function noiseLead(
  s: GameState,
  via: LeadVia,
  regionId: string,
  near?: { city: string; pos: { lat: number; lon: number } },
): Lead {
  const c = openCase(s, false, priorOf(s, via));
  const lead = composeLead(s, noiseSource(s, regionId, near), via, c.id);
  announceLead(s, lead);
  return lead;
}

function noiseSource(
  s: GameState,
  regionId: string,
  near?: { city: string; pos: { lat: number; lon: number } },
): LeadSource {
  const r = rng(s);
  if (near)
    return {
      op: null,
      regionId,
      city: near.city,
      pos: { lat: near.pos.lat + r.real(-0.1, 0.1), lon: near.pos.lon + r.real(-0.1, 0.1) },
    };
  const region = regionById(regionId)!;
  const city = region.cities.length
    ? r.pick(region.cities.slice(0, 6))
    : { name: region.name, ...region.label };
  return {
    op: null,
    regionId,
    city: city.name,
    pos: { lat: city.lat + r.real(-0.2, 0.2), lon: city.lon + r.real(-0.2, 0.2) },
  };
}

// ---------------------------------------------------------------------------
// Find
// ---------------------------------------------------------------------------

/** Where a targeting task looks: a house's homelands, or one region. */
export function findRegions(f: TargetScope): string[] {
  if (f.kind === "region") return regionById(f.id) ? [f.id] : [];
  return bloodlineById(f.id)?.homeRegions ?? [];
}

/** Operations in scope that nobody has found yet: what targeting can turn up (a feeding comes as an alarm). */
export const findable = (s: GameState, f: TargetScope): Operation[] => {
  const regions = new Set(findRegions(f));
  return s.operations.filter(
    (o) =>
      !o.leadId &&
      !isAlarm(o) &&
      regions.has(o.regionId) &&
      (f.kind === "region" || o.bloodline === f.id),
  );
};

/** How long before a feeding we hear of it, hours (user, 2026-12-20): a couple at least, from the
 *  news and the emergency services; more with a SIGINT station on the region (or next door), a
 *  high-tier source there, sharper analysts, and Chronobiology. */
export const ALARM = {
  base: 2,
  /** Per unit of SIGINT collection weight: a station of its own (0.6) gives 12. */
  sigint: 20,
  /** A source of ours in the region who hears things. */
  humint: 6,
  /** The section's open sources, anywhere. */
  osint: 3,
  research: 1.25,
  max: 30,
} as const;

export function alarmHours(s: GameState, regionId: string): number {
  const pace = sectionPace(s);
  const k = (id: AnalystAptitude) => pace.on(id) / APTITUDE_MIDDLE;
  const sig = sigintRates(s).get(regionId) ?? 0;
  const hum = (humintRates(s).get(regionId) ?? 0) > 0 ? 1 : 0;
  const h =
    ALARM.base +
    ALARM.sigint * sig * k("sigint") +
    ALARM.humint * hum * k("humint") +
    ALARM.osint * k("osint");
  const chrono = s.research.done.includes("pattern-analysis") ? ALARM.research : 1;
  return Math.min(ALARM.max, h * chrono);
}

/** What a discipline can do in a region: its collection weight (OSINT always; SIGINT with a station in
 *  or next to it; HUMINT with assets there), times the section's aptitude for it. */
export function collection(
  s: GameState,
  regionId: string,
  pace = sectionPace(s),
): Record<Discipline, number> {
  const sig = sigintRates(s).get(regionId) ?? 0;
  const hum = humintRates(s).get(regionId) ?? 0;
  const k = (id: AnalystAptitude) => pace.on(id) / APTITUDE_MIDDLE;
  return { osint: OSINT_WEIGHT * k("osint"), humint: hum * k("humint"), sigint: sig * k("sigint") };
}

/** A discipline, in proportion to what it can do here (OSINT if nothing can). */
function pickDiscipline(r: Rng, w: Record<Discipline, number>): Discipline {
  const items = (Object.entries(w) as [Discipline, number][]).filter(([, v]) => v > 0);
  return items.length ? r.weighted(items) : "osint";
}

/** Targeting turns up one lead in the scope: a sign of an operation nobody has found, or noise. Where
 *  nothing is going on, nothing turns up. */
export function findOne(s: GameState, scope: TargetScope): Lead | null {
  const r = rng(s);
  const ops = findable(s, scope);
  if (!ops.length) return null;
  // Forensic epidemiology: a starving house leaves bodies in the public record.
  const epi = s.research.done.includes("forensic-epidemiology");
  const op = r.weighted(
    ops.map((o) => [o, epi && o.kind === "feeding" ? RESEARCH_EFFECTS.epidemiology : 1] as const),
  );
  const disc = pickDiscipline(r, collection(s, op.regionId));
  const via: LeadVia = disc;
  if (r.chance(priorOf(s, via, op.bloodline))) {
    const c = openCase(s, true, priorOf(s, via, op.bloodline));
    const lead = composeLead(
      s,
      { op, regionId: op.regionId, city: op.city, pos: op.pos },
      via,
      c.id,
    );
    announceLead(s, lead);
    return lead;
  }
  return noiseLead(s, via, op.regionId);
}

/** Forensic genetic genealogy: a sample of a house brought home may name a relative, a HUMINT lead on
 *  one of its operations nobody has found yet. */
export function genealogyLead(s: GameState, house: string): Lead | null {
  if (!s.research.done.includes("genealogy")) return null;
  return rng(s).chance(RESEARCH_EFFECTS.genealogy) ? houseLead(s, house, "humint") : null;
}

/** Tracking tags: a released thrall goes home, and may lead us to one of its house's operations. */
export function tagLead(s: GameState, house: string): Lead | null {
  if (!s.research.done.includes("tracking-tags")) return null;
  return rng(s).chance(RESEARCH_EFFECTS.trackingTag) ? houseLead(s, house, "sigint") : null;
}

/** A real lead on one of the house's operations nobody has found yet, if it has one. */
function houseLead(s: GameState, house: string, via: LeadVia): Lead | null {
  const ops = s.operations.filter((o) => o.bloodline === house && !o.leadId && !isAlarm(o));
  if (!ops.length) return null;
  const op = rng(s).pick(ops);
  const c = openCase(s, true, priorOf(s, via));
  const lead = composeLead(s, { op, regionId: op.regionId, city: op.city, pos: op.pos }, via, c.id);
  announceLead(s, lead);
  return lead;
}

// ---------------------------------------------------------------------------
// Fix: evidence, follow-ups
// ---------------------------------------------------------------------------

/** What a discipline finds for or against a lead, by what the lead is about: a person to take, a
 *  person who wants to talk, a site, material to recover, someone held, a hunt coming. Each line
 *  fits every story of its kind (operations.ts TEMPLATES), so a gallery never turns up a missing person. */
type Lines = { for: string[]; against: string[] };
const EVIDENCE: Record<Exclude<LeadKind, "double">, Record<Discipline, Lines>> = {
  capture: {
    sigint: {
      for: [
        "the target's phone goes dark every night at the same hour, and wakes near the same address.",
        "the target's handset calls a number we have tied to another of the house's operations.",
      ],
      against: [
        "the target's phone keeps ordinary hours: work, home, a sister's on Sundays.",
        "the number in the first report isn't the target's. It belongs to a taxi firm.",
      ],
    },
    humint: {
      for: [
        "a colleague says the target stopped eating with the others months ago, and asks for nights.",
        "our agent watched the target hand a cool-box to a car with no plates.",
      ],
      against: [
        "the target's colleagues describe a tired man with two jobs and a sick wife.",
        "the source who named the target has a grudge against him over money.",
      ],
    },
    osint: {
      for: [
        "the target's social media stops last year; his old accounts were deleted in one night.",
        "the target's employer shares a nominee director with two companies we already watch.",
      ],
      against: [
        "the target's life is all online: a football club, a daughter's wedding, daytime photographs.",
        "the target's employer is what it says it is: accounts filed, reviews, vans out in daylight.",
      ],
    },
  },
  source: {
    sigint: {
      for: [
        "someone else is interested in the source: their number was looked up from a handset we tie to the house.",
        "the source's phone was near an address we already watch on the night they describe.",
      ],
      against: [
        "the source's phone was nowhere near the place they describe, that night or any other.",
        "the source's calls show nothing out of the way: work, family, a takeaway.",
      ],
    },
    humint: {
      for: [
        "people who know the source call them level-headed, and their account has details we never released.",
        "a second witness, unprompted, tells the source's story with the same details.",
      ],
      against: [
        "the source has told the same story about four other places, to anyone who will listen.",
        "the source's family says it began after a bad divorce, and the details change with each telling.",
      ],
    },
    osint: {
      for: [
        "what the source describes matches a police log entry from the same night.",
        "the people the source names exist, and two of them have since dropped out of sight.",
      ],
      against: [
        "the source posts a story like this on a conspiracy forum every few weeks.",
        "the person the source says was taken is posting holiday pictures from another city.",
      ],
    },
  },
  surveillance: {
    sigint: {
      for: [
        "burner handsets switch on together at the site, every night after midnight.",
        "a courier's phone we know stops at the site for an hour, twice a week.",
      ],
      against: [
        "the phones at the site keep office hours, and nothing connects there at night.",
        "the night traffic that flagged the site is a cleaning firm's shift.",
      ],
    },
    humint: {
      for: [
        "a night porter across the road remembers the same van at the same hours, and didn't want to say more.",
        "a neighbour says deliveries come only after dark, and nobody is ever seen leaving.",
      ],
      against: [
        "our agent got inside on a pretext: staff, customers, daylight, nothing out of place.",
        "the neighbours know the owner by sight, from the café at lunchtime.",
      ],
    },
    osint: {
      for: [
        "the site's owner is a nominee director who fronts for forty other companies.",
        "planning records show the site's basement extended twice, without a permit.",
      ],
      against: [
        "the site's business is what it says it is: accounts filed, reviews, an opening party in its photos.",
        "the money that flagged the site is a refinanced bank loan, all on the public record.",
      ],
    },
  },
  recovery: {
    sigint: {
      for: [
        "someone keeps querying the case number from outside the police network.",
        "a handset we tie to the house has called the building holding the material twice today.",
      ],
      against: [
        "nobody outside the police has shown any interest in the case.",
        "the chatter that flagged it was two journalists comparing notes on a hoax.",
      ],
    },
    humint: {
      for: [
        "a clerk who has seen the material says nobody in the building wants to touch it.",
        "our agent's contact in the police says the file is being closed from above.",
      ],
      against: [
        "our agent's contact has seen the file: an ordinary death, an ordinary report.",
        "the clerk says the material has been explained, and the explanation holds.",
      ],
    },
    osint: {
      for: [
        "the coroner's public schedule shows the case moved twice, and the pathologist replaced.",
        "posts about it on local forums keep vanishing within the hour.",
      ],
      against: [
        "the local press reported it in full: a known cause, a named suspect, no mystery.",
        "the story began on a hoax site, and its pictures are years old.",
      ],
    },
  },
  rescue: {
    sigint: {
      for: [
        "the missing person's phone registers on the same block every night, and nowhere by day.",
        "handsets we tie to the house were on that block the night the person went missing.",
      ],
      against: [
        "the missing person's phone has been used in another city, to call home.",
        "the signal that flagged it is a handset sold on second-hand, nothing to do with the case.",
      ],
    },
    humint: {
      for: [
        "a neighbour saw someone matching the description taken into the building, and never saw them leave.",
        "the parish priest has had three families ask him about the same address.",
      ],
      against: [
        "the family has heard from the missing person: a quarrel, a new partner, a long way away.",
        "the local police know the case: a runaway with a history, seen since.",
      ],
    },
    osint: {
      for: [
        "two more missing-person appeals from the same streets, one three weeks old, one from last month.",
        "the building the missing person was last tied to was sold last month, for cash, through a shell.",
      ],
      against: [
        "the missing person turned up in another city, posting holiday pictures.",
        "the appeal was withdrawn yesterday. The family thanks everyone who shared it.",
      ],
    },
  },
  feeding: {
    sigint: {
      for: [
        "dozens of handsets that have never met are converging on the same few streets.",
        "a number we tie to the house is booking cars to the same district for the same night.",
      ],
      against: [
        "the traffic around the district is a festival's: tickets, taxis, nothing after dark.",
        "the party in the chatter is a wedding. The caterers' phones say so.",
      ],
    },
    humint: {
      for: [
        "the shelters say the homeless are leaving the district, saying it isn't safe at night.",
        "a landlord says strangers paid cash for every vacant flat on two streets.",
      ],
      against: [
        "the local police know the area well and see nothing building.",
        "the rumour started with one frightened man, and has gone no further.",
      ],
    },
    osint: {
      for: [
        "missing-person reports from the district have tripled in two weeks, with almost no press.",
        "short lets on the same streets were all booked for one night, by new accounts.",
      ],
      against: [
        "the missing-person figures are ordinary for the season, once duplicates are taken out.",
        "the event everyone is talking about is a council-licensed street fair.",
      ],
    },
  },
};

/** How much one piece of evidence of a discipline says, with the section's CI. */
function diagnostic(s: GameState, disc: Discipline, pace = sectionPace(s)): number {
  const ci = Math.max(-1, Math.min(1, (pace.on("ci") - APTITUDE_MIDDLE) / APTITUDE_MIDDLE));
  return Math.max(
    DIAGNOSTIC_RANGE[0],
    Math.min(DIAGNOSTIC_RANGE[1], DIAGNOSTIC[disc] + CI_DIAGNOSTIC * ci),
  );
}

/** One more piece of evidence on the lead's case, drawn from the truth with the odds it is weighed by. */
export function addEvidence(s: GameState, lead: Lead): Evidence | null {
  const c = caseOf(s, lead);
  if (!c || c.evidence.length >= MAX_EVIDENCE) return null;
  const r = rng(s);
  const pace = sectionPace(s);
  const disc = pickDiscipline(r, collection(s, lead.regionId, pace));
  const d = diagnostic(s, disc, pace);
  const supports = r.chance(c.real ? d : 1 - d);
  const e: Evidence = {
    at: s.time,
    disc,
    supports,
    lr: supports ? d / (1 - d) : (1 - d) / d,
    text: `${disc.toUpperCase()}: ${r.pick(EVIDENCE[lead.kind === "double" ? "source" : lead.kind][disc][supports ? "for" : "against"])}`,
  };
  c.evidence.push(e);
  growAptitudes(staffAtWork(s, "analyst"), { [disc]: 0.5, ci: 0.5 }, growth(s));
  const follow = s.research.done.includes("advanced-signals")
    ? RESEARCH_EFFECTS.followUps
    : FOLLOW_UP_CHANCE;
  if (supports && r.chance(follow)) followUp(s, lead, c);
  return e;
}

/** A thread off the same case: another way in to the same site (or the same nothing). */
function followUp(s: GameState, lead: Lead, c: IntelCase) {
  const op = s.operations.find((o) => o.id === lead.opId) ?? null;
  const via = lead.via;
  const src: LeadSource =
    op && c.real
      ? {
          op,
          regionId: op.regionId,
          city: op.city,
          pos: { lat: op.pos.lat + 0.03, lon: op.pos.lon - 0.03 },
        }
      : noiseSource(s, lead.regionId, { city: lead.city, pos: lead.pos });
  const kinds = (["capture", "source", "surveillance", "recovery"] as const).filter(
    (k) => k !== lead.kind,
  );
  const next = composeLead(s, src, via, c.id, rng(s).pick(kinds));
  // No colon of its own: a result's title puts one before it ("Contact: …").
  next.title = `${next.title} (follow-up)`;
  announceLead(s, next);
}

/** Why the section can't investigate this lead, or null. */
export function investigateBlocker(s: GameState, leadId: string): string | null {
  const lead = leadById(s, leadId);
  if (!lead) return "That lead has gone cold.";
  const c = caseOf(s, lead);
  if (!c) return "There is no case to build on this one.";
  if (c.evidence.length >= MAX_EVIDENCE) return "Nothing more to learn without going there.";
  if (lead.missionId) return "A team is on it.";
  return null;
}

/** Takes these leads out of the section's queue (gone cold, dropped, a team sent, a file opened). */
export function dropLeadTasks(s: GameState, leadIds: Iterable<string>) {
  const ids = new Set(leadIds);
  s.section.tasks = s.section.tasks.filter((t) => t.kind !== "lead" || !ids.has(t.leadId));
}

/** Drops a lead the player has judged false (or not worth it). Nothing is lost if it was noise. */
export function discardLead(s: GameState, leadId: string): string | null {
  const lead = leadById(s, leadId);
  if (!lead) return "That lead has gone cold.";
  if (lead.missionId) return "A team is on it.";
  s.leads = s.leads.filter((l) => l !== lead);
  dropLeadTasks(s, [leadId]);
  addLog(s, `Lead dropped: ${lead.title}.`);
  return null;
}

/** We are watching a real site: it may notice, and move. Its leads go cold; clues found are kept. */
export function watched(s: GameState, lead: Lead) {
  const op = s.operations.find((o) => o.id === lead.opId);
  const found = findNetSite(s, op?.siteId);
  if (!op || !found || found.site.raided || !rng(s).chance(WATCH_MOVE)) return;
  coldCase(
    s,
    op,
    `${lead.city}: our surveillance was detected. The ${found.site.kind} has relocated, and the lead is cold.`,
  );
  moveSite(s, found.site, found.bloodline);
}

function coldCase(s: GameState, op: Operation, why: string) {
  const ids = new Set(s.leads.filter((l) => l.opId === op.id && !l.missionId).map((l) => l.id));
  s.leads = s.leads.filter((l) => !ids.has(l.id));
  dropLeadTasks(s, ids);
  op.handled = true;
  post(s, {
    kind: "info",
    title: "A lead has gone cold",
    body: why,
    regionId: op.regionId,
    pos: op.pos,
  });
}
