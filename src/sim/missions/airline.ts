// Operatives travelling by airline, as the globe draws them (docs/design/geoscape.md, "Travel"):
// out to a covert job and home again, and between bases. The flights take no time of their own:
// a covert job's days already hold the journey, an airline transfer's days the wait for a seat.
import { distanceNm } from "../core/geo";
import { HOUR, type LatLon } from "../core/time";
import { installationById, type CoverUp, type GameState } from "../core/state";

/** An airliner's cruise, in knots. */
export const AIRLINE_KN = 450;
/** Closer than this they drive. */
const DRIVE_NM = 250;

export const airlineHours = (from: LatLon, to: LatLon) =>
  Math.max(1.5, distanceNm(from, to) / AIRLINE_KN);

export interface AirLeg {
  id: string;
  from: LatLon;
  to: LatLon;
  start: number;
  end: number;
  returning: boolean;
}

/** A covert job's operatives in the air now: out at its start, home at its end, each way at most a
 *  third of the job; none on the ground there, or for a job close to their base. */
export function covertLeg(s: GameState, c: CoverUp): AirLeg | null {
  if (!c.startedAt || !c.agentIds.length) return null;
  const agent = s.agents.find((a) => c.agentIds.includes(a.id));
  const home = agent && installationById(s, agent.baseId);
  if (!home || distanceNm(home.pos, c.pos) < DRIVE_NM) return null;
  const span = Math.min(airlineHours(home.pos, c.pos) * HOUR, (c.doneAt - c.startedAt) / 3);
  if (s.time < c.startedAt + span)
    return {
      id: c.id,
      from: home.pos,
      to: c.pos,
      start: c.startedAt,
      end: c.startedAt + span,
      returning: false,
    };
  if (s.time >= c.doneAt - span)
    return {
      id: c.id,
      from: c.pos,
      to: home.pos,
      start: c.doneAt - span,
      end: c.doneAt,
      returning: true,
    };
  return null;
}

/** People on their way to another base by airline: one flight for each party, its last hours. */
export function airlineTransfers(s: GameState): AirLeg[] {
  const legs = new Map<string, AirLeg>();
  for (const p of [...s.agents, ...s.staff]) {
    if (!p.airlineFrom || !p.arriveAt || p.arriveAt <= s.time) continue;
    const to = installationById(s, p.baseId);
    const key = `airline-${p.baseId}-${p.arriveAt}`;
    if (!to || legs.has(key)) continue;
    const start = p.arriveAt - airlineHours(p.airlineFrom, to.pos) * HOUR;
    legs.set(key, {
      id: key,
      from: p.airlineFrom,
      to: to.pos,
      start,
      end: p.arriveAt,
      returning: false,
    });
  }
  return [...legs.values()];
}
