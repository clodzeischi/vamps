// HUMINT sources as relationships (docs/design/covert.md, "Sources").
//
// A source is a person on the map with a file: who they are, their pattern of
// life, what they can see (the den tree they sit near), where they stand on the
// houses and on us, and why they would help. Most of it is unknown when the
// file is opened. A handler meets them, one job at a time (run like a cover-up:
// one operative, a day or two): the first meeting fills in the file, the second
// brings a little intel and a better read, from the third the pitch, then
// debriefs for as long as they last. A double reads as anyone else until a good
// meeting catches it, and its trap can spring at any meeting after the first.
//
// Contacts come from source leads (openFile) and from looking for someone in
// the periphery of a known nest or den (lookForSource).
//
// Informants come in two tiers, never shown (sourceTier, by who they are). A
// low-tier one (a porter, a nurse) has seen one nest and tells it at the first
// good meeting; recruiting them buys nothing more. A high-tier one (a detective,
// a physician, a councillor) sees a den tree for as long as they last, finds
// another when theirs falls, and reports operations as they are planned.
import { type OperatorAptitude } from "../../data/aptitudes";
import { BLOODLINES, bloodlineById } from "../../data/bloodlines";
import { isDestroyed, ownerOf } from "../campaign/bloodlines";
import { exposeBase, TAKEN_EXPOSURE_DAYS } from "../campaign/fronts";
import { changeSecrecy } from "../campaign/secrecy";
import { distanceNm } from "../core/geo";
import { rng, type Rng } from "../core/rng";
import {
  addLog,
  agentName,
  installationById,
  leadById,
  post,
  type Agent,
  type CoverUp,
  type CovertResult,
  type GameState,
  type Lead,
  remember,
} from "../core/state";
import { DAY } from "../core/time";
import { skillChance, teamSkill } from "../people/skill";
import { dropLeadTasks, openCase } from "./intel";
import { isAlarm, surfaceLead } from "./operations";
import type { Tier, Weights } from "./judged";
import {
  ASSET_KINDS,
  assetFee,
  hasAsset,
  newPerson,
  RATLINE_ESCAPE,
  FACILITATOR_FEE,
  HIGH_INFORMANTS,
  removeAsset,
  sourceTier,
  US_STANCES,
  withArticle,
  type Asset,
  type AssetKind,
  type Motive,
  type UsStance,
  type VampStance,
} from "./humint";
import { addClues, findNetSite, networkOf, revealSite } from "./networks";

export type Purpose = "intro" | "develop" | "pitch" | "debrief";

/** Meetings held before the pitch can be made. */
export const PITCH_AFTER = 2;
/** Days a source needs between debriefs to have something new. */
export const INTEL_GAP_DAYS = 10;
/** A contact nobody meets for this long goes cold. */
export const CONTACT_COLD_DAYS = 30;
/** An agent nobody meets for this long starts to drift (a step toward us lost about once a month). */
export const AGENT_DRIFT_DAYS = 45;
const DRIFT_RATE = 1 / 30;
/** Daily chance a frightened agent who doesn't much like us is turned by the house (silently). */
const TURN_RATE = 1 / 150;
/** A double's trap springs at this meeting, if it hasn't been caught. */
const SPRING: Record<Purpose, number> = { intro: 0, develop: 0.35, pitch: 0.6, debrief: 0.4 };
/** A good meeting with a double catches it on an Insight roll against this (easier by this when we know their habits). */
const CATCH_DIFFICULTY = 55;
const CATCH_HABITS = 10;
/** A good first or second meeting moves them a step toward us this often. */
const WARM = 0.4;
/** A severe failure: they walk away, and may talk. */
const WALK_SHARE = 0.4;
/** Looking for a source near a site: cost, days. A meeting: cost and days by purpose. */
export const SPOT_COST = 8_000;
export const SPOT_DAYS = 3;
const MEETING: Record<Purpose, { cost: number; days: number }> = {
  intro: { cost: 4_000, days: 2 },
  develop: { cost: 4_000, days: 1 },
  pitch: { cost: 6_000, days: 1 },
  debrief: { cost: 3_000, days: 1 },
};
/** A meeting arranged and not yet authorised lapses after this. */
const OFFER_DAYS = 3;

/** What each motive tests in a meeting, and how it shows in the text (docs/design/covert.md, hint vocabulary). */
const MOTIVES: Record<Motive, { stat: OperatorAptitude; name: string; hint: string }> = {
  faith: {
    stat: "faith",
    name: "Faith: they believe the Church should be doing this",
    hint: "They talk about their faith, and about what they have seen and cannot confess to anyone.",
  },
  money: {
    stat: "insight",
    name: "Money",
    hint: "They want to know what it pays, and the price moves every time we talk.",
  },
  grievance: {
    stat: "combat",
    name: "Grievance: they lost someone to them",
    hint: "They lost someone to them and want it answered. They respect strength, not talk.",
  },
  fear: {
    stat: "tradecraft",
    name: "Fear: they want protection",
    hint: "They are frightened of being watched: the cameras, their phone, a car outside the house.",
  },
};
export const motiveName = (m: Motive) => MOTIVES[m].name;

const TIER_HINTS: Record<Tier, string> = {
  easy: "They are keen.",
  routine: "",
  hard: "They are wary, and have been let down before.",
  "very-hard": "They want nothing to do with us.",
};

const VAMP_WORDS: Record<VampStance, string> = {
  unaware: "Unaware: has not noticed anything",
  uneasy: "Uneasy: has noticed things that don't add up",
  afraid: "Afraid: knows enough to be frightened",
  theirs: "Theirs: works for the house",
};
const US_WORDS: Record<UsStance, string> = {
  hostile: "Hostile",
  wary: "Wary",
  open: "Open",
  committed: "Committed",
};
export const vampWords = (v: VampStance) => VAMP_WORDS[v];
export const usWords = (u: UsStance) => US_WORDS[u];

const step = (u: UsStance, by: number): UsStance | null => {
  const i = US_STANCES.indexOf(u) + by;
  return i < 0 ? null : US_STANCES[Math.min(US_STANCES.length - 1, i)]!;
};
/** A double is caught when our reading of them says so. */
export const isCaught = (a: Asset) => a.read.vamps === "theirs";

// ---------------------------------------------------------------------------
// Access: the den tree a person in the periphery can see
// ---------------------------------------------------------------------------

/** The den over a network site (a nest's parent, or the den itself). */
function denOver(
  s: GameState,
  netId: string | undefined,
): { bloodline: string; denId: string } | null {
  const f = findNetSite(s, netId);
  if (!f) return null;
  if (f.site.kind === "den") return { bloodline: f.bloodline, denId: f.site.id };
  if (f.site.kind === "nest" && f.site.parentId)
    return { bloodline: f.bloodline, denId: f.site.parentId };
  return null;
}

/** A standing den of a living house near this place: what a nurse or a detective there would brush against. */
function denNear(s: GameState, regionId: string, pos: { lat: number; lon: number }) {
  let best: { bloodline: string; denId: string; d: number } | null = null;
  for (const b of BLOODLINES) {
    if (isDestroyed(s, b.id)) continue;
    for (const x of networkOf(s, b.id).sites)
      if (x.kind === "den" && !x.raided) {
        const d = distanceNm(x.pos, pos) * (x.regionId === regionId ? 0.5 : 1);
        if (d < 900 && (!best || d < best.d)) best = { bloodline: b.id, denId: x.id, d };
      }
  }
  return best ? { bloodline: best.bloodline, denId: best.denId } : null;
}

/** The one nest a low-tier informant has seen: the lead's own, or one under the den it touches,
 *  or one under a den nearby. */
function nestFor(
  s: GameState,
  netId: string | undefined,
  regionId: string,
  pos: { lat: number; lon: number },
): { bloodline: string; siteId: string } | null {
  const f = findNetSite(s, netId);
  if (f?.site.kind === "nest" && !f.site.raided)
    return { bloodline: f.bloodline, siteId: f.site.id };
  const den = denOver(s, netId) ?? denNear(s, regionId, pos);
  if (!den) return null;
  const nest = networkOf(s, den.bloodline).sites.find(
    (x) => x.parentId === den.denId && x.kind === "nest" && !x.known && !x.raided,
  );
  return nest ? { bloodline: den.bloodline, siteId: nest.id } : null;
}

/** "A Perfecti den's periphery, around Lyon". */
export function accessWords(s: GameState, a: Asset): string {
  if (a.target) {
    const f = findNetSite(s, a.target.siteId);
    const house = bloodlineById(a.target.bloodline)?.short ?? "a house";
    if (a.told || !f || f.site.raided)
      return "Nothing more of the houses'; what they saw, they have told";
    return `One ${house} nest they have seen (${f.site.city})`;
  }
  if (!a.access) return "Nothing of the houses' that we need";
  const f = findNetSite(s, a.access.denId);
  const house = bloodlineById(a.access.bloodline)?.short ?? "a house";
  if (!f || f.site.raided) return `Had a ${house} den in view; it is gone`;
  return `The periphery of a ${house} den and its nests (${f.site.city})`;
}

// ---------------------------------------------------------------------------
// Opening a file
// ---------------------------------------------------------------------------

/** Why a source lead can't be turned into a file now, or null. */
export function openFileBlocker(s: GameState, leadId: string): string | null {
  const l = leadById(s, leadId);
  if (!l) return "That lead has gone cold.";
  if (l.kind !== "source" && l.kind !== "double") return "There is nobody to meet.";
  return null;
}

/** A source lead becomes a contact on the map, with a first meeting to arrange. */
export function openFile(s: GameState, leadId: string): Asset | string {
  const why = openFileBlocker(s, leadId);
  if (why) return why;
  const l = leadById(s, leadId)!;
  const r = rng(s);
  const kind: AssetKind = l.asset ?? "informant";
  const op = s.operations.find((o) => o.id === l.opId);
  const high = kind === "informant" && sourceTier({ kind, role: l.who ?? "" }) === "high";
  const access = high ? (denOver(s, op?.siteId) ?? denNear(s, l.regionId, l.pos)) : null;
  const target = kind === "informant" && !high ? nestFor(s, op?.siteId, l.regionId, l.pos) : null;
  const volunteer = l.via === "volunteer";
  const a = newPerson(
    s,
    kind,
    l.who ?? ASSET_KINDS[kind].roles[0]!,
    l.regionId,
    l.city,
    l.pos,
    l.whoFemale,
    {
      access,
      vamps:
        l.kind === "double"
          ? "theirs"
          : volunteer
            ? r.pick(["afraid", "uneasy"] as const)
            : r.pick(["unaware", "uneasy", "afraid"] as const),
      us: volunteer
        ? r.pick(["open", "committed"] as const)
        : r.pick(["wary", "open", "open"] as const),
    },
  );
  if (target) a.target = target;
  s.assets.push(a);
  s.leads = s.leads.filter((x) => x !== l);
  dropLeadTasks(s, [l.id]);
  addLog(s, `A file opened on ${withArticle(a.role)} in ${a.city}. First meeting to arrange.`);
  return a;
}

/** Why we can't look for a source around this site, or null. */
export function spotBlocker(s: GameState, siteId: string): string | null {
  const site = s.sites.find((x) => x.id === siteId);
  if (!site || !site.netId) return "Nothing there to work from.";
  if (site.kind === "lair") return "Nobody outside the house comes near a lair.";
  const den = denOver(s, site.netId);
  if (!den) return "Nothing there to work from.";
  if (s.coverUps.some((c) => c.kind === "spot" && c.siteId === siteId))
    return "Someone is already looking.";
  if (s.assets.some((a) => a.access?.denId === den.denId))
    return "We already have someone with a view of that den.";
  return null;
}

/** Offers the job of looking for someone in a known site's periphery (authorised like any covert job). */
export function lookForSource(s: GameState, siteId: string): CoverUp | string {
  const why = spotBlocker(s, siteId);
  if (why) return why;
  const site = s.sites.find((x) => x.id === siteId)!;
  const house = bloodlineById(site.bloodline)?.short ?? "the house";
  const c: CoverUp = {
    id: `covert-${s.nextId++}`,
    template: "spot",
    title: `Looking for a source: ${site.city}`,
    text:
      `The ${house} ${site.kind} in ${site.city} draws on the people around it: a ward that loses blood, a desk where reports of the missing stop, a night porter who sees who comes and goes. ` +
      `Someone in that periphery, with a reason to talk, would see the whole den tree for as long as it stands. ` +
      `Finding them is a matter of records and patience: rosters, shift patterns, who stays late.`,
    regionId: site.regionId,
    city: site.city,
    pos: { ...site.pos },
    offeredAt: s.time,
    expiresAt: s.time + OFFER_DAYS * DAY,
    cost: SPOT_COST,
    days: SPOT_DAYS,
    agents: 1,
    tier: site.kind === "den" ? "hard" : "routine",
    weights: { tradecraft: 0.6, insight: 0.4 },
    gain: 0,
    agentIds: [],
    startedAt: 0,
    doneAt: 0,
    kind: "spot",
    siteId,
  };
  s.coverUps.push(c);
  return c;
}

// ---------------------------------------------------------------------------
// Meetings
// ---------------------------------------------------------------------------

export const purposeOf = (c: CoverUp): Purpose =>
  (c.template.replace(/^meet-/, "") as Purpose) ?? "develop";
/** The next ordinary meeting for a source (the pitch is asked for on its own). */
export const nextMeeting = (a: Asset): Purpose =>
  a.stage === "agent" ? "debrief" : a.meetings === 0 ? "intro" : "develop";

export const PURPOSE_NAMES: Record<Purpose, string> = {
  intro: "First meeting",
  develop: "Meeting",
  pitch: "The pitch",
  debrief: "Debrief",
};

/** Why this meeting can't be arranged now, or null. */
export function meetingBlocker(s: GameState, assetId: string, purpose: Purpose): string | null {
  const a = s.assets.find((x) => x.id === assetId);
  if (!a) return "They are gone.";
  if (isCaught(a)) return "We know whose they are. There is nothing to meet them for.";
  if (s.coverUps.some((c) => c.assetId === a.id && c.kind === "meeting"))
    return "A meeting is already arranged.";
  if (purpose === "pitch") {
    if (a.stage === "agent") return "They already work for us.";
    if (a.meetings < PITCH_AFTER) return "Too soon: they don't know us yet.";
  }
  if (purpose === "debrief" && a.stage !== "agent") return "Not ours yet.";
  if ((purpose === "intro" || purpose === "develop") && a.stage === "agent")
    return "They work for us: debrief them.";
  return null;
}

/** How hard a meeting is: where they stand on us, and easier when we know their pattern of life. */
function meetingTier(a: Asset, purpose: Purpose): Tier {
  const tiers: Tier[] = ["easy", "routine", "hard", "very-hard"];
  const us = US_STANCES.indexOf(a.us); // 0 hostile .. 3 committed
  let i =
    purpose === "pitch"
      ? [3, 2, 1, 0][us]!
      : purpose === "debrief"
        ? [2, 1, 0, 0][us]!
        : [2, 1, 0, 0][us]!;
  if (a.known.habits && purpose !== "intro") i = Math.max(0, i - 1);
  return tiers[i]!;
}

function meetingWeights(a: Asset, purpose: Purpose): Weights {
  if (purpose === "intro") return { insight: 0.6, tradecraft: 0.4 };
  const stat = MOTIVES[a.motive].stat;
  return stat === "insight" ? { insight: 1 } : { [stat]: 0.7, insight: 0.3 };
}

/** The meeting's brief: what it's for, and what we know that hints at who should go. */
function meetingText(s: GameState, a: Asset, purpose: Purpose, tier: Tier): string {
  const who = `${a.name}, ${withArticle(a.role)} in ${a.city}`;
  const opener: Record<Purpose, string> = {
    intro: `A first meeting with ${who}. Nothing asked of them yet: get to know them, and let them get to know us.`,
    develop: `Another meeting with ${who}. Some of what they know, and a better sense of where they stand.`,
    pitch: `Make the pitch to ${who}: that they work for us from now on, for a fee.`,
    debrief: `Debrief ${who}: what they have seen since we last met.`,
  };
  const parts = [opener[purpose]];
  if (a.known.habits) parts.push(`We know their routine, and where to meet them safely.`);
  if (a.known.motive && purpose !== "intro") parts.push(MOTIVES[a.motive].hint);
  if (purpose !== "intro" || a.read.us) parts.push(TIER_HINTS[tier]);
  if (purpose === "debrief" && a.lastIntel && s.time - a.lastIntel < INTEL_GAP_DAYS * DAY)
    parts.push("It hasn't been long since the last one; they may have little new.");
  return parts.filter(Boolean).join(" ");
}

/** Arranges a meeting with a source: a covert job to authorise, with one handler. */
export function arrangeMeeting(s: GameState, assetId: string, purpose: Purpose): CoverUp | string {
  const why = meetingBlocker(s, assetId, purpose);
  if (why) return why;
  const a = s.assets.find((x) => x.id === assetId)!;
  const tier = meetingTier(a, purpose);
  const c: CoverUp = {
    id: `covert-${s.nextId++}`,
    template: `meet-${purpose}`,
    title: `${PURPOSE_NAMES[purpose]}: ${a.name}`,
    text: meetingText(s, a, purpose, tier),
    regionId: a.regionId,
    city: a.city,
    pos: { ...a.pos },
    offeredAt: s.time,
    expiresAt: s.time + OFFER_DAYS * DAY,
    cost: MEETING[purpose].cost,
    days: MEETING[purpose].days,
    agents: 1,
    tier,
    weights: meetingWeights(a, purpose),
    gain: 0,
    agentIds: [],
    startedAt: 0,
    doneAt: 0,
    kind: "meeting",
    assetId: a.id,
  };
  s.coverUps.push(c);
  return c;
}

export const isSourceTemplate = (id: string) =>
  id === "spot" || /^meet-(intro|develop|pitch|debrief)$/.test(id);

/** What a meeting or a search can bring, in a few words (the offer and the panel). */
export function sourceReward(c: CoverUp): string {
  if (c.kind === "spot") return "A contact with a view of the den";
  return {
    intro: "Their file filled in",
    develop: "More of their file, maybe intel",
    pitch: "They work for us",
    debrief: "What they have seen",
  }[purposeOf(c)];
}

/** The roll: a double's trap first; then success, or a failure that leaves them shaken or walking away. */
export function rollSource(s: GameState, c: CoverUp, p: number, r: Rng): CovertResult {
  if (c.kind === "spot") return r.next() < p ? "success" : "fail";
  const a = s.assets.find((x) => x.id === c.assetId);
  if (!a) return "fail";
  if (a.vamps === "theirs" && !isCaught(a) && r.chance(SPRING[purposeOf(c)])) return "catastrophe";
  if (r.next() < p) return "success";
  return (c.tier === "hard" || c.tier === "very-hard") && r.chance(WALK_SHARE) ? "fail" : "shaken";
}

/** One unknown part of the file filled in: the line for the debrief. */
function learn(s: GameState, a: Asset, r: Rng): string | null {
  const open: (() => string)[] = [];
  if (!a.known.habits) open.push(() => ((a.known.habits = true), `Pattern of life: ${a.habits}`));
  if (!a.known.motive)
    open.push(
      () => ((a.known.motive = true), `Why they'd help: ${motiveName(a.motive).toLowerCase()}`),
    );
  if (!a.read.us)
    open.push(() => ((a.read.us = a.us), `Where they stand on us: ${usWords(a.us).toLowerCase()}`));
  if (!a.known.access)
    open.push(
      () => ((a.known.access = true), `What they can see: ${accessWords(s, a).toLowerCase()}`),
    );
  if (!a.read.vamps)
    open.push(() => {
      // A double plays frightened until we catch it.
      a.read.vamps = a.vamps === "theirs" ? "afraid" : a.vamps;
      return `Where they stand on the houses: ${vampWords(a.read.vamps).toLowerCase()}`;
    });
  if (!open.length) return null;
  return r.pick(open)();
}

/** What an informant with a view of a den tree has seen: a nest under it, or something toward the den. */
function denTreeIntel(s: GameState, a: Asset): string[] {
  if (!a.access) return [];
  const { bloodline, denId } = a.access;
  const f = findNetSite(s, denId);
  if (!f || f.site.raided || isDestroyed(s, bloodline)) {
    // Placed as they are, they find the next one.
    a.access = denNear(s, a.regionId, a.pos);
    if (!a.access) return ["Their den is gone, and they see nothing of the houses near them now"];
    const next = findNetSite(s, a.access.denId);
    return [
      `Their den is gone, but they have found another: a ${bloodlineById(a.access.bloodline)?.short ?? "house"} den's periphery${next ? ` (${next.site.city})` : ""}`,
    ];
  }
  const net = networkOf(s, bloodline);
  const nest = net.sites.find(
    (x) => x.parentId === denId && x.kind === "nest" && !x.known && !x.raided,
  );
  if (nest) {
    revealSite(s, nest, bloodline);
    return [`A nest of the ${bloodlineById(bloodline)?.short ?? "house"} in ${nest.city}`];
  }
  if (!f.site.known) return addClues(s, bloodline, 1);
  return ["Comings and goings at the den: it is still there, still busy"];
}

/** A low-tier informant tells the one nest they have seen: the line for the debrief, or null. */
function tellTarget(s: GameState, a: Asset): string | null {
  if (!a.target || a.told) return null;
  a.told = true;
  const f = findNetSite(s, a.target.siteId);
  if (!f || f.site.raided) return null;
  const house = bloodlineById(a.target.bloodline)?.short ?? "house";
  if (f.site.known) return `They confirm the ${house} nest in ${f.site.city} we already know of`;
  revealSite(s, f.site, a.target.bloodline);
  return `A nest of the ${house} in ${f.site.city}: where it is, and when it is busy`;
}

const DEMEANOUR: Record<UsStance, string[]> = {
  hostile: ["Guarded and brief; they left early.", "They attended and said almost nothing."],
  wary: ["Relatively cautious, but candid.", "Careful with every answer, but they kept talking."],
  open: ["Relaxed; they talked freely about work.", "Friendly, and curious about who we are."],
  committed: ["Eager; they asked what they could do.", "They had been waiting for someone to ask."],
};
const PLACES = [
  "a café",
  "a hotel bar",
  "a park bench",
  "a parked car",
  "a church after evening Mass",
  "a train station café",
];

/** The debrief for a meeting or a search, and what it does. */
export function settleSource(
  s: GameState,
  c: CoverUp,
  result: CovertResult,
  agents: readonly Agent[],
  r: Rng,
): { body: string; effects: string[] } {
  if (c.kind === "spot") return settleSpot(s, c, result, r);
  const a = s.assets.find((x) => x.id === c.assetId);
  if (!a) return { body: "They were gone before we got there.", effects: [] };
  const purpose = purposeOf(c);
  const handler = agents[0];
  const hName = handler ? agentName(handler) : "our handler";
  const effects: string[] = [];
  const lines: string[] = [];

  if (result === "catastrophe") return sprung(s, c, a, handler, r);

  a.lastMet = s.time;
  if (result === "fail") {
    removeAsset(s, a);
    changeSecrecy(s, -1, `a source walked away: ${a.city}`, c);
    return {
      body: `It went badly. ${a.name} left partway through, saying they wanted nothing more to do with us. They can identify a face and a phone number.`,
      effects: [`${a.name} is gone`, "Secrecy −1"],
    };
  }
  a.meetings++;
  if (result === "shaken") {
    const worse = step(a.us, -1);
    if (!worse) {
      removeAsset(s, a);
      return {
        body: `${hName} met ${a.name} at ${r.pick(PLACES)}. It went nowhere, and they asked not to be contacted again.`,
        effects: [`${a.name} is gone`],
      };
    }
    a.us = worse;
    if (a.read.us) a.read.us = worse;
    const l = learn(s, a, r);
    return {
      body: `${hName} met ${a.name} at ${r.pick(PLACES)}. It went poorly: they left less sure of us than they came.${l ? `\n\n${l}.` : ""}`,
      effects: [`${a.name} cooler toward us`],
    };
  }

  // Success.
  // Seeing through them is the handler's read: Insight, easier once we know how they really live.
  const read = handler ? teamSkill([handler], "insight") : 0;
  const catchChance = skillChance(read - CATCH_DIFFICULTY + (a.known.habits ? CATCH_HABITS : 0));
  if (a.vamps === "theirs" && purpose !== "intro" && r.chance(catchChance)) {
    a.read.vamps = "theirs";
    return {
      body: `${hName} met ${a.name} at ${r.pick(PLACES)}, and assesses with confidence that they work for the house: a phone checked twice, an account that shifted, a car that followed them in and out. Nothing they have given us can be trusted, and no further meetings should be arranged.`,
      effects: [`${a.name} is a double`],
    };
  }
  const opening = `${hName} spent ${r.pick(["an hour", "two hours", "an evening"])} with ${a.name} at ${r.pick(PLACES)}. ${r.pick(DEMEANOUR[a.us])}`;
  if (purpose === "intro" || purpose === "develop") {
    for (let i = 0; i < 2; i++) {
      const l = learn(s, a, r);
      if (l) lines.push(l);
    }
    if (r.chance(WARM)) {
      const warmer = step(a.us, 1)!;
      if (warmer !== a.us) {
        a.us = warmer;
        if (a.read.us) a.read.us = warmer;
        effects.push(`${a.name} warmer toward us`);
      }
    }
    const told = tellTarget(s, a);
    if (told) {
      lines.push(told);
      effects.push(told);
    }
    if (purpose === "develop" && a.kind === "informant" && a.access && r.chance(0.5)) {
      const intel = denTreeIntel(s, a);
      lines.push(...intel);
      effects.push(...intel);
      a.lastIntel = s.time;
    }
    if (a.meetings >= PITCH_AFTER) lines.push("They are ready to be asked");
    return {
      body: [opening, ...lines.map((x) => `${x}.`)].join("\n\n"),
      effects: effects.length ? effects : ["Their file filled in"],
    };
  }
  if (purpose === "pitch") {
    a.stage = "agent";
    a.recruitedAt = s.time;
    a.monthly = assetFee(s, a.kind, a.regionId, a.motive);
    a.known = { habits: true, access: true, motive: true };
    a.read.us = a.us;
    a.read.vamps ??= a.vamps === "theirs" ? "afraid" : a.vamps;
    addLog(
      s,
      `New agent in ${a.city}: ${a.name}, ${a.role} (${ASSET_KINDS[a.kind].name}).`,
      "good",
    );
    return {
      body: `${opening}\n\n${hName} made the pitch, and ${a.name} said yes. ${a.female ? "She" : "He"} works for us from now on: ${ASSET_KINDS[a.kind].name.toLowerCase()} in ${a.city}, for $${a.monthly.toLocaleString("en-US")} a month (${ASSET_KINDS[a.kind].gives}).`,
      effects: [`${a.name} recruited`, `$${a.monthly.toLocaleString("en-US")}/mo`],
    };
  }
  // Debrief: they stay close, and what they have seen.
  const warmer = step(a.us, 1)!;
  if (warmer !== a.us) {
    a.us = warmer;
    a.read.us = warmer;
  }
  const fresh = !a.lastIntel || s.time - a.lastIntel >= INTEL_GAP_DAYS * DAY;
  const told = tellTarget(s, a);
  if (told) return { body: `${opening}\n\n${told}.`, effects: [told] };
  if (a.kind === "informant" && a.target)
    return {
      body: `${opening}\n\nNothing new on the houses. What they saw, they have told us; they see nothing more.`,
      effects: [`${a.name} stays close`],
    };
  if (a.kind === "informant" && a.access && fresh) {
    const intel = denTreeIntel(s, a);
    a.lastIntel = s.time;
    return { body: [opening, ...intel.map((x) => `${x}.`)].join("\n\n"), effects: intel };
  }
  return {
    body: `${opening}\n\n${fresh ? "Nothing new on the houses, but they remain with us." : "Too soon since the last meeting: nothing new. They remain with us."}`,
    effects: [`${a.name} stays close`],
  };
}

/** A double's trap: the handler is taken, unless our facilitator's ratline in the region gets them out. */
function sprung(
  s: GameState,
  c: CoverUp,
  a: Asset,
  handler: Agent | undefined,
  r: Rng,
): { body: string; effects: string[] } {
  removeAsset(s, a);
  changeSecrecy(s, -2, `a meeting was a trap: ${a.city}`, c);
  const effects = [`${a.name} was the house's`, "Secrecy −2"];
  if (!handler) return { body: "It was a setup. No one was there to be taken.", effects };
  const who = agentName(handler);
  if (hasAsset(s, a.regionId, "facilitator") && r.chance(RATLINE_ESCAPE)) {
    s.funds -= FACILITATOR_FEE;
    return {
      body: `It was a setup. The house's people came in behind ${who}. ${who} left through the kitchen into our ratline and was across the border by morning. ${a.name} had been theirs from the start.`,
      effects: [...effects, `Ratline used ($${FACILITATOR_FEE.toLocaleString("en-US")})`],
    };
  }
  s.agents = s.agents.filter((x) => x !== handler);
  remember(s, handler, a.city, "missing");
  // Made to talk: the house knows where they came from, for a while (sim/campaign/fronts.ts).
  const house = ownerOf(a.regionId);
  const base = installationById(s, handler.baseId);
  if (house && base) exposeBase(s, house, base.id, TAKEN_EXPOSURE_DAYS);
  return {
    body:
      `It was a setup. ${a.name} had been the house's from the start, and they were waiting. ${who} was unarmed and has not been seen since.` +
      (house && base
        ? ` They know how to make a person talk. We must assume they will learn of ${base.name}, and should expect a raid there in the days ahead.`
        : ""),
    effects: [...effects, `${who} lost`, ...(house && base ? [`${base.name} exposed`] : [])],
  };
}

/** Looking for a source: someone in the site's periphery, with a file to fill in. */
function settleSpot(
  s: GameState,
  c: CoverUp,
  result: CovertResult,
  r: Rng,
): { body: string; effects: string[] } {
  const site = s.sites.find((x) => x.id === c.siteId);
  const den = site ? denOver(s, site.netId) : null;
  if (result !== "success" || !site || !den)
    return {
      body: "Weeks of rosters and shift patterns produced no one we could approach: everyone near it is either theirs or too frightened to be useful.",
      effects: ["Nobody found"],
    };
  // Someone placed to see the whole den tree: a high-tier informant.
  const role = r.pick(HIGH_INFORMANTS);
  const a = newPerson(s, "informant", role, site.regionId, site.city, site.pos, undefined, {
    access: den,
    // A cold approach: they don't know us; a few are already in the house's pocket.
    us: r.pick(["hostile", "wary", "wary", "open"] as const),
    vamps: r.chance(0.1) ? "theirs" : r.pick(["unaware", "uneasy", "uneasy", "afraid"] as const),
  });
  a.known.access = true;
  s.assets.push(a);
  return {
    body: `Candidate identified: ${a.name}, ${withArticle(a.role)} in ${a.city}, in the den's periphery weekly. No prior contact with us. A first meeting is the next step.`,
    effects: [`A contact: ${a.name}, ${a.role}`],
  };
}

// ---------------------------------------------------------------------------
// A caught double
// ---------------------------------------------------------------------------

/** Turns a caught double's next meeting into a lead for an armed team: their trap, sprung on them. */
export function springTrap(s: GameState, assetId: string): string | null {
  const a = s.assets.find((x) => x.id === assetId);
  if (!a) return "They are gone.";
  if (!isCaught(a)) return "We have nothing on them.";
  const c = openCase(s, true, 0.9);
  const lead: Lead = {
    id: `lead-${s.nextId++}`,
    opId: "",
    caseId: c.id,
    kind: "double",
    trap: true,
    regionId: a.regionId,
    pos: { ...a.pos },
    city: a.city,
    appearedAt: s.time,
    expiresAt: s.time + 4 * DAY,
    intel: 0.8,
    title: `Their trap: ${a.name}, ${a.city}`,
    text: `${a.name} has requested another meeting, and we know the house will be waiting. An armed team could be in place first to clear the ground, take whoever comes, and take ${a.name} with them.`,
    missionId: null,
    via: "humint",
    who: a.role,
    asset: a.kind,
    whoFemale: a.female,
  };
  removeAsset(s, a);
  s.leads.push(lead);
  addLog(s, `${a.name}'s next meeting is a trap we can spring on them: a lead in ${a.city}.`);
  return null;
}

// ---------------------------------------------------------------------------
// Daily
// ---------------------------------------------------------------------------

/** Contacts left alone go cold; agents left alone drift; a frightened agent who doesn't trust us
 *  may be turned; a high-tier informant reports what the houses plan near them. */
export function dailySources(s: GameState) {
  const r = rng(s);
  for (const a of [...s.assets]) {
    if (a.bloodline) continue; // turned thralls answer to fear, not to us
    if (a.stage === "agent" && sourceTier(a) === "high" && !isCaught(a)) reportOperations(s, a, r);
    const busy = s.coverUps.some((c) => c.assetId === a.id && c.kind === "meeting");
    const since = s.time - a.lastMet;
    if (a.stage === "contact") {
      if (!busy && since > CONTACT_COLD_DAYS * DAY) {
        removeAsset(s, a);
        addLog(s, `${a.name} (${a.role}, ${a.city}) went cold: nobody met them in a month.`, "bad");
      }
      continue;
    }
    if (!busy && since > AGENT_DRIFT_DAYS * DAY && r.chance(DRIFT_RATE)) {
      const worse = step(a.us, -1);
      if (!worse) {
        removeAsset(s, a);
        post(s, {
          kind: "coverup-result",
          heading: "An agent is lost",
          title: `${a.name} has stopped answering`,
          body: `${a.name}, our ${a.role} in ${a.city}, had not been met for months and has stopped answering.`,
          regionId: a.regionId,
          pos: a.pos,
          effects: `${ASSET_KINDS[a.kind].name} agent lost`,
        });
        continue;
      }
      a.us = worse;
      addLog(s, `${a.name} (${a.city}) has not been met in weeks, and is drifting.`);
    }
    // No doubles in Act I (sim/campaign/fronts.ts, doublesFactor).
    if (
      s.story.act >= 2 &&
      a.vamps === "afraid" &&
      US_STANCES.indexOf(a.us) <= 1 &&
      r.chance(TURN_RATE)
    )
      a.vamps = "theirs";
  }
}

/** Daily chance a high-tier informant hears of each operation in their region nobody has found. */
const TIP_CHANCE = 0.08;

/** A high-tier informant hears of an operation being planned near them (a feeding, a recruitment):
 *  a HUMINT lead, without being asked. */
function reportOperations(s: GameState, a: Asset, r: Rng) {
  for (const op of s.operations)
    if (
      op.regionId === a.regionId &&
      !op.leadId &&
      !isAlarm(op) &&
      op.endsAt > s.time &&
      r.chance(TIP_CHANCE)
    )
      surfaceLead(s, op, "humint");
}

/** Our assessment of how far they can be trusted, from what we know (never the truth we haven't seen). */
export function riskWords(a: Asset): { text: string; tone: "good" | "warn" | "bad" | "dim" } {
  if (isCaught(a)) return { text: "Double: they work for the house", tone: "bad" };
  const v = a.read.vamps,
    u = a.read.us;
  if (!v || !u) return { text: "Unknown until we know them better", tone: "dim" };
  const fear = v === "afraid" ? 1 : 0;
  const cool = u === "hostile" ? 2 : u === "wary" ? 1 : 0;
  const score = fear + cool + (a.known.motive && a.motive === "money" ? 1 : 0);
  return score >= 3
    ? { text: "High: could be turned against us", tone: "bad" }
    : score >= 2
      ? { text: "Moderate", tone: "warn" }
      : { text: "Low", tone: "good" };
}

/** Our assessment of what they're worth: their job, and for an informant what they can see. */
export function valueWords(a: Asset): string {
  if (a.kind !== "informant")
    return ASSET_KINDS[a.kind].gives.replace(/^./, (x) => x.toUpperCase());
  if (!a.known.access) return "Unknown: we don't yet know what they can see";
  return a.access
    ? "High: they see a den tree week after week"
    : "Little: they see nothing of the houses";
}
