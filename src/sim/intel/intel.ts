// The intelligence section's work (docs/design/intelligence.md): targeting
// (look for signs of activity in a house or a region, which turns up leads)
// and investigating a lead (each piece of evidence builds or breaks its case,
// and some turn up follow-up leads). The queue that orders the work is
// sim/intel/section.ts. Analysts at every base work as one section, multiplied
// by one lead analyst; each kind of task leans on its own aptitudes.
//
// A lead is a sign of a real site, or of nothing. Its case's confidence is
// honest: the prior is the share of real leads from its discipline, and each
// piece of evidence moves it by the likelihood ratio it was drawn with, so a
// lead at 90% is wrong one time in ten. False leads are noise, never planted.
import { DISCIPLINE_BOOSTS, RESEARCH_EFFECTS } from "../../data/research";
import { fieldsFerals } from "../campaign/feeding";
import {
  APTITUDE_MIDDLE,
  POINTS_PER_DAY,
  type AnalystAptitude,
  type Requirement,
} from "../../data/aptitudes";
import { staffAtWork, staffLead } from "../people/personnel";
import { synergy } from "../base/building";
import { bloodlineById } from "../../data/bloodlines";
import { regionById } from "../../data/regions";
import { aptitude, growAptitudes, leadMultiplier, skillOn } from "../people/aptitudes";
import { sigintRates } from "../core/commands";
import { humintRates } from "./humint";
import { findNetSite, moveSite } from "./networks";
import { announceLead, composeLead, type LeadSource } from "./operations";
import { rng, type Rng } from "../core/rng";
import {
  addLog,
  post,
  type Discipline,
  type Evidence,
  type GameState,
  type IntelCase,
  type Lead,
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
  return Math.min(0.95, PRIOR[via] + (chrono ? RESEARCH_EFFECTS.chronobiology : 0) + sloppy);
}

/** Leads on a house that fields ferals: this much more often real. */
export const FERAL_LEADS = 0.1;

/** Points the section spends to turn up a lead, and to find a piece of evidence. */
export const FIND_POINTS = 6;
export const FIX_POINTS = 3;
/** OSINT works anywhere: its weight against a region's SIGINT and HUMINT collection. */
const OSINT_WEIGHT = 0.25;
/** How much a piece of evidence says (P(for | real)), by discipline, before CI. */
const DIAGNOSTIC: Record<Discipline, number> = { osint: 0.6, humint: 0.65, sigint: 0.7 };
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
 * What each kind of task leans on (user: "who should I put as lead?"), as a project's
 * requirement: the weights set the task's pace, and the lead analyst's aptitudes over 50
 * multiply the rest on exactly these. Each aptitude also does something in the work itself:
 * the disciplines decide what collection turns up (targeting, evidence), CI weighs evidence
 * (investigating) and vets candidates (sources: fewer of the house's doubles).
 */
export const TASK_SKILLS: Record<SectionTaskKind, Requirement> = {
  target: { osint: 0.35, sigint: 0.35, humint: 0.2, ci: 0.1 },
  source: { humint: 0.6, ci: 0.25, osint: 0.15 },
  lead: { ci: 0.5, sigint: 0.2, osint: 0.15, humint: 0.15 },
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

/** The section's points a day on a kind of task (or in general), and its skill on one aptitude (the
 *  lead's multiplier included). `leadId` asks what it would be with another lead. */
export function sectionPace(s: GameState, kind?: SectionTaskKind, leadId?: string) {
  const people = staffAtWork(s, "analyst");
  const lead = leadId ? people.find((p) => p.id === leadId) : staffLead(s, "analyst");
  const req = kind ? TASK_SKILLS[kind] : SECTION_REQ;
  const total = people.reduce(
    (t, p) => t + skillOn(req, p, lead) * (1 + synergy(installationById(s, p.baseId), "fusion")),
    0,
  );
  const boost = disciplineBoost(s);
  const on = (id: AnalystAptitude) =>
    people.length
      ? (people.reduce(
          (t, p) => t + aptitude(p, id) * (lead && lead.id !== p.id ? leadMultiplier(lead, id) : 1),
          0,
        ) /
          people.length) *
          (1 + (boost[id] ?? 0)) +
        (id === "ci" && s.research.done.includes("psychophysiology") ? RESEARCH_EFFECTS.ci : 0)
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

/** Operations in scope that nobody has found yet: what targeting can turn up. */
export const findable = (s: GameState, f: TargetScope): Operation[] => {
  const regions = new Set(findRegions(f));
  return s.operations.filter(
    (o) => !o.leadId && regions.has(o.regionId) && (f.kind === "region" || o.bloodline === f.id),
  );
};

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

/** The share of real leads Find turns up in a region: what each discipline would bring, weighted by how often it brings one. */
export function findOdds(s: GameState, regionId: string): number {
  const w = collection(s, regionId);
  const total = w.osint + w.humint + w.sigint;
  return total
    ? (w.osint * PRIOR.osint + w.humint * PRIOR.humint + w.sigint * PRIOR.sigint) / total
    : PRIOR.osint;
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
  const ops = s.operations.filter((o) => o.bloodline === house && !o.leadId);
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

const EVIDENCE: Record<Discipline, { for: string[]; against: string[] }> = {
  osint: {
    for: [
      "OSINT: a missing-person appeal from the same streets, three weeks old, and another from last month.",
      "OSINT: the company behind it was registered by a nominee director who fronts for forty others.",
      "OSINT: someone on a local forum asks why the ambulances there never use their sirens.",
    ],
    against: [
      "OSINT: nothing in the local press, the registries or the forums. The story doesn't hold together.",
      "OSINT: the business is what it says it is: accounts filed, reviews, a christening party in its photos.",
      "OSINT: the missing person turned up in another city, posting holiday pictures.",
    ],
  },
  humint: {
    for: [
      "HUMINT: our agent's contact in the police says the file was closed from above.",
      "HUMINT: a night porter remembers the same van, the same hours, and didn't want to say more.",
      "HUMINT: the parish priest has had three families ask him about the same address.",
    ],
    against: [
      "HUMINT: the police have no reports from there, and the neighbours sleep well.",
      "HUMINT: our agent's cousin works nights there and reports nothing unusual.",
      "HUMINT: the source who started this has told the same story about four other places.",
    ],
  },
  sigint: {
    for: [
      "SIGINT: a phone that only wakes after dark keeps calling a number we've seen before.",
      "SIGINT: burner handsets switch on together at the address, every night after midnight.",
      "SIGINT: a courier's phone we know stops there for an hour, twice a week.",
    ],
    against: [
      "SIGINT: no anomalies around the address; the phones there keep ordinary hours.",
      "SIGINT: the traffic that flagged it was a call-centre's night shift.",
      "SIGINT: the number at the heart of it belongs to a taxi firm, and nothing else.",
    ],
  },
};

/** How much one piece of evidence of a discipline says, with the section's CI. */
function diagnostic(s: GameState, disc: Discipline, pace = sectionPace(s)): number {
  const ci = Math.max(-1, Math.min(1, (pace.on("ci") - APTITUDE_MIDDLE) / APTITUDE_MIDDLE));
  return Math.max(
    DIAGNOSTIC_RANGE[0],
    Math.min(
      DIAGNOSTIC_RANGE[1],
      DIAGNOSTIC[disc] +
        CI_DIAGNOSTIC * ci +
        (disc === "sigint" && s.research.done.includes("cryptanalysis")
          ? RESEARCH_EFFECTS.cryptanalysis
          : 0),
    ),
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
    text: r.pick(EVIDENCE[disc][supports ? "for" : "against"]),
  };
  c.evidence.push(e);
  growAptitudes(staffAtWork(s, "analyst"), { [disc]: 0.5, ci: 0.5 });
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
  next.title = `Follow-up: ${next.title}`;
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
