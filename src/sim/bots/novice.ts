// The novice bot: plays a campaign on Novice to win, by any means the rules allow.
// Run it with scripts/novice.ts.
//
// Milestone 1: Huaca and Ashgrove destroyed, the fall of Padova behind us, secrecy above 50.
//
// The plan:
//  * Hold the fall. Agnes strikes only while Padova has a jet on its runway and an operator at
//    home (story.ts padovaReady). Padova's operators fly to a base in the Americas by airline and
//    one jet stays parked there: the whole hunt is fought on Act I's full stipend.
//  * Never refuel at a civil airfield (secrecy): a refuelling station in every region of the
//    Americas, and no flight anywhere it can't get back from on fuel of our own (staging at a
//    station on the way when the direct flight would land too dry).
//  * Climb Huaca (the lieutenant), then Ashgrove (the head): nests, a den, the lair. Strike sites
//    after dark (a daylight raid costs secrecy). Read nothing that finds a lair until there are
//    enough operators to storm it at once (a found lair strikes our bases from a week on), and
//    always leave a garrison home.
//  * Buy back secrecy: every cover-up offered, the best operators on it.
//  * Then spring the fall: the weakest operator flies to Padova, and she comes.
import { decideArrivals, homeward, unloadKit, type Target, type BotStats } from "./bot";
import {
  isReady,
  isWounded,
  isCraftDeployed,
  leadById,
  siteById,
  type Aircraft,
  type GameState,
  type Installation,
} from "../core/state";
import { DAY, HOUR, isNight } from "../core/time";
import { distanceNm } from "../core/geo";
import { AIRCRAFT, reachOf } from "../../data/aircraft";
import { ASSAULT_REACH_NM, findNetSite } from "../intel/networks";
import { exploitOn, exploitOperators, materials, spentWhy, startExploit } from "../intel/exploit";
import {
  detainees,
  interrogationBlocker,
  interrogationOf,
  interrogators,
  MAX_INTERROGATORS,
  releaseToHouse,
  stageOf,
  startInterrogation,
} from "../intel/interrogation";
import { executeCaptive, releaseCaptive } from "../base/research";
import { flightPlan, flyTo, fuelNm, type Dest } from "../missions/flight";
import { seatsOf } from "../base/load";
import { loadAircraft, sendByAirline } from "../base/transfers";
import { fromArmoury, gearOf, issueBest, stockAt } from "../people/equipment";
import { countOf } from "../people/inventory";
import { ownerOf, isDestroyed } from "../campaign/bloodlines";
import { regionById } from "../../data/regions";
import { build, buildBlocker } from "../core/commands";
import {
  agentsAt,
  canReach,
  acquireAircraft,
  acquireBlocker,
  hire,
  hireBlocker,
  staffAt,
  upgradeBase,
  upgradeBlocker,
  candidatesOf,
  facilityCount,
  quartersOf,
  occupantsAt,
} from "../people/personnel";
import { addInvestigation, addTarget, removeTask } from "../intel/section";
import { caseOf, confidence, discardLead, MAX_EVIDENCE } from "../intel/intel";
import { startMission, decisionOptions, decide, holdMission } from "../missions/arrival";
import { availableAgents } from "../missions/dispatch";
import { coverUpAgents, coverUpBlocker, startCoverUp } from "../campaign/coverups";
import { primaryStat } from "../intel/judged";
import { placeOrder, onOrder, sellAircraft } from "../economy/market";
import type { ItemId } from "../../data/equipment";

/** The houses of the Americas, in the order they fall: the lieutenant first, then its head. */
export const QUARRY = ["huaca", "ashgrove"] as const;
/** Where the hunt is fought from, in order of preference. */
const BASE_SITES = ["andean_north", "caribbean", "brazil", "mexico_central"];
/** A refuelling station in each, in this order: Huaca's homelands first. */
const FUEL_SITES = [
  "brazil",
  "andes_south",
  "southern_cone",
  "caribbean",
  "mexico_central",
  "us_south",
  "us_northeast",
  "us_midwest",
  "us_west",
  "canada_east",
  "canada_west",
  "andean_north",
];
/** Listening posts over the quarry's homelands. */
const SIGINT_SITES = [
  "andean_north",
  "brazil",
  "andes_south",
  "southern_cone",
  "us_south",
  "us_northeast",
  "caribbean",
  "mexico_central",
  "us_midwest",
  "us_west",
];
/** Operators wanted at the base abroad. */
const ROSTER = 18;
/** Kit kept in the armoury at the base abroad (per item, and what to order when short). */
const KIT: [ItemId, number][] = [
  ["rifle", 16],
  ["tactical-vest", 16],
  ["medkit", 8],
  ["incendiary", 16],
  ["frag", 12],
  ["556-ball", 40],
];

const padova = (s: GameState) => s.installations.find((i) => i.id === "ob-padova");
const quarryLeft = (s: GameState) => QUARRY.filter((h) => !isDestroyed(s, h));
const day = (s: GameState) => (s.time - s.startTime) / DAY;

/** The base abroad the hunt is fought from. */
export const homeBase = (s: GameState) =>
  s.installations.find((b) => b.kind === "base" && !b.cell && b.id !== "ob-padova");

/** Milestone 1 met: both houses destroyed, past the fall, secrecy above 50. */
export const milestone = (s: GameState) =>
  !s.gameOver && s.story.act >= 2 && quarryLeft(s).length === 0 && s.secrecy > 50;

function setUp(s: GameState, st: BotStats) {
  if (st._setup) return;
  st._setup = 1;
  // The section starts on Agnes: it looks at the Americas instead.
  for (const t of [...s.section.tasks]) removeTask(s, t.id);
  for (const id of BASE_SITES) if (!build(s, "base", id, regionById(id)!.label)) break;
}

/** Stations, as money allows: fuel first (no civil refuel, ever), then SIGINT. */
function buildNetwork(s: GameState, st: BotStats) {
  const floor = 1_200_000;
  for (const id of FUEL_SITES) {
    if (s.funds < floor) return;
    if (s.installations.some((i) => i.kind === "fuel" && i.regionId === id)) continue;
    if (!buildBlocker(s, "fuel", id) && !build(s, "fuel", id, regionById(id)!.label))
      st.built_fuel = (st.built_fuel ?? 0) + 1;
  }
  const want = 3 + Math.floor(day(s) / 20);
  let have = s.installations.filter((i) => i.kind === "sigint").length;
  for (const id of SIGINT_SITES) {
    if (have >= want || s.funds < floor + 300_000) return;
    if (!buildBlocker(s, "sigint", id) && !build(s, "sigint", id, regionById(id)!.label)) {
      have++;
      st.built_sigint = (st.built_sigint ?? 0) + 1;
    }
  }
}

/** Padova: its operators go abroad by airline once the base there is ready; SERAPH-2 is sold
 *  (there's no route of our own across the Atlantic); SERAPH-1 stays parked on the runway. */
function emptyPadova(s: GameState, st: BotStats, base: Installation) {
  const p = padova(s);
  if (!p || s.story.act !== 1 || !isReady(s, base)) return;
  const ids = availableAgents(s, p.id).map((a) => a.id);
  if (ids.length && !sendByAirline(s, p.id, base.id, ids))
    st.ferried = (st.ferried ?? 0) + ids.length;
  const jets = s.aircraft.filter((a) => a.baseId === p.id);
  if (jets.length > 1 && !sellAircraft(s, jets[1]!.id)) st.sold_jet = 1;
}

/** The base abroad: rooms, staff, operators, a second jet, the armoury. */
function equip(s: GameState, st: BotStats, base: Installation) {
  if (!isReady(s, base)) return;
  const floor = 600_000;
  if (s.aircraft.filter((a) => a.baseId === base.id).length < 2 && s.funds > 1_500_000 + floor)
    if (!acquireBlocker(s, base.id, "jet") && !acquireAircraft(s, base.id, "jet"))
      st.bought_jet = (st.bought_jet ?? 0) + 1;
  const building = (k: string) => (base.upgrades ?? []).some((u) => u.kind === k);
  if (
    s.funds > floor + 400_000 &&
    quartersOf(base) - occupantsAt(s, base.id) < 4 &&
    !building("quarters") &&
    !upgradeBlocker(s, base.id, "quarters")
  )
    upgradeBase(s, base.id, "quarters");
  for (const k of ["fusion", "storage"] as const)
    if (
      s.funds > floor + 500_000 &&
      facilityCount(base, k) < 1 &&
      !(base.upgrades ?? []).some((u) => u.kind === k) &&
      !upgradeBlocker(s, base.id, k)
    )
      upgradeBase(s, base.id, k);
  if (s.funds > floor && staffAt(s, base, "analyst") < 4 && !hireBlocker(s, base.id, "analyst"))
    hire(s, base.id, "analyst");
  if (s.funds > floor && agentsAt(s, base.id).length < ROSTER) {
    const best = candidatesOf(s, "operator").sort(
      (a, b) => (b.aptitudes.combat ?? 0) - (a.aptitudes.combat ?? 0),
    )[0];
    if (best && !hireBlocker(s, base.id, "operator")) hire(s, base.id, "operator", best.id);
  }
  if (s.funds > floor + 300_000)
    for (const [item, n] of KIT)
      if (stockAt(base, item) < n / 2 && !onOrder(s, base.id, item))
        placeOrder(s, { baseId: base.id, items: { [item]: n }, info: [] });
}

/** The section: target the house we hunt; work doubtful leads of ours; drop noise. */
function analyse(s: GameState, st: BotStats) {
  const house = quarryLeft(s)[0];
  const cur = s.section.tasks.find((t) => t.kind === "target");
  if (house && (!cur || cur.scope.kind !== "house" || cur.scope.id !== house)) {
    if (cur) removeTask(s, cur.id);
    addTarget(s, { kind: "house", id: house });
  }
  for (const l of [...s.leads]) {
    const h = ownerOf(l.regionId);
    if (!l.missionId && (!h || !quarryLeft(s).includes(h as never)) && l.kind !== "feeding")
      discardLead(s, l.id);
  }
  if (s.section.tasks.some((t) => t.kind === "lead")) return;
  const doubtful = s.leads
    .filter(
      (l) =>
        !l.missionId &&
        confidence(s, l) < 0.6 &&
        (caseOf(s, l)?.evidence.length ?? MAX_EVIDENCE) < MAX_EVIDENCE,
    )
    .sort((a, b) => confidence(s, b) - confidence(s, a))[0];
  if (doubtful && !addInvestigation(s, doubtful.id)) st.investigated = (st.investigated ?? 0) + 1;
}

/** Every cover-up on offer while secrecy is under 95: the best operators for it. */
function coverUp(s: GameState, st: BotStats) {
  for (const c of s.coverUps) {
    if (c.startedAt || s.secrecy >= 95 || s.funds < c.cost + 400_000) continue;
    const stat = primaryStat(c.weights);
    // Not the operator sent to Padova to bring the fall: a covert job would keep them away.
    const ids = coverUpAgents(s)
      .filter((a) => a.baseId !== "ob-padova")
      .sort((a, b) => b.aptitudes[stat] - a.aptitudes[stat])
      .slice(0, c.agents)
      .map((a) => a.id);
    if (coverUpBlocker(s, c, ids)) continue;
    startCoverUp(s, c.id, ids);
    st.coverups = (st.coverups ?? 0) + 1;
  }
}

/** Both houses gone: our weakest operator flies to Padova by airline, and with SERAPH-1 on its
 *  runway she comes. */
function springFall(s: GameState, st: BotStats, base: Installation) {
  const p = padova(s);
  if (!p || s.story.act !== 1 || quarryLeft(s).length) return;
  if (s.agents.some((a) => a.baseId === p.id)) return;
  const weakest = availableAgents(s, base.id).sort(
    (a, b) => a.aptitudes.combat - b.aptitudes.combat,
  )[0];
  if (!weakest || sendByAirline(s, base.id, p.id, [weakest.id])) return;
  // Off the roster of the jet abroad: aboard a jet away from Padova, they'd count as away.
  for (const a of s.aircraft) a.aboard = a.aboard.filter((id) => id !== weakest.id);
  st.sprung = 1;
}

/** Operators who stay home: enough to hold the base against a raid, more while a house knows
 *  where it is (an operator taken, a flight traced) or a found lair is in striking distance. */
function garrison(s: GameState, base: Installation): number {
  const exposed = (s.exposures ?? []).some((e) => e.baseId === base.id && s.time < e.until);
  const lair = s.sites.some(
    (x) =>
      x.kind === "lair" &&
      !isDestroyed(s, x.bloodline) &&
      distanceNm(x.pos, base.pos) <= ASSAULT_REACH_NM,
  );
  return exposed || lair ? 6 : 4;
}

/** Jets staged at a fuel station on their way to a target: the target, by game and jet. */
const staged = new WeakMap<GameState, Map<string, Dest>>();
const stagedOf = (s: GameState) => {
  let m = staged.get(s);
  if (!m) staged.set(s, (m = new Map()));
  return m;
};

/** A team staged at a station goes on to its target once refuelled there (or home, if it's gone). */
function onFromStations(s: GameState) {
  const m = stagedOf(s);
  for (const [id, to] of [...m]) {
    const a = s.aircraft.find((x) => x.id === id);
    if (!a) {
      m.delete(id);
      continue;
    }
    if (a.flight) continue;
    m.delete(id);
    flyTo(s, a.id, to);
  }
}

/** Where a jet can go and get back from on fuel of our own: straight there, or by a station first. */
function route(s: GameState, a: Aircraft, to: Dest, pos: { lat: number; lon: number }) {
  const plan = flightPlan(s, a.id, to);
  if (!plan) return null;
  if (plan.canReturn && !plan.lateBy) return { via: null };
  const expires =
    to.kind === "lead"
      ? (leadById(s, to.id)?.expiresAt ?? 0)
      : to.kind === "site"
        ? (siteById(s, to.id)?.expiresAt ?? 0)
        : Infinity;
  const reach = reachOf(a);
  const home = fuelNm(s, pos);
  const stations = s.installations
    .filter(
      (i) =>
        i.kind === "fuel" &&
        isReady(s, i) &&
        distanceNm(i.pos, pos) + home <= reach - 50 &&
        distanceNm(i.pos, pos) < distanceNm(plan.from, pos),
    )
    .sort((x, y) => distanceNm(x.pos, pos) - distanceNm(y.pos, pos));
  for (const f of stations) {
    const leg = flightPlan(s, a.id, { kind: "fuel", id: f.id });
    if (!leg) continue;
    const arrive =
      leg.arriveAt + 1 * HOUR + (distanceNm(f.pos, pos) / AIRCRAFT[a.kind].speedKn) * HOUR;
    if (arrive <= expires) return { via: f };
  }
  return null;
}

/** Team size by job. */
const TEAM: Record<string, number> = { feeding: 8, den: 8, rescue: 6, nest: 6, capture: 4 };

/** Sends a team: the best fighters the garrison can spare, kitted for the job, on a jet that will
 *  get back on our own fuel. */
function send(s: GameState, st: BotStats, t: Target, base: Installation): boolean {
  const free = availableAgents(s, base.id).sort((a, c) => c.aptitudes.combat - a.aptitudes.combat);
  // At a lair, its own house is no threat to the base (the raid ends it): two stay home.
  const spare = free.length - (t.lair ? 2 : garrison(s, base));
  const job = t.lair ? "lair" : t.den ? "den" : t.kind === "site" ? "nest" : (t.lk ?? "");
  const need = t.lair ? 9 : job === "feeding" ? 6 : job === "den" ? 6 : 3;
  if (spare < need) return false;
  const air = s.aircraft.find(
    (a) =>
      a.baseId === base.id &&
      !isCraftDeployed(s, a) &&
      !a.cargo?.captives.length &&
      !a.cargo?.devices?.length &&
      canReach(s, base.pos, t.pos, a),
  );
  if (!air) return false;
  const n = Math.min(t.lair ? seatsOf(air) : (TEAM[job] ?? 4), spare, seatsOf(air));
  const crew = free.slice(0, n).map((a) => a.id);
  const to: Dest = { kind: t.kind, id: t.id };
  if (
    loadAircraft(s, air.id, crew, {
      captives: [],
      ...(air.cargo ? { items: air.cargo.items } : {}),
    })
  )
    return false;
  const way = route(s, air, to, t.pos);
  if (!way) {
    air.aboard = [];
    st._x_noroute = (st._x_noroute ?? 0) + 1;
    return false;
  }
  const strike = t.kind === "site" || ["rescue", "feeding", "capture"].includes(t.lk ?? "");
  for (const id of crew) issueBest(s, id, strike ? "tactical" : "plainclothes");
  if (strike)
    for (const x of ["biopsy-kit", "vampire-sedative", "sedative"] as ItemId[]) {
      if (crew.some((id) => countOf(gearOf(s.agents.find((a) => a.id === id)!), x) > 0)) continue;
      for (const id of crew) if (!fromArmoury(s, id, x)) break;
    }
  if (way.via) {
    if (flyTo(s, air.id, { kind: "fuel", id: way.via.id })) return (void (air.aboard = []), false);
    stagedOf(s).set(air.id, to);
    st.staged = (st.staged ?? 0) + 1;
  } else if (flyTo(s, air.id, to)) return (void (air.aboard = []), false);
  st.dispatched = (st.dispatched ?? 0) + 1;
  st[`sent_${job || t.kind}`] = (st[`sent_${job || t.kind}`] ?? 0) + 1;
  return true;
}

function hunt(s: GameState, st: BotStats, base: Installation) {
  if (!isReady(s, base)) return;
  const left = quarryLeft(s);
  const targets: Target[] = [];
  for (const x of s.sites)
    if (
      !x.missionId &&
      left.includes(x.bloodline as never) &&
      (st["_lairWait_" + x.id] ?? 0) <= s.time
    )
      targets.push({
        kind: "site",
        id: x.id,
        pos: x.pos,
        lk: null,
        house: x.bloodline,
        lair: x.kind === "lair",
        den: x.kind === "den",
      });
  for (const l of s.leads) {
    const house = ownerOf(l.regionId);
    if (
      !l.missionId &&
      house &&
      left.includes(house as never) &&
      confidence(s, l) >= 0.5 &&
      !["source", "double"].includes(l.kind)
    )
      targets.push({ kind: "lead", id: l.id, pos: l.pos, lk: l.kind, house });
  }
  const rank = (t: Target) =>
    (t.lair ? 0 : t.lk === "feeding" ? 1 : t.den ? 2 : t.kind === "site" ? 4 : 6) +
    (t.house === left[0] ? 0 : 1);
  for (const t of targets.sort((a, b) => rank(a) - rank(b))) if (send(s, st, t, base)) break;
}

/** Fit operators the base must have before anything that finds a lair is read: a found lair strikes
 *  our bases from a week on, so we read it only when we can storm it at once. */
const LAIR_READY = 13;
const lairReady = (s: GameState, base: Installation) =>
  s.agents.filter((a) => a.baseId === base.id && !isWounded(s, a)).length >= LAIR_READY;

/** What a den gave up (its phones and laptops), exploited by the best operator free, once we can
 *  storm the lair it points to. */
function exploitDens(s: GameState, base: Installation) {
  if (!lairReady(s, base)) return;
  for (const m of materials(s)) {
    if (exploitOn(s, m.id) || spentWhy(s, m)) continue;
    const op = exploitOperators(s, m)[0];
    if (op) startExploit(s, m.id, op.id);
  }
}

/** Detainees: the two best interrogators break each one (a den's vampire, which knows the lair, once
 *  we can storm it); a turned thrall goes home; a broken vampire is destroyed, a broken thrall freed. */
function interrogate(s: GameState, base: Installation) {
  for (const { captive: c } of detainees(s)) {
    if (interrogationOf(s, c.id) || s.projects.some((a) => a.captiveId === c.id)) continue;
    const stage = stageOf(c);
    if (stage === "flipped") {
      releaseToHouse(s, c.id);
      continue;
    }
    const fromDen = findNetSite(s, c.siteId)?.site.kind === "den";
    if (!stage && c.kind === "vampire" && fromDen && !lairReady(s, base)) continue;
    const team = interrogators(s, c.id)
      .slice(0, MAX_INTERROGATORS)
      .map((a) => a.id);
    if (team.length && !interrogationBlocker(s, c.id, team)) startInterrogation(s, c.id, team);
    else if (stage === "broken") {
      if (c.kind === "vampire") executeCaptive(s, c.id);
      else releaseCaptive(s, c.id);
    }
  }
}

/** A strike on a site waits for dark (a daylight raid is hard to hide), unless the site won't last
 *  the day: hours until dusk there, at the most. */
const DARK_WAIT_HOURS = 14;
function waitForDark(s: GameState, m: GameState["missions"][number]): boolean {
  const site = m.target.kind === "site" ? siteById(s, m.target.id) : undefined;
  if (!site || isNight(s.time, m.pos.lon)) return false;
  return site.expiresAt > s.time + DARK_WAIT_HOURS * HOUR;
}

/** Orders for a team that has just landed: a site's strike after dark, else the best odds. */
export function arrivals(s: GameState, st: BotStats) {
  const e = s.events[0];
  const m = e?.kind === "arrival" && e.refId ? s.missions.find((x) => x.id === e.refId) : undefined;
  if (m?.decision && waitForDark(s, m)) {
    holdMission(s, m.id);
    st.held_dark = (st.held_dark ?? 0) + 1;
    return;
  }
  decideArrivals(s, st, true);
}

/** Teams holding on the ground begin once something is open; at a lair, once it isn't poor odds
 *  (or, with no help coming, they stand down for ten days). */
function goAhead(s: GameState, st: BotStats) {
  for (const m of [...s.missions]) {
    if (!m.waiting || !m.decision) continue;
    const open = decisionOptions(s, m, m.decision.warning).filter(
      (o) => o.id !== "abort" && !o.closed,
    );
    if (!open.length || waitForDark(s, m)) continue;
    const site = m.target.kind === "site" ? siteById(s, m.target.id) : undefined;
    if (site?.kind === "lair" && !open.some((o) => o.odds !== "poor")) {
      if (s.aircraft.some((a) => a.flight?.to.kind === "site" && a.flight.to.id === site.id))
        continue;
      st[`_lairWait_${site.id}`] = s.time + 10 * DAY;
      decide(s, m.id, "abort");
      st.lair_back = (st.lair_back ?? 0) + 1;
      continue;
    }
    startMission(s, m.id);
  }
}

/** One hour of the novice bot. */
export function playNovice(s: GameState, st: BotStats) {
  setUp(s, st);
  const base = homeBase(s);
  if (!base) {
    for (const id of BASE_SITES) if (!build(s, "base", id, regionById(id)!.label)) break;
    return;
  }
  emptyPadova(s, st, base);
  equip(s, st, base);
  buildNetwork(s, st);
  analyse(s, st);
  coverUp(s, st);
  unloadKit(s);
  exploitDens(s, base);
  interrogate(s, base);
  goAhead(s, st);
  onFromStations(s);
  homeward(s, st);
  hunt(s, st, base);
  springFall(s, st, base);
}
