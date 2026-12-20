// Vampire operations and the leads they throw off.
//
// Every bloodline keeps running small operations, each from one of the sites of
// its network (sim/intel/networks.ts), so only in its own homelands. Each one that
// finishes undisturbed costs support in its region. The intelligence section
// finds them (sim/intel/intel.ts: stations and assets are its collection), and
// volunteers come forward on their own; a real lead left to expire costs
// extra support. Either way the log says afterwards what it was.

import { changeFeeding, FEEDING } from "../campaign/feeding";
import { noteActivity } from "./activity";
import { difficulty } from "../../data/difficulty";
import { bloodlineById } from "../../data/bloodlines";
import { regionById } from "../../data/regions";
import { aliveBloodlines, boldness, isDormant } from "../campaign/bloodlines";
import { nearRegion, runner } from "./networks";
import { alarmHours, maybeNoise, openCase, priorOf } from "./intel";
import { sigintRates } from "../core/commands";
import { flightPlan } from "../missions/flight";
import { leadEngaged } from "../missions/missions";
import {
  ASSET_KINDS,
  DOUBLE_SHARE,
  sourceProfile,
  volunteerChance,
  withArticle,
  accessBlocker,
  CLERGY,
  type AssetKind,
} from "./humint";

const capitalize = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
import { changeSupport, creditRegion, PLEDGE } from "../economy/economy";
import { rng } from "../core/rng";
import {
  addLog,
  post,
  type GameState,
  type Lead,
  type LeadKind,
  type HeldPlace,
  type Operation,
  type OperationKind,
  LeadVia,
} from "../core/state";
import { DAY, HOUR, localClock, localHour, type LatLon } from "../core/time";
import { noteBleeding, patronFailed } from "../economy/patrons";
import { doublesFactor } from "../campaign/fronts";

/** Where a site's operations happen (user): its own region 60%, a neighbour in the homelands 30%,
 *  anywhere in them 10%; so what we miss shows on the activity map near the site that ran it. */
const OP_REACH = { own: 0.6, next: 0.3 };

/** A feeding is rare and costly (user, 2026-12-20): about one a house a month at the start, each worth
 *  half a point of support in its region if nobody stops it. The others are small and frequent, and
 *  most of what the section finds: rescues and recoveries too, now feedings come only as alarms. */
const OP_KINDS: { kind: OperationKind; weight: number; damage: number }[] = [
  { kind: "feeding", weight: 0.06, damage: 0.5 },
  { kind: "recruitment", weight: 0.56, damage: 0.025 },
  { kind: "infiltration", weight: 0.38, damage: 0.04 },
];
/** A feeding from an older save, launched before feedings came as alarms: what it cost then. */
const LEGACY_FEEDING_DAMAGE = 0.06;

/** Open war (docs/design/geoscape.md): the houses stop hiding. They run their operations this many
 *  times as often, feed three times as often as that, and every one is on the news. */
const OPEN_WAR_KINDS: Record<OperationKind, number> = {
  feeding: 0.09,
  recruitment: 0.55,
  infiltration: 0.36,
};
export const OPEN_WAR_TEMPO = 2;

/** A feeding is set for one night, at a local hour between these (25 = 01:00), a day or more after the
 *  house decides on it; the alarm comes `alarmHours` before (sim/intel/intel.ts), and a team on the
 *  ground no later than `LATE` hours after it starts can still stop it. */
const FEEDING_NIGHT = { from: 21, to: 25, after: [1.5, 3] as const };
export const FEEDING_LATE = 2;
/** An alarm is certain: it is happening. */
const ALARM_PRIOR = 0.95;

/** What the news makes of each operation: no sources, mostly rescues and feedings. */
const NEWS_LEADS: Record<OperationKind, [NewsKind, number][]> = {
  // A feeding is on the news as its alarm (raiseAlarm); this is for an older save's.
  feeding: [
    ["rescue", 0.55],
    ["recovery", 0.45],
  ],
  recruitment: [
    ["rescue", 0.4],
    ["capture", 0.35],
    ["surveillance", 0.25],
  ],
  infiltration: [
    ["recovery", 0.4],
    ["surveillance", 0.35],
    ["capture", 0.25],
  ],
};
type NewsKind = Exclude<LeadKind, "source" | "double">;

/** What kind of lead each operation tends to produce. A feeding lead comes only as an alarm (raiseAlarm),
 *  never as noise; what else a feeding leaves behind is found the usual way. */
const LEADS_BY_OP: Record<OperationKind, [LeadKind, number][]> = {
  feeding: [
    ["rescue", 0.3],
    ["recovery", 0.25],
    ["capture", 0.25],
    ["source", 0.2],
  ],
  recruitment: [
    ["source", 0.3],
    ["capture", 0.3],
    ["rescue", 0.2],
    ["surveillance", 0.2],
  ],
  infiltration: [
    ["surveillance", 0.3],
    ["recovery", 0.25],
    ["capture", 0.25],
    ["source", 0.2],
  ],
};

export const LEAD_KIND_NAMES: Record<LeadKind, string> = {
  capture: "Capture & interrogate",
  source: "Source",
  double: "Source",
  surveillance: "Surveillance",
  recovery: "Recovery",
  rescue: "Rescue",
  feeding: "Feeding",
};

/** A lead's story. A source story either names a fixed person (`who`: role, asset and sex,
 *  so the recruited asset matches the story) or uses {role}, filled from a random profile. */
interface LeadTemplate {
  title: string;
  text: string;
  /** The channels the story could have come by (it says intercepts, or a priest passed it on); all if unset. */
  by?: LeadVia[];
  who?: { role: string; asset: AssetKind; female?: boolean };
  /** A rescue: who is held (their sex, if the text says) and where (if it names a place). */
  held?: { female?: boolean; place?: HeldPlace };
}

const TEMPLATES: Record<Exclude<LeadKind, "double">, LeadTemplate[]> = {
  capture: [
    {
      title: "Night orderly, {city}",
      text: "Phone intercepts link a night-shift orderly at a {city} hospital to blood bags that never reach the wards. He knows who collects them. He is assessed as likely to talk under interrogation.",
      by: ["sigint"],
    },
    {
      title: "The courier, {city}",
      text: "A courier firm in {city} makes 0300 deliveries to an address with no registered occupants. All indicators are that the driver is a thrall. Recommend capture.",
    },
    {
      title: "Club promoter, {city}",
      text: "A promoter in {city} posts guest lists for parties no venue has booked. Several guests have not returned to work afterwards. Recommend capture.",
    },
  ],
  source: [
    {
      title: "A brother changed, {city}",
      text: 'A parish priest in {city} relays a message: {a role} says their brother "came back wrong" from a private party, and wants to speak to someone who will take it seriously.',
      by: ["humint"],
    },
    {
      title: "A detective, off the record, {city}",
      text: "A police detective in {city} has a stack of missing-persons files his superiors keep closing. He asked his confessor whether anyone in the Church takes such cases seriously.",
      by: ["humint"],
      who: { role: "police detective", asset: "informant", female: false },
    },
    {
      title: "A nurse with questions, {city}",
      text: "A nurse in {city} has noticed transfusions billed to patients who did not need them, and has kept copies. She will meet once, in a public place.",
      by: ["humint"],
      who: { role: "night-shift nurse", asset: "informant", female: true },
    },
    {
      title: "Late-night caller, {city}",
      text: "{A role} in {city} called a Catholic radio phone-in at 0200, asked whether the dead can walk, and hung up before going on air. The number has been traced.",
      by: ["sigint", "osint"],
    },
  ],
  surveillance: [
    {
      title: "Blackout glass, {city}",
      text: "Bank records show a {city} property firm ordering blackout glass in container quantities. The site should be watched after dark to establish who uses it.",
    },
    {
      title: "Clinic with night admissions, {city}",
      text: "A private clinic in {city} admits patients after dark and has no recorded discharges. Recommend several nights of surveillance before any entry.",
    },
    {
      title: "The gallery, {city}",
      text: "An art gallery in {city} records no sales but receives large wire transfers. Its owner has never been photographed in daylight.",
    },
  ],
  recovery: [
    {
      title: "Body at the morgue, {city}",
      text: "Police in {city} hold a body drained through the femoral artery. The autopsy is scheduled for the morning. We need the samples and the file before then.",
    },
    {
      title: "Traffic camera, {city}",
      text: "A traffic camera in {city} recorded an attack. The footage is on a municipal server until a clerk deletes it or a journalist finds it.",
    },
    {
      title: "Evidence locker, {city}",
      text: "Clothing from an attack in {city} is held in a police evidence locker, stained with blood that will not type as human. It must not reach a lab.",
    },
  ],
  rescue: [
    {
      title: "Missing three days, {city}",
      text: "A missing-person case in {city} fits a feeding pattern: missing three days, phone registering on the same block every night. She may still be alive.",
      held: { female: true },
    },
    {
      title: "The guest of honour, {city}",
      text: 'A young woman in {city} disappeared after a casting call. Intercepts refer to "the guest of honour". Estimated time remaining: one day.',
      by: ["sigint"],
      held: { female: true },
    },
    {
      title: "The basement, {city}",
      text: "Neighbours in {city} report screaming from a basement that does not appear on the property deeds.",
      by: ["humint", "osint"],
      held: { place: "basement" },
    },
    {
      title: "Dismissed by police, {city}",
      text: "A parishioner in {city} reported her mother missing and was sent home by police. The parish priest followed it up: the mother's last call came from a building sold last month, for cash.",
      by: ["humint"],
      held: { female: true },
    },
  ],
  feeding: [
    {
      title: "Parish request, {city}",
      text: "The parish priest in {city} reports preparations for something large: strangers renting every vacant flat on two streets, and the homeless gone from the park. He is asking for protection. If it is a feeding, it will be soon, and at night.",
      by: ["humint"],
    },
    {
      title: "Missing-persons spike, {city}",
      text: "Missing-person reports in a {city} suburb have tripled in two weeks, with almost no press coverage. The pattern matches a feeding party assembling. A team in place on the night they hunt could stop it.",
    },
    {
      title: "Open invitation, {city}",
      text: "Intercepts from {city} refer to a party in the old quarter, open to all, no guest list. The last such event by a house emptied a street in one night.",
      by: ["sigint"],
    },
  ],
};

/** On the news (open war): what everyone saw, as the anchors put it. */
const NEWS_TEMPLATES: Record<NewsKind, LeadTemplate[]> = {
  rescue: [
    {
      title: "Missing, {city}",
      text: "Local news in {city} leads with a missing woman, 26, last seen leaving a night shift at the hospital. Police have found her car in its car park. Her phone still connects from within the city, only at night. Time is measured in hours.",
      held: { female: true },
    },
    {
      title: "Student abducted, {city}",
      text: "Every channel in {city} is showing the same photograph: a student, 19, taken from a bus stop, a white van on a doorbell camera. The van is registered to a company that does not exist.",
      held: { female: false },
    },
    {
      title: "The top two floors, {city}",
      text: "Live from {city}: a police cordon around an apartment block. Residents say no one has come down from the top two floors in three days. Police are waiting for a negotiator. There will be no negotiation.",
      held: { place: "apartments" },
    },
  ],
  feeding: [
    {
      title: "District blackout, {city}",
      text: "Rolling coverage from {city}: a district without power, residents told to stay indoors, emergency rooms reporting bite wounds. It is ongoing. A team inserted tonight can end it.",
    },
    {
      title: "Curfew, {city}",
      text: "The mayor of {city} has declared a curfew after a third night of disappearances in one neighbourhood. The footage is brief and unclear. It is a feeding, and it will continue tonight.",
    },
  ],
  recovery: [
    {
      title: "Viral video, {city}",
      text: "A phone video from {city} is gaining a hundred thousand views an hour: a figure crossing a lit car park in a way no person moves. The original is on the phone, and the phone is in a police evidence room.",
    },
    {
      title: "Press at the morgue, {city}",
      text: "News crews are outside the morgue in {city}. Police hold a body they will not describe. We need it before the cameras get in.",
    },
  ],
  capture: [
    {
      title: "In custody, {city}",
      text: "Police in {city} arrested a man found feeding on a stranger in a tram shelter. He will not be in his cell at dawn: either he is collected or he walks out. We need him first.",
    },
  ],
  surveillance: [
    {
      title: "Cash purchase, {city}",
      text: "A business reporter in {city} is asking who bought a city block overnight, for cash, through four shell companies. The story runs tomorrow. The block should be under observation tonight.",
    },
  ],
};

function launchOperation(s: GameState, bloodlineId: string) {
  const r = rng(s);
  // Run by the people of one of its sites (sim/intel/networks.ts): near it, sometimes further afield, but only in the homelands.
  const site = runner(s, bloodlineId, r);
  if (!site) return;
  const b = bloodlineById(bloodlineId)!;
  const regionId = nearRegion(r, b, site.regionId, OP_REACH, true);
  const region = regionById(regionId)!;
  const city =
    regionId === site.regionId
      ? { name: site.city, lat: site.pos.lat, lon: site.pos.lon }
      : region.cities.length
        ? r.pick(region.cities.slice(0, 6))
        : { name: region.name, ...region.label };
  const op: Operation = {
    id: `op-${s.nextId++}`,
    bloodline: bloodlineId,
    siteId: site.id,
    kind: r.weighted(
      OP_KINDS.map((k) => [k.kind, s.openWar ? OPEN_WAR_KINDS[k.kind] : k.weight] as const),
    ),
    regionId,
    city: city.name,
    pos: { lat: city.lat + r.real(-0.2, 0.2), lon: city.lon + r.real(-0.2, 0.2) },
    startedAt: s.time,
    endsAt: s.time + r.real(4, 9) * DAY,
    leadId: null,
  };
  // A feeding: one night, and we hear of it hours before (raiseAlarm), whatever else is going on.
  if (op.kind === "feeding") {
    const t = s.time + r.real(...FEEDING_NIGHT.after) * DAY;
    const hour = r.real(FEEDING_NIGHT.from, FEEDING_NIGHT.to) % 24;
    op.strikesAt = t + ((((hour - localHour(t, op.pos.lon)) % 24) + 24) % 24) * HOUR;
    op.endsAt = op.strikesAt + FEEDING_LATE * HOUR;
  }
  s.operations.push(op);
  // In open war nobody has to find it: it's on the news.
  if (s.openWar && !isAlarm(op)) surfaceLead(s, op, "news");
}

/** A feeding that comes as an alarm (all since 2026-12-20): only the alarm finds it. */
export const isAlarm = (op: Operation) => op.strikesAt !== undefined;

/** Whether any aircraft of ours could put a team at a lead before it goes cold (it is on `s.leads`). */
function answerable(s: GameState, lead: Lead): boolean {
  if (accessBlocker(s, lead.regionId)) return false;
  return s.aircraft.some((a) => {
    const plan = flightPlan(s, a.id, { kind: "lead", id: lead.id });
    return !!plan && plan.lateBy === 0;
  });
}

/** A feeding about to start: always heard of, `alarmHours` ahead (the better our collection there, the
 *  sooner). Within reach of an aircraft of ours it is an alarm; beyond it, a line in the log and a mark
 *  on the map, and its cost when it runs is only what any unstopped feeding costs. */
function raiseAlarm(s: GameState, op: Operation) {
  const via: LeadVia = s.openWar
    ? "news"
    : (sigintRates(s).get(op.regionId) ?? 0) > 0
      ? "sigint"
      : "osint";
  const c = openCase(s, true, ALARM_PRIOR);
  const lead = composeLead(
    s,
    { op, regionId: op.regionId, city: op.city, pos: op.pos },
    via,
    c.id,
    "feeding",
  );
  lead.expiresAt = op.endsAt;
  lead.alarm = op.strikesAt;
  const hours = Math.max(1, Math.round((op.strikesAt! - s.time) / HOUR));
  lead.text += `\n\nIt starts at about ${localClock(op.strikesAt!, op.pos.lon)} local time, in ${hours} hour${hours === 1 ? "" : "s"}. A team must be on the ground by ${localClock(op.endsAt, op.pos.lon)}.`;
  s.leads.push(lead);
  const near = answerable(s, lead);
  s.leads.pop();
  if (near) return announceLead(s, lead);
  op.beyond = true;
  announceLead(s, lead, undefined, true);
  const b = bloodlineById(op.bloodline)!;
  addLog(
    s,
    `${withArticle(`${b.short} feeding`).replace(/^./, (x) => x.toUpperCase())} in ${op.city} tonight. Nothing of ours can get there in time.`,
    "bad",
  );
}

/** A volunteer, in their own words: who they are and why they came to us.
 *  `laity`: only for someone who would go to a parish priest (not a priest, a prioress or the bishop's own office). */
const VOLUNTEER_TEMPLATES: (LeadTemplate & { laity?: boolean })[] = [
  {
    title: "Walk-in via the parish, {city}",
    text: "{A role} in {city} approached their parish priest, who referred it to the bishop, who contacted us. They report seeing something they cannot explain and want to speak to someone who will take it seriously.",
    laity: true,
  },
  {
    title: "Letter to the nunciature, {city}",
    text: "A handwritten letter from {a role} in {city}: names, dates and a request to meet. The nuncio's secretary assesses it as genuine. His assessments have been wrong before.",
  },
  {
    title: "Referral from a confessor, {city}",
    text: "{A role} in {city} disclosed more to a priest than a confession should hold, and asked him to pass it on. They will meet one of us, once.",
  },
];

/** Where a lead is, and what is behind it: an operation, or nothing (noise). */
export interface LeadSource {
  op: Operation | null;
  regionId: string;
  city: string;
  pos: LatLon;
}

/** A lead's story and who it is about, from a source and the channel it came by (not yet posted). */
export function composeLead(
  s: GameState,
  src: LeadSource,
  via: LeadVia,
  caseId: string,
  kind?: Exclude<LeadKind, "double">,
): Lead {
  const r = rng(s);
  const opKind = src.op?.kind ?? r.pick(OP_KINDS.map((k) => k.kind));
  // A volunteer is always a person who wants to meet; the analysts and informants hear all kinds of things.
  let k: LeadKind =
    kind ??
    (via === "volunteer"
      ? "source"
      : via === "news"
        ? r.weighted(NEWS_LEADS[opKind])
        : r.weighted(LEADS_BY_OP[opKind]));
  // Only real activity sets traps: a double needs someone behind it.
  if (k === "source" && src.op && r.chance(Math.min(0.8, DOUBLE_SHARE[via] * doublesFactor(s))))
    k = "double";
  const isSource = k === "source" || k === "double";
  let profile: { asset: AssetKind; role: string; female?: boolean } | null = null;
  let template: LeadTemplate;
  if (via === "volunteer" && k === "source") {
    profile = sourceProfile(r);
    const role = profile.role;
    template = r.pick(VOLUNTEER_TEMPLATES.filter((t) => !t.laity || !CLERGY.test(role)));
  } else if (via === "news" && k !== "source" && k !== "double") {
    template = r.pick(NEWS_TEMPLATES[k]);
  } else {
    const all = TEMPLATES[k === "double" ? "source" : k];
    const fits = all.filter((t) => !t.by || t.by.includes(via));
    template = r.pick(fits.length ? fits : all);
    if (isSource) profile = template.who ?? sourceProfile(r);
  }
  const role = profile?.role ?? "local";
  const fill = (t: string) =>
    t
      .replaceAll("{city}", src.city)
      .replaceAll("{A role}", capitalize(withArticle(role)))
      .replaceAll("{a role}", withArticle(role))
      .replaceAll("{role}", role);
  return {
    id: `lead-${s.nextId++}`,
    opId: src.op?.id ?? "",
    caseId,
    kind: k,
    regionId: src.regionId,
    pos: src.pos,
    city: src.city,
    appearedAt: s.time,
    expiresAt: s.time + r.real(2, 5) * DAY,
    intel: Math.round(r.real(0.3, 0.9) * 100) / 100,
    title: fill(template.title),
    text:
      fill(template.text) +
      (profile
        ? `\n\nThe source is ${withArticle(profile.role)}. Developed and recruited, they could work for us as ${withArticle(ASSET_KINDS[profile.asset].name.toLowerCase())} (${ASSET_KINDS[profile.asset].gives}).`
        : ""),
    missionId: null,
    via,
    // A rescue: the prisoner as the story has them (the sex, when it doesn't say, by the lead's number).
    ...(k === "rescue"
      ? {
          held: {
            female: template.held?.female ?? s.nextId % 2 === 0,
            ...(template.held?.place ? { place: template.held.place } : {}),
          },
        }
      : {}),
    ...(profile
      ? {
          who: profile.role,
          asset: profile.asset,
          ...(profile.female !== undefined ? { whoFemale: profile.female } : {}),
        }
      : {}),
  };
}

/** Puts a lead on the map, and on the cardinal's desk if it is the Church's (`opener`: his own words for it). */
export function announceLead(s: GameState, lead: Lead, opener?: string, quiet = false) {
  const op = s.operations.find((o) => o.id === lead.opId);
  if (op) {
    op.leadId = lead.id;
    op.endsAt = Math.max(op.endsAt, lead.expiresAt);
  }
  s.leads.push(lead);
  noteActivity(s, lead.regionId);
  // Out of reach: on the map, but no reason to stop the clock.
  if (quiet) return;
  const via = lead.via;
  // Only the Church's own leads come across the cardinal's desk: a walk-in a parish passed up, with
  // a line of his. What our own collection finds is the product alone, under its picture (user).
  const church = via === "volunteer";
  const lines = WALK_IN_OPENERS[s.story.act === 2 ? "hostage" : "open"];
  opener ??= lines[s.nextId % lines.length]!;
  post(s, {
    kind: "lead",
    ...(church
      ? { speaker: "cardinal", heading: "Walk-in" }
      : {
          scene: via === "news" ? "newscast" : via,
          heading: via === "news" ? "On the news" : via.toUpperCase(),
        }),
    title: `New lead: ${lead.title}`,
    body: church ? `${opener}\n\n${lead.text}` : lead.text,
    regionId: lead.regionId,
    pos: lead.pos,
    refId: lead.id,
  });
}

/** A lead from real activity, as a new case whose prior is the channel's share of real leads (sim/intel/intel.ts).
 *  With `noise`, channels that can't tell real from noise also send noise, in proportion, so the prior stays honest. */
export function surfaceLead(s: GameState, op: Operation, via: LeadVia, noise = false): Lead {
  const c = openCase(s, true, priorOf(s, via, op.bloodline));
  const lead = composeLead(s, { op, regionId: op.regionId, city: op.city, pos: op.pos }, via, c.id);
  announceLead(s, lead);
  if (noise) maybeNoise(s, via, op.regionId, op.bloodline);
  return lead;
}

function finishOperation(s: GameState, op: Operation, ignored: boolean) {
  const def = OP_KINDS.find((k) => k.kind === op.kind)!;
  const b = bloodlineById(op.bloodline)!;
  if (op.kind === "feeding") changeFeeding(s, op.bloodline, FEEDING.fed);
  // An alarm costs what it costs, answered badly or not at all: the town paid for it, not the record.
  const alarm = isAlarm(op);
  const damage = op.kind === "feeding" && !alarm ? LEGACY_FEEDING_DAMAGE : def.damage;
  const hit =
    damage * b.pr * difficulty(s.difficulty).vampirePressure * (ignored && !alarm ? 2.5 : 1);
  changeSupport(s, op.regionId, -hit);
  noteBleeding(s, op.regionId, hit);
  // Known now by what it cost, and whose it was (the log says): on the activity map.
  noteActivity(s, op.regionId, 1, op.bloodline);
  if (ignored) {
    patronFailed(s, op.regionId);
    creditRegion(s, op.regionId, PLEDGE.ignored);
  }
  // Undetected or not, the damage shows afterwards: say what it was.
  const what = `${withArticle(`${b.short} ${OP_NAMES[op.kind]}`)} in ${op.city}`;
  const region = regionById(op.regionId)?.name ?? op.city;
  addLog(
    s,
    alarm
      ? `${capitalize(what)} ran until dawn. Support in ${region} down.`
      : ignored
        ? `The lead went cold: ${what} ran its course before we acted. Support in ${region} down.`
        : `There was ${what} that we didn't catch in time. Support in ${region} down.`,
    "bad",
  );
}

const OP_NAMES: Record<OperationKind, string> = {
  feeding: "feeding ring",
  recruitment: "recruitment cell",
  infiltration: "infiltration",
};

/** Hourly: launch operations, expire leads, finish operations. */
export function hourlyOperations(s: GameState) {
  const r = rng(s);
  for (const b of aliveBloodlines(s)) {
    const due = s.nextOperation[b.id] ?? 0;
    if (s.time < due || isDormant(s, b.id)) continue;
    if (due > 0) launchOperation(s, b.id);
    // Busier as the war goes on, and bolder for every bloodline that has fallen.
    const wait = (r.real(0.7, 1.5) / ((1 + 0.08 * s.monthIndex) * boldness(s))) * DAY;
    s.nextOperation[b.id] =
      s.time + (wait + r.int(0, 23) * HOUR) / (s.openWar ? OPEN_WAR_TEMPO : 1);
  }

  // A feeding about to start is heard of, as soon as our collection there can tell.
  for (const op of [...s.operations])
    if (isAlarm(op) && !op.leadId && s.time >= op.strikesAt! - alarmHours(s, op.regionId) * HOUR)
      raiseAlarm(s, op);

  // Leads go cold, unless a team is working them right now.
  const expired = new Set<string>();
  for (const l of s.leads) if (l.expiresAt <= s.time && !leadEngaged(s, l)) expired.add(l.id);
  if (expired.size) s.leads = s.leads.filter((l) => !expired.has(l.id));

  const engaged = new Set(s.leads.filter((l) => leadEngaged(s, l)).map((l) => l.opId));
  const done = s.operations.filter((o) => o.endsAt <= s.time && !engaged.has(o.id));
  if (done.length) {
    const ids = new Set(done.map((o) => o.id));
    s.operations = s.operations.filter((o) => !ids.has(o.id));
    // A lead that existed and is gone without anyone acting on it was ignored.
    for (const op of done)
      finishOperation(
        s,
        op,
        op.leadId !== null && !op.handled && !op.beyond && !s.leads.some((l) => l.id === op.leadId),
      );
  }
}

/** The cardinal's word before a walk-in, and whether he can still speak openly (Act II: the reserve channel). */
export const WALK_IN_OPENERS: Record<"open" | "hostage", string[]> = {
  open: [
    "A walk-in. They were afraid, and came forward anyway.",
    "A parish priest passed this up the chain.",
    "Someone has come forward on their own.",
  ],
  hostage: [
    "Reserve channel. A walk-in, still willing to trust the Church.",
    "A walk-in, who found us even now. I don't know how.",
    "Valsecchi. Someone came forward. I gave them your channel.",
  ],
};

/** Daily: someone who has seen an operation may come forward on their own, anywhere. Everything
 *  else is found by the intelligence section (sim/intel/intel.ts). Walk-ins can't tell the real thing
 *  from their fears, so some volunteers bring nothing (noise, in the honest proportion). */
export function dailyOperations(s: GameState) {
  const r = rng(s);
  for (const op of [...s.operations]) {
    if (op.leadId || isAlarm(op)) continue;
    if (r.chance(volunteerChance(s, op.regionId))) surfaceLead(s, op, "volunteer", true);
  }
}
