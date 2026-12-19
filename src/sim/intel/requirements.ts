// Source requirements (docs/design/covert.md, "Sources"): the player tells the
// analysts what kind of person they want and where ("find me a facilitator in
// South China"), and the section turns up candidates there: source leads of
// that kind, each one a person to make contact with. It is a task in the
// section's queue (sim/intel/section.ts); two candidates and it is met. The
// section's CI vets them: fewer of the house's doubles get through.
import { BLOODLINES, bloodlineById } from "../../data/bloodlines";
import { regionById } from "../../data/regions";
import { isDestroyed } from "../campaign/bloodlines";
import { rng, type Rng } from "../core/rng";
import { type GameState, type Lead, type LeadVia } from "../core/state";
import { DAY } from "../core/time";
import { ASSET_KINDS, DOUBLE_SHARE, humintRates, withArticle, type AssetKind } from "./humint";
import { openCase, priorOf, sectionPace } from "./intel";
import { APTITUDE_MIDDLE } from "../../data/aptitudes";
import { networkOf } from "./networks";
import { sigintRates } from "../core/commands";
import { doublesFactor } from "../campaign/fronts";

/** Points the section spends to turn up one candidate. */
export const REQUIREMENT_POINTS = 9;
/** Candidates a requirement brings before it is met. */
export const REQUIREMENT_LEADS = 2;
/** A candidate stays reachable this long. */
const CANDIDATE_DAYS = 10;
/** CI at 100 cuts the share of doubles among candidates by this much (at 0, adds it). */
export const VETTING = 0.5;

export interface SourceRequirement {
  asset: AssetKind;
  regionId: string;
  /** Candidates turned up so far. */
  found: number;
}

/** Why the section can't take this requirement, or null. */
export function requirementBlocker(asset: AssetKind, regionId: string): string | null {
  if (!ASSET_KINDS[asset]) return "Nobody of that kind.";
  if (!regionById(regionId)) return "Nowhere we know.";
  return null;
}

/** "A support agent in South China". */
export const requirementWords = (r: { asset: AssetKind; regionId: string }) =>
  `${withArticle(ASSET_KINDS[r.asset].name.toLowerCase())} in ${regionById(r.regionId)?.name ?? r.regionId}`;

/** Where the candidate is: an informant near a den of a living house in the region (the periphery is the
 *  point of them), anyone else in one of the region's bigger cities. */
function placeFor(s: GameState, r: Rng, req: SourceRequirement) {
  if (req.asset === "informant") {
    const dens = BLOODLINES.filter((b) => !isDestroyed(s, b.id)).flatMap((b) =>
      networkOf(s, b.id).sites.filter(
        (x) => x.kind === "den" && !x.raided && x.regionId === req.regionId,
      ),
    );
    if (dens.length) {
      const d = r.pick(dens);
      return { city: d.city, pos: { lat: d.pos.lat, lon: d.pos.lon } };
    }
  }
  const cities = (regionById(req.regionId)?.cities ?? []).slice(0, 8);
  if (!cities.length) {
    const l = regionById(req.regionId)!.label;
    return { city: regionById(req.regionId)!.name, pos: { lat: l.lat, lon: l.lon } };
  }
  const c = r.weighted(cities.map((x) => [x, Math.sqrt(x.pop)] as const));
  return { city: c.name, pos: { lat: c.lat, lon: c.lon } };
}

/** How the section found them: our station's intercepts, our agents there, or open records. */
function viaFor(s: GameState, r: Rng, regionId: string): LeadVia {
  const w: [LeadVia, number][] = [
    ["osint", 0.25],
    ["humint", humintRates(s).get(regionId) ?? 0],
    ["sigint", sigintRates(s).get(regionId) ?? 0],
  ];
  return r.weighted(w.filter(([, v]) => v > 0));
}

/** Where a house works in the region, a candidate may be theirs. */
const houseIn = (s: GameState, regionId: string) =>
  BLOODLINES.some(
    (b) => !isDestroyed(s, b.id) && networkOf(s, b.id).sites.some((x) => x.regionId === regionId),
  );

const TEXTS: Record<AssetKind, { title: string; text: string }[]> = {
  facilitator: [
    {
      title: "Candidate support agent, {city}",
      text: "Tasked for a support agent, the section has a name: {a role} in {city}. Financial records show debts out of proportion to salary; two complaints from colleagues, neither pursued. Whoever approaches should come with a reason to keep talking.",
    },
    {
      title: "A name for the border, {city}",
      text: "{A role} in {city} has moved goods for people who don't fill in forms, and has never been charged. A diocesan contact vouches for the family. Worth a meeting.",
    },
  ],
  informant: [
    {
      title: "Candidate source agent, {city}",
      text: "Asked for someone with a view of the house's periphery, the section proposes {a role} in {city}. Shift rosters put them on duty on the nights the pattern shows. Their own complaints about missing patients were filed and closed.",
    },
    {
      title: "Someone who sees the night, {city}",
      text: "{A role} in {city} has made two reports that went nowhere: people brought in who shouldn't have been walking, paperwork that disappeared. The section rates the access as enduring.",
    },
  ],
  pr: [
    {
      title: "Candidate for influence, {city}",
      text: "Tasked for influence, the section has {a role} in {city}: a wide audience, a falling out with the owners last year, and a record of running stories others wouldn't. Approach with care.",
    },
  ],
};

/** How much the section's CI changes the share of doubles among candidates (×). */
export function vetting(s: GameState): number {
  const ci = (sectionPace(s, "source").on("ci") - APTITUDE_MIDDLE) / APTITUDE_MIDDLE;
  return 1 - VETTING * Math.max(-1, Math.min(1, ci));
}

/** One candidate: a source lead of the kind asked for, someone to make contact with (not yet posted). */
export function candidate(s: GameState, req: SourceRequirement): Lead {
  const r = rng(s);
  const via = viaFor(s, r, req.regionId);
  const { city, pos } = placeFor(s, r, req);
  const role = r.pick(ASSET_KINDS[req.asset].roles);
  const t = r.pick(TEXTS[req.asset]);
  const double =
    houseIn(s, req.regionId) &&
    r.chance(Math.min(0.8, DOUBLE_SHARE[via] * vetting(s) * doublesFactor(s)));
  const fill = (x: string) =>
    x
      .replaceAll("{city}", city)
      .replaceAll("{A role}", withArticle(role).replace(/^a/, "A"))
      .replaceAll("{a role}", withArticle(role));
  const house = BLOODLINES.find((b) =>
    networkOf(s, b.id).sites.some((x) => x.regionId === req.regionId),
  );
  return {
    id: `lead-${s.nextId++}`,
    opId: "",
    caseId: openCase(s, true, priorOf(s, via, house ? bloodlineById(house.id)?.id : undefined)).id,
    kind: double ? "double" : "source",
    regionId: req.regionId,
    pos,
    city,
    appearedAt: s.time,
    expiresAt: s.time + CANDIDATE_DAYS * DAY,
    intel: Math.round(r.real(0.5, 0.9) * 100) / 100,
    title: fill(t.title),
    text:
      fill(t.text) +
      `\n\nDeveloped and recruited, they could work for us as ${withArticle(ASSET_KINDS[req.asset].name.toLowerCase())} (${ASSET_KINDS[req.asset].gives}).`,
    missionId: null,
    via,
    who: role,
    asset: req.asset,
  };
}
