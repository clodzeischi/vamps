// Patrons (docs/design/geoscape.md, Open war; user, 2026-11-29): with the
// Masquerade broken, the authorities of a region the houses have bled offer
// cooperation. More money and their intelligence, for a guaranteed response
// to every vampire incident on their soil. Purely on performance: results
// there count double; incidents let run are strikes, and three end the deal.
import { regionById } from "../../data/regions";
import { europeClosed, isEurope } from "../campaign/story";
import { revealSite } from "../intel/networks";
import { addLog, post, type GameState } from "../core/state";
import { DAY } from "../core/time";

export const PATRON = {
  /** Support a region must have lost to the houses' operations in open war before its authorities call. */
  bled: 0.6,
  /** What a patron's contribution is multiplied by. */
  contribution: 2,
  /** Results in a patron region move its pledge this many times as much. */
  credit: 2,
  /** Incidents let run (net of results) that end the deal. */
  strikes: 3,
  /** Days before a declined or lapsed region may offer again. */
  again: 90,
};

const name = (id: string) => regionById(id)?.name ?? id;

/** Open war: support a house's operation took from a region (the case for its authorities to call). */
export function noteBleeding(s: GameState, regionId: string, hit: number) {
  const r = s.regions[regionId];
  if (s.openWar && r && hit > 0) r.bled = (r.bled ?? 0) + hit;
}

export const isPatron = (s: GameState, regionId: string) => !!s.regions[regionId]?.patron;

/** Month end: each patron's services pass on what they know; the region bled worst may call. */
export function monthlyPatrons(s: GameState) {
  for (const [id, r] of Object.entries(s.regions)) if (r.patron) shareIntelligence(s, id);
  if (!s.openWar || s.story.won) return;
  const candidate = Object.entries(s.regions)
    .filter(
      ([id, r]) =>
        !r.patron &&
        (r.bled ?? 0) >= PATRON.bled &&
        (r.offeredAt === undefined || s.time - r.offeredAt >= PATRON.again * DAY) &&
        !(europeClosed(s) && isEurope(id)),
    )
    .sort(([, a], [, b]) => (b.bled ?? 0) - (a.bled ?? 0))[0];
  if (!candidate) return;
  const [id, r] = candidate;
  r.offeredAt = s.time;
  const region = regionById(id)!;
  post(s, {
    kind: "patron",
    title: `An offer from ${region.name}`,
    body:
      `The authorities in ${region.name} have been plagued by vampire activity and are willing to increase their monthly contribution and offer intelligence sharing, in exchange for a guaranteed response to all vampire incidents.` +
      `\n\nTheir liaison was plain about the terms. Every incident on their soil, answered. They will know if it isn't.`,
    regionId: id,
    pos: { lat: region.label.lat, lon: region.label.lon },
    refId: id,
  });
}

export function patronBlocker(s: GameState, regionId: string): string | null {
  const r = s.regions[regionId];
  if (!r || r.offeredAt === undefined) return "There is no offer.";
  if (r.patron) return "Already agreed.";
  if (s.time - r.offeredAt > 30 * DAY) return "The offer has lapsed.";
  return null;
}

/** We take their terms. */
export function acceptPatron(s: GameState, regionId: string): string | null {
  const why = patronBlocker(s, regionId);
  if (why) return why;
  s.regions[regionId]!.patron = { since: s.time, strikes: 0 };
  addLog(s, `Cooperation agreed with the authorities in ${name(regionId)}.`, "good");
  shareIntelligence(s, regionId);
  return null;
}

/** Their services hand over a site they know of: a nest first, then a den. */
function shareIntelligence(s: GameState, regionId: string) {
  for (const kind of ["nest", "den"] as const)
    for (const [house, net] of Object.entries(s.networks)) {
      if (s.bloodlines[house]?.destroyedAt) continue;
      const ns = net.sites.find(
        (x) => x.kind === kind && x.regionId === regionId && !x.known && !x.raided,
      );
      if (!ns) continue;
      revealSite(s, ns, house);
      addLog(
        s,
        `The authorities in ${name(regionId)} passed us an address in ${ns.city}: a ${kind} of theirs.`,
        "good",
      );
      return;
    }
}

/** A result on a patron's soil takes a strike back. */
export function patronServed(s: GameState, regionId: string) {
  const p = s.regions[regionId]?.patron;
  if (p && p.strikes > 0) p.strikes--;
}

/** An incident on a patron's soil we let run: a strike; at the limit, the deal ends. */
export function patronFailed(s: GameState, regionId: string) {
  const r = s.regions[regionId];
  const p = r?.patron;
  if (!r || !p) return;
  p.strikes++;
  if (p.strikes < PATRON.strikes) {
    addLog(s, `The authorities in ${name(regionId)} noted an incident we didn't answer.`, "bad");
    return;
  }
  delete r.patron;
  r.offeredAt = s.time;
  r.bled = 0;
  post(s, {
    kind: "info",
    title: `${name(regionId)} ends its cooperation`,
    body: `The liaison in ${name(regionId)} called once, briefly. Incidents on their soil went unanswered, as they said they would know. Their contribution returns to what it was, and their services stop sharing.`,
    regionId,
  });
}
