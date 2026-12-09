// HUMINT: sources (docs/design/covert.md). A source is a person on the map
// with a file; we develop them as a contact over meetings with a handler
// (sim/intel/sources.ts) and recruit them as an agent, who does for a monthly
// fee the one job their occupation allows:
//
//   facilitator gets us in and out: teams operate where they otherwise can't
//              (hostile regions, Europe while the Vatican is hostage), weapons
//              wait for a team that flew in unarmed, an escape route (the
//              ratline) runs to our nearest base, and bodies and captives
//              leave with no aircraft of ours; hears a little where we can't go
//   pr         a steady push on support, and blunts the bloodlines' campaigns
//   informant  HUMINT collection for the intelligence section in its region (sim/intel/intel.ts)
import { bloodlineById } from "../../data/bloodlines";
import { CULTURES, REGION_RECRUITING, type CultureId } from "../../data/names";
import { REGIONS, regionById } from "../../data/regions";
import { isDestroyed } from "../campaign/bloodlines";
import { changeSupport } from "../economy/economy";
import { distanceNm } from "../core/geo";
import { TIER_REWARD, type Tier } from "./judged";
import { rng, type Rng } from "../core/rng";
import {
  addLog,
  isReady,
  type CovertEffect,
  type GameState,
  type Installation,
  LeadVia,
  supportLevel,
} from "../core/state";
import { addClues } from "./networks";
import { EUROPE_CLOSED, europeClosed, isEurope } from "../campaign/story";
import { type LatLon } from "../core/time";
import { callChance, offerHumint, humintOptions } from "./assetCalls";

export type AssetKind = "facilitator" | "pr" | "informant";
const ASSET_KIND_IDS: AssetKind[] = ["facilitator", "pr", "informant"];
export const isAssetKind = (k: unknown): k is AssetKind => ASSET_KIND_IDS.includes(k as AssetKind);

/** Where a source stands on the houses: from never having noticed them to working for them (a double). */
export type VampStance = "unaware" | "uneasy" | "afraid" | "theirs";
/** Where a source stands on us, worst to best. */
export const US_STANCES = ["hostile", "wary", "open", "committed"] as const;
export type UsStance = (typeof US_STANCES)[number];
/** Why they would help: it decides what a meeting with them tests (sim/intel/sources.ts). */
export type Motive = "faith" | "money" | "grievance" | "fear";
/** Parts of the file we can't see until a meeting fills them in. */
export type DossierField = "habits" | "access" | "motive" | "vamps" | "us";

/** A HUMINT source (docs/design/covert.md): a person on the map with a file. A contact while we
 *  develop them; an agent once recruited, paid monthly, doing the job their occupation allows. */
export interface Asset {
  id: string;
  kind: AssetKind;
  /** Contact (being developed, unpaid) or agent (recruited). */
  stage: "contact" | "agent";
  /** The person. */
  name: string;
  female: boolean;
  age: number;
  /** Who they are ("customs officer"). */
  role: string;
  regionId: string;
  city: string;
  pos: LatLon;
  /** When we opened the file. */
  metAt: number;
  /** When they were recruited (0 while a contact). */
  recruitedAt: number;
  /** Their fee once recruited (0 while a contact). */
  monthly: number;
  /** Meetings held, and when the last one was (or the file was opened). */
  meetings: number;
  lastMet: number;
  /** When they last gave us intel (debriefs need time between them). */
  lastIntel?: number;
  /** Pattern of life, one line. */
  habits: string;
  /** The den tree they are near enough to see, for as long as it stands: enduring access (a
   *  high-tier informant's; sourceTier). */
  access: { bloodline: string; denId: string } | null;
  /** A low-tier informant's one thing seen: a nest, told at the first good meeting (`told`). */
  target?: { bloodline: string; siteId: string };
  told?: true;
  /** The truth about them. */
  vamps: VampStance;
  us: UsStance;
  motive: Motive;
  /** What we have learned of the file; `vamps` and `us` are our reading, which a double fools. */
  known: Partial<Record<"habits" | "access" | "motive", true>>;
  read: { vamps?: VampStance; us?: UsStance };
  /** A turned thrall: a source inside this bloodline (now and then a den clue on it). */
  bloodline?: string;
}

export const isAgent = (a: Asset) => a.stage === "agent";
/** The sources working for us (contacts do nothing until recruited). */
export const agentsOf = (s: GameState) => s.assets.filter(isAgent);

/** Informants who have seen one thing: a single nest, told at the first meeting, and nothing after.
 *  Recruiting one is money spent on someone with nothing more to give. */
export const LOW_INFORMANTS = [
  "night-shift nurse",
  "morgue attendant",
  "paramedic",
  "social worker",
  "hotel concierge",
  "taxi dispatcher",
  "night porter",
  "security guard",
  "bartender",
];
/** Informants placed to see a great deal, for as long as they last: a den tree, followed when it
 *  moves or falls, and the operations around it as they are planned. */
export const HIGH_INFORMANTS = [
  "police detective",
  "emergency physician",
  "coroner",
  "police dispatcher",
  "city councillor",
  "public prosecutor",
  "hospital administrator",
];
export const ASSET_KINDS: Record<
  AssetKind,
  { name: string; gives: string; base: number; weight: number; roles: string[] }
> = {
  facilitator: {
    name: "Facilitator",
    base: 25_000,
    weight: 0.5,
    gives:
      "gets us in and out: teams operate here even when the region is hostile or closed to us, weapons wait for a team that flew in unarmed, a ratline takes blown people out, and bodies and captives leave without an aircraft of ours",
    roles: [
      "customs officer",
      "border police captain",
      "airport security chief",
      "port authority inspector",
      "freight forwarder",
      "charter pilot",
      "long-haul trucker",
      "people smuggler",
      "arms broker",
      "parish priest near the border",
    ],
  },
  pr: {
    name: "PR",
    base: 30_000,
    weight: 0.25,
    gives: "works opinion in the region for us, and blunts the bloodlines' media campaigns here",
    roles: [
      "newspaper editor",
      "television producer",
      "city councillor",
      "bishop's press secretary",
      "radio host",
    ],
  },
  informant: {
    name: "Informant",
    base: 25_000,
    weight: 0.25,
    gives:
      "gives the intelligence section HUMINT in the region: surer leads, and evidence from people",
    // Two tiers (hidden from the player; sourceTier): most have seen one thing, a few see a great deal.
    roles: [...LOW_INFORMANTS, ...HIGH_INFORMANTS],
  },
};

/** A source's tier, by who they are (never shown): high-tier informants have enduring value. */
export const sourceTier = (a: { kind: AssetKind; role: string }): "low" | "high" =>
  a.kind === "informant" && HIGH_INFORMANTS.includes(a.role) ? "high" : "low";

/** Share of source leads that are doubles, by how they reached us. */
export const DOUBLE_SHARE: Record<LeadVia, number> = {
  sigint: 0.08,
  humint: 0.15,
  volunteer: 0.25,
  osint: 0.05,
  news: 0,
};
/** Daily detection rate an informant adds in its region (a station's own is 0.5). */
export const INFORMANT_RATE = 0.2;
/** Daily detection rate a facilitator adds where no station can be (hostile, or closed Europe). */
const ACCESS_HEARING_RATE = 0.1;
/** Daily chance, per unheard operation and per point of Catholic presence, that a volunteer comes forward. */
const VOLUNTEER_RATE = 0.0015;
/** Support a PR asset adds a day, and how much of the bloodlines' media damage gets through where one works. */
const PR_SUPPORT_PER_DAY = 0.004;
export const PR_MEDIA_DAMPING = 0.5;
/** A facilitator's ratline: chance an unarmed agent caught by a double gets out along it; odds bonus for an armed escape; overland exfiltration time multiplier. */
export const RATLINE_ESCAPE = 0.6;
export const RATLINE_FIGHT_BONUS = 0.2;
export const RATLINE_SPEEDUP = 0.5;
/** What a facilitator charges each time they do something for us (weapons on arrival, a ratline, a crate out). */
export const FACILITATOR_FEE = 25_000;

export const hasAsset = (s: GameState, regionId: string, kind: AssetKind) =>
  s.assets.some((a) => isAgent(a) && a.regionId === regionId && a.kind === kind);

/** Our facilitator in a region (a recruited agent), if any. */
export const facilitatorIn = (s: GameState, regionId: string) =>
  s.assets.find((a) => isAgent(a) && a.regionId === regionId && a.kind === "facilitator");

/** A region our jets can't set down in without a facilitator: support below 0 (docs/design/geoscape.md). */
export const isClosed = (s: GameState, regionId: string) =>
  supportLevel(s.regions[regionId]?.support ?? 0) < 0;

/** Why a team can't operate (or a jet land) in a region, or null. A facilitator opens a closed region. */
export function accessBlocker(s: GameState, regionId: string): string | null {
  if (!isClosed(s, regionId) || hasAsset(s, regionId, "facilitator")) return null;
  const name = regionById(regionId)?.name ?? "That region";
  if (europeClosed(s) && isEurope(regionId))
    return `${EUROPE_CLOSED} (A facilitator in ${name} would get a team in.)`;
  return `${name} has turned against the Church: no jet of ours can land there without a facilitator.`;
}

/** A fee in line with what the asset is worth: more in rich regions, more where it's dangerous to help us. */
/** What a motive does to the fee: money costs more, faith asks for little. */
const MOTIVE_FEE: Record<Motive, number> = { money: 1.5, faith: 0.5, grievance: 0.8, fear: 1 };

export function assetFee(
  s: GameState,
  kind: AssetKind,
  regionId: string,
  motive: Motive = "fear",
): number {
  const region = regionById(regionId);
  const mean = REGIONS.reduce((a, r) => a + r.funding, 0) / REGIONS.length;
  const rich = Math.max(0.6, Math.min(1.6, 0.6 + 0.4 * ((region?.funding ?? mean) / mean)));
  const support = s.regions[regionId]?.support ?? 0;
  const danger = 1 + 0.15 * Math.max(0, -support);
  return Math.round((ASSET_KINDS[kind].base * rich * danger * MOTIVE_FEE[motive]) / 1_000) * 1_000;
}

export const monthlyHumintCost = (s: GameState) => agentsOf(s).reduce((a, x) => a + x.monthly, 0);

/** Daily detection rates from HUMINT, by region (added to SIGINT's). */
export function humintRates(s: GameState): Map<string, number> {
  const rates = new Map<string, number>();
  for (const a of agentsOf(s)) {
    let v = 0;
    // Only a high-tier informant hears much; a low-tier one has told what they saw.
    if (a.kind === "informant") v = sourceTier(a) === "high" ? INFORMANT_RATE : 0;
    else if (a.kind === "facilitator" && isClosed(s, a.regionId)) v = ACCESS_HEARING_RATE;
    if (v) rates.set(a.regionId, (rates.get(a.regionId) ?? 0) + v);
  }
  return rates;
}

/** Daily chance a volunteer comes forward about an operation nobody has heard of yet. */
export function volunteerChance(s: GameState, regionId: string): number {
  const presence = REGION_RECRUITING[regionId]?.presence ?? 0.1;
  const support = s.regions[regionId]?.support ?? 0;
  // People come forward where the Church is present and trusted.
  return VOLUNTEER_RATE * presence * Math.max(0.2, Math.min(2, 1 + support / 3));
}

/** Who a source is, and what they could become for us. */
export function sourceProfile(r: Rng): { asset: AssetKind; role: string } {
  let x = r.next() * ASSET_KIND_IDS.reduce((a, k) => a + ASSET_KINDS[k].weight, 0);
  let asset: AssetKind = "informant";
  for (const k of ASSET_KIND_IDS)
    if ((x -= ASSET_KINDS[k].weight) <= 0) {
      asset = k;
      break;
    }
  return { asset, role: r.pick(ASSET_KINDS[asset].roles) };
}

function personName(r: Rng, regionId: string, female?: boolean): string {
  const mix = REGION_RECRUITING[regionId]?.cultures ?? { italian: 1 };
  const entries = Object.entries(mix) as [CultureId, number][];
  let x = r.next() * entries.reduce((a, [, w]) => a + w, 0);
  let culture = entries[0]![0];
  for (const [c, w] of entries)
    if ((x -= w) <= 0) {
      culture = c;
      break;
    }
  const pool = CULTURES[culture];
  return `${r.pick((female ?? r.chance(0.5)) ? pool.female : pool.male)} ${r.pick(pool.surnames)}`;
}

/** Roles under vows (or the bishop's own office): no Mass "again", no new car, no children. */
export const CLERGY = /priest|prioress|bishop/;

/** "a customs officer", "an airport security chief". */
export const withArticle = (role: string) => `${/^[aeiou]/i.test(role) ? "an" : "a"} ${role}`;

/** Someone who works for us from the start, with nothing left to learn about them (a turned thrall).
 *  Sources met in the field open a file instead (sim/intel/sources.ts, openFile). */
export function recruitAsset(
  s: GameState,
  kind: AssetKind,
  role: string,
  regionId: string,
  city: string,
  pos: LatLon,
  female?: boolean,
  file: Partial<Pick<Asset, "habits" | "access" | "vamps" | "us" | "motive">> = {},
): Asset {
  const a = newPerson(s, kind, role, regionId, city, pos, female, file);
  a.stage = "agent";
  a.recruitedAt = s.time;
  a.monthly = assetFee(s, kind, regionId, a.motive);
  a.known = { habits: true, access: true, motive: true };
  a.read = { vamps: a.vamps === "theirs" ? "afraid" : a.vamps, us: a.us };
  s.assets.push(a);
  addLog(s, `New agent in ${city}: ${a.name}, ${role} (${ASSET_KINDS[kind].name}).`, "good");
  return a;
}

/** A person's file, not yet on our books: everything true, nothing known. */
export function newPerson(
  s: GameState,
  kind: AssetKind,
  role: string,
  regionId: string,
  city: string,
  pos: LatLon,
  female: boolean | undefined,
  file: Partial<Pick<Asset, "habits" | "access" | "vamps" | "us" | "motive">>,
): Asset {
  const r = rng(s);
  const isFemale = female ?? (/prioress/.test(role) ? true : r.chance(0.5));
  return {
    id: `asset-${s.nextId++}`,
    kind,
    stage: "contact",
    role,
    regionId,
    city,
    name: personName(r, regionId, isFemale),
    female: isFemale,
    age: r.int(26, 63),
    // A little apart from the others in town, so markers don't stack.
    pos: { lat: pos.lat + r.real(-0.3, 0.3), lon: pos.lon + r.real(-0.3, 0.3) },
    metAt: s.time,
    recruitedAt: 0,
    monthly: 0,
    meetings: 0,
    lastMet: s.time,
    habits: file.habits ?? habitsFor(r, role),
    access: file.access ?? null,
    vamps: file.vamps ?? r.pick(["unaware", "uneasy", "afraid"] as const),
    us: file.us ?? r.pick(["wary", "open"] as const),
    motive: file.motive ?? r.pick(["faith", "money", "grievance", "fear"] as const),
    known: {},
    read: {},
  };
}

/** A pattern of life: the hours their work keeps, and something they do the same way every week. */
const SCHEDULES: [RegExp, string[]][] = [
  [
    /nurse|orderly|paramedic|morgue|dispatcher|concierge|porter|bartender|doctor|physician/,
    [
      "Works nights, four on and three off",
      "Night shifts, Tuesday to Saturday",
      "Rotating twelve-hour shifts",
    ],
  ],
  [
    /police|detective|inspector|officer|captain|guard|security/,
    [
      "Rotating shifts; drinks with colleagues on Fridays",
      "Days this month, nights the next",
      "Office hours, often late",
    ],
  ],
  [
    /priest|prioress|bishop|sister|brother/,
    [
      "Morning Mass daily; visits the sick in the afternoons",
      "Keeps the hours of the office; rarely leaves the parish",
    ],
  ],
  [
    /pilot|trucker|driver|smuggler/,
    [
      "Away for days at a time; home at weekends",
      "Long runs, irregular hours; sleeps by day between them",
    ],
  ],
];
const OFFICE = [
  "Office hours, home by seven",
  "Office hours; lunches at the same place every day",
  "Works from home three days a week",
];
const PERSONAL = [
  "Mass on Sunday mornings",
  "runs along the river at dawn",
  "plays cards at the same bar on Thursdays",
  "visits an elderly mother every evening",
  "lives alone; few visitors",
  "gambles online, small stakes",
  "takes the same tram every day",
  "walks a dog late at night",
  "coaches a youth football team at weekends",
  "drinks more than they admit",
  "two children, shared custody",
  "volunteers at a soup kitchen on Wednesdays",
];
export function habitsFor(r: Rng, role: string): string {
  const pool = SCHEDULES.find(([re]) => re.test(role))?.[1] ?? OFFICE;
  const personal = PERSONAL.filter((x) => !CLERGY.test(role) || !/children|gambles|drinks/.test(x));
  return `${r.pick(pool)}; ${r.pick(personal)}.`;
}

export function dismissAsset(s: GameState, id: string): string | null {
  const a = s.assets.find((x) => x.id === id);
  if (!a) return "No such agent.";
  if (s.coverUps.some((c) => c.assetId === id && c.startedAt))
    return `${a.name} is in the middle of something. Call it off first.`;
  removeAsset(s, a);
  addLog(s, `${a.name} (${a.role}, ${a.city}) is let go.`);
  return null;
}

/** An asset is gone (let go or burned): offers that ran through them lapse. */
export function removeAsset(s: GameState, a: Asset) {
  s.assets = s.assets.filter((x) => x !== a);
  s.coverUps = s.coverUps.filter((c) => c.assetId !== a.id || !!c.startedAt);
}

/** Where a ratline leads: our nearest operational base outside closed Europe. */
export function ratlineEnd(s: GameState, a: Asset): Installation | null {
  return (
    s.installations
      .filter(
        (b) => b.kind === "base" && isReady(s, b) && !(europeClosed(s) && isEurope(b.regionId)),
      )
      .sort((x, y) => distanceNm(x.pos, a.pos) - distanceNm(y.pos, a.pos))[0] ?? null
  );
}

/** Daily: PR assets work opinion, turned thralls whisper, and assets call. */
export function dailyHumint(s: GameState) {
  for (const a of agentsOf(s)) {
    if (a.kind === "pr") {
      changeSupport(s, a.regionId, PR_SUPPORT_PER_DAY);
    }
    if (a.bloodline && !isDestroyed(s, a.bloodline) && rng(s).chance(TURNED_CLUE_CHANCE)) {
      const lines = addClues(s, a.bloodline, 1);
      addLog(
        s,
        `Our thrall inside ${bloodlineById(a.bloodline)?.name ?? "the bloodline"} whispers: ${lines.join("; ").toLowerCase()}.`,
        "good",
      );
    }
  }
  if (s.openWar && s.story.exposed) return; // disowned: nobody calls a Church that has none
  const r = rng(s);
  for (const a of agentsOf(s)) {
    if (s.coverUps.some((c) => c.assetId === a.id)) continue;
    if (r.chance(callChance(s, a))) offerHumint(s, a, "call");
  }
  const open = s.coverUps.filter((c) => c.kind === "disinfo" && !c.startedAt).length;
  if (agentsOf(s).length && open < MAX_DISINFO_OFFERS && r.chance(DISINFO_RATE)) {
    // Through an asset placed to do it: a story to plant needs a PR asset, a false trail someone the bloodline listens to.
    const able = agentsOf(s).filter(
      (a) =>
        !s.coverUps.some((c) => c.assetId === a.id) && humintOptions(s, a, "disinfo", r).length,
    );
    if (able.length) offerHumint(s, r.pick(able), "disinfo");
  }
}

// The numbers behind asset calls and disinformation (assetCalls.ts) and turned
// thralls (turned.ts), shared with the daily tick here.

/** An asset calls about once in this many days (more in a bloodline's homeland, and when secrecy is low). */
export const CALL_RATE = 1 / 50;
/** A call nobody answers: the chance the asset is burned anyway. */
export const IGNORED_BURN = 0.15;
/** Daily chance of a disinformation offer while we hold any asset; at most this many open. */
const DISINFO_RATE = 0.035;
const MAX_DISINFO_OFFERS = 2;
/** Share of failures that are catastrophic (the whole regional network burns). */
export const CATASTROPHE_SHARE = 0.3;
export const CATASTROPHE_SHARE_VERY_HARD = 0.45;
/** A strike on a site disinformation has drawn into a trap. */
export const TRAP_BONUS = 0.25;
/** False trail: how long the bloodline's next operation is put off. */
export const FALSE_TRAIL_DAYS = 10;
export const COUNTER_STORY_SUPPORT = 0.6;
/** A turned thrall: the daily chance it passes on a den clue; the recruiting roll; its fee against an informant's. */
const TURNED_CLUE_CHANCE = 1 / 30;
export const TURNED_FEE_SHARE = 0.5;

/** What success brings, scaled by tier (hard jobs pay more). */
export function effectWords(e: CovertEffect, tier?: Tier): string {
  const k = TIER_REWARD[tier ?? "routine"];
  switch (e) {
    case "steady":
      return "They stay with us";
    case "lead":
      return "A lead";
    case "intel":
      return "A nest revealed";
    case "cheaper":
      return `Their fee drops ${Math.round(20 * k)}%`;
    case "false-trail":
      return "Their operations put off, sites drawn into a trap";
    case "counter-story":
      return `Support +${(Math.round(COUNTER_STORY_SUPPORT * k * 20) / 20).toFixed(2)}`;
    case "bait":
      return k >= TIER_REWARD.hard
        ? "A long step up the house's line"
        : "A step up the house's line";
  }
}
