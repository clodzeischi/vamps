// Our aircraft as units on the map (docs/design/geoscape.md, Aircraft), after
// Phoenix Point: told to fly somewhere, an aircraft hops through our bases and
// refuelling stations, burns fuel as it goes, and lands. At a base it refuels,
// unloads and (if it isn't its own) moves its hangar there; at a lead or a site
// the team aboard is on the ground (arrival.ts); a refuelling station is a
// forward stop. Flights are paid at take-off, by the nautical mile.
import { AIRCRAFT, reachOf } from "../../data/aircraft";
import { regionById } from "../../data/regions";
import { changeSecrecy } from "../campaign/secrecy";
import { destination, distanceNm, interpolate } from "../core/geo";
import { accessBlocker } from "../intel/humint";
import {
  aircraftAt,
  freeCells,
  hangarsOf,
  healPerDay,
  occupantsAt,
  quartersOf,
} from "../people/personnel";
import { itemsSpace, storageBlocker } from "../base/storage";
import { loadAircraft, loadBlocker, unloadCargo, type CargoPick } from "../base/transfers";
import {
  addLog,
  post,
  agentName,
  craftById,
  installationById,
  isCraftDeployed,
  isDeployed,
  leadById,
  readyBase,
  siteById,
  type Aircraft,
  type Flight,
  type GameState,
  type Berth,
  type Installation,
} from "../core/state";
import { HOUR, type LatLon } from "../core/time";
import { arrive } from "./arrival";
import { ceilHour, PREP_HOURS } from "./common";
import { leaveMission } from "./haul";
import { planRoute, refuelStations, routeLegs, routeWords, type Leg } from "./routes";
import { siteTitle } from "./dispatch";
import { parkNear } from "../campaign/evacuation";
import {
  exposeBase,
  FRONTS,
  frontActive,
  frontPressure,
  TRACE_DAYS,
  TRACED_REFUEL_SECRECY,
} from "../campaign/fronts";
import { isDestroyed, ownerOf } from "../campaign/bloodlines";

/** Where an aircraft can be sent: a base, a refuelling station, a lead, a site, or anywhere. */
export type Dest = Flight["to"];

/** Fuel bought at a civil airfield, with no questions asked: dear, and noticed. */
export const LOCAL_REFUEL = { money: 50_000, secrecy: 1 } as const;
/** A sedated vampire keeps this long outside containment, then dies. */
export const SEDATION_HOURS = 24;

const legAt = (f: Flight, now: number): Leg => f.legs.find((l) => l.end > now) ?? f.legs.at(-1)!;
const legNm = (l: Leg) => distanceNm(l.from, l.to);
const progress = (l: Leg, now: number) =>
  Math.min(1, Math.max(0, (now - l.start) / Math.max(1, l.end - l.start)));

/** Where an aircraft is now: on the ground, or along its current leg (waiting at a stop, at the stop). */
export function craftPos(a: Aircraft, now: number): LatLon {
  if (!a.flight) return a.pos;
  const l = legAt(a.flight, now);
  return now <= l.start ? l.from : interpolate(l.from, l.to, progress(l, now));
}

/** Fuel in its tanks now, nm: the outer ring. */
export function fuelNow(a: Aircraft, now: number): number {
  if (!a.flight) return a.fuelNm;
  const l = legAt(a.flight, now);
  return Math.max(0, l.fuel - legNm(l) * progress(l, now));
}

/** Where a destination is, and what to call it (null: it's gone). */
export function destInfo(
  s: GameState,
  to: Dest,
): { pos: LatLon; name: string; city: string; regionId: string } | null {
  if (to.kind === "base" || to.kind === "fuel") {
    const i = readyBase(s, to.id) ?? installationById(s, to.id);
    return i ? { pos: i.pos, name: i.name, city: i.name, regionId: i.regionId } : null;
  }
  if (to.kind === "point") {
    const region = regionById(to.regionId)?.name ?? "open country";
    return { pos: to.pos, name: `An airfield, ${region}`, city: region, regionId: to.regionId };
  }
  if (to.kind === "lead") {
    const l = leadById(s, to.id);
    return l ? { pos: l.pos, name: l.title, city: l.city, regionId: l.regionId } : null;
  }
  const x = siteById(s, to.id);
  return x ? { pos: x.pos, name: siteTitle(x), city: x.city, regionId: x.regionId } : null;
}

/** Where an aircraft stands, in words: "Base Padova", "Bucharest", "the air over Helsinki". */
export function placeName(s: GameState, a: Aircraft): string {
  if (!a.at) return a.flight ? `the air, bound for ${a.flight.city}` : "the air";
  if (a.at.kind === "field") return a.at.city;
  return destInfo(s, a.at)?.city ?? "an airfield";
}

const refuels = (to: { kind: string } | null) => to?.kind === "base" || to?.kind === "fuel";
/** The nearest place it can refuel, nm from a point. */
export const fuelNm = (s: GameState, p: LatLon) =>
  Math.min(Infinity, ...refuelStations(s).map((x) => distanceNm(x.pos, p)));

/** What flying an aircraft somewhere would take, from where it is with the fuel it has (null: out of reach). */
export function flightPlan(s: GameState, craftId: string, to: Dest) {
  const a = craftById(s, craftId);
  const info = a && destInfo(s, to);
  if (!a || !info) return null;
  const from = craftPos(a, s.time);
  const fuel = fuelNow(a, s.time);
  const route = planRoute(s, from, info.pos, a, fuel);
  if (!route) return null;
  const reach = reachOf(a);
  const departAt = a.flight ? s.time : s.time + PREP_HOURS * HOUR;
  const arriveAt = ceilHour(departAt + route.hours * HOUR);
  const lastFrom = route.stops.at(-1)?.pos ?? from;
  const fuelLeft = refuels(to)
    ? reach
    : (route.stops.length ? reach : fuel) - distanceNm(lastFrom, info.pos);
  const expiresAt =
    to.kind === "lead"
      ? (leadById(s, to.id)?.expiresAt ?? 0)
      : to.kind === "site"
        ? (siteById(s, to.id)?.expiresAt ?? 0)
        : Infinity;
  return {
    route,
    from,
    fuel,
    info,
    departAt,
    arriveAt,
    fuelLeft,
    /** From there it can still reach fuel without refuelling locally. */
    canReturn: fuelLeft >= fuelNm(s, info.pos) - 1,
    cost: Math.round((route.distance * AIRCRAFT[a.kind].costPerNm) / 100) * 100,
    lateBy: Math.max(0, arriveAt - expiresAt),
    via: routeWords(route),
  };
}

const samePlace = (a: Berth | null, b: Dest) =>
  a?.kind === b.kind && "id" in a && "id" in b && a.id === b.id;

/** The mission an aircraft on the ground is part of. */
export const missionAt = (s: GameState, a: Aircraft) =>
  s.missions.find((m) => m.craftIds.includes(a.id));

/** Those on a jet's roster busy elsewhere (a covert job, questioning, DOMEX): a jet leaving its base
 *  goes without them, and they step off its roster (whoever is free when it goes, user). */
export function staysBehind(s: GameState, a: Aircraft, ids: string[] = a.aboard): string[] {
  if (isCraftDeployed(s, a)) return [];
  return s.agents.filter((p) => ids.includes(p.id) && isDeployed(s, p)).map((p) => p.id);
}

/** Whether an aircraft can fly there; `aboard`: with these people aboard instead (a crew still being chosen). */
export function flyBlocker(
  s: GameState,
  craftId: string,
  to: Dest,
  aboard?: string[],
): string | null {
  if (s.gameOver) return "The campaign is over.";
  const a = craftById(s, craftId);
  if (!a) return "No such aircraft.";
  const m = missionAt(s, a);
  if (m && (m.option || m.battle || m.haul)) return "The team is at work on the ground.";
  if (!a.flight && samePlace(a.at, to)) return "It is already there.";
  const info = destInfo(s, to);
  if (!info) return to.kind === "lead" ? "That lead has gone cold." : "That place is gone.";
  const busy = staysBehind(s, a, aboard ?? a.aboard);
  const ids = (aboard ?? a.aboard).filter((id) => !busy.includes(id));
  const people = [...s.agents, ...s.staff].filter((p) => ids.includes(p.id));
  const staff = people.filter((p) => !("aptitudes" in p));
  // An airfield is a stop on the way, staff aboard or not (getting out of a fallen base, user);
  // a target is no place for them.
  if (to.kind === "point") {
    const closed = accessBlocker(s, info.regionId);
    if (closed) return closed;
  }
  if (to.kind === "lead" || to.kind === "site") {
    const l = to.kind === "lead" ? leadById(s, to.id) : undefined;
    if (l && (l.kind === "source" || l.kind === "double") && !l.trap)
      return "A source is met by a handler, not a team: open a file on them.";
    const closed = accessBlocker(s, info.regionId);
    if (closed) return closed;
    if (staff.length) return "Staff aboard: set them down at a base first.";
  }
  if (to.kind === "base") {
    const b = readyBase(s, to.id);
    if (!b) return "That base isn't ready.";
    // No hangar or beds free there is no bar: it waits by the base (berthAt).
    if (b.id !== a.baseId) {
      if ((a.cargo?.captives.length ?? 0) > freeCells(b, s)) return `${b.name} hasn't the cells.`;
      const space = itemsSpace(a.cargo?.items);
      if (space > 0) {
        const full = storageBlocker(s, b, space);
        if (full) return full;
      }
    }
  }
  const plan = flightPlan(s, craftId, to);
  if (!plan)
    return `${info.city} is out of reach (${Math.round(distanceNm(craftPos(a, s.time), info.pos)).toLocaleString("en-US")} nm), even by refuelling.`;
  if (s.funds < plan.cost - refundOf(a, s.time)) return "Not enough funds for the flight.";
  return null;
}

/** What a flight under way would give back if it turned now: its cost for the distance not yet flown. */
function refundOf(a: Aircraft, now: number): number {
  const f = a.flight;
  if (!f || !f.cost) return 0;
  const total = f.legs.reduce((t, l) => t + legNm(l), 0);
  const left = f.legs.reduce(
    (t, l) => t + (l.end <= now ? 0 : legNm(l) * (1 - progress(l, now))),
    0,
  );
  return total > 0 ? Math.round((f.cost * left) / total / 100) * 100 : 0;
}

/** Orders an aircraft somewhere: it takes off (within the hour, from the ground) or turns in the air. */
export function flyTo(s: GameState, craftId: string, to: Dest): string | null {
  const why = flyBlocker(s, craftId, to);
  if (why) return why;
  const a = craftById(s, craftId)!;
  const plan = flightPlan(s, craftId, to)!;
  const m = missionAt(s, a);
  if (m) leaveMission(s, m, a);
  const fromName = placeName(s, a);
  const turning = !!a.flight;
  const busy = staysBehind(s, a);
  if (busy.length) {
    a.aboard = a.aboard.filter((id) => !busy.includes(id));
    const names = s.agents.filter((p) => busy.includes(p.id)).map(agentName);
    addLog(
      s,
      `${names.join(", ")} ${names.length > 1 ? "are" : "is"} busy and stay${names.length > 1 ? "" : "s"} behind.`,
    );
  }
  s.funds += refundOf(a, s.time) - plan.cost;
  a.pos = plan.from;
  a.fuelNm = plan.fuel;
  a.at = null;
  a.flight = {
    to: { ...to },
    dest: plan.info.pos,
    city: plan.info.city,
    regionId: plan.info.regionId,
    legs: routeLegs(
      plan.route,
      plan.from,
      plan.info.pos,
      a.kind,
      plan.departAt,
      plan.arriveAt,
      plan.fuel,
      reachOf(a),
    ),
    departAt: plan.departAt,
    arriveAt: plan.arriveAt,
    cost: plan.cost,
  };
  const n = a.aboard.length;
  addLog(
    s,
    turning
      ? `${a.name} changes course for ${plan.info.city}.`
      : `${a.name} leaves ${fromName} for ${plan.info.city}${n ? ` with ${n} aboard` : ""}.`,
  );
  return null;
}

/** What's in an aircraft's hold, as a pick to load again. */
const holdPick = (a: Aircraft): CargoPick => ({
  captives: (a.cargo?.captives ?? []).map((x) => x.id),
  ...(a.cargo?.items ? { items: { ...a.cargo.items } } : {}),
});
const sameCrew = (a: Aircraft, crew: string[]) =>
  crew.length === a.aboard.length && crew.every((id) => a.aboard.includes(id));

/** Flying somewhere with a crew chosen now (at home: it boards first). */
export function sendBlocker(s: GameState, craftId: string, to: Dest, crew?: string[]) {
  const a = craftById(s, craftId);
  if (!a) return "No such aircraft.";
  if (crew && !sameCrew(a, crew)) {
    if (isCraftDeployed(s, a)) return "Only at its base can anyone board.";
    const why = loadBlocker(s, craftId, crew, holdPick(a));
    if (why) return why;
  }
  return flyBlocker(s, craftId, to, crew);
}

export function send(s: GameState, craftId: string, to: Dest, crew?: string[]): string | null {
  const why = sendBlocker(s, craftId, to, crew);
  if (why) return why;
  const a = craftById(s, craftId)!;
  if (crew) crew = crew.filter((id) => !staysBehind(s, a, crew).includes(id));
  if (crew && !sameCrew(a, crew)) loadAircraft(s, craftId, crew, holdPick(a));
  return flyTo(s, craftId, to);
}

/** Back to its own base. */
export const flyHome = (s: GameState, craftId: string) =>
  flyTo(s, craftId, { kind: "base", id: craftById(s, craftId)?.baseId ?? "" });

/** Fuel bought where it stands: dear, and someone remembers the plane. */
/** Secrecy a local refuel costs: the logistics front's fuel is watched; broken, it costs none. */
export const localRefuelSecrecy = (s: GameState) =>
  s.story.act < 2
    ? LOCAL_REFUEL.secrecy
    : frontActive(s, "logistics")
      ? TRACED_REFUEL_SECRECY * frontPressure(s, "logistics")
      : 0;

export function refuelBlocker(s: GameState, craftId: string): string | null {
  const a = craftById(s, craftId);
  if (!a) return "No such aircraft.";
  if (!a.at) return "It is in the air.";
  if (refuels(a.at)) return "It refuels here anyway.";
  if (a.fuelNm >= reachOf(a) - 1) return "Its tanks are full.";
  if (s.funds < LOCAL_REFUEL.money) return "Not enough funds.";
  return null;
}

export function refuelLocally(s: GameState, craftId: string): string | null {
  const why = refuelBlocker(s, craftId);
  if (why) return why;
  const a = craftById(s, craftId)!;
  s.funds -= LOCAL_REFUEL.money;
  a.fuelNm = reachOf(a);
  const secrecy = localRefuelSecrecy(s);
  if (secrecy) changeSecrecy(s, -secrecy, `${a.name} refuelled at a civil airfield`);
  if (!frontActive(s, "logistics")) {
    addLog(s, `${a.name} takes on fuel at ${placeName(s, a)}, cash and no questions.`);
    return null;
  }
  // The logistics front sells the fuel: they know the jet, and trace it home (sim/campaign/fronts.ts).
  const home = readyBase(s, a.baseId);
  const owner = home && ownerOf(home.regionId);
  const tracer = owner && !isDestroyed(s, owner) ? owner : FRONTS.logistics.head;
  if (home) exposeBase(s, tracer, home.id, TRACE_DAYS);
  addLog(
    s,
    `${a.name} takes on fuel at ${placeName(s, a)}. The fuel was theirs: they will have the jet's registration${home ? `, and may trace it to ${home.name}` : ""}.`,
    "bad",
  );
  return null;
}

/** On landing: at a base, refuel, unload and settle in; at a station, refuel; at a target, the team is there. */
function land(s: GameState, a: Aircraft) {
  const f = a.flight!;
  const last = f.legs.at(-1)!;
  delete a.flight;
  a.pos = f.dest;
  a.fuelNm = Math.max(0, last.fuel - legNm(last));
  const to = f.to;
  const field = (): Berth => ({ kind: "field", city: f.city, regionId: f.regionId });
  if (to.kind === "base") {
    const b = readyBase(s, to.id);
    if (!b) {
      a.at = field();
      addLog(s, `${a.name} lands where ${installationById(s, to.id)?.name ?? "our base"} was.`);
      return;
    }
    berthAt(s, a, b, true);
    return;
  }
  if (to.kind === "point") {
    a.at = field();
    addLog(s, `${a.name} is on the ground at ${f.city}.`);
    return;
  }
  if (to.kind === "fuel") {
    const st = installationById(s, to.id);
    a.at = st ? { kind: "fuel", id: st.id } : field();
    if (st) a.fuelNm = reachOf(a);
    addLog(s, `${a.name} is on the ground at ${st?.name ?? "the airstrip"}.`);
    return;
  }
  // The target is gone: the team waits aboard at the airfield.
  if (!destInfo(s, to)) {
    a.at = field();
    post(s, {
      kind: "info",
      title: `Too late: ${f.city}`,
      body:
        to.kind === "lead"
          ? `By the time ${a.name} landed in ${f.city}, the trail had gone cold. The team waits aboard for orders.`
          : `${a.name} landed in ${f.city} to find the place empty: they moved on. The team waits aboard for orders.`,
      regionId: f.regionId,
      pos: a.pos,
      refId: a.id,
    });
    return;
  }
  a.at = { ...to };
  arrive(s, a, to as { kind: "lead" | "site"; id: string });
}

/**
 * At one of our bases, landed or waiting by it (user): the newcomers aboard step in while it has
 * beds for them (the rest stay aboard), the hold is unloaded, and the jet takes a hangar if one is
 * free for it and nobody is left aboard without a bed. Otherwise it waits at the airfield by the
 * base, and takes its hangar (hourlyFlights) once there is room.
 */
export function berthAt(s: GameState, a: Aircraft, b: Installation, landed: boolean) {
  const aboard = new Set(a.aboard);
  const people = [...s.agents, ...s.staff].filter((p) => aboard.has(p.id));
  let beds = quartersOf(b) - occupantsAt(s, b.id);
  const left: string[] = [];
  let stepped = 0;
  for (const p of people) {
    if (p.baseId === b.id && !p.unhoused) continue;
    if (beds <= 0) {
      left.push(p.id);
      continue;
    }
    beds--;
    stepped++;
    p.baseId = b.id;
    delete p.unhoused;
    delete p.arriveAt;
    delete p.airlineFrom;
  }
  // A hangar: at home, one not taken by another jet on the ground there; elsewhere, one not
  // promised to the base's own jets.
  const room =
    a.baseId === b.id
      ? s.aircraft.filter((x) => x !== a && x.at?.kind === "base" && x.at.id === b.id).length <
        hangarsOf(b)
      : aircraftAt(s, b.id).length < hangarsOf(b);
  const inside = room && !left.length;
  const wasInside = a.at?.kind === "base" && a.at.id === b.id;
  a.fuelNm = reachOf(a);
  const staff = new Set(s.staff.map((p) => p.id));
  if (inside) {
    a.at = { kind: "base", id: b.id };
    a.pos = { ...b.pos };
    a.baseId = b.id;
    // Operatives stay aboard as its crew, at home here now; staff step off.
    a.aboard = a.aboard.filter((id) => !staff.has(id));
  } else {
    // Landed here, it is this base's now, waiting for a hangar (hourlyFlights tries again).
    if (landed) a.baseId = b.id;
    parkNear(a, b);
    // Those with a bed go in; the rest wait aboard.
    a.aboard = a.aboard.filter((id) => left.includes(id));
  }
  unloadCargo(s, a, b);
  const why = [
    !room && "no hangar free",
    left.length && `no beds for ${left.length} aboard`,
  ].filter(Boolean);
  if (landed)
    addLog(
      s,
      inside
        ? `${a.name} has landed at ${b.name}.`
        : `${a.name} has landed at ${b.name}, ${why.join(" and ")}: it waits at the airfield by the base.`,
      inside ? "good" : undefined,
    );
  else if (inside && !wasInside) addLog(s, `${a.name} has taken a hangar at ${b.name}.`, "good");
  else if (stepped) addLog(s, `${stepped} aboard ${a.name} have beds at ${b.name} now.`);
}

/** The hourly tick: flights land; jets waiting by a base take a hangar when there's room; vampires
 *  sedated too long in a hold die. */
export function hourlyFlights(s: GameState) {
  for (const a of s.aircraft) {
    if (a.flight && a.flight.arriveAt <= s.time) land(s, a);
    else if (!a.flight && a.at?.kind === "field" && a.at.by) {
      const b = readyBase(s, a.at.by);
      if (b && (a.aboard.length || a.cargo || a.baseId === b.id)) berthAt(s, a, b, false);
    }
    // The surgical module: the wounded aboard heal, away from home (at home, the base heals them).
    if (a.surgery && isCraftDeployed(s, a))
      for (const p of s.agents)
        if (a.aboard.includes(p.id) && p.hp > 0 && p.hp < p.vitality)
          p.hp = Math.min(p.vitality, p.hp + healPerDay(s) / 24);
    const cargo = a.cargo;
    if (!cargo) continue;
    const dying = cargo.captives.filter(
      (c) => c.kind === "vampire" && s.time - c.takenAt >= SEDATION_HOURS * HOUR,
    );
    if (!dying.length) continue;
    cargo.captives = cargo.captives.filter((c) => !dying.includes(c));
    addLog(
      s,
      `The vampire aboard ${a.name} did not survive ${SEDATION_HOURS} hours under sedation. Its body was burned.`,
      "bad",
    );
  }
}

/** The two rings around an aircraft: as far as it can fly on what it has, and as far as it can fly and
 *  still reach fuel (a shape, not a circle: it leans toward our bases and stations). */
export function craftRings(s: GameState, a: Aircraft, now: number) {
  const pos = craftPos(a, now);
  const fuel = fuelNow(a, now);
  const stations = refuelStations(s).map((x) => x.pos);
  const back = (p: LatLon) => Math.min(Infinity, ...stations.map((q) => distanceNm(p, q)));
  const points: LatLon[] = [];
  for (let i = 0; i < 96; i++) {
    const bearing = (i / 96) * 360;
    // Out d and on to the nearest fuel grows with d: the furthest d that still fits, by halving.
    let lo = 0,
      hi = fuel;
    if (back(pos) > fuel) hi = 0;
    for (let k = 0; k < 18; k++) {
      const mid = (lo + hi) / 2;
      if (mid + back(destination(pos, bearing, mid)) <= fuel) lo = mid;
      else hi = mid;
    }
    points.push(destination(pos, bearing, lo));
  }
  return { pos, fuel, back: points };
}
