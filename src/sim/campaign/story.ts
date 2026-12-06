// The campaign's three acts, from the book (docs/design/story.md).
//
//   Act 1  The Order at Padova hunts Agnes of Toulouse and learns she is far
//          beyond it. The Serpenta Sigil strikes back: Base Padova falls.
//   Act 2  The hostage years. The Vatican is held to ransom: a trickle of a
//          stipend, Europe closed, and if secrecy breaks Agnes exposes the
//          Order. A cell outside Europe fights the five lesser bloodlines.
//   Act 3  Two sigils broken: Europe reopens, and the road ends at Montségur.
import { foughtResult, holdDefence, settlers, type DefenceOutcome } from "./defence";
import { AGNES, BLOODLINES, bloodlineById } from "../../data/bloodlines";
import { REGIONS, regionById } from "../../data/regions";
import { isDestroyed } from "./bloodlines";
import { changeSupport } from "../economy/economy";
import { distanceNm } from "../core/geo";
import { reachOf } from "../../data/aircraft";
import { enlist, occupantsAt, quartersOf } from "../people/personnel";
import { furnish } from "../base/building";
import { FACILITATOR_FEE, facilitatorIn, RATLINE_SPEEDUP } from "../intel/humint";
import { isHired } from "../missions/dispatch";
import { startReturn } from "../missions/haul";
import { rng } from "../core/rng";
import { projectById } from "../../data/research";
import { sampleOf, type ItemId } from "../../data/equipment";
import { issueBest, addStock } from "../people/equipment";

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
import {
  addLog,
  post,
  type GameState,
  type Agent,
  type Installation,
  type Site,
  type Operation,
  isCraftDeployed,
  isDeployed,
  agentName,
  craftById,
} from "../core/state";
import { afterDefence, HOME_ADVANTAGE, networkOf, revealSite } from "../intel/networks";
import { fight, type FightResult, type Threat } from "../missions/combat";
import { scaled } from "../missions/common";
import { combatMods } from "../base/research";
import { surfaceLead } from "../intel/operations";
import { DAY, formatDate } from "../core/time";
import { FRANCE, hourlyGuidance, startGuidance } from "./guidance";
import { researched } from "../base/research";

export type Act = 1 | 2 | 3;

export interface StoryState {
  act: Act;
  /** Act 1: from when the Serpenta Sigil strikes Padova (it waits for the team to be home).
   *  A random day FALL_DAYS in, or at once when the Perfecti strain is STRAIN_FALL done. */
  fallAt: number;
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

/** The fall is set by the science (docs/design/story.md): once the work on the Perfecti
 *  strain is STRAIN_FALL done, she knows how close we are and brings the Serpenta Sigil
 *  down on Padova; if we never get that far, she comes on a random day in FALL_DAYS. Either
 *  way she strikes the first hour the team is home (FALL_TEAM operators at Padova, or all
 *  it has), and after FALL_DEADLINE_DAYS more whoever is there. */
export const FALL_DAYS: [number, number] = [60, 75];
/** The share of the Perfecti strain's work that brings her down on Padova. */
export const STRAIN_FALL = 0.7;
const FALL_TEAM = 3;
export const FALL_DEADLINE_DAYS = 21;
/** The fall day has a random stream of its own, so rolling it doesn't move the campaign's. */
const FALL_SALT = 0x6c8e9cf5;
/** Rookies a dormant church cell can muster, and nothing else. */
export const CELL_AGENTS = 4;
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

/** The work on the Perfecti strain, under way, as a share done (0 if none). */
function strainWork(s: GameState): number {
  const a = s.projects.find((x) => x.projectId === "perfecti-strain");
  const p = projectById("perfecti-strain");
  return a && p ? a.progress / p.points : 0;
}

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
  s.installations = s.installations.filter((i) => i !== inst);
  s.projects = s.projects.filter((p) => p.baseId !== inst.id);
}

/** Where the survivors go: the nearest base outside Europe, or a church cell raised for them. */
function haven(s: GameState, from: Installation | undefined): Installation {
  const abroad = s.installations
    .filter((i) => i.kind === "base" && !isEurope(i.regionId))
    .sort((a, b) => (from ? distanceNm(a.pos, from.pos) - distanceNm(b.pos, from.pos) : 0));
  return abroad.find((b) => b.readyAt <= s.time) ?? abroad[0] ?? churchCell(s);
}

/**
 * The safety net, and meant to hurt: a player with no base outside Europe gets
 * a dormant church cell where the Church is best liked outside Europe. Four
 * rookies, a few beds, room for one aircraft, and nothing else: no aircraft,
 * no SIGINT, no labs. (HUMINT assets abroad, when they exist, will carry over.)
 */
function churchCell(s: GameState): Installation {
  const r = rng(s);
  // A lifeline: where our assets are (most first), else anywhere friendly, never under the Serpenta Sigil
  // (Europe, and Agnes's homelands beyond it).
  const serpenta = new Set(bloodlineById(AGNES)!.homeRegions);
  const held = (id: string) => s.assets.filter((a) => a.regionId === id).length;
  const region = REGIONS.filter(
    (x) => !isEurope(x.id) && !serpenta.has(x.id) && x.cities.length,
  ).sort(
    (a, b) =>
      held(b.id) - held(a.id) ||
      (s.regions[b.id]?.support ?? 0) - (s.regions[a.id]?.support ?? 0) ||
      b.funding - a.funding,
  )[0]!;
  const city = r.pick(region.cities.slice(0, 2));
  const cell: Installation = {
    id: `ob-cell-${s.nextId++}`,
    kind: "base",
    name: `Cell ${city.name}`,
    regionId: region.id,
    pos: { lat: city.lat, lon: city.lon },
    readyAt: s.startTime,
    evictionWarned: false,
    cell: true, // dormant, but always there
    hangars: 1,
    remains: 0,
    captives: [],
    upgrades: [],
  };
  furnish(cell, { quarters: 8 });
  s.installations.push(cell);
  for (let i = 0; i < CELL_AGENTS; i++) enlist(s, cell.id, "operator");
  return cell;
}

/** Operators at Padova (not in the field). */
const home = (s: GameState, baseIds: Set<string>) =>
  s.agents.filter((a) => baseIds.has(a.baseId) && !isDeployed(s, a)).length;

/** Act 1 ends: the Serpenta Sigil destroys Base Padova and everything the Order has in Europe.
 *  Only those in the field live, and those in Europe must get out. */
export function theFall(
  s: GameState,
  /** The battle the player fought at Padova (null: left to the defenders; left out: not yet asked). */
  fought?: DefenceOutcome | null,
) {
  const st = s.story;
  if (st.act !== 1) return;
  const padova =
    s.installations.find((i) => i.id === "ob-padova") ??
    s.installations.find((i) => i.kind === "base" && isEurope(i.regionId));
  // With the battlescape on, the night at Padova waits for the player (sim/campaign/defence.ts).
  if (fought === undefined && s.defence) return;
  if (
    fought === undefined &&
    padova &&
    holdDefence(s, "fall", AGNES, padova, {
      title: `${padova.name}: the Serpenta Sigil`,
      body: `${padova.name} is under assault at dusk by a force larger than our estimates of the Sigil's strength. The base cannot be held. Hold the stairs as long as possible while staff evacuate by the roof, then withdraw. The fusion centre and the SIGINT room are being destroyed per the drill.`,
    })
  )
    return;
  const fallenBases = s.installations.filter((i) => i.kind === "base" && isEurope(i.regionId));
  const fallenIds = new Set(fallenBases.map((b) => b.id));
  const lost = s.installations.filter((i) => isEurope(i.regionId));
  const refuge = haven(s, padova);

  // Those in the field live, and find their way to the refuge. The operators at the
  // base hold the stairs (the horde, auto-resolved: holdPadova); each wave held gets a
  // share of the staff out, and the living go by the roof. Research is the Order's and is kept.
  const defenders = s.agents.filter(
    (a) => fallenIds.has(a.baseId) && !isDeployed(s, a) && a.hp > 0,
  );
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
  const roof = defenders.filter((a) => !res.dead.includes(a.id)).map((a) => agentName(a));
  for (const a of s.agents) if (fallenIds.has(a.baseId)) a.baseId = refuge.id;
  // The staff got out ahead of the fighting, a share for every wave held, as the refuge has beds.
  const staff = s.staff.filter((p) => fallenIds.has(p.baseId));
  const beds = Math.max(0, quartersOf(refuge) - occupantsAt(s, refuge.id));
  // Fought: those who made it to the roof (as the refuge has beds).
  const saved = fought
    ? staff.filter((p) => fought.staffOut.includes(p.id)).slice(0, beds)
    : rng(s)
        .shuffle(staff)
        .slice(0, Math.min(beds, Math.round((staff.length * held) / FALL_WAVES.length)));
  for (const p of saved) {
    p.baseId = refuge.id;
    delete p.arriveAt;
  }
  const burned: string[] = [];
  for (const a of [...s.aircraft]) {
    if (!fallenIds.has(a.baseId)) continue;
    if (isCraftDeployed(s, a)) a.baseId = refuge.id;
    else {
      s.aircraft = s.aircraft.filter((x) => x !== a);
      burned.push(a.name);
    }
  }
  // What we know is the Order's, not Padova's: the work in its laboratories, and its tissue samples,
  // go out with the staff.
  let carried = false;
  for (const p of s.projects)
    if (fallenIds.has(p.baseId) && projectById(p.projectId)?.kind === "research") {
      p.baseId = refuge.id;
      delete p.captiveId;
    }
  for (const b of fallenBases)
    for (const [id, n] of Object.entries(b.armoury ?? {}))
      if (n && sampleOf(id)) {
        addStock(refuge, id as ItemId, n);
        if (sampleOf(id)!.house === AGNES) carried = true;
      }
  for (const i of lost) razeInstallation(s, i);
  // Teams out of Padova: those in Europe, or flying back into it, are stranded and must get out.
  const stranded: string[] = [];
  for (const m of s.missions) {
    if (!fallenIds.has(m.baseId)) continue;
    m.baseId = refuge.id;
    if (!isEurope(m.regionId) && m.phase !== "returning") continue;
    m.stranded = true;
    stranded.push(m.city);
  }
  for (const reg of REGIONS) if (isEurope(reg.id)) changeSupport(s, reg.id, -FALL_SUPPORT_HIT);

  st.act = 2;
  st.fellAt = s.time;
  // Teams already flying home re-route now; the rest when their work is done.
  for (const m of s.missions) if (m.stranded && m.phase === "returning") startReturn(s, m);
  const stations = lost.filter((i) => i.kind === "sigint").length;
  post(s, {
    kind: "story",
    speaker: AGNES,
    title: `${padova?.name ?? "Base Padova"} has fallen`,
    body:
      `The Serpenta Sigil attacked ${padova?.name ?? "the base"} at dusk, in greater strength than any of our estimates. The base burned until morning.` +
      ` ${fallStand(defenders.length, held, saved.length, staff.length)}` +
      (roof.length ? ` ${roof.join(", ")} evacuated by the roof.` : "") +
      (dead.length ? ` ${dead.join(", ")} killed on the stairs.` : "") +
      (stations
        ? ` Our ${stations === 1 ? "station" : `${stations} stations`} in Europe went off the air the same night.`
        : "") +
      `\n\nAgnes has since written to the Holy Father. She holds documentation of the Order's operations and will publish it if the Vatican moves against her. The Holy See has complied: the stipend is cut to a fraction and Europe is closed to us.` +
      (stranded.length
        ? `\n\nOur team in ${stranded.join(" and ")} was in the field and is unharmed. With Europe closed, they must make their own way to ${refuge.name}.`
        : "") +
      (carried
        ? `\n\nThe Perfecti tissue sample and all of our laboratory's work on it were evacuated. We assess the sample was the objective of the attack.`
        : "") +
      `\n\nThe Order regroups at ${refuge.name}. Destroying ${NUMBER_WORDS[sigilsToReturn(s)]} of the lesser bloodlines will weaken her hold on the Holy See. Until then, secrecy is critical: if the Order is exposed, Agnes will ensure the exposure falls on the Church.`,
    regionId: refuge.regionId,
    pos: refuge.pos,
    refId: refuge.id,
    casualties: { dead, wounded },
    improved,
    effects: [
      burned.length ? `Lost: ${burned.join(", ")}` : null,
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
    title: "Montségur",
    body:
      `A Toulouse geologist has sent me unpublished survey data from Montségur: rock-cut chambers beneath the castle, older than the castle itself. The author has since relocated abruptly to Canada and declines to discuss it.\n\n` +
      `Montségur is where her line began. I assess it is also where she sleeps. Continue against her allies; when they are broken, we will confirm it.`,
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

/** Overland, a stranded team covers this much a day on the Church's old escape routes. */
const OVERLAND_NM_PER_DAY = 600;
const OVERLAND_EXTRA_DAYS = 4;

/**
 * A team stranded in Europe by the fall starts for the refuge. An aircraft
 * that can reach it flies them out; otherwise they leave it behind and go
 * overland, which takes days. Returns the hours it takes, or null for an
 * ordinary flight.
 */
export function exfiltrate(
  s: GameState,
  m: GameState["missions"][number],
  base: Installation | undefined,
): number | null {
  m.stranded = false;
  if (!base || isHired(m.aircraftId)) return null;
  const air = craftById(s, m.aircraftId);
  const distance = distanceNm(m.pos, base.pos);
  if (air && reachOf(air) >= distance) {
    addLog(
      s,
      `${air.name} has left European airspace with the team from ${m.city}, bound for ${base.name}.`,
    );
    return null;
  }
  m.overland = true;
  // Our facilitator in the region takes them out along the ratline, by their own roads, much faster.
  const ratline = facilitatorIn(s, m.regionId);
  const plain = OVERLAND_EXTRA_DAYS + Math.round(distance / OVERLAND_NM_PER_DAY);
  const days = ratline ? Math.max(2, Math.round(plain * RATLINE_SPEEDUP)) : plain;
  if (ratline) s.funds -= FACILITATOR_FEE;
  post(s, {
    kind: "story",
    title: `Out of Europe: the team from ${m.city}`,
    body:
      `${air ? `${air.name} lacks the range for ${base.name}, and airfields are under observation; the team abandons the aircraft. ` : ""}` +
      (ratline
        ? `${ratline.name}, our ${ratline.role} in ${ratline.city}, is moving them out on the ratline. Estimated ${days} days to ${base.name}.`
        : `They are moving overland on the Church's old escape routes: presbyteries, convents, fishing boats at night. Estimated ${days} days to ${base.name}, barring compromise.`),
    regionId: m.regionId,
    pos: m.pos,
  });
  return days * 24;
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
      `\n\nShe will expect us. Re-establish in Europe, locate her lair, and end it at Montségur, where her line began.`,
  });
  addLog(s, "Europe reopens to the Order.", "good");
}

function victory(s: GameState) {
  s.story.won = true;
  const left = BLOODLINES.filter((b) => b.id !== AGNES && !isDestroyed(s, b.id)).length;
  s.gameOver =
    `Agnes of Toulouse is destroyed, reduced to ash at Montségur, where the Serpenta Sigil was founded eight hundred years ago. ` +
    (left
      ? `The ${left === 1 ? "last lesser bloodline is" : `${left} remaining lesser bloodlines are`} leaderless and dispersing; mopping up will take years. `
      : "Every bloodline is destroyed. ") +
    `The Holy See is no longer under duress, and the Order returns to covert status. Victory, ${formatDate(s.time)}.`;
  post(s, {
    kind: "game-over",
    speaker: "cardinal",
    title: "Victory at Montségur",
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
// Act I: the nudges outward (docs/design/story.md, step 3). A few scripted
// beats teach the shape of the war and push the player to look beyond Europe
// before Padova falls: the Church's people abroad come forward, a problem in
// North America can't be answered from Padova, and Agnes is out of reach.
// ---------------------------------------------------------------------------

/** The day "Where would we go?" is asked, if the strain's work hasn't asked it first. */
const WHERE_WOULD_WE_GO_DAY = 34;
/** Support the region loses if the Boston nest is left alone. */
const BOSTON_SUPPORT_HIT = 0.8;
/** How long the Boston nest waits. */
const BOSTON_DAYS = 6;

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

/** The cardinal sends us to France (the briefing): one of her dens is there from the start, at
 *  Toulouse unless the seed already put one in France, so the informants he asks for have
 *  something to see. Called by newCampaign. */
export function seatInFrance(s: GameState) {
  const dens = networkOf(s, AGNES).sites.filter((x) => x.kind === "den");
  if (dens.some((d) => d.regionId === FRANCE) || !dens.length) return;
  const at = placeIn(FRANCE, "Toulouse");
  Object.assign(dens[0]!, { regionId: at.regionId, city: at.city, pos: at.pos });
}

/** Days the scripted nest in France goes on feeding: long enough for the section to find it. */
const FRANCE_NEST_DAYS = 12;

/** The station in France pays off: one of her nests is at work in Lyon, under the French den,
 *  for the section to find like any other operation (no lead is handed over). */
function franceNest(s: GameState) {
  const net = networkOf(s, AGNES);
  const den = net.sites.find((x) => x.kind === "den" && x.regionId === FRANCE);
  const free = net.sites.filter((x) => x.kind === "nest" && !x.known && !x.raided);
  const nest = free.find((x) => x.parentId === den?.id) ?? free[0];
  if (!nest) return;
  const where = placeIn(FRANCE, "Lyon");
  Object.assign(nest, { regionId: where.regionId, city: where.city, pos: { ...where.pos } });
  scriptedOperation(s, AGNES, where, FRANCE_NEST_DAYS, "feeding", nest.id);
}

/** The Perfecti strain under way at the laboratory. */
const strainBegun = (s: GameState) =>
  s.projects.some((p) => p.projectId === "perfecti-strain") || researched(s, "perfecti-strain");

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
          `From Cardinal Ettore Valsecchi, OPV. The Order is the Vatican's clandestine service, and has been at war with the Serpenta Sigil for eight hundred years. The Sigil is a vampire bloodline, led by Agnes of Toulouse.\n\n` +
          `We are closer to locating her than at any point in that history. Her trail goes cold in France, and that is where we begin. Build a SIGINT station in France, and have the intelligence section find us informants there: police, hospital staff, anyone placed near her people.\n\n` +
          `You have command of Base Padova. Its SIGINT centre covers Italy; the rest of Europe has no coverage until you build it. The Church has contacts worldwide who are willing to assist.\n\n` +
          (s.story.guidance
            ? `The section works one task at a time, the top of its list first, and its lead analyst sets the pace for the rest. Put the right analyst at its head for the work in hand.\n\n`
            : "") +
          `The objective is to end the war. God be with you.`,
      });
    },
  },
  {
    id: "sao-paulo",
    day: 6,
    play(s) {
      const where = placeIn("brazil", "Sao Paulo");
      const op = scriptedOperation(s, "huaca", where, 8);
      surfaceLead(s, op, "volunteer");
    },
  },
  {
    id: "boston-volunteer",
    day: 11,
    play(s) {
      const where = placeIn("us_northeast", "Boston");
      const op = scriptedOperation(s, "ashgrove", where, 8);
      surfaceLead(s, op, "volunteer");
    },
  },
  {
    // A nest only an armed team can burn, an ocean away from Padova.
    id: "boston-nest",
    day: 17,
    play(s) {
      const where = placeIn("us_northeast", "Boston");
      scriptedOperation(s, "ashgrove", where, BOSTON_DAYS + 1);
      // One of Ashgrove's own dens, in Boston for now.
      const den = networkOf(s, "ashgrove").sites.find(
        (x) => x.kind === "den" && !x.known && !x.raided,
      );
      if (!den) return;
      Object.assign(den, {
        regionId: where.regionId,
        city: where.city,
        pos: { lat: where.pos.lat + 0.05, lon: where.pos.lon - 0.05 },
      });
      const site = revealSite(s, den, "ashgrove", {
        expiresAt: s.time + BOSTON_DAYS * DAY,
        story: "boston",
      });
      const reach = s.installations.some(
        (b) => b.kind === "base" && !isEurope(b.regionId) && distanceNm(b.pos, site.pos) < 2600,
      );
      post(s, {
        kind: "site",
        speaker: "cardinal",
        title: `A den of House Ashgrove, ${where.city}`,
        body:
          `Reported by the archdiocese of Boston: a house in Dorchester where three parishioners entered and came out changed. Estimated strength at least four thralls and two of Ashgrove's vampires. Expect them to relocate within the week.\n\n` +
          (reach
            ? "One of our bases is close enough to send an armed team."
            : "This requires an armed team, and we have none on that side of the ocean. Two operatives could travel by airline, unarmed. If no one goes, support in the region will suffer."),
        regionId: where.regionId,
        pos: site.pos,
        refId: site.id,
      });
    },
  },
  {
    id: "agnes",
    day: 24,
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
    // The station in France finds what the cardinal sent us for.
    id: "france-nest",
    day: 0,
    when: (s) =>
      s.installations.some(
        (i) =>
          (i.kind === "sigint" || i.kind === "base") &&
          i.regionId === FRANCE &&
          i.readyAt <= s.time,
      ),
    play: franceNest,
  },
  {
    // The fall is set by the science; the player is told so before it lands, not after.
    id: "strain-warning",
    day: 0,
    when: strainBegun,
    play(s) {
      post(s, {
        kind: "story",
        speaker: "cardinal",
        title: "If she learns of it",
        body:
          `The laboratory has begun work on her blood. Understand what that means. The further the work goes, the more people handle it, and she has had eight hundred years to place people wherever ours talk. When she learns how close we are, she will come for Padova.\n\n` +
          `I will not tell you to slow the work. I will tell you to be ready for what follows from it.`,
      });
    },
  },
  {
    // Asked at day 34, or as soon as the strain's work begins (it brings her).
    id: "where-would-we-go",
    day: 0,
    when: (s) =>
      !hasBaseAbroad(s) && (strainBegun(s) || s.time - s.startTime >= WHERE_WOULD_WE_GO_DAY * DAY),
    play(s) {
      post(s, {
        kind: "story",
        speaker: "cardinal",
        title: "Where would we go?",
        body:
          `A contingency question: if Padova were lost, where would the Order go? All our assets are in Europe, and Europe is her ground.\n\n` +
          `A base outside Europe would preserve the Order in that event. So would agents abroad, or at minimum a listening station.`,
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

/** A scripted site lapsed with nobody sent: the lesson lands. Called when a site is abandoned. */
export function storySiteLapsed(s: GameState, site: Site) {
  if (site.story !== "boston") return;
  changeSupport(s, site.regionId, -BOSTON_SUPPORT_HIT);
  post(s, {
    kind: "story",
    speaker: "cardinal",
    title: `Nobody came to ${site.city}`,
    body:
      `The house in ${site.city} has been vacated. Two more parishioners are missing, and the archdiocese has stopped contacting us. They asked for help and we had nothing to send.\n\n` +
      `Our reach is limited to our aircraft's range. A base in North America, or anywhere outside Europe, would have covered it.`,
    regionId: site.regionId,
    pos: site.pos,
    effects: `Support in ${regionById(site.regionId)?.name} −${BOSTON_SUPPORT_HIT}`,
  });
}

/** Hourly: the story's clock. */
export function hourlyStory(s: GameState) {
  const st = s.story;
  if (st.act === 1) {
    if (s.time % DAY === 0 || !st.beats.length) playBeats(s);
    // The work on her strain nearly done: she knows, and comes.
    if (strainWork(s) >= STRAIN_FALL || s.research.done.includes("perfecti-strain"))
      st.fallAt = Math.min(st.fallAt, s.time);
    if (s.time >= st.fallAt) {
      // They wait for the team to be home, and strike while it is.
      const bases = new Set(
        s.installations.filter((i) => i.kind === "base" && isEurope(i.regionId)).map((i) => i.id),
      );
      const all = s.agents.filter((a) => bases.has(a.baseId)).length;
      if (
        home(s, bases) >= Math.min(FALL_TEAM, all) ||
        s.time >= st.fallAt + FALL_DEADLINE_DAYS * DAY
      )
        theFall(s);
    }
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
