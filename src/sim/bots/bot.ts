// Automated players for balance testing (scripts/batch.mjs, the probe test).
// Each policy is called once per game hour with the clock stopped on any
// event; it reads the state and issues the same commands the UI does.
//
//   idle      does nothing: the baseline the bloodlines win against.
//   responder keeps 8 agents (recruiting), answers every lead and site in
//             reach, takes cover-ups while secrecy is under 75 and money
//             allows, makes every arrival decision by best odds.
//   builder   a responder that also researches, builds containment and up to
//             3 SIGINT stations, hires staff and runs a media campaign where
//             support is slipping.
//   campaign  plays the story (docs/design/story.md): builds a base outside
//             Europe at once, brings Agnes's tissue home and springs the fall
//             with everyone aboard the jet, arms the new base, climbs each
//             house (nests, den, lair) by urgency, holds feedings, interrogates
//             and exploits what it takes, tasks the section (targets, doubtful
//             leads, facilitators where a region shut it out), gathers the
//             elders' samples at its BSL-4 lab, chains fuel stations to a far
//             lair (or a base just out of its reach across an ocean), storms
//             lairs with everyone, and in Act III rebuilds in Europe.
//   tycoon    the campaign bot playing for money first: labs and workshops
//             from day one, the trade goods' research before anything else,
//             the workshops never idle, goods sold while demand is high, and
//             any research no good depends on sold to the highest bidder.
import { addInvestigation, addSource, addTarget, removeTask } from "../intel/section";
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
import { ITEM_IDS, ITEMS, sampleOf, type ItemId } from "../../data/equipment";
import { fromArmoury, gearOf, issueBest, stockAt } from "../people/equipment";
import { countOf } from "../people/inventory";
import { AIRCRAFT, reachOf } from "../../data/aircraft";
import { frontActive, standingLieutenant } from "../campaign/fronts";
import { AGNES, BLOODLINES, bloodlineById } from "../../data/bloodlines";
import { FACILITIES, INSTALLATIONS } from "../../data/installations";
import { neighboursOf, REGIONS, regionById } from "../../data/regions";
import { isDestroyed, isDormant, ownerOf } from "../campaign/bloodlines";
import { ASSAULT_REACH_NM, basesUnderThreat, knowledgeOf } from "../intel/networks";
import { caseOf, collection, confidence, discardLead, MAX_EVIDENCE } from "../intel/intel";
import { distanceNm } from "../core/geo";
import { FALL_TOPIC, isEurope } from "../campaign/story";
import { DAY, type LatLon } from "../core/time";
import { build, buildBlocker } from "../core/commands";
import { coverUpAgents, coverUpBlocker, startCoverUp } from "../campaign/coverups";
import { primaryStat } from "../intel/judged";
import { monthlyIncome } from "../economy/economy";
import { setMedia } from "../campaign/media";
import type { MediaLevel } from "../core/state";
import { accessBlocker, dismissAsset } from "../intel/humint";
import {
  arrangeMeeting,
  isCaught,
  meetingBlocker,
  nextMeeting,
  openFile,
  PITCH_AFTER,
  type Purpose,
} from "../intel/sources";
import { availableAgents } from "../missions/dispatch";
import { craftPos, flightPlan, flyTo, fuelNow, refuelLocally } from "../missions/flight";
import { loadAircraft, seatsOf, sendByCourier, stow } from "../base/transfers";
import { decide, decisionOptions, holdMission, startMission } from "../missions/arrival";
import {
  acquireAircraft,
  acquireBlocker,
  agentsAt,
  aircraftAt,
  hangarsOf,
  basesInReach,
  canReach,
  facilityCount,
  freeCells,
  hireBlocker,
  staffAt,
  upgradeBase,
  upgradeBlocker,
  staffAtWork,
  candidatesOf,
  dismiss,
  hire,
  staffOf,
} from "../people/personnel";
import {
  executeCaptive,
  releaseCaptive,
  projectBlocker,
  queueBlocker,
  queueJob,
  startProject,
  visibleProjects,
} from "../base/research";
import { engineeringQueue } from "../base/engineering";
import { researchBlocked, researchQueue } from "../base/science";
import { type ProjectDef } from "../../data/research";
import {
  demandOf,
  GOOD_IDS,
  onOrder,
  placeOrder,
  sellArtifact,
  sellBlocker,
  sellGood,
  goodSecrecy,
  sellResearch,
  sellAircraft,
  sellItem,
  sellItemBlocker,
  itemOffer,
  itemMarket,
  lotOf,
  researchToSell,
  stockOf,
} from "../economy/market";
import {
  isReady,
  type GameState,
  type Installation,
  type Mission,
  isCraftDeployed,
  basesOf,
  Candidate,
  installationById,
  leadById,
  missionById,
  siteById,
} from "../core/state";

export type PolicyId = "idle" | "responder" | "builder" | "campaign" | "tycoon";
export const POLICIES: PolicyId[] = ["idle", "responder", "builder", "campaign", "tycoon"];

/** Set for the turn: the tycoon's habits in the shared helpers. */
let tycoon = false;
/** Set for the turn: the campaign bot (its research follows the story). */
let campaignBot = false;
/** Whether the campaign bot may start the topic that brings the fall (its base abroad ready). */
let fallAllowed = true;

/** Counters a policy keeps while it plays (summed across games by the runner; keys starting with _ are its own memory). */
export type BotStats = Record<string, number>;
const bump = (st: BotStats, k: string, by = 1) => (st[k] = (st[k] ?? 0) + by);

/** Orders for a team on the ground: the option with the best odds (or the first). A thrifty
 *  bot recruits a source only while the books are comfortably in the black. */
export function decideArrivals(s: GameState, st: BotStats, thrifty = false) {
  const e = s.events[0];
  if (e?.kind !== "arrival" || !e.refId) return;
  const m = missionById(s, e.refId);
  if (!m?.decision) return;
  const affordable = !thrifty || (monthlyIncome(s).net > 150_000 && s.funds > 1_500_000);
  const opts = m.decision.options.filter(
    (o) => o.id !== "abort" && !o.closed && (o.id !== "recruit" || affordable),
  );
  // Only a break-in to try, and it's day: hold until dark.
  if (!opts.length && m.decision.options.some((o) => o.closed)) {
    holdMission(s, m.id);
    bump(st, "held");
    return;
  }
  const rank = { good: 3, fair: 2, poor: 1 } as const;
  const best =
    [...opts].sort((a, b) => (b.odds ? rank[b.odds] : 2) - (a.odds ? rank[a.odds] : 2))[0] ??
    m.decision.options[0]!;
  // A lair at poor odds: wait for the teams still on their way; with none coming, stand down for now.
  if (
    m.target.kind === "site" &&
    best.odds === "poor" &&
    siteById(s, m.target.id)?.kind === "lair"
  ) {
    const help = lairHelp(s, m);
    if (help) {
      holdMission(s, m.id);
      bump(st, "lair_wait");
    } else {
      st[`_lairWait_${m.target.id}`] = s.time + LAIR_COOLDOWN_DAYS * DAY;
      decide(s, m.id, "abort");
      bump(st, "lair_back");
    }
    return;
  }
  // Holding a town at night against a feeding party at poor odds: a sensible player stands down.
  if (best.id === "hold" && best.odds === "poor") {
    const lead = m.target.id;
    decide(s, m.id, "abort");
    // ...and lets the lead go, rather than fly out to it again.
    if (!discardLead(s, lead)) bump(st, "dropped_lead");
    bump(st, "opt_abort");
    return;
  }
  decide(s, m.id, best.id);
  bump(st, `opt_${best.id}`);
}

/** At a lair at poor odds: help is coming, or (for three days) a base in reach still has a team
 *  and an aircraft to send, which respond sends. */
function lairHelp(s: GameState, m: Mission): boolean {
  const site = m.target.kind === "site" ? siteById(s, m.target.id) : undefined;
  if (!site) return false;
  return (
    inbound(s, site.id) ||
    (s.time - m.arrivedAt < 3 * DAY &&
      basesInReach(s, site.pos).some(
        (b) =>
          availableAgents(s, b.base.id).length >= 2 &&
          s.aircraft.some((a) => a.baseId === b.base.id && !isCraftDeployed(s, a)),
      ))
  );
}

/** Fit agents among the bases in reach before the bot assaults a lair. */
const LAIR_FORCE = 11;
/** Days the bot leaves a lair it couldn't take at fair odds before trying again (stronger, it hopes). */
const LAIR_COOLDOWN_DAYS = 10;
/** Aircraft of ours flying to a site. */
const inbound = (s: GameState, siteId: string) =>
  s.aircraft.some((a) => a.flight?.to.kind === "site" && a.flight.to.id === siteId);

/**
 * Aircraft idle go where they're wanted: away from home, back; homed at a cell (out of a fallen
 * base), to the nearest base we fight from with a hangar free; waiting by home for a hangar, one is
 * built if money allows. Out of reach, they buy fuel where they stand, and hop from town to town.
 */
function homeward(s: GameState, st: BotStats) {
  for (const a of s.aircraft) {
    if (a.flight || s.missions.some((m) => m.craftIds.includes(a.id))) continue;
    const home = installationById(s, a.baseId);
    const pos = craftPos(a, s.time);
    const roomy = s.installations
      .filter(
        (b) =>
          b.kind === "base" &&
          isReady(s, b) &&
          !b.cell &&
          b.id !== a.baseId &&
          aircraftAt(s, b.id).length < hangarsOf(b),
      )
      .sort((x, y) => distanceNm(pos, x.pos) - distanceNm(pos, y.pos));
    const waiting = a.at?.kind === "field" && a.at.by === a.baseId && !!home;
    let to: Installation | undefined;
    if ((home?.cell || waiting) && roomy[0]) to = roomy[0];
    else if (waiting) {
      // No base with room: a hangar if one can be built (when money allows); at the most a base
      // can have, the jet is sold once empty.
      const coming = (home.upgrades ?? []).filter((u) => u.kind === "hangar").length;
      if (facilityCount(home, "hangar") + coming >= FACILITIES.hangar.max) {
        const inside = s.aircraft.filter((x) => x.at?.kind === "base" && x.at.id === home.id);
        if (!coming && inside.length >= hangarsOf(home) && !sellAircraft(s, a.id))
          bump(st, "sold_spare_jet");
      } else if (s.funds > FACILITIES.hangar.cost + 300_000 && !upgradeBase(s, home.id, "hangar"))
        bump(st, "built_hangar");
      continue;
    } else if (isCraftDeployed(s, a)) to = home ?? roomy[0];
    if (to) goTo(s, a, to);
  }
}

/** Flies an aircraft to a base: straight there if it can, after buying fuel if it must, or else
 *  to the town on the way that brings it nearest, open to us and within its fuel. */
function goTo(s: GameState, a: GameState["aircraft"][number], to: Installation) {
  const dest = { kind: "base" as const, id: to.id };
  if (!flyTo(s, a.id, dest)) return;
  if (!refuelLocally(s, a.id) && !flyTo(s, a.id, dest)) return;
  const from = craftPos(a, s.time);
  const fuel = fuelNow(a, s.time);
  const left = distanceNm(from, to.pos);
  let best: { pos: LatLon; regionId: string; d: number } | null = null;
  for (const r of REGIONS) {
    if (accessBlocker(s, r.id)) continue;
    for (const c of r.cities) {
      const hop = distanceNm(from, c);
      const d = distanceNm(c, to.pos);
      if (hop > fuel * 0.95 || hop < 50 || d > left - 100) continue;
      if (!best || d < best.d) best = { pos: { lat: c.lat, lon: c.lon }, regionId: r.id, d };
    }
  }
  if (best) flyTo(s, a.id, { kind: "point", pos: best.pos, regionId: best.regionId });
}

/** Keeps a base (the first, by default) at `target` agents while money allows, best candidates first. */
function recruitUp(
  s: GameState,
  st: BotStats,
  home = s.installations.find((b) => b.kind === "base" && isReady(s, b)),
  target = 8,
) {
  if (!home || agentsAt(s, home.id).length >= target || s.funds < reserve(s)) return;
  const sum = (c: Candidate) =>
    Object.values(c.aptitudes).reduce((t: number, v) => t + (v ?? 0), 0);
  const best = candidatesOf(s, "operator").sort((a, b) => sum(b) - sum(a))[0];
  if (best && !hireBlocker(s, home.id, "operator") && !hire(s, home.id, "operator", best.id))
    bump(st, "recruited");
}

/** What a sensible player does when the books don't balance: hand back the
 *  jet, let idle staff go, drop media campaigns. Checked weekly. */
function economise(s: GameState, st: BotStats) {
  const week = Math.floor(s.time / (7 * 86_400_000));
  if (st._econ === week) return;
  st._econ = week;
  const net = monthlyIncome(s).net;
  if (net >= 0 || s.funds > -net * 6) return;
  const jet = s.aircraft.find((a) => a.kind === "jet" && !isCraftDeployed(s, a));
  if (jet && s.aircraft.length > 1 && !sellAircraft(s, jet.id)) return void bump(st, "cut_jet");
  for (const id of Object.keys(s.media))
    if (!setMedia(s, id, null)) return void bump(st, "cut_media");
  const dearest = [...s.assets].sort((a, b) => b.monthly - a.monthly)[0];
  if (dearest && !dismissAsset(s, dearest.id)) return void bump(st, "cut_asset");
  for (const b of s.installations)
    for (const k of tycoon ? (["scientist"] as const) : (["engineer", "scientist"] as const)) {
      const last = staffOf(s, b.id, k)
        .filter((p) => !p.arriveAt)
        .at(-1);
      if (last && !dismiss(s, last.id)) return void bump(st, "cut_staff");
    }
}

/** Money the bot keeps back: a few months of losses, at least $1.5M (the campaign bot runs leaner: $400k). */
let reserveFloor = 1_500_000;
const reserve = (s: GameState) => Math.max(reserveFloor, -monthlyIncome(s).net * 4);

interface RespondOptions {
  allowTrace?: boolean;
  /** Don't send teams from this base (the campaign bot holding Padova back until the fall). */
  hold?: (baseId: string) => boolean;
  /** Send everyone available from this base (springing the fall with all aboard). */
  everyone?: (baseId: string) => boolean;
  /** The house the analysts should look at. */
  house?: string;
}

/** Leads below this confidence are dropped; above BOT_COMMIT a team goes; between, the analysts work them. */
const BOT_DROP = 0.2;
const BOT_COMMIT = 0.55;

/** The intelligence section: look where we hunt, drop what's likely noise, work the doubtful. */
function analyse(s: GameState, st: BotStats, house?: string) {
  // The section finds the leads: keep analysts at work (one when money is short, three when there's plenty), not at a base about to fall.
  const net = monthlyIncome(s).net;
  const want = s.funds > 3_000_000 ? 3 : net > 0 || s.funds > 1_500_000 ? 2 : 1;
  if (staffAtWork(s, "analyst").length < want && s.funds > 150_000) {
    const safe = (b: Installation) =>
      b.kind === "base" &&
      isReady(s, b) &&
      !(
        s.story.act === 1 &&
        isEurope(b.regionId) &&
        s.installations.some((x) => x.kind === "base" && !isEurope(x.regionId))
      );
    const at = s.installations.find((b) => safe(b) && !hireBlocker(s, b.id, "analyst"));
    if (at && !hire(s, at.id, "analyst")) bump(st, "hired_analyst");
    // Analysts work in a fusion centre: with nowhere to put one, build one (a new base starts without).
    // (Only for want of room: not for want of beds, candidates or money.)
    const roomless = (b: Installation) =>
      /fusion|No room/.test(hireBlocker(s, b.id, "analyst") ?? "");
    if (!at && !s.installations.some((b) => (b.upgrades ?? []).some((u) => u.kind === "fusion"))) {
      const home = s.installations.find(
        (b) => safe(b) && roomless(b) && !upgradeBlocker(s, b.id, "fusion"),
      );
      if (home && s.funds > FACILITIES.fusion.cost + 150_000 && !upgradeBase(s, home.id, "fusion"))
        bump(st, "built_fusion");
    }
  }
  // With no house named, keep looking where we are, unless that house is gone or quiet: then the nearest.
  const target = s.section.tasks.find((t) => t.kind === "target");
  const cur = target
    ? target.scope.kind === "house"
      ? target.scope.id
      : (ownerOf(target.scope.id) ?? null)
    : null;
  if (!house && (!cur || isDestroyed(s, cur) || isDormant(s, cur)))
    house =
      quarry(
        s,
        s.installations.filter(
          (b) => b.kind === "base" && !(s.story.act < 3 && isEurope(b.regionId)),
        ),
      )?.id ??
      cur ??
      undefined;
  // Look closely where we can act: the house's region in reach of a base with the best collection (a station), else the whole house.
  if (house) {
    const b = bloodlineById(house)!;
    const fighting = s.installations.filter((x) => x.kind === "base" && isReady(s, x));
    const near = b.homeRegions
      .filter((r) => fighting.some((x) => distanceNm(x.pos, regionById(r)!.label) <= NEAR))
      .map((r) => ({ r, w: collection(s, r).sigint + collection(s, r).humint }))
      .sort((x, y) => y.w - x.w)[0];
    const want =
      near && near.w > 0
        ? { kind: "region" as const, id: near.r }
        : { kind: "house" as const, id: house };
    // One targeting task, on what we want: the rest of the queue is investigations.
    if (!target || target.scope.kind !== want.kind || target.scope.id !== want.id) {
      for (const t of s.section.tasks.filter((x) => x.kind === "target")) removeTask(s, t.id);
      addTarget(s, want);
    }
  }
  // A region turned against us that shut a team out this fortnight: a facilitator there gets our
  // jets in. Two asked for at a time.
  for (const k of Object.keys(st)) {
    if (!k.startsWith("_closed_")) continue;
    const regionId = k.slice("_closed_".length);
    if (s.time - st[k]! > 14 * DAY || !accessBlocker(s, regionId)) continue;
    if (s.section.tasks.filter((x) => x.kind === "source").length >= 2) break;
    if (!addSource(s, "facilitator", regionId)) bump(st, "asked_facilitator");
  }
  for (const l of [...s.leads])
    if (!l.missionId && confidence(s, l) < BOT_DROP && !discardLead(s, l.id))
      bump(st, "dropped_lead");
  // A case that's settled either way needs no more work.
  for (const t of s.section.tasks) {
    const l = t.kind === "lead" ? leadById(s, t.leadId) : undefined;
    if (l && (confidence(s, l) >= BOT_COMMIT || confidence(s, l) < BOT_DROP)) removeTask(s, t.id);
  }
  if (s.section.tasks.some((t) => t.kind === "lead")) return;
  const doubtful = s.leads
    .filter(
      (l) =>
        !l.missionId &&
        confidence(s, l) < BOT_COMMIT &&
        (caseOf(s, l)?.evidence.length ?? MAX_EVIDENCE) < MAX_EVIDENCE,
    )
    .sort((a, b) => confidence(s, b) - confidence(s, a))[0];
  if (doubtful && !addInvestigation(s, doubtful.id)) bump(st, "fixed_lead");
}

function respond(s: GameState, st: BotStats, o: RespondOptions = {}) {
  economise(s, st);
  if (!o.hold) recruitUp(s, st);
  analyse(s, st, o.house);
  const targets = [
    ...s.leads
      .filter((l) => !l.missionId && confidence(s, l) >= BOT_COMMIT)
      .map((l): Target => ({ kind: "lead", id: l.id, pos: l.pos, lk: l.kind })),
    ...s.sites
      // A lair: once its cooling-off is over, and while our first team waits there for the rest.
      .filter((x) =>
        x.kind === "lair"
          ? (st[`_lairWait_${x.id}`] ?? 0) <= s.time &&
            (!x.missionId || !!missionById(s, x.missionId)?.waiting)
          : !x.missionId,
      )
      .map((x): Target => ({
        kind: "site",
        id: x.id,
        pos: x.pos,
        lk: null,
        lair: x.kind === "lair",
        den: x.kind === "den",
        house: x.bloodline,
      })),
  ];
  // What matters most first: a feeding about to start (it won't wait), someone held, a lair, a den.
  targets.sort((a, b) => urgency(s, a) - urgency(s, b));
  for (const t of targets) {
    // Any base in reach with people and an aircraft free, nearest first; a lair, every one of them.
    for (const b of basesInReach(s, t.pos).filter((x) => !o.hold?.(x.base.id)))
      if (dispatch(s, st, t, b.base, o) && !t.lair) break;
  }
  homeward(s, st);
  workSources(s, st);
  for (const c of s.coverUps) {
    // Cover-ups only when secrecy needs it; asset calls and disinformation whenever money allows.
    if (
      c.startedAt ||
      ((c.kind ?? "coverup") === "coverup" && s.secrecy >= 75) ||
      s.funds < c.cost + reserve(s)
    )
      continue;
    const stat = primaryStat(c.weights);
    const ids = coverUpAgents(s)
      .sort((a, b) => b.aptitudes[stat] - a.aptitudes[stat])
      .slice(0, c.agents)
      .map((a) => a.id);
    if (coverUpBlocker(s, c, ids)) continue;
    startCoverUp(s, c.id, ids);
    bump(st, "coverups");
    bump(st, "coverSpend", c.cost / 1e6);
  }
}

type Target = {
  kind: "lead" | "site";
  id: string;
  pos: LatLon;
  lk: string | null;
  lair?: boolean;
  den?: boolean;
  house?: string;
};
const URGENCY: Record<string, number> = { feeding: 0, rescue: 1, lair: 2, den: 3, capture: 4 };
const urgency = (s: GameState, t: Target) =>
  // Act I: her tissue before anything (the strain needs it, and the fall is coming).
  s.story.act === 1 && t.house === AGNES && s.story.tissueAt === null
    ? -1
    : (URGENCY[t.lair ? "lair" : t.den ? "den" : (t.lk ?? "")] ?? (t.kind === "site" ? 6 : 5));
/** Team size by job: a lair takes everyone, a feeding or a den a full team, a nest or a rescue a squad. */
const TEAM: Record<string, number> = { feeding: 6, den: 6, rescue: 5, nest: 4, capture: 3 };

/** Sends a team from a base to a target, if it has people and an aircraft free that can be there in time. */
function dispatch(
  s: GameState,
  st: BotStats,
  t: Target,
  base: Installation,
  o: RespondOptions,
): boolean {
  const all = o.everyone?.(base.id) ?? false;
  // The weakest stay home to hold it, if it may be struck (at a lair, only by another house: the
  // assault itself ends the threat from that one).
  const keep = all ? 0 : garrison(s, base.id, t.lair ? t.house : undefined);
  const agents = availableAgents(s, base.id)
    .sort((a, c) => c.aptitudes.combat - a.aptitudes.combat)
    .slice(0, Math.max(0, availableAgents(s, base.id).length - keep));
  const air = s.aircraft
    .filter(
      (a) =>
        a.baseId === base.id &&
        !isCraftDeployed(s, a) &&
        !a.cargo?.captives.length &&
        !a.cargo?.devices?.length &&
        canReach(s, base.pos, t.pos, a),
    )
    .sort((a, c) => (all ? seatsOf(c) - seatsOf(a) : 0))[0];
  if (!air || !agents.length) return (void bump(st, air ? "_x_noagents" : "_x_noair"), false);
  const strike = t.kind === "site" || t.lk === "rescue" || t.lk === "feeding";
  // A lair takes everyone: wait until there are LAIR_FORCE fit agents among the bases in reach (a
  // team already there, waiting: any help).
  if (t.lair) {
    const waiting = !!siteById(s, t.id)?.missionId;
    const pooled = basesInReach(s, t.pos).reduce(
      (n, b) => n + availableAgents(s, b.base.id).length,
      0,
    );
    if (!waiting && pooled < LAIR_FORCE) return false;
    if (agents.length < 2) return false;
  }
  const job = t.lair ? "lair" : t.den ? "den" : t.kind === "site" ? "nest" : (t.lk ?? "");
  const n = Math.min(t.lair || all ? seatsOf(air) : (TEAM[job] ?? 2), agents.length, seatsOf(air));
  // A feeding is held with a team that can hold it, or not at all.
  if (job === "feeding" && n < 4) return false;
  const crew = agents.slice(0, n).map((a) => a.id);
  const to = { kind: t.kind, id: t.id };
  const loaded = loadAircraft(s, air.id, crew, {
    captives: [],
    ...(air.cargo ? { items: air.cargo.items } : {}),
  });
  if (loaded) return (void bump(st, `_x_load ${loaded}`), false);
  const plan = flightPlan(s, air.id, to);
  // The logistics front traces fuel bought on the way: only where it can get back to fuel of our own.
  // (A lair is worth the trace: the house ends with it.)
  if (
    !plan ||
    plan.lateBy > 0 ||
    (frontActive(s, "logistics") && !plan.canReturn && !t.lair && !o.allowTrace)
  ) {
    air.aboard = [];
    return (void bump(st, plan && !plan.lateBy ? "_x_noreturn" : "_x_late"), false);
  }
  // Kit up from the armoury for the posture wanted (what it wouldn't carry stays home).
  for (const id of crew) issueBest(s, id, strike || all ? "tactical" : "plainclothes");
  // A strike carries a biopsy kit (the bodies sampled) and sedatives (one taken alive), if we have them.
  if (t.kind === "site" || t.lk === "rescue" || t.lk === "feeding" || t.lk === "capture")
    carryExtras(s, crew, ["biopsy-kit", "vampire-sedative", "sedative"]);
  const flew = flyTo(s, air.id, to);
  if (flew) {
    air.aboard = [];
    // Shut out of a region turned against us: the section is asked for a facilitator there.
    const regionId = t.kind === "site" ? siteById(s, t.id)?.regionId : leadById(s, t.id)?.regionId;
    if (regionId && accessBlocker(s, regionId)) st[`_closed_${regionId}`] = s.time;
    return (void bump(st, `_x_fly ${flew}`), false);
  }
  bump(st, "dispatched");
  bump(st, `sent_${job || t.kind}`);
  return true;
}

/** One of each, if the armoury has it and the team doesn't: whoever has room carries it. */
function carryExtras(s: GameState, crew: string[], items: ItemId[]) {
  for (const x of items) {
    if (crew.some((id) => countOf(gearOf(s.agents.find((a) => a.id === id)!), x) > 0)) continue;
    for (const id of crew) if (!fromArmoury(s, id, x)) break;
  }
}

/** Kit left in an aircraft's hold at a base (Padova's armoury, flown out at the fall) goes into the base's armoury. */
function unloadKit(s: GameState) {
  for (const a of s.aircraft) {
    if (a.flight || a.at?.kind !== "base" || !a.cargo?.items) continue;
    if (s.missions.some((m) => m.craftIds.includes(a.id))) continue;
    for (const [item, n] of Object.entries(a.cargo.items) as [ItemId, number][])
      if (n > 0) stow(s, a.id, item, -n);
  }
}

/** HUMINT as a careful player runs it: a file on every source lead, meetings until the pitch, a
 *  debrief every couple of weeks, caught doubles dropped (sim/intel/sources.ts). */
function workSources(s: GameState, st: BotStats) {
  for (const l of [...s.leads])
    if (
      (l.kind === "source" || l.kind === "double") &&
      !l.trap &&
      typeof openFile(s, l.id) !== "string"
    )
      bump(st, "files");
  for (const a of [...s.assets]) {
    if (a.bloodline) continue;
    if (isCaught(a)) {
      dismissAsset(s, a.id);
      bump(st, "doubles_caught");
      continue;
    }
    const purpose: Purpose =
      a.stage === "agent" ? "debrief" : a.meetings >= PITCH_AFTER ? "pitch" : nextMeeting(a);
    if (purpose === "debrief" && s.time - a.lastMet < 14 * DAY) continue;
    if (!meetingBlocker(s, a.id, purpose)) arrangeMeeting(s, a.id, purpose);
  }
}

/** Research order for the builder: cheap and useful first, then the vampire line. Chronobiology early:
 *  feedings heard of sooner, and fewer false leads; sedation and thrall dependence for the climb. */
const PRIORITY = [
  "field-medicine",
  "signal-analysis",
  "vampire-physiology",
  "pattern-analysis",
  "vampire-sedation",
  "make-vampire-sedative",
  "thrall-dependence",
  "jet-tanks",
  "station-retrofit",
  "archives-1",
  "vampire-physiology",
  "composite-armour",
  "vampire-physiology-2",
  "uv-weaponry",
  "haematology",
  "pheromones",
  "archives-2",
];

/** The campaign's order (docs/design/story.md): her tissue home in Act I (Archives I, a biopsy kit),
 *  then what the climb wants (sedatives, Chronobiology), then the road to Act III (Biocontainment,
 *  the Provirus, the Perfecti strain) and the weapons against her. */
const CAMPAIGN_PRIORITY = [
  "archives-1",
  "make-biopsy-kit",
  FALL_TOPIC,
  "field-medicine",
  "signal-analysis",
  "vampire-physiology",
  "palaeography",
  "pattern-analysis",
  "vampire-sedation",
  "make-vampire-sedative",
  "thrall-dependence",
  "vampire-physiology-2",
  "biocontainment",
  "sensory-physiology",
  "provirus",
  "perfecti-strain",
  "make-montsegur",
  "make-montsegur-knife",
  "archives-2",
  "jet-tanks",
  "composite-armour",
  "uv-weaponry",
  "make-biopsy-kit",
  ...PRIORITY,
];

/** The dark web: sell whatever is in stock while its buyers are keen, everything when money is short.
 *  Keeps one set of remains for vampire research until that's done, and sells remains only when
 *  money is short and secrecy can bear it (a body costs a lot of it). */
function trade(s: GameState, st: BotStats) {
  const short = s.funds < reserve(s);
  if (tycoon) {
    // Release the portion marked (R): the lump sum, and royalties every month after.
    for (const p of researchToSell(s))
      if (!s.market.sold?.[p.id] && !sellResearch(s, p.id)) bump(st, "sold_research");
  }
  const keen = tycoon ? 0.7 : 0.85;
  for (const id of GOOD_IDS) {
    const keep = id === "tissue" && !s.research.done.includes("vampire-physiology") ? 1 : 0;
    if (stockOf(s, id) <= keep || sellBlocker(s, id)) continue;
    if (id === "tissue" && (!short || s.secrecy - goodSecrecy(s, id) < 55)) continue;
    if ((demandOf(s, id) >= keen || short) && !sellGood(s, id)) bump(st, `sold_${id}`);
  }
  const piece = s.market.artifacts[0];
  if (piece && (demandOf(s, "artifacts") >= 0.8 || short) && !sellArtifact(s, piece.id))
    bump(st, "sold_artifact");
}

/**
 * The bot's steady habits: keep the research and workshop queues going; once a week, stock the armouries, build and hire as
 * money allows, and run quiet media campaigns where support is weak.
 */
function develop(s: GameState, st: BotStats, stations = true, labs = false) {
  const bases = s.installations.filter((b) => b.kind === "base" && isReady(s, b) && !b.cell);
  for (const kind of ["research", "engineering"] as const) queueProjects(s, st, bases, kind);
  // Once a week from here.
  const week = Math.floor(s.time / (7 * 86_400_000));
  if (st._week === week) return;
  st._week = week;
  // The main base: one abroad once there is one (Padova won't last).
  const home = bases.find((b) => !isEurope(b.regionId)) ?? bases[0];
  if (!home) return;
  stockArmouries(s, st, bases);
  buildContainment(s, st, home);
  hireScientist(s, st, home);
  if (labs) setUpNewBase(s, st, home);
  if (stations) buildStation(s, st);
  runMedia(s, st);
}

/**
 * Research: keep two topics in the Order's queue (a captive's questioning at
 * the base that holds it). Engineering: a base queues one job at a time
 * (goods two at a time while the shelf is nearly empty).
 */
function queueProjects(
  s: GameState,
  st: BotStats,
  bases: Installation[],
  kind: "research" | "engineering",
) {
  const order = tycoon ? ECON_PRIORITY : campaignBot ? CAMPAIGN_PRIORITY : PRIORITY;
  const rank = (id: string) => {
    const i = order.indexOf(id);
    return i < 0 ? 99 : i;
  };
  const options = visibleProjects(s, kind).sort((a, b) => rank(a.id) - rank(b.id));
  for (const base of bases) {
    const busy = engineeringQueue(s, base.id).length > 0;
    if (kind === "engineering" && busy) continue;
    if (kind === "research" && researchQueue(s).filter((a) => !researchBlocked(s, a)).length >= 2)
      continue;
    for (const p of options) {
      if (p.id === "build-jet") continue;
      if (p.id === FALL_TOPIC && !fallAllowed) continue;
      if (p.cost && s.funds < p.cost + reserve(s)) continue;
      if (projectBlocker(s, p.id, base.id)) continue;
      const error = startProject(s, p.id, base.id);
      if (!error) bump(st, `started_${kind}`);
      break;
    }
  }
}

/** The tycoon's order: the research it sells first, then the builder's order. */
const ECON_PRIORITY = [
  "archives-1",
  "vampire-physiology",
  "composite-armour",
  "uv-weaponry",
  "haematology",
  "pheromones",
  ...PRIORITY,
];

/** Kit the armouries keep (stockArmouries); the arms dealer sells what's over. */
const ARMOURY_WANT: Partial<Record<ItemId, number>> = {
  rifle: 4,
  "tactical-vest": 4,
  incendiary: 6,
  medkit: 4,
};

/**
 * The tycoon's arms trade: at each base with a workshop, an equipment order
 * whenever the queue is short, for whatever pays most per point of work at
 * today's demand; and anything over the armoury's wants sold while its
 * market is keen.
 */
function dealArms(s: GameState, st: BotStats) {
  const bases = s.installations.filter((b) => b.kind === "base" && isReady(s, b) && !b.cell);
  for (const base of bases) {
    for (const id of ITEM_IDS) {
      if (stockAt(base, id) <= (ARMOURY_WANT[id] ?? 0) * lotOf(id)) continue;
      if (demandOf(s, itemMarket(id)) < 0.7 || sellItemBlocker(s, base.id, id)) continue;
      if (!sellItem(s, base.id, id)) bump(st, "sold_items");
    }
    if (engineeringQueue(s, base.id).length >= 2 || s.funds < 200_000 + reserve(s)) continue;
    const best = visibleProjects(s, "engineering")
      .filter((p) => p.item && !p.needs && ITEMS[p.item].cost > 0)
      .map((p) => {
        const value = (itemOffer(s, p.item!) * (p.yields ?? 1)) / lotOf(p.item!);
        return { p, gain: (value - p.cost - inputsValue(p)) / p.points };
      })
      .filter(
        (x) =>
          x.gain > 0 &&
          demandOf(s, itemMarket(x.p.item!)) >= 0.6 &&
          stockAt(base, x.p.item!) < 2 * lotOf(x.p.item!) + (ARMOURY_WANT[x.p.item!] ?? 0) &&
          !queueBlocker(s, x.p.id, base.id, 2),
      )
      .sort((a, b) => b.gain - a.gain)[0];
    if (best && !queueJob(s, best.p.id, base.id, 2)) bump(st, "started_arms");
  }
}

/** What a job's feeders would fetch sold as they are. */
const inputsValue = (p: ProjectDef) =>
  Object.entries(p.inputs ?? {}).reduce((t, [id, n]) => t + ITEMS[id as ItemId].cost * (n ?? 0), 0);

/** Keep a strike team's worth of tactical kit at each base, and some consumables. */
function stockArmouries(s: GameState, st: BotStats, bases: Installation[]) {
  const want = ARMOURY_WANT;
  for (const b of bases) {
    const items: Partial<Record<ItemId, number>> = {};
    for (const [item, n] of Object.entries(want) as [ItemId, number][]) {
      const short = n - stockAt(b, item) - onOrder(s, b.id, item);
      if (short > 0) items[item] = short;
    }
    const n = Object.values(items).reduce((t, k) => t + (k ?? 0), 0);
    if (n && s.funds > 600_000 + reserve(s) && !placeOrder(s, { items, info: [], baseId: b.id }))
      bump(st, "bought_kit", n);
  }
}

/** Containment at the main base once its cells are full and money allows. */
function buildContainment(s: GameState, st: BotStats, home: Installation) {
  if (freeCells(home) > 0 || s.funds <= 3_000_000) return;
  if (upgradeBlocker(s, home.id, "containment") || facilityCount(home, "containment") >= 1) return;
  if (!upgradeBase(s, home.id, "containment")) bump(st, "built_containment");
}

/** Another scientist while the money comes in. */
function hireScientist(s: GameState, st: BotStats, home: Installation) {
  if (s.funds <= 2_500_000 || monthlyIncome(s).net <= 100_000) return;
  if (hireBlocker(s, home.id, "scientist")) return;
  if (!hire(s, home.id, "scientist")) bump(st, "hired");
}

/** A new base starts with no labs: a laboratory first, then a workshop, and a few staff for each. */
function setUpNewBase(s: GameState, st: BotStats, home: Installation) {
  const net = monthlyIncome(s).net;
  const canBuild = (kind: "lab" | "workshop") =>
    s.funds > (tycoon ? 600_000 : 1_200_000) + reserve(s) && !upgradeBlocker(s, home.id, kind);
  if (!facilityCount(home, "lab") && canBuild("lab")) {
    if (!upgradeBase(s, home.id, "lab")) bump(st, "built_lab");
  } else if (
    facilityCount(home, "lab") &&
    !facilityCount(home, "workshop") &&
    canBuild("workshop")
  ) {
    if (!upgradeBase(s, home.id, "workshop")) bump(st, "built_workshop");
  }
  // The tycoon: more beds once the workshop is up and full.
  if (
    tycoon &&
    facilityCount(home, "workshop") &&
    hireBlocker(s, home.id, "engineer")?.includes("beds") &&
    s.funds > 400_000 &&
    !upgradeBlocker(s, home.id, "quarters") &&
    !upgradeBase(s, home.id, "quarters")
  )
    bump(st, "built_quarters");
  for (const k of ["scientist", "engineer"] as const) {
    const affordable = tycoon
      ? s.funds > 100_000 + reserve(s)
      : (net > -100_000 || s.funds > 2_000_000) && s.funds > 300_000 + reserve(s);
    if (
      staffAt(s, home, k) < (tycoon ? (k === "engineer" ? 8 : 4) : 4) &&
      affordable &&
      !hireBlocker(s, home.id, k)
    )
      if (!hire(s, home.id, k)) bump(st, `hired_${k}`);
  }
}

/** Up to three SIGINT stations: a new one where support allows and none listens yet, in the best-funded such region. */
function buildStation(s: GameState, st: BotStats) {
  const stations = s.installations.filter((i) => i.kind === "sigint");
  if (s.funds <= 4_000_000 || stations.length >= 3) return;
  const heard = new Set(stations.map((i) => i.regionId));
  const pick = REGIONS.filter((r) => !heard.has(r.id) && !buildBlocker(s, "sigint", r.id)).sort(
    (a, b) => b.funding - a.funding,
  )[0];
  if (pick && !build(s, "sigint", pick.id, pick.label)) bump(st, "built_sigint");
}

/** Media: a quiet campaign wherever we have an installation and support is under +1; stopped once it's +2.5. */
function runMedia(s: GameState, st: BotStats) {
  for (const i of s.installations) {
    const support = s.regions[i.regionId]?.support ?? 0;
    const on = s.media[i.regionId];
    if (support < 1 && !on && s.funds > 1_500_000) {
      if (!setMedia(s, i.regionId, 1)) bump(st, "media_on");
    } else if (support >= 2.5 && on) setMedia(s, i.regionId, null);
  }
}

// ---------------------------------------------------------------------------
// The campaign bot
// ---------------------------------------------------------------------------

const serpenta = new Set(bloodlineById(AGNES)!.homeRegions);
const lesserAlive = (s: GameState) =>
  BLOODLINES.filter((b) => b.id !== AGNES && !isDestroyed(s, b.id));

/** How far the bot looks for work around a base: a region and its neighbours (with some slack, regions are big).
 *  Fixed, not tied to the jet's reach: a longer reach shouldn't make the bot spread itself thinner. */
const NEAR = 585;

/** Homeland regions of the living lesser bloodlines near a point (where a team could work). */
function reachScore(s: GameState, pos: LatLon): number {
  let n = 0;
  for (const b of lesserAlive(s))
    for (const id of b.homeRegions) {
      const r = regionById(id);
      if (r && distanceNm(pos, r.label) <= NEAR) n++;
    }
  return n;
}

/** Where to build: the buildable region whose label scores best (abroad: never Europe or Agnes's lands). */
function bestRegion(
  s: GameState,
  kind: "base" | "sigint" | "fuel",
  ok: (id: string) => boolean,
  score: (pos: LatLon, id: string) => number,
) {
  return REGIONS.filter((r) => ok(r.id) && !buildBlocker(s, kind, r.id))
    .map((r) => ({ r, v: score(r.label, r.id) }))
    .sort((a, b) => b.v - a.v)[0]?.r;
}

/** The bloodline to hunt: the living lesser one whose homelands are nearest our bases (then the one we know most about).
 *  A head whose lieutenant stands can't be finished yet: its lieutenant first, unless it's much nearer. */
function quarry(s: GameState, bases: { pos: LatLon }[]) {
  const near = (id: string) =>
    bloodlineById(id)!.homeRegions.filter((r) =>
      bases.some((x) => distanceNm(x.pos, regionById(r)!.label) <= NEAR),
    ).length - (standingLieutenant(s, id) ? 2 : 0);
  return [...lesserAlive(s)].sort(
    (a, b) => near(b.id) - near(a.id) || knowledgeOf(s, b.id) - knowledgeOf(s, a.id),
  )[0];
}

/** Days between bases built forward: one struck down isn't rebuilt the next week. */
const BASE_REST_DAYS = 90;

function campaignPlan(s: GameState, st: BotStats) {
  const day = Math.floor(s.time / 86_400_000);
  if (st._plan === day) return;
  st._plan = day;
  const act = s.story.act;
  const bases = basesOf(s);
  const abroad = bases.filter((b) => !isEurope(b.regionId) && !b.cell);
  const baseCost = INSTALLATIONS.base.buildCost;

  // 1. A real base outside Europe, as soon as money allows (in Act I before anything else).
  // Somewhere friendly that no bloodline calls home (its media would erode us), with the most to reach.
  const homeland = (id: string) =>
    BLOODLINES.some((b) => !isDestroyed(s, b.id) && b.homeRegions.includes(id));
  // Out of reach of every house whose lair we've found (it strikes the bases it can reach).
  const unstruck = (pos: LatLon) =>
    s.sites.every(
      (x) =>
        x.kind !== "lair" ||
        !x.bloodline ||
        isDestroyed(s, x.bloodline) ||
        distanceNm(pos, x.pos) > ASSAULT_REACH_NM + 100,
    );
  if (!abroad.length && s.funds >= baseCost + 600_000) {
    const r = bestRegion(
      s,
      "base",
      (id) => !isEurope(id) && !serpenta.has(id),
      (pos, id) => reachScore(s, pos) + 3 * (s.regions[id]?.support ?? 0) - (homeland(id) ? 6 : 0),
    );
    if (r && !build(s, "base", r.id, r.label)) bump(st, "built_base_abroad");
  }
  // Act II: a second base abroad once money allows, where new homelands are in reach.
  if (act >= 2 && abroad.length === 1 && s.funds >= baseCost + (tycoon ? 2_500_000 : 400_000)) {
    const first = abroad[0]!;
    const r = bestRegion(
      s,
      "base",
      (id) =>
        !isEurope(id) &&
        !serpenta.has(id) &&
        distanceNm(regionById(id)!.label, first.pos) > NEAR * 2,
      (pos, id) => reachScore(s, pos) + 2 * (s.regions[id]?.support ?? 0),
    );
    if (r && !build(s, "base", r.id, r.label)) bump(st, "built_base_second");
  }
  // Act II: the houses left out of reach of every base: a base toward the nearest of them (its
  // homelands in reach, outside them if we can), the jets of the old ones following the war.
  const fighting2 = abroad.filter((b) => isReady(s, b));
  const left = lesserAlive(s);
  const inReach = (id: string) =>
    bloodlineById(id)!.homeRegions.some((r) =>
      fighting2.some((b) => distanceNm(b.pos, regionById(r)!.label) <= NEAR),
    );
  const building = s.installations.some((b) => b.kind === "base" && !isReady(s, b));
  // A found lair nothing of ours can reach comes first: a refuelling station toward it, from home or
  // the last station (a base by it would be struck before it had a team; a station never is).
  const farLair = s.sites.find(
    (x) => x.kind === "lair" && x.bloodline !== AGNES && !lairCovered(s, x.pos),
  );
  const stationBuilding = s.installations.some((i) => i.kind === "fuel" && !isReady(s, i));
  if (
    act === 2 &&
    farLair &&
    !stationBuilding &&
    s.funds >= INSTALLATIONS.fuel.buildCost + 300_000
  ) {
    const jet = reachOf("jet");
    // Only what our aircraft can actually fly to: a station cut off from every base is no hop.
    const homes = s.installations.filter(
      (b) => b.kind === "base" && isReady(s, b) && aircraftAt(s, b.id).length,
    );
    const hops = s.installations.filter(
      (i) =>
        (i.kind === "fuel" || i.kind === "base") &&
        isReady(s, i) &&
        homes.some((b) => aircraftAt(s, b.id).some((a) => canReach(s, b.pos, i.pos, a))),
    );
    const from = (pos: LatLon) => Math.min(...hops.map((h) => distanceNm(h.pos, pos)));
    const nearest = Math.min(...hops.map((h) => distanceNm(h.pos, farLair.pos)));
    const r = bestRegion(
      s,
      "fuel",
      (id) =>
        !isEurope(id) &&
        !s.installations.some((i) => i.kind === "fuel" && i.regionId === id) &&
        from(regionById(id)!.label) <= jet * 0.85 &&
        // closer than any hop we have by a real step, or the chain only wanders
        distanceNm(regionById(id)!.label, farLair.pos) <= nearest - 500,
      (pos) => -distanceNm(pos, farLair.pos),
    );
    if (r && !build(s, "fuel", r.id, r.label)) bump(st, "built_fuel_lair");
    // No station can reach toward it (an ocean, Europe closed): a base on its side of the world, just
    // out of the reach of every found lair (a base in it is struck before it has a team; a station
    // never is), the stations then chained from it.
    if (
      !r &&
      abroad.length < 4 &&
      s.time - (st._baseBuilt ?? -Infinity) > BASE_REST_DAYS * DAY &&
      !s.installations.some((b) => b.kind === "base" && !isReady(s, b))
    ) {
      st._needBase = s.time; // playCampaign saves for it while the books balance
      const d = (pos: LatLon) => distanceNm(pos, farLair.pos);
      const b =
        s.funds >= baseCost + 150_000 &&
        bestRegion(
          s,
          "base",
          (id) =>
            !isEurope(id) &&
            !serpenta.has(id) &&
            !homeland(id) &&
            unstruck(regionById(id)!.label) &&
            d(regionById(id)!.label) <= ASSAULT_REACH_NM + 1500,
          (pos, id) => 2 * (s.regions[id]?.support ?? 0) - d(pos) / 500,
        );
      if (b && !build(s, "base", b.id, b.label)) {
        bump(st, "built_base_lair");
        st._baseBuilt = s.time;
      }
    }
  }
  if (
    act === 2 &&
    abroad.length >= 1 &&
    abroad.length < 4 &&
    !building &&
    s.time - (st._baseBuilt ?? -Infinity) > BASE_REST_DAYS * DAY &&
    left.length &&
    !left.some((b) => inReach(b.id)) &&
    s.funds >= baseCost + 400_000
  ) {
    const next = [...left].sort(
      (a, b) =>
        Math.min(
          ...a.homeRegions.map((r) =>
            Math.min(...fighting2.map((x) => distanceNm(x.pos, regionById(r)!.label))),
          ),
        ) -
        Math.min(
          ...b.homeRegions.map((r) =>
            Math.min(...fighting2.map((x) => distanceNm(x.pos, regionById(r)!.label))),
          ),
        ),
    )[0]!;
    const near = (pos: LatLon) =>
      next.homeRegions.filter((r) => distanceNm(pos, regionById(r)!.label) <= NEAR).length;
    const r = bestRegion(
      s,
      "base",
      (id) =>
        !isEurope(id) &&
        !serpenta.has(id) &&
        near(regionById(id)!.label) > 0 &&
        unstruck(regionById(id)!.label),
      (pos, id) =>
        near(pos) * 3 + (s.regions[id]?.support ?? 0) - (next.homeRegions.includes(id) ? 2 : 0),
    );
    if (r && !build(s, "base", r.id, r.label)) {
      bump(st, "built_base_forward");
      st._baseBuilt = s.time;
    }
  }
  // Act III: back into Europe, near its middle (her castle could be anywhere in it).
  const middle = { lat: 47, lon: 8 };
  if (act === 3 && !bases.some((b) => isEurope(b.regionId)) && s.funds >= baseCost + 600_000) {
    const r = bestRegion(
      s,
      "base",
      (id) => isEurope(id),
      (pos, id) => (s.regions[id]?.support ?? 0) - distanceNm(pos, middle) / 1000,
    );
    if (r && !build(s, "base", r.id, r.label)) bump(st, "built_base_europe");
  }

  // 2. Arm the bases we fight from with a jet.
  const fighting = bases.filter((x) => isReady(s, x) && !(act === 1 && isEurope(x.regionId)));
  for (const b of fighting) {
    const air = s.aircraft.filter((a) => a.baseId === b.id);
    if (
      !air.length &&
      s.funds > AIRCRAFT.jet.price + 300_000 &&
      !acquireBlocker(s, b.id, "jet") &&
      !acquireAircraft(s, b.id, "jet")
    )
      bump(st, "bought_jet");
  }

  // 3. A refuelling station out over the homelands we hunt, past the jets' round trip from home: fuel
  // of our own on the way back (the logistics front traces any other), and reach for the feedings.
  const fuels = s.installations.filter((i) => i.kind === "fuel").length;
  const hunting = quarry(
    s,
    bases.filter((b) => !(act < 3 && isEurope(b.regionId))),
  );
  const fromBases = bases.filter(
    (b) => isReady(s, b) && !b.cell && !(act < 3 && isEurope(b.regionId)),
  );
  if (
    act >= 2 &&
    hunting &&
    fuels < (act === 3 ? 2 : 1) + Math.floor(s.monthIndex / 8) &&
    fromBases.length &&
    s.funds > INSTALLATIONS.fuel.buildCost + Math.max(500_000, reserve(s))
  ) {
    const jet = reachOf("jet");
    // From home or a station we have: a chain of them, out toward the quarry.
    const hops = [...fromBases, ...s.installations.filter((i) => i.kind === "fuel")];
    const dist = (pos: LatLon) => Math.min(...hops.map((b) => distanceNm(b.pos, pos)));
    const r = bestRegion(
      s,
      "fuel",
      (id) =>
        (act === 3 || !isEurope(id)) &&
        !s.installations.some((i) => i.kind === "fuel" && i.regionId === id) &&
        dist(regionById(id)!.label) <= jet * 0.9 &&
        dist(regionById(id)!.label) >= jet * 0.3,
      // As near the homelands we hunt as the jets can reach from home.
      (pos) => -Math.min(...hunting.homeRegions.map((h) => distanceNm(pos, regionById(h)!.label))),
    );
    if (r && !build(s, "fuel", r.id, r.label)) bump(st, "built_fuel");
  }

  // 3. Stations over the quarry's homelands, in reach of a base we fight from; more as the war goes on.
  const from = bases.filter((b) => !(act < 3 && isEurope(b.regionId)));
  const q = quarry(s, from);
  const stations = s.installations.filter((i) => i.kind === "sigint").length;
  const want = 2 + Math.floor(s.monthIndex / 2);
  // Stations once the base abroad has its jet (in Act I the money goes to base and jet first).
  const armedAbroad = abroad.some((b) =>
    s.aircraft.some((a) => a.baseId === b.id && a.kind === "jet"),
  );
  const spare = act === 1 ? (armedAbroad ? 400_000 : 1e12) : 100_000;
  const armedFrom = from.some((b) => s.aircraft.some((a) => a.baseId === b.id));
  if (
    stations < want &&
    armedFrom &&
    s.funds > INSTALLATIONS.sigint.buildCost + Math.max(spare, reserve(s))
  ) {
    const heard = new Set(
      s.installations.filter((i) => i.kind === "sigint").map((i) => i.regionId),
    );
    // Act III: listen around Agnes. Otherwise any living lesser homeland a team from our bases can work, the quarry's first.
    const lesserHomes = new Set(lesserAlive(s).flatMap((b) => b.homeRegions));
    const targets =
      act === 3 ? new Set(["france_benelux", ...neighboursOf("france_benelux")]) : lesserHomes;
    const dist = (pos: LatLon) => Math.min(...from.map((b) => distanceNm(b.pos, pos)), 1e9);
    const r = bestRegion(
      s,
      "sigint",
      (id) =>
        targets.has(id) &&
        !heard.has(id) &&
        (act === 3 || !isEurope(id)) &&
        dist(regionById(id)!.label) <= NEAR,
      (pos, id) => (q?.homeRegions.includes(id) ? 1000 : 0) - dist(pos),
    );
    if (r && !build(s, "sigint", r.id, r.label)) bump(st, "built_sigint");
  }
}

function playCampaign(s: GameState, st: BotStats) {
  // Until the base abroad has its jet, keep the money for it.
  const armedAbroad = s.installations.some(
    (b) =>
      b.kind === "base" &&
      !isEurope(b.regionId) &&
      s.aircraft.some((a) => a.baseId === b.id && a.kind === "jet"),
  );
  reserveFloor =
    s.story.act === 1 && !armedAbroad ? AIRCRAFT.jet.price + 400_000 : tycoon ? 300_000 : 600_000;
  // A found lair out of reach of every base: save for a station toward it (everything else waits).
  const farLair =
    s.story.act === 2 &&
    s.sites.some((x) => x.kind === "lair" && x.bloodline !== AGNES && !lairCovered(s, x.pos)) &&
    !s.installations.some((b) => b.kind === "base" && !isReady(s, b));
  if (farLair) reserveFloor = Math.max(reserveFloor, INSTALLATIONS.fuel.buildCost + 300_000);
  // ...or for a base on its side of an ocean, while the books balance (a deficit can't wait on it).
  if (farLair && s.time - (st._needBase ?? -Infinity) < 2 * DAY && monthlyIncome(s).net > 0)
    reserveFloor = Math.max(reserveFloor, INSTALLATIONS.base.buildCost);
  campaignPlan(s, st);
  const act = s.story.act;
  const ready = (b: { readyAt: number }) => b.readyAt <= s.time;
  // Somewhere for the survivors to go (they fly out on Padova's own jet), with a jet waiting.
  const abroadReady = s.installations.some(
    (b) =>
      b.kind === "base" &&
      !isEurope(b.regionId) &&
      ready(b) &&
      s.aircraft.some((a) => a.baseId === b.id && a.kind === "jet"),
  );
  const european = (id: string) => isEurope(installationById(s, id)?.regionId ?? "");
  const nearFall = act === 1 && s.time >= s.story.fallAt - 15 * 86_400_000;
  const armed = act === 1 && s.time >= s.story.fallAt;
  respond(s, st, {
    // Close to the fall, Padova holds its people until the base abroad is ready, then sends everyone out at once.
    hold: (id) => european(id) && armed && !abroadReady,
    everyone: (id) => european(id) && armed && abroadReady,
    // Act I hunts Agnes; after, the lesser house nearest our bases.
    house:
      act === 1
        ? AGNES
        : quarry(
            s,
            s.installations.filter((b) => b.kind === "base" && !(act < 3 && isEurope(b.regionId))),
          )?.id,
  });
  // Recruit where the war will be fought: abroad once there's a base there, never at Padova near the fall.
  const main =
    s.installations.find((b) => b.kind === "base" && ready(b) && !isEurope(b.regionId)) ??
    (nearFall ? undefined : s.installations.find((b) => b.kind === "base" && ready(b)));
  // A lair found: enough for an assault in one jet (sixteen seats).
  const lairKnown = s.sites.some((x) => x.kind === "lair" && x.bloodline !== AGNES);
  recruitUp(s, st, main, tycoon ? 6 : act === 1 ? 8 : lairKnown ? LAIR_FORCE + 1 : 9);
  // Every other base we fight from, with a jet of its own: a team of its own too.
  if (act >= 2)
    for (const b of s.installations)
      if (
        b !== main &&
        b.kind === "base" &&
        ready(b) &&
        !b.cell &&
        !(act < 3 && isEurope(b.regionId)) &&
        s.aircraft.some((a) => a.baseId === b.id)
      )
        recruitUp(s, st, b, 6);
  // The fall only once the base abroad can take the survivors.
  fallAllowed = abroadReady;
  // The labs only abroad (Padova's are lost when it falls), and while the books balance; the
  // research itself always (Act I: her tissue, the biopsy kit).
  if (tycoon || (act >= 2 && (monthlyIncome(s).net > 0 || s.funds > 1_500_000)))
    develop(s, st, false, true);
  else {
    const labs = s.installations.filter((b) => b.kind === "base" && isReady(s, b) && !b.cell);
    for (const kind of ["research", "engineering"] as const) queueProjects(s, st, labs, kind);
  }
  if (act >= 2) {
    buildSuite(s, st);
    gatherSamples(s, st);
    guardHomes(s, st);
  }
  if (tycoon) dealArms(s, st);
  trade(s, st);
}

/** Whether a team of ours can get to a place: a base with an aircraft that reaches it (through our stations). */
const lairCovered = (s: GameState, pos: LatLon) => basesInReach(s, pos).length > 0;

/** The lab base: the one with a laboratory (a BSL-4 suite first), abroad. */
const labBase = (s: GameState) =>
  s.installations
    .filter((b) => b.kind === "base" && isReady(s, b) && !b.cell && facilityCount(b, "lab"))
    .sort((a, b) => facilityCount(b, "bsl4") - facilityCount(a, "bsl4"))[0];

/** A BSL-4 suite at the lab base once Biocontainment allows it: the Provirus and the strains need it. */
function buildSuite(s: GameState, st: BotStats) {
  const home = labBase(s);
  if (!home || facilityCount(home, "bsl4") || (home.upgrades ?? []).some((u) => u.kind === "bsl4"))
    return;
  if (s.funds > 700_000 + reserve(s) && !upgradeBlocker(s, home.id, "bsl4"))
    if (!upgradeBase(s, home.id, "bsl4")) bump(st, "built_bsl4");
}

/** Every tissue sample to the lab base, by courier (the Provirus wants every elder's at one base). Weekly. */
function gatherSamples(s: GameState, st: BotStats) {
  const week = Math.floor(s.time / (7 * DAY));
  if (st._samples === week) return;
  st._samples = week;
  const home = labBase(s);
  if (!home) return;
  for (const b of s.installations) {
    if (b === home || b.kind !== "base" || !isReady(s, b)) continue;
    const items = Object.fromEntries(
      (Object.entries(b.armoury ?? {}) as [ItemId, number][]).filter(
        ([x, n]) => n > 0 && sampleOf(x),
      ),
    );
    if (Object.keys(items).length && !sendByCourier(s, b.id, home.id, items))
      bump(st, "sent_samples");
  }
}

/** Media at home: a quiet campaign where a base or station of ours stands and support is slipping
 *  toward eviction, sustained when it's near; off once it's safe. Weekly. */
function guardHomes(s: GameState, st: BotStats) {
  const week = Math.floor(s.time / (7 * DAY));
  if (st._homes === week) return;
  st._homes = week;
  for (const id of new Set(
    basesOf(s)
      .filter((b) => !b.cell)
      .map((b) => b.regionId),
  )) {
    const support = s.regions[id]?.support ?? 0;
    const want =
      support < -1.5 ? 2 : support < 0 ? 1 : support >= 1.5 ? null : (s.media[id] ?? null);
    if ((s.media[id] ?? null) === want) continue;
    if (want && s.funds < 1_000_000) continue;
    if (!setMedia(s, id, want as MediaLevel | null)) bump(st, want ? "media_on" : "media_off");
  }
}

/** Operators who stay home: while a found lair (or a house that knows of us) can strike a base,
 *  enough of them to hold it. */
const GARRISON = 3;
function garrison(s: GameState, baseId: string, except?: string): number {
  for (const b of BLOODLINES)
    if (
      b.id !== except &&
      !isDestroyed(s, b.id) &&
      s.bloodlines[b.id]?.lairId &&
      basesUnderThreat(s, b.id).some((x) => x.id === baseId)
    )
      return GARRISON;
  return (s.exposures ?? []).some((e) => e.baseId === baseId && e.bloodline !== except)
    ? GARRISON
    : 0;
}

/** What a den gave up, held at a base: the best free operator there takes it on. */
function exploitDens(s: GameState) {
  for (const m of materials(s)) {
    if (exploitOn(s, m.id) || spentWhy(s, m)) continue;
    const op = exploitOperators(s, m)[0];
    if (op) startExploit(s, m.id, op.id);
  }
}

/** Detainees: the two best free interrogators break each one; a turned thrall goes home, a broken
 *  vampire is destroyed, a broken thrall nobody can turn is released. */
function interrogate(s: GameState) {
  for (const { captive: c } of detainees(s)) {
    if (interrogationOf(s, c.id) || s.projects.some((a) => a.captiveId === c.id)) continue;
    const st = stageOf(c);
    if (st === "flipped") {
      releaseToHouse(s, c.id);
      continue;
    }
    const team = interrogators(s, c.id)
      .slice(0, MAX_INTERROGATORS)
      .map((a) => a.id);
    if (team.length && !interrogationBlocker(s, c.id, team)) startInterrogation(s, c.id, team);
    else if (st === "broken") {
      if (c.kind === "vampire") executeCaptive(s, c.id);
      else releaseCaptive(s, c.id);
    }
  }
}

/** One hourly turn for a policy. The clock is stopped while events wait. */
export function playTurn(s: GameState, policy: PolicyId, st: BotStats) {
  if (policy === "idle") return;
  reserveFloor = 1_500_000;
  tycoon = policy === "tycoon";
  campaignBot = policy === "campaign" || tycoon;
  unloadKit(s);
  exploitDens(s);
  interrogate(s);
  // A team holding for dark begins once something is open; at a lair, once the rest are there.
  for (const m of [...s.missions]) {
    if (!m.waiting || !m.decision) continue;
    const open = decisionOptions(s, m, m.decision.warning).filter(
      (o) => o.id !== "abort" && !o.closed,
    );
    if (!open.length) continue;
    if (m.target.kind === "site" && siteById(s, m.target.id)?.kind === "lair") {
      if (!open.some((o) => o.odds !== "poor")) {
        if (lairHelp(s, m)) continue;
        st[`_lairWait_${m.target.id}`] = s.time + LAIR_COOLDOWN_DAYS * DAY;
        decide(s, m.id, "abort");
        bump(st, "lair_back");
        continue;
      }
      if (inbound(s, m.target.id)) continue;
    }
    startMission(s, m.id);
  }
  if (policy === "campaign" || tycoon) return playCampaign(s, st);
  respond(s, st);
  if (policy === "builder") {
    develop(s, st);
    trade(s, st);
  }
}

// Shared field orders for independent campaign policies.
export { dispatch, homeward, unloadKit, exploitDens, interrogate, type Target };
