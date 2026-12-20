// The houses' networks (docs/design/intelligence.md). Each house is a lair,
// DENS dens under it and 2–4 nests under each den, placed when the campaign
// starts. A site's people run the house's operations, so a lead points at a
// real site. We climb every house (user, 2026-12-20): exploiting a raided nest,
// snatching one of its people or questioning a captive gives a den clue; every
// CLUES_PER_DEN clues reveal a den, and a turned thrall points straight at one.
// A den raided gives the lair only through what the team brings out of it: its
// master taken alive and interrogated, or its phones and laptops (always
// seized) exploited (sim/intel/exploit.ts); one den pinpoints it. A head of a
// front also needs its lieutenant fallen: its own den narrows the lair to a
// region, the lieutenant's lair gives the rest, in either order. A house that
// runs out of dens before then sets up another. A found lair doesn't move:
// the house strikes first, assaulting one of our bases until the lair is hit.
// None of these counts is shown: the player reads where the hunt stands in words.
import { gainOf } from "../people/aptitudes";
import { noteActivity } from "./activity";
import { AGNES, BLOODLINES, type BloodlineDef, bloodlineById } from "../../data/bloodlines";
import { LORE, LORE_STEP } from "../../data/lore";
import { ELDERS } from "../../data/people";
import { neighboursOf, regionById } from "../../data/regions";
import {
  aliveBloodlines,
  BOLDNESS_PER_FALLEN,
  destroyedCount,
  isDestroyed,
  isDormant,
  lairLocked,
} from "../campaign/bloodlines";
import { lieutenantFallen, standingLieutenant } from "../campaign/fronts";
import { fight, type FightResult, type Threat } from "../missions/combat";
import { distanceNm } from "../core/geo";
import { scaled, SITE_KINDS } from "../missions/common";
import { healPerDay, loseBase } from "../people/personnel";
import { combatMods } from "../base/research";
import { rng, type Rng } from "../core/rng";
import { changeSecrecy } from "../campaign/secrecy";
import {
  addLog,
  improvementLine,
  isReady,
  post,
  train,
  type Agent,
  type GameState,
  type HouseNetwork,
  type Installation,
  type NetSite,
  type Site,
  isDeployed,
  agentName,
  agentById,
  missionById,
  remember,
} from "../core/state";
import {
  armDefenders,
  foughtResult,
  holdDefence,
  settleStaff,
  settlers,
  type DefenceOutcome,
} from "../campaign/defence";
import { DAY, type LatLon } from "../core/time";

export const DENS = 3;
export const NESTS_PER_DEN = [2, 4] as const;
/** Den clues that reveal one den. */
export const CLUES_PER_DEN = 2;
/** Dens whose captive or devices told us of the lair, to pinpoint it (a head: and its lieutenant fallen). */
export const LAIR_INTEL = 1;
/** Each page (raid, snatch, questioning) opens this much of the chronicle (data/lore.ts: 20..80; 100 is the lair). */
export const PAGE_STEP = LORE_STEP;
/** Once its lair is found, a house waits this long before it may strike, then tries on any day by
 *  this chance (user: a player who waits ten days more has guests); twice as likely in open war. */
export const ASSAULT_GRACE_DAYS = 7;
export const ASSAULT_CHANCE = 0.1;
/** Daily chance a house strikes a base it knows of without its lair found (fronts.ts): lower, from
 *  afar. Tune. */
export const EXPOSED_ASSAULT_CHANCE = 0.03;
const OPEN_WAR_ASSAULT = 2;
/** After an assault, won or lost, the house regroups this long. */
const ASSAULT_RESPITE_DAYS = 20;
/** A house strikes bases in its homelands or this close to its lair. */
export const ASSAULT_REACH_NM = 3000;
/** What a house sends against a base (scaled like any site), and the defenders' edge at home. */
const ASSAULT_THREAT: Threat = { thralls: 8, vampires: 3 };
/** A raid from afar (fronts.ts): a strike party, not the lair's strength. Tune. */
const RAID_THREAT: Threat = { thralls: 4, vampires: 1 };
export const HOME_ADVANTAGE = 0.15;
/** Secrecy a battle at one of our bases costs. */
const ASSAULT_SECRECY = 1.5;
/** A lair (and a den) stays put until it is hit (far future, JSON-safe). */
export const NEVER = 8.64e15;
/** The networks have a random stream of their own, so placing them doesn't move the campaign's. */
const NETWORK_SALT = 0x2545f491;

const shortOf = (id: string) => bloodlineById(id)?.short ?? "the house";
const nameOf = (id: string) =>
  (bloodlineById(id)?.name ?? "the bloodline").replace(/^The /, "the ");

/** A city in a region (one of its `top` largest), with a little scatter. */
function placeIn(
  r: Rng,
  regionId: string,
  top = 6,
  jitter = 0.12,
): { regionId: string; city: string; pos: LatLon } {
  const region = regionById(regionId)!;
  const city = region.cities.length
    ? r.pick(region.cities.slice(0, top))
    : { name: region.name, ...region.label };
  return {
    regionId,
    city: city.name,
    pos: { lat: city.lat + r.real(-jitter, jitter), lon: city.lon + r.real(-jitter, jitter) },
  };
}

/** Where a nest stands near its den: its own region 40%, next door 35%, else anywhere in the homelands. */
const PLACE_REACH: Reach = { own: 0.4, next: 0.35 };

/** Shares of a region's own, and its neighbours in the homelands; the rest anywhere in them. */
export interface Reach {
  own: number;
  next: number;
}

/**
 * Where a nest stands, or where a site's people work: its own region, often
 * next door, now and then anywhere in the homelands. With no neighbour in the
 * homelands, next door's share stays at home when `tight`.
 */
export function nearRegion(
  r: Rng,
  b: BloodlineDef,
  regionId: string,
  reach: Reach = PLACE_REACH,
  tight = false,
): string {
  const near = neighboursOf(regionId).filter((x) => b.homeRegions.includes(x));
  const x = r.next();
  if (x < reach.own) return regionId;
  if (x < reach.own + reach.next)
    return near.length ? r.pick(near) : tight ? regionId : r.pick(b.homeRegions);
  return r.pick(b.homeRegions);
}

function buildNetwork(r: Rng, b: BloodlineDef): HouseNetwork {
  let n = 0;
  const id = (kind: string) => `net-${b.id}-${kind}${n++}`;
  const lairAt = placeIn(r, r.pick(b.homeRegions), 3, 0);
  const lair: NetSite = {
    id: id("lair"),
    kind: "lair",
    parentId: null,
    ...lairAt,
    known: false,
    raided: false,
  };
  const sites: NetSite[] = [lair];
  const regions = r.shuffle(b.homeRegions);
  for (let d = 0; d < DENS; d++) {
    const den: NetSite = {
      id: id("den"),
      kind: "den",
      parentId: lair.id,
      ...placeIn(r, regions[d % regions.length]!),
      known: false,
      raided: false,
    };
    sites.push(den);
    for (let k = r.int(NESTS_PER_DEN[0], NESTS_PER_DEN[1]); k > 0; k--)
      sites.push({
        id: id("nest"),
        kind: "nest",
        parentId: den.id,
        ...placeIn(r, nearRegion(r, b, den.regionId)),
        known: false,
        raided: false,
      });
  }
  return { sites, clues: 0, pages: 0, lairIntel: [], nextAssaultAt: null };
}

/** Every house's network, from the campaign's seed. */
export function newNetworks(seed: number): Record<string, HouseNetwork> {
  const r = rng({ rng: (seed ^ NETWORK_SALT) | 0 });
  return Object.fromEntries(BLOODLINES.map((b) => [b.id, buildNetwork(r, b)]));
}

export const networkOf = (s: GameState, id: string): HouseNetwork =>
  (s.networks[id] ??= { sites: [], clues: 0, pages: 0, lairIntel: [], nextAssaultAt: null });

/** A network site by id, with its house. */
export function findNetSite(
  s: GameState,
  netId: string | undefined,
): { bloodline: string; site: NetSite } | null {
  if (!netId) return null;
  for (const [bloodline, net] of Object.entries(s.networks)) {
    const site = net.sites.find((x) => x.id === netId);
    if (site) return { bloodline, site };
  }
  return null;
}

/** Dens we have found: on the map now, or already burned. */
export const densFound = (net: HouseNetwork) =>
  net.sites.filter((x) => x.kind === "den" && (x.known || x.raided)).length;
export const densRaided = (net: HouseNetwork) =>
  net.sites.filter((x) => x.kind === "den" && x.raided).length;

/** How much of a house's chronicle is open (0..100, data/lore.ts): a page per raid, all of it once the lair is found. */
export function knowledgeOf(s: GameState, id: string): number {
  const st = s.bloodlines[id];
  if (st?.lairId || st?.destroyedAt) return 100;
  return Math.min(100 - PAGE_STEP, (s.networks[id]?.pages ?? 0) * PAGE_STEP);
}

/** A raid, snatch or questioning taught us something: the next page of the chronicle. */
export function addPage(s: GameState, bloodline: string) {
  const before = knowledgeOf(s, bloodline);
  networkOf(s, bloodline).pages++;
  const after = knowledgeOf(s, bloodline);
  for (const e of LORE[bloodline] ?? [])
    if (before < e.at && after >= e.at && e.at < 100)
      addLog(s, `${e.title}, new in the file on ${nameOf(bloodline)} (Archive, 7).`, "good");
}

/** The site a new operation is run from: a nest, sometimes a den; the lair only when nothing else is left. */
export function runner(s: GameState, bloodline: string, r: Rng): NetSite | null {
  const live = networkOf(s, bloodline).sites.filter((x) => !x.raided);
  const pool: [NetSite, number][] = live
    .filter((x) => x.kind !== "lair")
    .map((x) => [x, x.kind === "nest" ? 1 : 0.4]);
  if (!pool.length) return live.find((x) => x.kind === "lair") ?? null;
  let x = r.next() * pool.reduce((a, [, w]) => a + w, 0);
  for (const [site, w] of pool) if ((x -= w) <= 0) return site;
  return pool[pool.length - 1]![0];
}

/** Puts a network site on the map as a strike target (or returns the one already there). */
export function revealSite(
  s: GameState,
  ns: NetSite,
  bloodline: string,
  opts: { expiresAt?: number; story?: string } = {},
): Site {
  const there = s.sites.find((x) => x.netId === ns.id);
  if (there) {
    ns.known = true;
    return there;
  }
  const t = scaled(s, SITE_KINDS[ns.kind]);
  const site: Site = {
    id: ns.kind === "lair" ? `lair-${bloodline}` : `site-${s.nextId++}`,
    netId: ns.id,
    bloodline,
    kind: ns.kind,
    regionId: ns.regionId,
    city: ns.city,
    pos: ns.pos,
    revealedAt: s.time,
    // A nest or den may move any day (dailyNetworks); a lair never does. The story can set a deadline.
    expiresAt: opts.expiresAt ?? NEVER,
    thralls: t.thralls,
    vampires: t.vampires,
    missionId: null,
    ...(opts.story ? { story: opts.story } : {}),
  };
  s.sites.push(site);
  ns.known = true;
  noteActivity(s, site.regionId, ns.kind === "lair" ? 2 : 1, bloodline);
  if (ns.kind === "lair") {
    s.bloodlines[bloodline]!.lairId = site.id;
    networkOf(s, bloodline).nextAssaultAt = s.time + ASSAULT_GRACE_DAYS * DAY;
  }
  return site;
}

/** The site packs up and goes elsewhere in its region (or next door, in the homelands): we lose sight of it. */
export function moveSite(s: GameState, ns: NetSite, bloodline: string) {
  const b = bloodlineById(bloodline)!;
  const r = rng(s);
  Object.assign(ns, placeIn(r, nearRegion(r, b, ns.regionId)));
  ns.known = false;
  // Whatever we had on the map is stale now: gone, unless a team is on its way, which finds the
  // place empty (a dud: docs/design/levels.md).
  // A site a team is at, or one of our aircraft is flying to, stays on the map for it, empty.
  const held = (x: (typeof s.sites)[number]) =>
    !!x.missionId ||
    s.aircraft.some((a) => a.flight?.to.kind === "site" && a.flight.to.id === x.id);
  for (const x of s.sites) if (x.netId === ns.id && held(x)) x.moved = true;
  s.sites = s.sites.filter((x) => x.netId !== ns.id || held(x));
}

/** Moves an unknown nest of the house to this city (a scripted operation). */
function nestAt(
  s: GameState,
  bloodline: string,
  regionId: string,
  city: string,
  pos: LatLon,
): NetSite | null {
  const free = networkOf(s, bloodline).sites.filter(
    (x) => x.kind === "nest" && !x.raided && !x.known,
  );
  const ns =
    free.find((x) => x.regionId === regionId && x.city === city) ??
    free.find((x) => x.regionId === regionId) ??
    free[0];
  if (!ns) return null;
  Object.assign(ns, { regionId, city, pos: { lat: pos.lat + 0.04, lon: pos.lon - 0.04 } });
  return ns;
}

/** A den the clues point to: under the nests we've burned, where we can. */
function nextDen(net: HouseNetwork): NetSite | undefined {
  const dens = net.sites.filter((x) => x.kind === "den" && !x.known && !x.raided);
  const burned = (d: NetSite) => net.sites.filter((x) => x.parentId === d.id && x.raided).length;
  return dens.sort((a, b) => burned(b) - burned(a))[0];
}

/** A den we don't know yet goes on the map: `preferId` if it still can (a turned thrall's own), else the
 *  one the clues point to. Null: every den of the house is known or burned. */
export function pointToDen(s: GameState, bloodline: string, preferId?: string): NetSite | null {
  const net = networkOf(s, bloodline);
  const own = net.sites.find((x) => x.id === preferId && x.kind === "den");
  const den = own && !own.known && !own.raided ? own : nextDen(net);
  if (!den) return null;
  revealSite(s, den, bloodline);
  return den;
}

/** Adds den clues; enough of them reveal a den. Returns lines for a debrief. */
export function addClues(s: GameState, bloodline: string, n: number): string[] {
  if (n <= 0 || isDestroyed(s, bloodline)) return [];
  const net = networkOf(s, bloodline);
  net.clues += n;
  const lines: string[] = [];
  while (densFound(net) < Math.floor(net.clues / CLUES_PER_DEN)) {
    const den = nextDen(net);
    if (!den) break;
    const site = revealSite(s, den, bloodline);
    lines.push(`It all points one way: a den of the ${shortOf(bloodline)} in ${den.city}`);
    const close = !s.bloodlines[bloodline]?.lairId && denIntel(net) < LAIR_INTEL;
    post(s, {
      kind: "site",
      title: `A den of ${nameOf(bloodline)}: ${den.city}`,
      body:
        `What we have taken from ${nameOf(bloodline)} points to one address in ${den.city}: a den, where the nests send their blood and money. ` +
        `About ${site.thralls} thralls and ${site.vampires === 1 ? "one of them" : `${site.vampires} of them`}. It will not relocate unless struck.` +
        (close
          ? `\n\nWe assess that a lieutenant at the den is in contact with the house's elder. He should be taken alive; failing that, his communications devices must be recovered.`
          : ""),
      regionId: den.regionId,
      pos: den.pos,
      refId: site.id,
    });
  }
  if (!lines.length) lines.push(`Something here points further up the ${shortOf(bloodline)} line`);
  return lines;
}

/** A lead that leads somewhere: the site behind its operation goes on the map (a den's people give a clue instead). */
export function revealFromLead(
  s: GameState,
  bloodline: string,
  siteId: string | undefined,
  where: { regionId: string; city: string; pos: LatLon },
): { site: Site | null; lines: string[]; text: string } {
  let ns = findNetSite(s, siteId)?.site ?? null;
  if (!ns || ns.raided) ns = nestAt(s, bloodline, where.regionId, where.city, where.pos);
  if (!ns)
    return {
      site: null,
      lines: addClues(s, bloodline, 1),
      text: `It leads up the line, toward a den of ${nameOf(bloodline)}.`,
    };
  if (ns.kind === "den" || ns.kind === "lair")
    return {
      site: null,
      lines: addClues(s, bloodline, 1),
      text: `The people behind this answer to a den of ${nameOf(bloodline)}. Another piece toward finding it.`,
    };
  if (ns.known)
    return {
      site: s.sites.find((x) => x.netId === ns.id) ?? null,
      lines: [],
      text: `It leads to the nest of ${nameOf(bloodline)} we already know of in ${ns.city}.`,
    };
  const site = revealSite(s, ns, bloodline);
  return {
    site,
    lines: [],
    text: `It points to a nest of ${nameOf(bloodline)} in ${ns.city}. Nests relocate quickly.`,
  };
}

/** A source points at a nest of the house: in this region if one is there, else the nearest. No nest left: a den clue. */
export function revealNest(
  s: GameState,
  bloodline: string,
  regionId: string,
): { site: Site | null; lines: string[] } {
  const free = networkOf(s, bloodline).sites.filter(
    (x) => x.kind === "nest" && !x.raided && !x.known,
  );
  const here = regionById(regionId);
  const at = here ? { lat: here.label.lat, lon: here.label.lon } : null;
  const ns =
    free.find((x) => x.regionId === regionId) ??
    (at ? [...free].sort((a, b) => distanceNm(a.pos, at) - distanceNm(b.pos, at))[0] : free[0]);
  if (!ns) return { site: null, lines: addClues(s, bloodline, 1) };
  return {
    site: revealSite(s, ns, bloodline),
    lines: [`A nest of the ${shortOf(bloodline)} in ${ns.city}`],
  };
}

/** After a strike on a site: what it does to the network. Returns lines for the debrief. */
export function afterStrike(
  s: GameState,
  site: Site,
  result: "success" | "partial" | "fail" | "abort",
): string[] {
  const found = findNetSite(s, site.netId);
  if (!found || result === "abort") return [];
  const { bloodline, site: ns } = found;
  const net = networkOf(s, bloodline);
  if (result === "success") {
    ns.raided = true;
    ns.known = false;
    addPage(s, bloodline);
    if (ns.kind === "nest") return addClues(s, bloodline, 1);
    if (ns.kind === "den") return [`A den of the ${shortOf(bloodline)} burned`];
    return [];
  }
  if (ns.kind === "lair") return [];
  moveSite(s, ns, bloodline);
  if (ns.kind === "den") {
    net.clues = Math.max(0, net.clues - 1);
    return [`The den has moved, and some of what led us to it is stale`];
  }
  return [];
}

/** A nest gave up waiting and moved on. */
export function siteLapsed(s: GameState, site: Site) {
  const found = findNetSite(s, site.netId);
  if (found && !found.site.raided) moveSite(s, found.site, found.bloodline);
}

/** What a fallen lieutenant's lair told us of its head's (an entry of `lairIntel` that is no den). */
const lieutenantMark = (lieutenant: string) => `from-${lieutenant}`;
/** Dens that have told us of the lair. */
export const denIntel = (net: HouseNetwork) =>
  net.lairIntel.filter((x) => !x.startsWith("from-")).length;

/** Whether the lair is pinpointed: a den of its has told us, and (a head) its lieutenant has fallen. */
export const lairPinpointed = (s: GameState, bloodline: string) =>
  denIntel(networkOf(s, bloodline)) >= LAIR_INTEL && !standingLieutenant(s, bloodline);

/**
 * A den's captive or devices told us of the lair (sim/intel/exploit.ts). The
 * first narrows it to a region; enough of them pinpoint it, and it goes on the
 * map (once it may: Agnes's waits for Act III). Returns what was learnt, or
 * null if that den had told us already.
 */
export function learnOfLair(
  s: GameState,
  bloodline: string,
  denId: string,
  how: "interrogation" | "domex",
): "narrowed" | "pinpointed" | null {
  const net = networkOf(s, bloodline);
  const lair = net.sites.find((x) => x.kind === "lair");
  if (!lair || net.lairIntel.includes(denId) || s.bloodlines[bloodline]?.lairId) return null;
  // One den knows what any den knows.
  if (denIntel(net) >= LAIR_INTEL) return null;
  net.lairIntel.push(denId);
  addPage(s, bloodline);
  const b = bloodlineById(bloodline)!;
  const region = regionById(lair.regionId)?.name ?? "its homelands";
  if (!lairPinpointed(s, bloodline)) {
    // A head: its dens know the region; only its lieutenant knows the rest (fronts.ts).
    const lieutenant = standingLieutenant(s, bloodline)!;
    post(s, {
      kind: "info",
      heading: "The hunt for the lair",
      title: `The lair of ${b.name}: somewhere in ${region}`,
      body:
        `We assess with confidence that the lair is in ${region}. ${headHiddenLine(bloodline, lieutenant)} When ${nameOf(lieutenant)} falls, what comes out of its lair should give us the rest.\n\n` +
        (how === "interrogation"
          ? "The house knows one of its own was taken, and may be looking for us."
          : "The house knows what was taken from the den and what it contains, and may be looking for us."),
      regionId: lair.regionId,
      pos: lair.pos,
    });
    return "narrowed";
  }
  if (lairLocked(s, bloodline)) {
    addLog(
      s,
      `We know where the lair of ${b.name} is, but it is beyond our reach for now.`,
      "neutral",
    );
    return "pinpointed";
  }
  revealLair(s, bloodline);
  return "pinpointed";
}

/** Why a head's own dens can't give its lair up in full. */
export const headHiddenLine = (head: string, lieutenant: string) => {
  const name = nameOf(head);
  return `${name.charAt(0).toUpperCase() + name.slice(1)} tells its own dens no more than the region where ${ELDERS[head]?.name ?? "its elder"} sleeps. Only ${nameOf(lieutenant)} knows the rest.`;
};

/**
 * A lieutenant's lair has fallen, and what came out of it (records, a survivor
 * questioned) gives up its head's lair (sim/campaign/fronts.ts). Lines for the debrief.
 */
export function lairFromLieutenant(s: GameState, lieutenant: string): string[] {
  const head = lieutenantFallen(s, lieutenant);
  if (!head || s.bloodlines[head]?.lairId) return [];
  const net = networkOf(s, head);
  const lair = net.sites.find((x) => x.kind === "lair");
  if (!lair) return [];
  if (!net.lairIntel.includes(lieutenantMark(lieutenant)))
    net.lairIntel.push(lieutenantMark(lieutenant));
  addPage(s, head);
  if (lairPinpointed(s, head)) {
    if (!lairLocked(s, head)) revealLair(s, head);
    return [
      `What came out of the lair, with what its den told us, gives up the lair of ${nameOf(head)}`,
    ];
  }
  // Its own den still to come: the region now, the place from one of its dens.
  const b = bloodlineById(head)!;
  const region = regionById(lair.regionId)?.name ?? "its homelands";
  post(s, {
    kind: "info",
    heading: "The hunt for the lair",
    title: `The lair of ${b.name}: somewhere in ${region}`,
    body: `What came out of the lair of ${nameOf(lieutenant)} puts the lair of ${nameOf(head)} in ${region}. To pinpoint it we need one of its own dens: its master taken alive, or its phones and laptops.`,
    regionId: lair.regionId,
    pos: lair.pos,
  });
  return [`What came out of the lair puts the lair of ${nameOf(head)} in ${region}`];
}

/** The lair, pinpointed: the elder's own words, and where. */
function revealLair(s: GameState, bloodline: string) {
  const b = bloodlineById(bloodline)!;
  const ns = networkOf(s, bloodline).sites.find((x) => x.kind === "lair");
  if (!ns) return;
  const site = revealSite(s, ns, bloodline);
  const elder = ELDERS[b.id];
  post(s, {
    kind: "site",
    speaker: b.id,
    title: `The lair of ${b.name}: ${ns.city}`,
    body:
      (elder ? `"${elder.reveal}"\n\n` : "") +
      `We have a high-confidence grid for the lair: ${ns.city}. ${elder ? `${elder.name} sleeps there` : "Its eldest sleeps there"}, under the sigil, with the line's full strength around it. Destroying the lair ends the bloodline. ` +
      `Recommend an early raid: the house is on high alert. The lair will not move, but until it is destroyed ${b.name.replace(/^The /, "the ")} may strike any of our bases within reach.`,
    regionId: ns.regionId,
    pos: site.pos,
    refId: site.id,
  });
}

/**
 * A house that has lost every den before we pinpoint its lair sets up another
 * in its homelands, with nests under it (a den burned with nothing taken from
 * it leaves the hunt to start again). Not while what we took from a den may
 * still tell us enough.
 */
function rebuildDens(s: GameState, bloodline: string, pending: number) {
  const net = networkOf(s, bloodline);
  if (denIntel(net) >= LAIR_INTEL || s.bloodlines[bloodline]?.lairId) return;
  if (net.sites.some((x) => x.kind === "den" && !x.raided)) return;
  if (denIntel(net) + pending >= LAIR_INTEL) return;
  const b = bloodlineById(bloodline)!;
  const lair = net.sites.find((x) => x.kind === "lair");
  if (!lair) return;
  const r = rng(s);
  const den: NetSite = {
    id: `net-${bloodline}-den-${s.nextId++}`,
    kind: "den",
    parentId: lair.id,
    ...placeIn(r, r.pick(b.homeRegions)),
    known: false,
    raided: false,
  };
  net.sites.push(den);
  for (let k = r.int(NESTS_PER_DEN[0], NESTS_PER_DEN[1]); k > 0; k--)
    net.sites.push({
      id: `net-${bloodline}-nest-${s.nextId++}`,
      kind: "nest",
      parentId: den.id,
      ...placeIn(r, nearRegion(r, b, den.regionId)),
      known: false,
      raided: false,
    });
}

/**
 * Dens of the house that haven't told us of the lair yet but still may: a
 * captive vampire from one held at a base or flying home, or its devices at a
 * base or coming home with a team.
 */
export function pendingDens(s: GameState, bloodline: string): number {
  const net = networkOf(s, bloodline);
  const dens = new Set<string>();
  const add = (siteId: string | undefined, house: string) => {
    if (siteId && house === bloodline && !net.lairIntel.includes(siteId)) dens.add(siteId);
  };
  for (const i of s.installations) {
    for (const c of i.captives ?? []) if (c.kind === "vampire") add(c.siteId, c.bloodline);
    for (const d of i.devices ?? []) add(d.siteId, d.bloodline);
  }
  for (const a of s.aircraft)
    for (const c of a.cargo?.captives ?? []) if (c.kind === "vampire") add(c.siteId, c.bloodline);
  for (const a of s.aircraft) for (const d of a.cargo?.devices ?? []) add(d.siteId, d.bloodline);
  return dens.size;
}

/** Bases a house can reach from its lair: in its homelands, or close enough. */
export function basesUnderThreat(s: GameState, bloodline: string): Installation[] {
  const b = bloodlineById(bloodline)!;
  const lair = networkOf(s, bloodline).sites.find((x) => x.kind === "lair");
  if (!lair) return [];
  // Agnes in Act III, on the ropes: her lair found and not yet struck, she reaches any base of ours.
  const anywhere = bloodline === AGNES && s.story.act === 3;
  return s.installations
    .filter(
      (i) =>
        i.kind === "base" &&
        isReady(s, i) &&
        (anywhere ||
          b.homeRegions.includes(i.regionId) ||
          distanceNm(i.pos, lair.pos) <= ASSAULT_REACH_NM),
    )
    .sort((x, y) => distanceNm(x.pos, lair.pos) - distanceNm(y.pos, lair.pos));
}

/** Daily chance a known nest or den moves on its own: more as houses fall (the rest grow wary). A lair never moves. */
const MOVE_CHANCE = { nest: 0.06, den: 0.03 } as const;
export const moveChance = (s: GameState, kind: "nest" | "den") =>
  MOVE_CHANCE[kind] * (1 + BOLDNESS_PER_FALLEN * destroyedCount(s));

/** Daily: known nests and dens may move (not with a team on the ground there). */
function dailyMoves(s: GameState, r: Rng) {
  for (const site of [...s.sites]) {
    if (
      site.kind === "lair" ||
      site.kind === "haven" ||
      site.moved ||
      site.expiresAt < NEVER ||
      !r.chance(moveChance(s, site.kind))
    )
      continue;
    const m = missionById(s, site.missionId);
    if (m && !m.decision) continue;
    const found = findNetSite(s, site.netId);
    if (!found) continue;
    addLog(s, `The ${site.kind} in ${site.city} has gone quiet. They moved on.`);
    moveSite(s, found.site, found.bloodline);
  }
}

/** Daily: sites move, a lair found once it may be (Act III for Agnes), and houses with a found lair striking our bases. */
export function dailyNetworks(s: GameState) {
  const r = rng(s);
  dailyMoves(s, r);
  for (const b of aliveBloodlines(s)) {
    const st = s.bloodlines[b.id];
    const net = s.networks[b.id];
    if (!st || !net) continue;
    if (!st.lairId && !lairLocked(s, b.id) && lairPinpointed(s, b.id)) revealLair(s, b.id);
    if (!st.lairId) rebuildDens(s, b.id, pendingDens(s, b.id));
    if (
      !st.lairId ||
      isDormant(s, b.id) ||
      net.nextAssaultAt === null ||
      s.time < net.nextAssaultAt
    )
      continue;
    if (!r.chance(ASSAULT_CHANCE * (s.openWar ? OPEN_WAR_ASSAULT : 1))) continue;
    const target = basesUnderThreat(s, b.id)[0];
    if (target) assaultBase(s, b.id, target);
  }
  exposedAssaults(s, r);
}

/** Bases a house knows of for a while (a flight traced, one of ours made to talk, sim/campaign/fronts.ts):
 *  it may strike them as if its lair were found, whether it is or not. */
function exposedAssaults(s: GameState, r: Rng) {
  for (const e of [...(s.exposures ?? [])]) {
    if (s.defence || e.until <= s.time) continue;
    if (isDestroyed(s, e.bloodline) || isDormant(s, e.bloodline)) continue;
    const net = networkOf(s, e.bloodline);
    if (net.nextAssaultAt !== null && s.time < net.nextAssaultAt) continue;
    const base = s.installations.find(
      (i) => i.id === e.baseId && i.kind === "base" && isReady(s, i),
    );
    if (!base || !r.chance(EXPOSED_ASSAULT_CHANCE * (s.openWar ? OPEN_WAR_ASSAULT : 1))) continue;
    s.exposures = (s.exposures ?? []).filter((x) => x !== e);
    assaultBase(s, e.bloodline, base, undefined, true);
  }
}

/**
 * After a fight at one of our bases (an assault, the fall of Padova): the dead
 * are remembered and struck off, the living learn from it and nurse their
 * wounds. Returns the names for the debrief.
 */
export function afterDefence(
  s: GameState,
  r: Rng,
  defenders: readonly Agent[],
  res: FightResult,
  where: string,
): { dead: string[]; wounded: string[]; improved: string[] } {
  const label = (id: string) => agentName(agentById(s, id)!);
  const dead = res.dead.map(label);
  const wounded = res.wounded.filter((id) => !res.dead.includes(id)).map(label);
  const improved: string[] = [];
  for (const a of defenders) {
    if (res.dead.includes(a.id)) {
      remember(s, a, where);
      continue;
    }
    const line = improvementLine(a, {
      combat: train(a, "combat", gainOf(s, r, res.won ? r.int(1, 3) : r.int(0, 1))),
      faith: train(a, "faith", gainOf(s, r, r.int(0, 1))),
    });
    if (line) improved.push(line);
    if (a.hp < a.vitality * 0.75)
      a.woundedUntil = s.time + Math.ceil((a.vitality - a.hp) / healPerDay(s)) * DAY;
  }
  s.agents = s.agents.filter((a) => !res.dead.includes(a.id));
  return { dead, wounded, improved };
}

/**
 * A house assaults one of our bases. Until base defence maps exist it is
 * fought by the auto-combat: everyone at the base, in full kit, with the edge
 * of fighting at home. Held: the house regroups. Lost: the base is lost; the
 * survivors get out to our nearest other base. Losing the last base loses the war.
 */
export function assaultBase(
  s: GameState,
  bloodline: string,
  base: Installation,
  /** The battle the player fought (null: left to the defenders; left out: not yet asked). */
  fought?: DefenceOutcome | null,
  /** A raid from afar on a base the house knows of (fronts.ts): a smaller force. */
  raid = false,
) {
  const name = nameOf(bloodline);
  // One attack at a time waits for the player; another house's comes another day.
  if (fought === undefined && s.defence) return;
  // With the battlescape on, it waits for the player (sim/campaign/defence.ts).
  if (
    fought === undefined &&
    holdDefence(s, raid ? "raid" : "assault", bloodline, base, {
      title: `${base.name} under attack`,
      body: `${raid ? `A raiding party of ${name}` : `${name.charAt(0).toUpperCase() + name.slice(1)}`} ${raid || !name.startsWith("the ") ? "is" : "are"} at the gate of ${base.name}${raid ? "" : " in force"}. The defence team is taking position. Staff are sheltering in their rooms.`,
    })
  )
    return;
  const r = rng(s);
  const net = networkOf(s, bloodline);
  net.nextAssaultAt = s.time + ASSAULT_RESPITE_DAYS * DAY;
  if (!fought) armDefenders(s, base);
  const defenders = s.agents.filter((a) => a.baseId === base.id && !isDeployed(s, a) && a.hp > 0);
  const threat = scaled(s, raid ? RAID_THREAT : ASSAULT_THREAT);
  const res = fought
    ? foughtResult(s, fought)
    : defenders.length
      ? fight(r, defenders, threat, HOME_ADVANTAGE, combatMods(s, "tactical", bloodline))
      : { won: false, rounds: 0, dead: [], wounded: [], thrallsKilled: 0, vampiresKilled: 0 };
  const { dead, wounded, improved } = afterDefence(s, r, defenders, res, base.name);
  changeSecrecy(s, -ASSAULT_SECRECY, `a battle at ${base.name}`, {
    regionId: base.regionId,
    city: base.name,
    pos: base.pos,
  });
  const foes = fought
    ? `repeated waves, ${fought.thrallsKilled + fought.vampiresKilled} of them killed in the yard and the halls`
    : `${threat.thralls} thralls and ${threat.vampires} of them`;
  if (res.won) {
    const staff = fought ? settleStaff(s, base, fought, false, null) : null;
    addLog(s, `${base.name} held against ${name}.`, "good");
    post(s, {
      kind: "debrief",
      title: `${base.name} held`,
      body:
        `${name.charAt(0).toUpperCase() + name.slice(1)} attacked ${base.name} before dawn: ${foes}, over the wall and through the hangar doors. ` +
        `The assault was repelled. ${res.vampiresKilled ? `${res.vampiresKilled} of them destroyed in the yard. ` : ""}` +
        (staff && fought!.staffDead.length
          ? `${fought!.staffDead.length === 1 ? "One staff member" : `${fought!.staffDead.length} staff`} killed. `
          : "") +
        `Expect another attempt once they regroup. The lair remains a target.`,
      regionId: base.regionId,
      pos: base.pos,
      refId: base.id,
      casualties: { dead, wounded },
      effects: `Secrecy −${ASSAULT_SECRECY}`,
      improved,
    });
    return;
  }
  const refuge = loseBase(s, base);
  const staff = fought ? settleStaff(s, base, fought, true, refuge) : null;
  addLog(s, `${base.name} fell to ${name}.`, "bad");
  post(s, {
    kind: "evicted",
    title: `${base.name} has fallen`,
    body:
      `${name.charAt(0).toUpperCase() + name.slice(1)} attacked ${base.name} before dawn: ${foes}. ` +
      (defenders.length ? "The defenders could not hold. " : "The base had no defenders. ") +
      (staff
        ? staff.out === staff.of
          ? `The base was destroyed; all staff evacuated by the roof.`
          : staff.out
            ? `The base was destroyed; ${staff.out} of the staff evacuated by the roof, and the rest were killed.`
            : `The base was destroyed, and all staff were killed.`
        : `The base was destroyed, and all staff were killed.`) +
      (refuge ? ` Survivors are making for ${refuge.name}.` : ""),
    regionId: base.regionId,
    pos: base.pos,
    casualties: { dead, wounded },
    effects: `${base.name} lost · Secrecy −${ASSAULT_SECRECY}`,
  });
}

// A held attack on a base is settled here (sim/campaign/defence.ts).
settlers.assault = (s, bloodline, base, o) => assaultBase(s, bloodline, base, o);
settlers.raid = (s, bloodline, base, o) => assaultBase(s, bloodline, base, o, true);
