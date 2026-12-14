// The fronts (docs/design/story.md, the fronts). From Act II the lesser houses
// serve Agnes as three fronts, each a head and (but one) a lieutenant. While
// its head lives a front hurts the Order everywhere; each house that falls
// makes the fronts still standing bite harder (all but counterintelligence). A head's lair is found only
// through its lieutenant: winning the lieutenant's lair brings out what
// pinpoints it (sim/intel/networks.ts). The penalties themselves live where
// they bite: support (here, daily), refuelling (flight.ts), doubles and false
// leads (intel), sources lost (here, daily).
import { BLOODLINES, bloodlineById } from "../../data/bloodlines";
import { ELDERS } from "../../data/people";
import { REGIONS } from "../../data/regions";
import { addLog, post, type GameState } from "../core/state";
import { rng } from "../core/rng";
import { DAY } from "../core/time";
import { changeSupport } from "../economy/economy";
import { removeAsset } from "../intel/humint";
import { AGNES, isDestroyed, isDormant } from "./bloodlines";

export type FrontId = "influence" | "logistics" | "ci";

export interface FrontDef {
  id: FrontId;
  name: string;
  head: string;
  lieutenant?: string;
  /** Bites as hard at the end as at the fall: the houses that fall don't harden it (user). */
  steady?: true;
}

export const FRONTS: Record<FrontId, FrontDef> = {
  influence: {
    id: "influence",
    name: "influence operations",
    head: "ashgrove",
    lieutenant: "huaca",
  },
  logistics: { id: "logistics", name: "logistics", head: "nullarbor", lieutenant: "sahel" },
  ci: { id: "ci", name: "counterintelligence", head: "jade", steady: true },
};

/** The elders whose blood the Root Strain needs: the three heads (data/research.ts). */
export const HEADS = Object.values(FRONTS).map((f) => f.head);

/** How much harder every front still standing bites for each lesser house fallen (but a steady one). Tune. */
export const FRONT_ESCALATION = 0.25;

/** The front a house serves, and whether as its head. */
export function frontOf(bloodline: string): { front: FrontDef; head: boolean } | null {
  for (const f of Object.values(FRONTS)) {
    if (f.head === bloodline) return { front: f, head: true };
    if (f.lieutenant === bloodline) return { front: f, head: false };
  }
  return null;
}

/** The lieutenant a head is reached through, while it stands (Shen has none). */
export function standingLieutenant(s: GameState, head: string): string | null {
  const f = frontOf(head);
  if (!f?.head || !f.front.lieutenant) return null;
  return isDestroyed(s, f.front.lieutenant) ? null : f.front.lieutenant;
}

/** Whether a front is at work: from the fall, until its head is destroyed. */
export const frontActive = (s: GameState, id: FrontId) =>
  s.story.act >= 2 && !isDestroyed(s, FRONTS[id].head);

/** How hard a front bites now: 0 if it isn't at work, 1 at the fall, more for each lesser house
 *  fallen (counterintelligence stays at 1). */
export function frontPressure(s: GameState, id: FrontId): number {
  if (!frontActive(s, id)) return 0;
  if (FRONTS[id].steady) return 1;
  const fallen = BLOODLINES.filter((b) => b.id !== AGNES && isDestroyed(s, b.id)).length;
  return 1 + FRONT_ESCALATION * fallen;
}

// ---------------------------------------------------------------------------
// Influence operations: support worn down everywhere outside Europe (held below
// 0 there by economy.ts while the front stands).
// ---------------------------------------------------------------------------

/** Support lost in every region a day at pressure 1 (against the daily settling: about −0.4 at rest). Tune. */
export const INFLUENCE_PER_DAY = 0.002;
/** Where European opinion rests while the influence front stands after the fall: below 0, closed to our jets. */
export const EUROPE_HELD_SUPPORT = -2;

// ---------------------------------------------------------------------------
// Logistics: refuelling anywhere but our own costs secrecy and gets traced.
// ---------------------------------------------------------------------------

/** Secrecy a local refuel costs, × pressure, while the logistics front stands (1 without it). Tune. */
export const TRACED_REFUEL_SECRECY = 3;
/** Days a traced flight leaves its base open to a raid. */
export const TRACE_DAYS = 15;
/** Days a house knows of the base an operator it took came from (made to talk). */
export const TAKEN_EXPOSURE_DAYS = 15;
/** What our fuel stations cost to run once the logistics front is broken (×). */
export const FREE_FUEL_RUNNING = 0.5;

// ---------------------------------------------------------------------------
// Counterintelligence: doubles, false leads, sources lost.
// ---------------------------------------------------------------------------

/** Doubles among candidates and source leads: × (1 + this × pressure). Tune. None in Act I: doubles
 *  are an Act II and III mechanic (user); Act I's false leads are only weak ones. */
export const CI_DOUBLES = 1;
/** Share of SIGINT and OSINT leads that are real: × (1 − this × pressure), at least CI_PRIOR_FLOOR. Tune. */
export const CI_PRIOR_CUT = 0.25;
export const CI_PRIOR_FLOOR = 0.4;
/** Daily chance, per recruited agent and × pressure, that the front finds and kills one. Tune. */
export const CI_SOURCE_LOSS = 0.002;

export const doublesFactor = (s: GameState) =>
  s.story.act < 2 ? 0 : 1 + CI_DOUBLES * frontPressure(s, "ci");
export const priorFactor = (s: GameState) =>
  Math.max(CI_PRIOR_FLOOR, 1 - CI_PRIOR_CUT * frontPressure(s, "ci"));

/** The base a house may strike for a while, lair found or not: our flight traced, or one of ours made to talk. */
export function exposeBase(s: GameState, bloodline: string, baseId: string, days: number) {
  if (isDestroyed(s, bloodline) || isDormant(s, bloodline)) return;
  const until = s.time + days * DAY;
  const list = (s.exposures ??= []);
  const had = list.find((e) => e.bloodline === bloodline && e.baseId === baseId);
  if (had) had.until = Math.max(had.until, until);
  else list.push({ bloodline, baseId, until });
}

/** Daily: the fronts at work. */
export function dailyFronts(s: GameState) {
  if (s.exposures) s.exposures = s.exposures.filter((e) => e.until > s.time);
  if (s.story.act < 2) return;
  const io = frontPressure(s, "influence");
  if (io)
    for (const reg of REGIONS)
      if (reg.group !== "Europe") changeSupport(s, reg.id, -INFLUENCE_PER_DAY * io);
  const ci = frontPressure(s, "ci");
  if (!ci) return;
  const r = rng(s);
  for (const a of [...s.assets]) {
    if (a.stage !== "agent" || !r.chance(CI_SOURCE_LOSS * ci)) continue;
    removeAsset(s, a);
    addLog(
      s,
      `${a.name} (${a.role}, ${a.city}) has gone silent. We believe they were found.`,
      "bad",
    );
    post(s, {
      kind: "info",
      heading: "Counterintelligence",
      title: `${a.name} is lost`,
      body: `${a.name}, our ${a.role} in ${a.city}, missed a meeting and has not been heard from since. Their phone is dead and their flat has been emptied. We assess they were identified by the same hostile counterintelligence that has dogged our work everywhere since the fall.`,
      regionId: a.regionId,
      pos: a.pos,
    });
  }
}

/** A lieutenant's lair has fallen: what came out of it gives up its head's lair. */
export function lieutenantFallen(s: GameState, lieutenant: string): string | null {
  const f = frontOf(lieutenant);
  if (!f || f.head || isDestroyed(s, f.front.head)) return null;
  return f.front.head;
}

/** The standing orders' word on the fronts (the cardinal, at the fall). */
export function frontsBriefing(): string {
  const who = (id: string) => ELDERS[id]?.name ?? bloodlineById(id)?.name ?? id;
  const house = (id: string) => bloodlineById(id)?.name ?? id;
  return (
    `What we know of her allies: three of the lesser houses carry her war beyond Europe, and each hurts us everywhere.\n\n` +
    `${house("ashgrove")} runs influence operations worldwide, wearing down support for the Church; their money is why Europe turned on us. ${house("huaca")} answers to them.\n\n` +
    `${house("nullarbor")} controls fuel and freight. Refuel anywhere but our own airfields and they will know, and trace the flight home. ${house("sahel")} answers to them.\n\n` +
    `${house("jade")} hunts our people: more of those who come to us are theirs, our sources disappear, and our analysts chase phantoms.\n\n` +
    `Each house that falls will make the others more dangerous. ${who("ashgrove")} and ${who("nullarbor")} trust no one with where they sleep but the houses that answer to them.`
  );
}
