// The campaign's three acts, from the book (docs/design/story.md).
//
//   Act 1  The Order at Padova hunts Agnes of Toulouse and learns she is far
//          beyond it. The Serpenta Sigil strikes back: Base Padova falls.
//   Act 2  The hostage years. The Vatican is held to ransom: a trickle of a
//          stipend, Europe closed, and if secrecy breaks Agnes exposes the
//          Order. A cell outside Europe fights the five lesser bloodlines.
//   Act 3  Two sigils broken: Europe reopens, and the road ends at her castle.
import { defendersOf, foughtResult, holdDefence, settlers, type DefenceOutcome } from "./defence";
import { evacuationBase, flyOut, jetsHome, loadOut, parkNear, seatsHome } from "./evacuation";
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
  type Aircraft,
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

export type Act = 1 | 2 | 3;

export interface StoryState {
  act: Act;
  /** Act 1: from when the Serpenta Sigil strikes Padova (it waits for the team to be home).
   *  A random day FALL_DAYS in, or TISSUE_FALL_DAYS after the Perfecti's tissue first comes home. */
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

/** The fall is set by her tissue (docs/design/story.md): TISSUE_FALL_DAYS after the first of
 *  the Perfecti's tissue comes home (a biopsy sample, or a vampire of hers taken alive), she
 *  brings the Serpenta Sigil down on Padova to take it back; if it never comes, she comes on a
 *  random day in FALL_DAYS. Either way she strikes only while Padova has a jet on the roof and
 *  an operator at home. */
export const FALL_DAYS: [number, number] = [20, 30];
export const TISSUE_FALL_DAYS: [number, number] = [3, 7];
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
/** Lesser sigils to break before Europe reopens: the elders the Root Strain needs (two; three on Grand). */
export const sigilsToReturn = (s: GameState) => (s.difficulty === "grand" ? 3 : 2);
const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five"];
/** Support every European region regains when it reopens. */
export const RETURN_SUPPORT = 1;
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
 * A team is home with tissue. The Perfecti's, the first time: her clock starts, and she comes for
 * Padova within days to take it back, whatever the laboratory does with it.
 */
export function tissueHome(s: GameState, bloodline: string) {
  const st = s.story;
  if (st.act !== 1 || bloodline !== AGNES || st.tissueAt !== null) return;
  st.tissueAt = s.time;
  st.fallAt = Math.min(st.fallAt, s.time + rng(s).real(...TISSUE_FALL_DAYS) * DAY);
  post(s, {
    kind: "story",
    speaker: "cardinal",
    title: "She will not let this go",
    body:
      `The team is home with her blood. For eight hundred years nobody has taken anything from the Perfecti and kept it. She will know by now, and she will come for it: not in weeks, in days.\n\n` +
      `Padova cannot be held against the Sigil at full strength. Keep the team at home and the jet ready on the roof. It takes ${fallSeats(s)}: the operators first, then as many of the staff as there are seats. Whatever else is lost, the sample must leave with us.`,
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
  "Europe is closed to us while the Vatican is held hostage. Break the lesser sigils first.";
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
/** She strikes only while Padova has a jet on the roof and an operator at home. */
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
        `${padova.name} is under assault at dusk by a force larger than our estimates of the Sigil's strength. The base cannot be held. Hold the stairs as long as possible while staff evacuate by the roof, then withdraw. The jet on the roof takes ${fallSeats(s)}, operators first. The fusion centre and the SIGINT centre are being destroyed per the drill.` +
        (sampleAtStake(s, padova)
          ? `\n\nThe Perfecti Sample is in the laboratory. An operator must carry it onto the helipad: it is what she has come for.`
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
  // Her tissue is what she came for: it becomes the Perfecti Sample, and gets out only in an
  // operator's hands (fought: carried onto the helipad; left to the defenders: anyone reached the roof).
  const carried = atStake && (fought ? !!fought.sampleOut : living.length > 0);
  if (carried && padovaJets[0]) {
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

  // The refuge: the Church's mission house in Douala if we have no base outside Europe; else
  // the nearest of those Padova's jet can reach (or the nearest, if it reaches none).
  const abroad = s.installations
    .filter((i) => i.kind === "base" && isReady(s, i) && !isEurope(i.regionId))
    .sort((x, y) => (padova ? distanceNm(padova.pos, x.pos) - distanceNm(padova.pos, y.pos) : 0));
  const cell = abroad.length ? null : doualaCell(s);
  // Where each of Padova's jets goes: the nearest base it can reach with a hangar free for it.
  const bound = new Map<Aircraft, Installation | null>();
  for (const a of padovaJets) {
    const taken = (b: Installation) => [...bound.values()].filter((x) => x === b).length;
    bound.set(a, evacuationBase(s, a, cell ? [cell] : abroad, cell, taken));
  }
  const refuge = cell ?? bound.get(padovaJets[0]!) ?? abroad[0]!;

  for (const a of s.agents) if (fallenIds.has(a.baseId)) a.baseId = refuge.id;
  for (const p of s.staff)
    if (boarded.has(p.id)) {
      p.baseId = refuge.id;
      delete p.lostWith;
      delete p.arriveAt;
    }
  for (const a of s.aircraft) if (fallenIds.has(a.baseId)) a.baseId = refuge.id;
  for (const p of work) {
    p.baseId = refuge.id;
    delete p.captiveId;
  }
  for (const [id, n] of samples) addStock(refuge, id, n);
  // Rookies make up what the Order has left, to a cell's worth.
  for (let i = s.agents.length; i < CELL_AGENTS; i++) enlist(s, refuge.id, "operator");

  // Padova's jets fly on; out of reach of every base, they wait by Padova.
  const flights = new Map<string, string[]>();
  for (const a of padovaJets) {
    const to = bound.get(a);
    const where = to && flyOut(s, a, to) ? to.name : "";
    flights.set(where, [...(flights.get(where) ?? []), a.name]);
  }
  // All bound for one base, with people aboard: said with the roof.
  const oneDest = flights.size === 1 && roof.length ? [...flights.keys()][0]! : "";
  const flightWords = [...flights].map(([to, names]) =>
    oneDest
      ? ""
      : to
        ? ` ${listed(names)} ${names.length === 1 ? "is" : "are"} bound for ${to}.`
        : ` No base is within reach of ${listed(names)}: ${names.length === 1 ? "it waits" : "they wait"} at an airfield near ${padova!.name.replace(/^Base /, "")} for orders.`,
  );
  const flown = padovaJets.length ? listed(padovaJets.map((a) => a.name)) : null;
  for (const reg of REGIONS) if (isEurope(reg.id)) changeSupport(s, reg.id, -FALL_SUPPORT_HIT);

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
        ? ` ${listed(roof)} evacuated by the roof${flown ? ` aboard ${flown}` : ""}${oneDest ? `, bound for ${oneDest}` : ""}.`
        : "") +
      flightWords.join("") +
      (leftOnRoof > 0
        ? ` There were not enough seats for everyone: ${leftOnRoof === 1 ? "one of the staff was" : `${leftOnRoof} of the staff were`} left on the helipad.`
        : "") +
      (dead.length
        ? ` ${listed(dead)} ${dead.length === 1 ? "was" : "were"} killed on the stairs.`
        : "") +
      (stations
        ? ` Our ${stations === 1 ? "station" : `${stations} stations`} in Europe went off the air the same night.`
        : "") +
      (elsewhere.length ? `\n\n${elsewhere.join(" ")}` : "") +
      `\n\nAgnes has since written to the Holy Father. She holds documentation of the Order's operations and will publish it if the Vatican moves against her. The Holy See has complied: the stipend is cut to a fraction and Europe is closed to us.` +
      (stranded.length
        ? `\n\n${stranded.join(" and ")} ${stranded.length === 1 ? "was" : "were"} in the field and unharmed. With Europe closed, ${stranded.length === 1 ? "it" : "they"} must make ${stranded.length === 1 ? "its" : "their"} own way to ${refuge.name}.`
        : "") +
      (atStake
        ? carried
          ? `\n\nThe Perfecti Sample got out with them, and our laboratory's work goes on with it. We assess the sample was the objective of the attack.`
          : `\n\nThe Perfecti Sample did not get out. We assess it was the objective of the attack, and that she has it back. Our laboratory's work survives on paper; it will need her blood again.`
        : "") +
      `\n\nThe Order regroups at ${refuge.name}. Destroying ${NUMBER_WORDS[sigilsToReturn(s)]} of the lesser bloodlines will weaken her hold on the Holy See. Until then, secrecy is critical: if the Order is exposed, Agnes will ensure the exposure falls on the Church.`,
    regionId: refuge.regionId,
    pos: refuge.pos,
    refId: refuge.id,
    casualties: { dead, wounded },
    improved,
    effects: [
      `Support in Europe −${FALL_SUPPORT_HIT}`,
      `Stipend ${Math.round(stipendShare(s) * 100)}%`,
    ]
      .filter(Boolean)
      .join(" · "),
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
      `Priority is the lesser bloodlines. Each one destroyed weakens her, and strengthens our position in the Curia. This channel stays open.`,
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
      `The carabinieri have attributed Padova to a gas explosion at a former seminary: eleven bodies, unidentified. My request for the names was declined, and I was advised not to repeat it.\n\n` +
      `I said a requiem Mass for them this morning. The names are on file with me.`,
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

/** Two sigils broken: Act 3. */
function theReturn(s: GameState) {
  const st = s.story;
  st.act = 3;
  st.returnedAt = s.time;
  for (const reg of REGIONS) if (isEurope(reg.id)) changeSupport(s, reg.id, RETURN_SUPPORT);
  post(s, {
    kind: "story",
    speaker: "cardinal",
    title: "Europe reopens",
    body:
      `Valsecchi, on an open line. ${cap(NUMBER_WORDS[lesserBroken(s)]!)} sigils are broken, and her remaining allies are reconsidering. Cardinals who would not take my calls are requesting meetings. The Holy See has restored most of the stipend, and Europe is open to us again.` +
      `\n\nShe will expect us. Re-establish in Europe, locate her lair, and end it.`,
  });
  addLog(s, "Europe reopens to the Order.", "good");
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

/** The day "Where would we go?" is asked, if the strain's work hasn't asked it first. */
const WHERE_WOULD_WE_GO_DAY = 14;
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
      `The source is ${withArticle(role)}. Developed and recruited, they could work for us as an informant agent (${ASSET_KINDS.informant.gives}).`,
  });
  announceLead(
    s,
    lead,
    `When I was a young operative, I ran a small but productive network of sources. Some of them still reach out occasionally. One of them has told us they may have found a Perfecti nest here in Europe.` +
      (s.story.guidance
        ? `\n\nOpen a file on them from the lead, then send one operative in civilian clothes to the first meeting. A first meeting is mostly listening: who they are, what they saw, whether they can be trusted.`
        : ""),
  );
}

/** The Perfecti strain under way at the laboratory. */
const hasBaseAbroad = (s: GameState) =>
  s.installations.some((i) => i.kind === "base" && !isEurope(i.regionId));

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
        title: "The name Agnes",
        body:
          `Every line of inquiry in Europe converges: the money, the couriers, the cardinals who stopped returning our calls. All of it leads to Agnes of Toulouse and the Serpenta Sigil.\n\n` +
          `There the trail ends. Her location is unknown, as is the size of her following. She has operated for eight hundred years and is assumed to know our people by name. For now she is beyond our reach. We should not assume the reverse.`,
      });
    },
  },
  {
    // Asked at day 14, or as soon as her tissue is home (it brings her).
    id: "where-would-we-go",
    day: 0,
    when: (s) =>
      !hasBaseAbroad(s) &&
      (s.story.tissueAt !== null || s.time - s.startTime >= WHERE_WOULD_WE_GO_DAY * DAY),
    play(s) {
      post(s, {
        kind: "story",
        speaker: "cardinal",
        title: "Where would we go?",
        body:
          `A contingency question: if Padova were lost, where would the Order go? All our assets are in Europe, and Europe is her ground. The Church keeps a mission house in ${REFUGE_CITY.name} for the purpose: a few rooms, beds, a hangar. Nothing to fight a war from.\n\n` +
          `A base outside Europe would preserve far more of the Order in that event. So would agents abroad, or at minimum a listening station.`,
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
    // They wait for a jet and an operator at Padova, and strike while they are there.
    if (s.time >= st.fallAt && padovaReady(s)) theFall(s);
  } else if (st.act === 2 && lesserBroken(s) >= sigilsToReturn(s)) theReturn(s);
  else if (st.act === 2 && !st.exposed && st.nextDispatchAt !== null && s.time >= st.nextDispatchAt)
    playDispatch(s);
  if (
    !st.beats.includes("other-elders") &&
    s.research.done.includes("perfecti-strain") &&
    st.act !== 1
  )
    otherElders(s);
  hourlyGuidance(s);
  if (!st.won && !s.gameOver && isDestroyed(s, AGNES)) victory(s);
}

/** The Perfecti strain done: what it lacks sets the hunt for the other houses' elders. */
function otherElders(s: GameState) {
  s.story.beats.push("other-elders");
  const n = NUMBER_WORDS[sigilsToReturn(s)];
  post(s, {
    kind: "story",
    speaker: "cardinal",
    title: "The blood of other elders",
    body:
      `The laboratory has completed its work on her sample. We now understand the Perfecti, the original strain, in considerable detail, but the genetic record is incomplete: eight hundred years of self-repair have overwritten the sections we need.\n\n` +
      `To defeat the Perfecti elder, we need genetic material from at least ${n} other elders. Each house preserves a different part of what she has lost. Locate their lairs and recover their elders' blood. Each house destroyed also weakens her hold on the Holy See.`,
  });
}

// The night at Padova, held for the player, is settled here (sim/campaign/defence.ts).
settlers.fall = (s, _bloodline, _base, o) => theFall(s, o);
