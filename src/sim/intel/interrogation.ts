// Detainees (docs/design/covert.md, "Detainees"): a thrall or vampire taken alive is a source of its
// own, with its own life: held, broken, and (a thrall, under an exceptional interrogator) flipped and
// sent back to its house as ours. Operators at the base where it's held sit with it, a session of
// about twelve hours; what it takes is Tradecraft and Insight.
import { gainOf } from "../people/aptitudes";
import { bloodlineById } from "../../data/bloodlines";
import { REGIONS, regionById } from "../../data/regions";
import { skillChance } from "../people/skill";
import { findCaptive } from "../base/research";
import { rng } from "../core/rng";
import { HOUR } from "../core/time";
import {
  addLog,
  agentById,
  agentName,
  improvementLine,
  isDeployed,
  isWounded,
  post,
  train,
  type Agent,
  type Captive,
  type GameState,
  type Installation,
} from "../core/state";
import {
  addClues,
  CLUES_PER_DEN,
  findNetSite,
  headHiddenLine,
  learnOfLair,
  networkOf,
  revealSite,
} from "./networks";
import { standingLieutenant } from "../campaign/fronts";
import { recruitAsset, TURNED_FEE_SHARE } from "./humint";

/** A session for an interrogator of 100 (Tradecraft and Insight together); 6 to 24 hours. */
export const SESSION_HOURS = 12;
const HOURS_RANGE = [6, 24] as const;
/** A second operator in the room: the session is shorter, and they help a little. */
export const MAX_INTERROGATORS = 2;
const SECOND_SPEED = 0.75;
const SECOND_HELP = 0.25;
/** What it takes to break one, against the team's average aptitude. */
const BREAK_DIFFICULTY = { thrall: 45, vampire: 65 } as const;
/** Flipping a thrall takes one interrogator above this (Tradecraft and Insight together, user); a
 *  vampire is never flipped. Thrall dependence studied lowers it. */
export const FLIP_THRESHOLD = 150;
export const FLIP_THRESHOLD_STUDIED = 130;
const FLIP_DIFFICULTY = 70;

export type DetaineeStage = "held" | "broken" | "flipped";
export const stageOf = (c: Captive): DetaineeStage => c.stage ?? "held";

/** Tradecraft and Insight together: what an interrogator brings. */
export const interrogatorScore = (a: Agent) => a.aptitudes.tradecraft + a.aptitudes.insight;

export const flipThreshold = (s: GameState) =>
  s.research.done.includes("thrall-dependence") ? FLIP_THRESHOLD_STUDIED : FLIP_THRESHOLD;

const ranked = (team: Agent[]) =>
  [...team].sort((a, b) => interrogatorScore(b) - interrogatorScore(a));

/** How long a session takes this team. */
export function sessionHours(team: Agent[]): number {
  const [best, second] = ranked(team);
  if (!best) return 0;
  const h = (SESSION_HOURS * 100) / Math.max(1, interrogatorScore(best));
  return Math.round(
    Math.min(HOURS_RANGE[1], Math.max(HOURS_RANGE[0], h)) * (second ? SECOND_SPEED : 1),
  );
}

/** The chance this team breaks it, or (flip) turns a broken thrall. */
export function sessionChance(
  s: GameState,
  c: Captive,
  team: Agent[],
  purpose: "break" | "flip",
): number {
  const [best, second] = ranked(team);
  if (!best) return 0;
  if (purpose === "flip")
    return interrogatorScore(best) > flipThreshold(s)
      ? skillChance(interrogatorScore(best) / 2 - FLIP_DIFFICULTY)
      : 0;
  const score = interrogatorScore(best) + (second ? SECOND_HELP * interrogatorScore(second) : 0);
  return skillChance(score / 2 - BREAK_DIFFICULTY[c.kind]);
}

/** Every detainee at our bases, longest held first. */
export function detainees(s: GameState): { captive: Captive; base: Installation }[] {
  return s.installations
    .flatMap((base) => (base.captives ?? []).map((captive) => ({ captive, base })))
    .sort((a, b) => a.captive.takenAt - b.captive.takenAt);
}

export const interrogationOf = (s: GameState, captiveId: string) =>
  s.interrogations.find((x) => x.captiveId === captiveId);

/** Operators free at the detainee's base, the best interrogators first. */
export function interrogators(s: GameState, captiveId: string): Agent[] {
  const held = findCaptive(s, captiveId);
  if (!held) return [];
  return ranked(
    s.agents.filter((a) => a.baseId === held.base.id && !isDeployed(s, a) && !isWounded(s, a)),
  );
}

/** What the next session would be for: break it, then (a thrall) flip it. Null when there's nothing left. */
export function nextPurpose(c: Captive): "break" | "flip" | null {
  const st = stageOf(c);
  return st === "held" ? "break" : st === "broken" && c.kind === "thrall" ? "flip" : null;
}

export function interrogationBlocker(
  s: GameState,
  captiveId: string,
  agentIds: string[],
): string | null {
  const held = findCaptive(s, captiveId);
  if (!held) return "They aren't held any more.";
  if (interrogationOf(s, captiveId)) return "A session is under way.";
  if (s.projects.some((a) => a.captiveId === captiveId))
    return "The laboratory has them. Wait for the study to finish.";
  const purpose = nextPurpose(held.captive);
  if (!purpose)
    return held.captive.kind === "vampire"
      ? "It has told us what it knows. A vampire is never turned."
      : "Ours now. Send them back to their house.";
  if (!agentIds.length) return "Choose who sits with them.";
  if (agentIds.length > MAX_INTERROGATORS) return `At most ${MAX_INTERROGATORS} in the room.`;
  const free = new Set(interrogators(s, captiveId).map((a) => a.id));
  for (const id of agentIds) {
    const a = agentById(s, id);
    if (!a || a.baseId !== held.base.id) return `They aren't at ${held.base.name}.`;
    if (!free.has(id)) return `${agentName(a)} isn't free.`;
  }
  if (purpose === "flip") {
    const team = agentIds.map((id) => agentById(s, id)!);
    if (!team.some((a) => interrogatorScore(a) > flipThreshold(s)))
      return `Turning one takes an interrogator above ${flipThreshold(s)} (Tradecraft and Insight together).`;
  }
  return null;
}

/** Operators sit down with the detainee. */
export function startInterrogation(
  s: GameState,
  captiveId: string,
  agentIds: string[],
): string | null {
  const why = interrogationBlocker(s, captiveId, agentIds);
  if (why) return why;
  const { base, captive } = findCaptive(s, captiveId)!;
  const team = agentIds.map((id) => agentById(s, id)!);
  const purpose = nextPurpose(captive)!;
  s.interrogations.push({
    id: `interrogation-${s.nextId++}`,
    purpose,
    captiveId,
    baseId: base.id,
    agentIds: [...agentIds],
    startedAt: s.time,
    doneAt: s.time + sessionHours(team) * HOUR,
  });
  addLog(
    s,
    `${team.map(agentName).join(" and ")} ${team.length > 1 ? "sit" : "sits"} down with the ${captive.kind} taken in ${captive.city}${purpose === "flip" ? ", to turn it" : ""}.`,
  );
  return null;
}

/** The session is called off; nothing comes of it. */
export function stopInterrogation(s: GameState, id: string): string | null {
  if (!s.interrogations.some((x) => x.id === id)) return "Nothing under way.";
  s.interrogations = s.interrogations.filter((x) => x.id !== id);
  return null;
}

/** Hourly: sessions whose detainee or operators are gone stop; finished ones report. */
export function tickInterrogations(s: GameState) {
  for (const x of [...s.interrogations]) {
    const held = findCaptive(s, x.captiveId);
    const team = x.agentIds.map((id) => agentById(s, id));
    if (!held || held.base.id !== x.baseId || team.some((a) => !a || a.baseId !== x.baseId)) {
      s.interrogations = s.interrogations.filter((e) => e !== x);
      addLog(s, "An interrogation has stopped: the detainee or an interrogator is gone.");
      continue;
    }
    if (x.doneAt > s.time) continue;
    s.interrogations = s.interrogations.filter((e) => e !== x);
    finish(s, held.captive, held.base, team as Agent[], x.purpose);
  }
}

const houseName = (c: Captive) => bloodlineById(c.bloodline)?.name ?? "its house";

function finish(
  s: GameState,
  c: Captive,
  base: Installation,
  team: Agent[],
  purpose: "break" | "flip",
) {
  const r = rng(s);
  const ok = r.next() < sessionChance(s, c, team, purpose);
  c.sessions = (c.sessions ?? 0) + 1;
  const improved = team
    .map((a) => {
      const tradecraft = train(a, "tradecraft", gainOf(s, r, r.int(0, 1) + (ok ? 1 : 0)));
      const insight = train(a, "insight", gainOf(s, r, r.int(0, 1)));
      return improvementLine(a, { tradecraft, insight });
    })
    .filter((x): x is string => !!x);
  const who = team.map(agentName).join(" and ");
  const what = `the ${c.kind} taken in ${c.city}`;
  const base_ = { regionId: base.regionId, pos: base.pos };
  if (purpose === "flip") {
    if (ok) c.stage = "flipped";
    post(s, {
      kind: "coverup-result",
      heading: "Interrogation",
      title: ok ? `Turned: ${what}` : `Not turned: ${what}`,
      body: ok
        ? `${who} sat with ${what} overnight. Toward morning it asked what would happen to it. It has agreed to return to ${houseName(c)} as our source agent, which will take us one step further up the line.`
        : `${who} made no progress. It listened and gave nothing. Another session may go differently.`,
      ...base_,
      effects: ok ? "Ready to send back to its house" : "Still broken, not turned",
      improved,
    });
    return;
  }
  if (!ok) {
    post(s, {
      kind: "coverup-result",
      heading: "Interrogation",
      title: `Not broken: ${what}`,
      body: `${who} spent the session with ${what}. It did not break. ${c.kind === "vampire" ? "It watched them throughout and did not speak." : "It wept and prayed to its master, and gave nothing of use."}`,
      ...base_,
      effects: "Nothing learnt",
      improved,
    });
    return;
  }
  c.stage = "broken";
  const site = findNetSite(s, c.siteId)?.site;
  let effects: string;
  let told: string;
  if (c.kind === "vampire" && site?.kind === "den") {
    const lair = learnOfLair(s, c.bloodline, site.id, "interrogation");
    told = lair
      ? `It runs a den, and the den answers to the elder. It gave ${who} the elder's location, approximately.`
      : standingLieutenant(s, c.bloodline)
        ? `It runs a den, but it does not know where the elder sleeps. ${headHiddenLine(c.bloodline, standingLieutenant(s, c.bloodline)!)}`
        : "It runs a den, but what it knows of the elder we already hold.";
    effects =
      lair === "pinpointed"
        ? "The lair is pinpointed"
        : lair
          ? "The lair: narrowed to a region"
          : "Nothing new";
  } else {
    const lines = addClues(s, c.bloodline, 1);
    told = `It gave up what it knew of ${houseName(c)}: names, an address, and who moves the blood and money up the line.`;
    effects = lines.join(" · ");
  }
  post(s, {
    kind: "coverup-result",
    heading: "Interrogation",
    title: `Broken: ${what}`,
    body: `${who} broke ${what}. ${told}`,
    ...base_,
    effects,
    improved,
  });
}

export function releaseToHouseBlocker(s: GameState, captiveId: string): string | null {
  const held = findCaptive(s, captiveId);
  if (!held) return "They aren't held any more.";
  if (held.captive.kind !== "thrall" || stageOf(held.captive) !== "flipped")
    return "Only a thrall we have turned goes back.";
  if (interrogationOf(s, captiveId)) return "A session is under way.";
  return null;
}

/** A turned thrall goes back to its house as our informant, and shows us the next step up the line:
 *  a nest's thrall, the den over it; a den's, where the elder sleeps. */
export function releaseToHouse(s: GameState, captiveId: string): string | null {
  const why = releaseToHouseBlocker(s, captiveId);
  if (why) return why;
  const { base, captive } = findCaptive(s, captiveId)!;
  base.captives = (base.captives ?? []).filter((x) => x !== captive);
  const bl = bloodlineById(captive.bloodline);
  const regionId =
    captive.regionId ??
    REGIONS.find((x) => x.cities.some((c) => c.name === captive.city))?.id ??
    bl?.homeRegions[0] ??
    base.regionId;
  const region = regionById(regionId);
  const city = region?.cities.find((c) => c.name === captive.city) ??
    region?.cities[0] ?? { name: captive.city, ...base.pos };
  const a = recruitAsset(
    s,
    "informant",
    `turned thrall of ${bl?.short ?? "a bloodline"}`,
    regionId,
    city.name,
    { lat: city.lat, lon: city.lon },
  );
  a.bloodline = captive.bloodline;
  a.monthly = Math.round((a.monthly * TURNED_FEE_SHARE) / 1_000) * 1_000;
  const found = findNetSite(s, captive.siteId);
  let next: string;
  if (found?.site.kind === "den") {
    const lair = learnOfLair(s, captive.bloodline, found.site.id, "interrogation");
    next = lair
      ? "It led us past the den's master toward the elder."
      : addClues(s, captive.bloodline, 1).join(" · ");
  } else {
    const den =
      found?.site.kind === "nest"
        ? networkOf(s, captive.bloodline).sites.find((x) => x.id === found.site.parentId)
        : undefined;
    if (den && !den.known && !den.raided) {
      revealSite(s, den, captive.bloodline);
      next = `It led us to the den it answers to, in ${den.city}`;
    } else next = addClues(s, captive.bloodline, CLUES_PER_DEN).join(" · ");
  }
  post(s, {
    kind: "coverup-result",
    heading: "Back to its house",
    title: `Sent back: the thrall from ${captive.city}`,
    body: `The thrall from ${captive.city} has returned to ${bl?.name ?? "its masters"} with a cover story for its absence. It now reports to us from inside the house, for as long as they do not notice.`,
    regionId,
    pos: a.pos,
    effects: `${next} · Source agent in ${region?.name}, $${a.monthly.toLocaleString("en-US")}/mo`,
  });
  return null;
}
