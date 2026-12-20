// The campaign's three acts, from the book (docs/design/story.md).
//
//   Act 1  The Order at Padova hunts Agnes of Toulouse and learns she is far
//          beyond it. The Serpenta Sigil strikes back: Base Padova falls.
//   Act 2  The hostage years. The Vatican is held to ransom: a trickle of a
//          stipend, Europe closed, and if secrecy breaks Agnes exposes the
//          Order. The lesser houses fight on as three fronts (fronts.ts).
//   Act 3  The Montségur silencer made: back into a hostile Europe, and the road
//          ends at her castle.
import { defendersOf, foughtResult, holdDefence, settlers, type DefenceOutcome } from "./defence";
import { jetsHome, loadOut, parkNear, seatsHome } from "./evacuation";
import { distanceNm } from "../core/geo";
import { AGNES, BLOODLINES } from "../../data/bloodlines";
import { REGIONS, regionById } from "../../data/regions";
import { isDestroyed } from "./bloodlines";
import { changeSupport } from "../economy/economy";
import { enlist, markLost } from "../people/personnel";
import { furnish } from "../base/building";
import { seatsOf } from "../base/load";
import { ASSET_KINDS, LOW_INFORMANTS, withArticle } from "../intel/humint";
import { openCase } from "../intel/intel";
import { rng } from "../core/rng";
import { projectById } from "../../data/research";
import { PERFECTI_SAMPLE, sampleOf, type ItemId } from "../../data/equipment";
import { issueBest, addStock } from "../people/equipment";

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
/** "A", "A and B", "A, B and C". */
const listed = (xs: string[]) =>
  xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
import {
  addLog,
  post,
  type GameState,
  type Agent,
  isReady,
  type Installation,
  type Operation,
  isCraftDeployed,
  isDeployed,
  agentName,
  installationById,
} from "../core/state";
import { afterDefence, HOME_ADVANTAGE, networkOf } from "../intel/networks";
import { fight, type FightResult, type Threat } from "../missions/combat";
import { scaled } from "../missions/common";
import { placeName } from "../missions/flight";
import { combatMods } from "../base/research";
import { announceLead, composeLead } from "../intel/operations";
import { DAY, formatDate } from "../core/time";
import { hourlyGuidance, startGuidance } from "./guidance";
import { EUROPE_HELD_SUPPORT, frontsBriefing } from "./fronts";
import { ELDER_HOUSES } from "../base/science";
import { removeAsset } from "../intel/humint";
import { ELDERS } from "../../data/people";

export type Act = 1 | 2 | 3;

export interface StoryState {
  act: Act;
  /** Act 1: from when the Serpenta Sigil strikes Padova (it waits for the team to be home).
   *  A random day FALL_DAYS in, or as soon as the laboratory's Analysis: Perfecti is done. */
  fallAt: number;
  /** When the Perfecti's tissue first came home (her clock started), or null. */
  tissueAt: number | null;
  fellAt: number | null;
  /** Act 3 began: Europe reopened. */
  returnedAt: number | null;
  /** Secrecy broke while the Vatican was hostage: Agnes exposed the Order. */
  exposed: boolean;
  /** Agnes is dead. */
  won: boolean;
  /** Act I beats already played (see BEATS). */
  beats: string[];
  /** Act II: the cardinal's dispatches from Europe played so far, and when the next is due. */
  dispatches: number;
  nextDispatchAt: number | null;
  /** The cardinal's guidance is on (chosen at the start; sim/campaign/guidance.ts). */
  guidance: boolean;
  /** Guidance steps played, and goals met ("goal:<id>"), with when. */
  guided: Record<string, number>;
}

export const ACT_NAMES: Record<Act, string> = {
  1: "Act I · The hunt for Agnes",
  2: "Act II · The hostage years",
  3: "Act III · The return",
};

/** The fall is set by the laboratory (docs/design/story.md): the day Analysis: Perfecti is done,
 *  she brings the Serpenta Sigil down on Padova; if it never is, she comes on a random day in
 *  FALL_DAYS. Either way she strikes only while Padova has a jet on its runway and an operator at
 *  home. */
export const FALL_DAYS: [number, number] = [20, 30];
/** The topic that brings her: her house analysed from its tissue (user, 2026-12-19). */
export const FALL_TOPIC = "analysis-carcassonne";
/** Seats out of Padova: its jets at home, as their cabins are laid out (a new jet's if none is home);
 *  operators first, then the staff. */
export const fallSeats = (s: GameState) => {
  const p = padovaOf(s);
  return (p && seatsHome(s, p)) || seatsOf({ kind: "jet" });
};
/** The fall day has a random stream of its own, so rolling it doesn't move the campaign's. */
const FALL_SALT = 0x6c8e9cf5;
/** The operators the Order keeps at least, after the fall: the Douala cell's rookies make up the rest. */
export const CELL_AGENTS = 4;
/** Where the Order falls back to: the Church's mission house in Douala. */
export const REFUGE_CITY = { name: "Douala", regionId: "central_africa", lat: 4.06, lon: 9.71 };
/** A parish basement costs little to keep (a built base is $500k a month). */
export const CELL_MONTHLY_COST = 60_000;
/**
 * The horde that takes Padova, wave by wave (scaled like any fight). Until the
 * horde battle is built it is the auto-combat: the operators at home hold the
 * stairs as long as they can, each wave held gets a share of the staff out,
 * and whoever is standing leaves by the roof. Meant to be hopeless.
 */
export const FALL_WAVES: Threat[] = [
  { thralls: 8, vampires: 3 },
  { thralls: 10, vampires: 4 },
  { thralls: 12, vampires: 5 },
];

/** The defence of Padova, fought out: how many waves were held, and the whole night as one fight. */
function holdPadova(s: GameState, defenders: Agent[]): { held: number; res: FightResult } {
  // The enemy at the gate: everyone takes the best the armoury has.
  for (const a of defenders) issueBest(s, a.id, "tactical");
  const r = rng(s);
  const res: FightResult = {
    won: false,
    rounds: 0,
    dead: [],
    wounded: [],
    thrallsKilled: 0,
    vampiresKilled: 0,
  };
  let held = 0;
  for (const wave of FALL_WAVES) {
    const standing = defenders.filter((a) => a.hp > 0 && !res.dead.includes(a.id));
    if (!standing.length) break;
    const w = fight(r, standing, scaled(s, wave), HOME_ADVANTAGE, combatMods(s, "tactical", AGNES));
    res.rounds += w.rounds;
    res.dead.push(...w.dead);
    res.wounded.push(...w.wounded.filter((id) => !res.wounded.includes(id)));
    res.thrallsKilled += w.thrallsKilled;
    res.vampiresKilled += w.vampiresKilled;
    if (!w.won) break;
    held++;
  }
  res.won = held === FALL_WAVES.length;
  return { held, res };
}

/** How the night at Padova went, for the story. */
function fallStand(defenders: number, held: number, saved: number, staff: number): string {
  if (!defenders)
    return "No operators were at the base to hold the stairs, and none of the staff got out.";
  const stand = held
    ? `Our operators held the stairs against ${held === 1 ? "the first wave" : held === FALL_WAVES.length ? "every wave" : `${held} waves`}`
    : "The attackers took the ground floor before our operators could establish a position";
  const out = !staff
    ? ""
    : saved === staff
      ? ", long enough for all staff to evacuate"
      : saved
        ? `, long enough for ${saved} of the staff to evacuate`
        : ", but none of the staff got out";
  return `${stand}${out}.`;
}

/** Support every European region loses when Padova falls. */
const FALL_SUPPORT_HIT = 2.5;
/** Share of the Holy See's stipend that gets through: by lesser sigils broken while hostage; after the return. */
export const HOSTAGE_STIPEND = [0.2, 0.35];
export const RETURN_STIPEND = 0.75;

const LESSER = BLOODLINES.filter((b) => b.id !== AGNES).map((b) => b.id);

/** The day Agnes comes if the work on her strain doesn't bring her first, from the campaign's seed. */
export function fallDay(seed: number): number {
  return rng({ rng: (seed ^ FALL_SALT) | 0 }).real(FALL_DAYS[0], FALL_DAYS[1]);
}

export function newStory(startTime: number, seed = 0, guidance = false): StoryState {
  return {
    act: 1,
    fallAt: startTime + fallDay(seed) * DAY,
    tissueAt: null,
    fellAt: null,
    returnedAt: null,
    exposed: false,
    won: false,
    beats: [],
    dispatches: 0,
    nextDispatchAt: null,
    guidance,
    guided: {},
  };
}

/**
 * A team is home with tissue. The Perfecti's, the first time: the cardinal's warning. She comes
 * once the laboratory has analysed it (FALL_TOPIC), or on her own day.
 */
export function tissueHome(s: GameState, bloodline: string) {
  const st = s.story;
  if (st.act !== 1 || bloodline !== AGNES || st.tissueAt !== null) return;
  st.tissueAt = s.time;
  post(s, {
    kind: "story",
    speaker: "cardinal",
    title: "No small matter",
    // A warning, not a forecast: nothing here tells the player she is coming, or when (user).
    body: `Retrieving a tissue sample from Agnes's bloodline is no small matter. But I'm worried it won't go unnoticed by her.`,
  });
}

/** The tissue that's at stake at Padova: hers came home, or a sample of hers is there. */
const sampleAtStake = (s: GameState, padova: Installation | undefined) =>
  s.story.tissueAt !== null ||
  (!!padova &&
    Object.entries(padova.armoury ?? {}).some(([id, n]) => n && sampleOf(id)?.house === AGNES));

export const isEurope = (regionId: string) => regionById(regionId)?.group === "Europe";
/** Act 2: no building or operations in Europe. */
export const europeClosed = (s: GameState) => s.story.act === 2;
export const EUROPE_CLOSED =
  "Europe is closed to us: it has turned against the Church since Padova fell.";
export const lesserBroken = (s: GameState) => LESSER.filter((id) => isDestroyed(s, id)).length;

/** Share of the Holy See's stipend that reaches the Order. */
export function stipendShare(s: GameState): number {
  const st = s.story;
  if (st.exposed) return 0;
  if (st.act === 1) return 1;
  if (st.act === 2) return HOSTAGE_STIPEND[Math.min(HOSTAGE_STIPEND.length - 1, lesserBroken(s))]!;
  return RETURN_STIPEND;
}

/** Removes an installation and everything at it. Agents and aircraft in the field are rehomed by their missions. */
function razeInstallation(s: GameState, inst: Installation) {
  markLost(s, inst);
  s.installations = s.installations.filter((i) => i !== inst);
  s.projects = s.projects.filter((p) => p.baseId !== inst.id);
}

/**
 * Where the survivors go: the Church's mission house in Douala (user), meant to hurt. A
 * cell: a few rooms, beds for those the jet brings, room for one aircraft, and nothing else
 * (no laboratory, no workshop, no SIGINT). Made only when the Order has no base outside Europe.
 */
function doualaCell(s: GameState): Installation {
  const cell: Installation = {
    id: `ob-cell-${s.nextId++}`,
    kind: "base",
    name: `Cell ${REFUGE_CITY.name}`,
    regionId: REFUGE_CITY.regionId,
    pos: { lat: REFUGE_CITY.lat, lon: REFUGE_CITY.lon },
    readyAt: s.startTime,
    evictionWarned: false,
    cell: true, // dormant, but always there
    hangars: 1,
    captives: [],
    upgrades: [],
  };
  furnish(cell, { quarters: 16 });
  s.installations.push(cell);
  return cell;
}

const padovaOf = (s: GameState) =>
  s.installations.find((i) => i.id === "ob-padova") ??
  s.installations.find((i) => i.kind === "base" && isEurope(i.regionId));
/** She strikes only while Padova has a jet on its runway and an operator at home. */
export const padovaReady = (s: GameState) => {
  const p = padovaOf(s);
  return (
    !!p &&
    s.aircraft.some((a) => a.baseId === p.id && a.kind === "jet" && !isCraftDeployed(s, a)) &&
    s.agents.some((a) => a.baseId === p.id && !isDeployed(s, a))
  );
};

/** Act 1 ends: the Serpenta Sigil destroys Base Padova and everything the Order has in Europe.
 *  Only those in the field live, and those in Europe must get out. */
export function theFall(
  s: GameState,
  /** The battle the player fought at Padova (null: left to the defenders; left out: not yet asked). */
  fought?: DefenceOutcome | null,
) {
  const st = s.story;
  if (st.act !== 1) return;
  const padova = padovaOf(s);
  // With the battlescape on, the night at Padova waits for the player (sim/campaign/defence.ts).
  if (fought === undefined && s.defence) return;
  if (
    fought === undefined &&
    padova &&
    holdDefence(s, "fall", AGNES, padova, {
      title: `${padova.name}: the Serpenta Sigil`,
      body:
        `${padova.name} is under assault at dusk by a force larger than our estimates of the Sigil's strength. The base cannot be held. Hold the stairs as long as possible while the staff evacuate by the roof to the runway, then withdraw. Our jets there take ${fallSeats(s)}, operators first. The fusion centre and the SIGINT centre are being destroyed per the drill.` +
        (sampleAtStake(s, padova)
          ? `\n\nThe Perfecti Sample is in the laboratory. An operator must carry it out by the roof: it is what she has come for.`
          : ""),
    })
  ) {
    if (sampleAtStake(s, padova)) s.defence!.sample = true;
    return;
  }
  const fallenBases = s.installations.filter((i) => i.kind === "base" && isEurope(i.regionId));
  const fallenIds = new Set(fallenBases.map((b) => b.id));
  const lost = s.installations.filter((i) => isEurope(i.regionId));
  const atStake = sampleAtStake(s, padova);
  // Already out in Europe when it fell: they must get out on their own.
  const stranded = s.aircraft
    .filter((a) => fallenIds.has(a.baseId) && isCraftDeployed(s, a) && inEurope(s, a))
    .map((a) => `${a.name} in ${placeName(s, a)}`);

  // The operators at Padova hold the stairs (fought, or the horde auto-resolved: holdPadova);
  // each wave held gets a share of the staff to the roof, and the living go with them.
  const defenders = padova ? defendersOf(s, padova) : [];
  const { held, res } = fought
    ? { held: Math.min(FALL_WAVES.length, fought.waves), res: foughtResult(s, fought) }
    : holdPadova(s, defenders);
  const { dead, wounded, improved } = afterDefence(
    s,
    rng(s),
    defenders,
    res,
    padova?.name ?? "Base Padova",
  );
  const living = defenders.filter((a) => !res.dead.includes(a.id));
  const roof = living.map((a) => agentName(a));
  const staff = padova ? s.staff.filter((p) => p.baseId === padova.id && !p.arriveAt) : [];
  const padovaJets = padova ? jetsHome(s, padova) : [];
  const staffSeats = Math.max(0, (padova ? seatsHome(s, padova) : 0) - living.length);
  // Fought: those who made it to the roof; left to the defenders, a share for every wave held.
  const onRoof = fought
    ? staff.filter((p) => fought.staffOut.includes(p.id))
    : rng(s)
        .shuffle(staff)
        .slice(0, Math.min(staffSeats, Math.round((staff.length * held) / FALL_WAVES.length)));
  const boarded = new Set(
    padova
      ? loadOut(padova, padovaJets, [...living.map((a) => a.id), ...onRoof.map((p) => p.id)])
      : [],
  );
  const saved = onRoof.filter((p) => boarded.has(p.id));
  const leftOnRoof = onRoof.length - saved.length;
  // Her tissue is what she came for: it becomes the Perfecti Sample, and it always gets out (user):
  // in an operator's hands, or, with none to carry it, in the staff's.
  const byStaff = atStake && !(fought ? fought.sampleOut : living.length > 0);
  if (atStake && padovaJets[0]) {
    const cargo = (padovaJets[0].cargo ??= { captives: [] });
    (cargo.items ??= {})[PERFECTI_SAMPLE] = 1;
  }
  for (const a of padovaJets) parkNear(a, padova!);

  // Every other base in Europe: its jets at home take who they can and wait at an airfield nearby.
  const elsewhere: string[] = [];
  for (const b of fallenBases) {
    if (b === padova) continue;
    const jets = jetsHome(s, b);
    const ops = s.agents.filter((a) => a.baseId === b.id && !isDeployed(s, a)).map((a) => a.id);
    const theirs = s.staff.filter((p) => p.baseId === b.id && !p.arriveAt).map((p) => p.id);
    const out = new Set(loadOut(b, jets, [...ops, ...theirs]));
    for (const id of out) boarded.add(id);
    for (const a of jets) parkNear(a, b);
    const staffOut = theirs.filter((id) => out.has(id)).length;
    const name = b.name;
    elsewhere.push(
      jets.length
        ? `At ${name}, ${listed(jets.map((a) => a.name))} got out with ${out.size} aboard${theirs.length ? ` (${staffOut} of ${theirs.length} staff)` : ""} and ${jets.length === 1 ? "waits" : "wait"} at an airfield nearby for orders.`
        : `${name} had no jet at home: ${theirs.length ? "its staff were lost, and " : ""}its operators are making their own way out.`,
    );
  }

  // What we know is the Order's, not a base's: the work in the laboratories and the tissue
  // samples go with the survivors. Then Europe burns.
  const work = s.projects.filter(
    (p) => fallenIds.has(p.baseId) && projectById(p.projectId)?.kind === "research",
  );
  const samples = fallenBases.flatMap((b) =>
    (Object.entries(b.armoury ?? {}) as [ItemId, number][]).filter(
      ([id, n]) => n && sampleOf(id) && sampleOf(id)!.house !== AGNES,
    ),
  );
  for (const p of work) p.baseId = ""; // kept through the razing
  for (const i of lost) razeInstallation(s, i);

  // The refuge, the Order's home now: the Church's mission house in Douala if we have no base
  // outside Europe, else the nearest of those. The jets out wait where they are for orders (user).
  const abroad = s.installations
    .filter((i) => i.kind === "base" && isReady(s, i) && !isEurope(i.regionId))
    .sort((x, y) => (padova ? distanceNm(padova.pos, x.pos) - distanceNm(padova.pos, y.pos) : 0));
  const cell = abroad.length ? null : doualaCell(s);
  const refuge = cell ?? abroad[0]!;

  for (const a of s.agents) if (fallenIds.has(a.baseId)) a.baseId = refuge.id;
  // Aboard a waiting jet: the refuge's, but without a bed anywhere until a jet sets them down.
  for (const p of [...s.agents, ...s.staff])
    if (boarded.has(p.id)) {
      p.baseId = refuge.id;
      p.unhoused = true;
      if ("lostWith" in p) delete p.lostWith;
      delete p.arriveAt;
    }
  for (const a of s.aircraft) if (fallenIds.has(a.baseId)) a.baseId = refuge.id;
  for (const p of work) {
    p.baseId = refuge.id;
    delete p.captiveId;
  }
  for (const [id, n] of samples) addStock(refuge, id, n);
  if (atStake && !padovaJets[0]) addStock(refuge, PERFECTI_SAMPLE, 1);
  // Every source we held in Europe is found and killed that week (user).
  const sourcesLost = s.assets.filter((a) => isEurope(a.regionId));
  for (const a of sourcesLost) {
    removeAsset(s, a);
    addLog(s, `${a.name} (${a.role}, ${a.city}) is dead, killed the week Padova fell.`, "bad");
  }
  // Rookies make up what the Order has left, to a cell's worth.
  for (let i = s.agents.length; i < CELL_AGENTS; i++) enlist(s, refuge.id, "operator");

  const flown = padovaJets.length ? listed(padovaJets.map((a) => a.name)) : null;
  const near = padova?.name.replace(/^Base /, "") ?? "Padova";
  const waits = padovaJets.length === 1 ? "waits" : "wait";
  // Europe turns on the Church, held below 0 while the influence front stands (sim/campaign/fronts.ts):
  // closed to our jets without a facilitator.
  for (const reg of REGIONS)
    if (isEurope(reg.id)) {
      changeSupport(s, reg.id, -FALL_SUPPORT_HIT);
      const r = s.regions[reg.id];
      if (r) r.support = Math.min(r.support, EUROPE_HELD_SUPPORT);
    }

  st.act = 2;
  st.fellAt = s.time;
  const stations = lost.filter((i) => i.kind === "sigint").length;
  post(s, {
    kind: "story",
    speaker: AGNES,
    title: `${padova?.name ?? "Base Padova"} has fallen`,
    body:
      `The Serpenta Sigil attacked ${padova?.name ?? "the base"} at dusk, in greater strength than any of our estimates. The base burned until morning.` +
      ` ${fallStand(defenders.length, held, saved.length, staff.length)}` +
      (roof.length
        ? ` ${listed(roof)} got out by the roof to the runway${flown ? `, aboard ${flown}, which ${waits} at an airfield near ${near} for orders` : ""}.`
        : flown
          ? ` ${flown} got away empty and ${waits} at an airfield near ${near} for orders.`
          : "") +
      (leftOnRoof > 0
        ? ` There were not enough seats for everyone: ${leftOnRoof === 1 ? "one of the staff was" : `${leftOnRoof} of the staff were`} left behind.`
        : "") +
      (dead.length
        ? ` ${listed(dead)} ${dead.length === 1 ? "was" : "were"} killed on the stairs.`
        : "") +
      (stations
        ? ` Our ${stations === 1 ? "station" : `${stations} stations`} in Europe went off the air the same night.`
        : "") +
      (sourcesLost.length
        ? ` In the days after, every source we had in Europe was found dead: ${listed(sourcesLost.map((a) => `${a.name} in ${a.city}`))}.`
        : "") +
      (elsewhere.length ? `\n\n${elsewhere.join(" ")}` : "") +
      `\n\nAgnes has since written to the Holy Father. She holds documentation of the Order's operations and will publish it if the Vatican moves against her. The Holy See has complied: the stipend is cut to a fraction and Europe is closed to us.` +
      (stranded.length
        ? `\n\n${stranded.join(" and ")} ${stranded.length === 1 ? "was" : "were"} in the field and unharmed. With Europe closed, ${stranded.length === 1 ? "it" : "they"} must make ${stranded.length === 1 ? "its" : "their"} own way to ${refuge.name}.`
        : "") +
      (atStake
        ? `\n\nThe Perfecti Sample got out${byStaff ? ", carried up the stairs by the staff" : " with them"}, and our laboratory's work goes on with it. We assess the sample was the objective of the attack.`
        : "") +
      `\n\nThe Order regroups at ${refuge.name}. Secrecy is critical: if the Order is exposed, Agnes will ensure the exposure falls on the Church.`,
    regionId: refuge.regionId,
    pos: refuge.pos,
    refId: refuge.id,
    casualties: { dead, wounded },
    improved,
    effects: [
      "Europe turns against the Church",
      sourcesLost.length
        ? `${sourcesLost.length} source${sourcesLost.length === 1 ? "" : "s"} lost`
        : "",
      `Stipend ${Math.round(stipendShare(s) * 100)}%`,
    ]
      .filter(Boolean)
      .join(" · "),
  });
  // Douala only when there was nowhere else to go: the Order learns of it now, not before (user).
  if (cell)
    post(s, {
      kind: "story",
      speaker: "cardinal",
      title: "A safe house in Cameroon",
      body:
        `There is a safe house in Cameroon where we can move temporarily: the Church's mission house in ${REFUGE_CITY.name}. ` +
        `It was never meant to be a headquarters. It will take some work to build it into an operations hub.`,
      regionId: cell.regionId,
      pos: cell.pos,
      refId: cell.id,
    });
  // A voice from inside the Vatican.
  post(s, {
    kind: "story",
    speaker: "cardinal",
    title: "The reserve channel",
    body:
      `Valsecchi, on the reserve channel, from a room in the Apostolic Palace that I am assured is not monitored.\n\n` +
      `The Holy See can no longer support the Order openly. Our accounts are monitored, our allies are under pressure, and some in the Curia are now in contact with her. Officially, the Order no longer exists. ` +
      `Nonetheless, the war continues. I will pass you what I can: leads, funds, and whatever I learn of her activity in Europe.\n\n` +
      `This channel stays open.`,
    regionId: refuge.regionId,
    pos: refuge.pos,
  });
  post(s, {
    kind: "story",
    speaker: "cardinal",
    title: "Standing orders",
    body:
      `We have been dealt a major setback. We lost Europe. For now. There are still five lesser houses who are using people as food, and multiplying in numbers. We are still duty-bound to protect the people from this ancient adversary. It is imperative that you continue the OPV operations. We still have access to some parts of Africa, North and South America, and Australia.\n\n` +
      frontsBriefing(),
    regionId: refuge.regionId,
    pos: refuge.pos,
  });
  st.nextDispatchAt = s.time + 10 * DAY;
}

// ---------------------------------------------------------------------------
// Act II: the cardinal's dispatches from Europe, on the reserve channel. Lore,
// in order, one every couple of weeks while the Vatican is held.
// ---------------------------------------------------------------------------

const DISPATCH_DAYS: [number, number] = [12, 20];

export const DISPATCHES: { title: string; body: string }[] = [
  {
    title: "What is left of Padova",
    body:
      `We have lost all our capabilities in Europe. It was a well-coordinated attack, possibly with some inside information. The CDF is going to get interesting in the near future.\n\n` +
      `I'll do my best to stay in touch on the reserve channels.`,
  },
  {
    title: "Her people in the Curia",
    body:
      `Three cardinals dined last week at a villa outside Lyon owned by a Geneva holding company. The company's listed directors are fictitious. One of the three now chairs the commission that reviews my budget.\n\n` +
      `I cannot yet say whether they are hers or merely intimidated. The practical effect is the same.`,
  },
  {
    title: "The night trains",
    body:
      `Refrigerated wagons are running on the night freight between Toulouse and Milan, manifested as pharmaceuticals that no pharmacy receives. A railway employee in Modane counted them for me; he has since stopped answering his phone.\n\n` +
      `The volume indicates feeding on a scale we have not seen before. I have no team to send. I am reporting it for the record.`,
  },
  {
    title: "Sermons in Carcassonne",
    body:
      `A new preacher fills the cathedral in Carcassonne each evening. His themes are the Perfect, purity, and a Church that burns its saints. His audience is largely young. The bishop no longer attends his own cathedral.\n\n` +
      `It is the Cathar heresy, updated for television. Assessment: she is no longer concealing herself, and is recruiting openly.`,
  },
  {
    title: "A letter for the Holy Father",
    body:
      `A second letter has arrived, on medieval parchment, sealed with a serpent. The Holy Father read it in my presence and burned it. He declined to tell me its contents.\n\n` +
      `He then asked for a report on the war. I told him you are still operating. He said, "Good," and nothing further.`,
  },
  {
    title: "The Swiss Guard",
    body:
      `Two Swiss Guards were found at the foot of the Leonine Wall, exsanguinated. The Vatican has announced a training accident. The Guard does not accept that account.\n\n` +
      `Their commandant came to me privately last night and asked whether the Order is recruiting. I told him to wait. When we return to Europe, his men will be useful.`,
  },
  {
    title: "Beneath a castle",
    body:
      `A geologist has sent me unpublished survey data: rock-cut chambers beneath a castle in her homelands, older than the castle itself. The geologist has since relocated abruptly to Canada and declines to discuss it, and the survey does not name the castle.\n\n` +
      `Her line began at Montségur, but she has not slept there in centuries. I assess she sleeps beneath one of the old fortresses of Europe, under a family that has kept it for her. Continue against her allies; when they are broken, we will find which.`,
  },
  {
    title: "A warning",
    body:
      `Colleagues I trust have advised me to resign on grounds of health. I said my health is excellent. They suggested it might not remain so.\n\n` +
      `I am not resigning. Should anything happen to me, this channel remains open; others have been briefed on its use.`,
  },
];

function playDispatch(s: GameState) {
  const st = s.story;
  const d = DISPATCHES[st.dispatches];
  st.nextDispatchAt = s.time + rng(s).real(...DISPATCH_DAYS) * DAY;
  if (!d) return;
  st.dispatches++;
  post(s, { kind: "story", speaker: "cardinal", title: d.title, body: d.body });
}

/** Whether an aircraft is in Europe: on the ground there, or flying to somewhere there. */
export function inEurope(s: GameState, a: GameState["aircraft"][number]): boolean {
  const regionOf = (id: string) => installationById(s, id)?.regionId;
  if (a.flight) return isEurope(a.flight.regionId);
  const at = a.at;
  if (!at) return false;
  if (at.kind === "field") return isEurope(at.regionId);
  if (at.kind === "base" || at.kind === "fuel") return isEurope(regionOf(at.id) ?? "");
  const m = s.missions.find((x) => x.craftIds.includes(a.id));
  return !!m && isEurope(m.regionId);
}

/** The Perfecti strain researched, and with it the Montségur silencer: Act 3 (docs/design/story.md). Europe stays as hostile as it is:
 *  the way in is facilitators. */
function theReturn(s: GameState) {
  const st = s.story;
  st.act = 3;
  st.returnedAt = s.time;
  post(s, {
    kind: "story",
    speaker: "cardinal",
    title: "The return",
    body:
      `Valsecchi, on an open line. The laboratory's news has reached the Curia: we hold a weapon made against her alone. Cardinals who would not take my calls are requesting meetings, and the Holy See has restored most of the stipend.` +
      `\n\nEurope has not forgiven us, and she will expect us. Get our people back in through those who can open the doors, find her lair, and end it.`,
  });
  addLog(s, "Act III: the return to Europe.", "good");
}

function victory(s: GameState) {
  s.story.won = true;
  const at = networkOf(s, AGNES).sites.find((x) => x.kind === "lair")?.city ?? "her castle";
  const left = BLOODLINES.filter((b) => b.id !== AGNES && !isDestroyed(s, b.id)).length;
  s.gameOver =
    `Agnes of Toulouse is destroyed, reduced to ash beneath her castle at ${at}, eight hundred years after she walked out of the fire at Montségur. ` +
    (left
      ? `The ${left === 1 ? "last lesser bloodline is" : `${left} remaining lesser bloodlines are`} leaderless and dispersing; mopping up will take years. `
      : "Every bloodline is destroyed. ") +
    `The Holy See is no longer under duress, and the Order returns to covert status. Victory, ${formatDate(s.time)}.`;
  post(s, {
    kind: "game-over",
    speaker: "cardinal",
    title: `Victory at ${at}`,
    body: s.gameOver,
  });
}

/** Secrecy broke while the Vatican was hostage. Called by changeSecrecy. */
export function exposeOrder(s: GameState) {
  s.story.exposed = true;
  post(s, {
    kind: "open-war",
    speaker: AGNES,
    title: "Agnes exposes the Order",
    body:
      `Secrecy has failed, and Agnes acted immediately. Within the hour every major newsroom in Europe had the Order's files: the raids, the disappearances, the Vatican's funding. The Holy See disowned us before nightfall.` +
      `\n\nThe stipend and all protection are withdrawn. The bloodlines are no longer concealing themselves. This is open war, without state or Church support.`,
  });
}

// ---------------------------------------------------------------------------
// Act I: the prelude (docs/design/story.md). The briefing, a source of the
// cardinal's own who has seen one of her nests, the name Agnes, and the push to
// look beyond Europe before Padova falls. The advisors' coaching around it is
// the guidance (guidance.ts).
// ---------------------------------------------------------------------------

/** The cardinal's contact comes this many days after the guidance's word on intelligence, or on
 *  this day with the guidance off; and the case stays open this long. */
const CONTACT_AFTER_DAYS = 1;
const CONTACT_DAY = 5;
const CONTACT_DAYS = 14;

interface Beat {
  id: string;
  /** Not before this day (0: from the start, on its `when` alone). */
  day: number;
  /** Plays only if this holds (checked from `day` on, until the fall). */
  when?: (s: GameState) => boolean;
  play: (s: GameState) => void;
}

const placeIn = (regionId: string, prefer: string) => {
  const region = regionById(regionId)!;
  const city = region.cities.find((c) => c.name === prefer) ??
    region.cities[0] ?? { name: region.name, ...region.label };
  return { regionId, city: city.name, pos: { lat: city.lat, lon: city.lon } };
};

/** An operation of `bloodline` at a place, for a scripted lead or site to hang from. */
function scriptedOperation(
  s: GameState,
  bloodline: string,
  where: ReturnType<typeof placeIn>,
  days: number,
  kind: Operation["kind"] = "recruitment",
  siteId?: string,
) {
  const op: Operation = {
    id: `op-${s.nextId++}`,
    bloodline,
    kind,
    regionId: where.regionId,
    pos: { ...where.pos },
    city: where.city,
    startedAt: s.time,
    endsAt: s.time + days * DAY,
    leadId: null,
    ...(siteId ? { siteId } : {}),
  };
  s.operations.push(op);
  return op;
}

/** The cardinal's contact: someone placed near one of her nests (anywhere in Europe), who will
 *  meet one of ours and tell what they have seen. A low-tier source (sources.ts): the nest is
 *  told at the first meeting, and that is all they have. */
function cardinalsContact(s: GameState) {
  const r = rng(s);
  const nests = networkOf(s, AGNES).sites.filter((x) => x.kind === "nest" && !x.known && !x.raided);
  if (!nests.length) return;
  const nest = r.pick(nests);
  const where = { regionId: nest.regionId, city: nest.city, pos: { ...nest.pos } };
  const op = scriptedOperation(s, AGNES, where, CONTACT_DAYS, "recruitment", nest.id);
  const lead = composeLead(s, { op, ...where }, "volunteer", openCase(s, true, 0.95).id, "source");
  const role = r.pick(LOW_INFORMANTS);
  const female = r.chance(0.5);
  const they = female ? "She" : "He";
  Object.assign(lead, {
    kind: "source",
    who: role,
    asset: "informant",
    whoFemale: female,
    expiresAt: s.time + CONTACT_DAYS * DAY,
    title: `The cardinal's contact, ${where.city}`,
    text:
      `${cap(withArticle(role))} in ${where.city} has watched the same building for weeks: people taken in after dark, the same van at the same hours, a neighbour not seen since. ${they} went to a priest I have known for thirty years, and will speak to one of ours, once, in person.\n\n` +
      `The source is ${withArticle(role)}. Developed and recruited, they could work for us as a source agent (${ASSET_KINDS.informant.gives}).`,
  });
  announceLead(
    s,
    lead,
    `I still have friends in parishes all over the world. They may not fully know what it is we do, but they are friends of the Order, and from time to time they will forward us tips and leads. Some will be good, some bad: pay attention to the analysts' confidence.\n\nThe first has come in already. A parishioner here in Europe may have found a Perfecti nest.` +
      (s.story.guidance
        ? `\n\nOpen a file on them from the lead, then send one operative in civilian clothes to the first meeting. A first meeting is mostly listening: who they are, what they saw, whether they can be trusted.`
        : ""),
  );
}

const BEATS: Beat[] = [
  {
    id: "briefing",
    day: 0,
    play(s) {
      post(s, {
        kind: "story",
        speaker: "cardinal",
        title: "OPV's Standing Orders",
        body:
          `From Cardinal Ettore Valsecchi, OPV. The Order is the Vatican's clandestine service, and has been at war with the Serpenta Sigil for eight hundred years. The Sigil is a vampire bloodline, led by Agnes of Toulouse. We have never had the means to fight any house but hers: our resources are finite, and secrecy is the condition of our existence.\n\n` +
          `That has changed. The work of the last few years, in our laboratory and in our files, has given us a chance at her that the Order has not had in centuries. She is in Europe; where, we do not know. That is what we will find out.\n\n` +
          `You have command of Base Padova: its laboratory, its workshops, its SIGINT centre and a small team of operators. The Church has contacts worldwide who are willing to assist.\n\n` +
          (s.story.guidance
            ? `Begin with the laboratory. Speak to Dr. Lehmann, our head of research, and have her start on the Vatican Digital Archives.\n\n`
            : "") +
          `The objective is to end the war. God be with you.`,
      });
    },
  },
  {
    id: "contact",
    day: 0,
    when: (s) =>
      s.story.guidance
        ? s.story.guided.intel !== undefined &&
          s.time >= s.story.guided.intel + CONTACT_AFTER_DAYS * DAY
        : s.time - s.startTime >= CONTACT_DAY * DAY,
    play: cardinalsContact,
  },
  {
    id: "agnes",
    day: 10,
    play(s) {
      post(s, {
        kind: "story",
        speaker: "cardinal",
        title: "Out of reach",
        body:
          `Every line of inquiry in Europe converges on Agnes and the Serpenta Sigil: the money, the couriers, the cardinals who stopped returning our calls.\n\n` +
          `There the trail ends. Her location is unknown, as is the size of her following. She has operated for eight hundred years and is assumed to know our people by name. For now she is beyond our reach. We should not assume the reverse.`,
      });
    },
  },
];

/** The first beat, posted as the campaign opens (the clock starts paused). */
export function openingBriefing(s: GameState) {
  const b = BEATS[0]!;
  s.story.beats.push(b.id);
  b.play(s);
  startGuidance(s);
}

function playBeats(s: GameState) {
  const day = Math.floor((s.time - s.startTime) / DAY);
  for (const b of BEATS) {
    if (s.story.beats.includes(b.id) || day < b.day) continue;
    if (b.when && !b.when(s)) continue;
    s.story.beats.push(b.id);
    b.play(s);
    return; // one at a time
  }
}

/** Hourly: the story's clock. */
export function hourlyStory(s: GameState) {
  const st = s.story;
  if (st.act === 1) {
    if (s.time % DAY === 0 || !st.beats.length) playBeats(s);
    // Her house analysed, she comes at once. They wait for a jet and an operator at Padova, and
    // strike while they are there.
    if (s.research.done.includes(FALL_TOPIC)) st.fallAt = Math.min(st.fallAt, s.time);
    if (s.time >= st.fallAt && padovaReady(s)) theFall(s);
  } else if (st.act === 2 && s.research.done.includes("perfecti-strain")) theReturn(s);
  else if (st.act === 2 && !st.exposed && st.nextDispatchAt !== null && s.time >= st.nextDispatchAt)
    playDispatch(s);
  if (!st.beats.includes("other-elders") && s.research.done.includes(FALL_TOPIC) && st.act !== 1)
    otherElders(s);
  hourlyGuidance(s);
  if (!st.won && !s.gameOver && isDestroyed(s, AGNES)) victory(s);
}

/** Her house analysed, after the fall: what the Provirus needs sets the hunt for the other houses' elders. */
function otherElders(s: GameState) {
  s.story.beats.push("other-elders");
  post(s, {
    kind: "story",
    speaker: "cardinal",
    title: "The blood of other elders",
    body:
      `The laboratory has completed its work on her sample. We now understand the Perfecti in considerable detail, but her own strain cannot be read from her house's tissue alone: eight hundred years of self-repair have overwritten the sections we need.\n\n` +
      `To read the virus whole, the laboratory needs the blood of every other elder: ${listed(ELDER_HOUSES.map((id) => ELDERS[id]?.name ?? id))}. Each preserves a different part of what she has lost. Locate their lairs and recover their blood.`,
  });
}

// The night at Padova, held for the player, is settled here (sim/campaign/defence.ts).
settlers.fall = (s, _bloodline, _base, o) => theFall(s, o);
