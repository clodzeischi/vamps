// Moving people and things between bases (docs/design/base.md): aboard one of
// our aircraft (loaded at a base, then flown wherever: sim/missions/flight.ts),
// by airline (a fee a head, no aircraft needed), or crates by courier. On
// landing at a base an aircraft unloads its hold: crates to the armoury,
// captives to the cells, seized devices for DOMEX; her tissue home starts her clock.
import { itemsSpace, storageBlocker } from "./storage";
import { AMMO, CALIBRES, isAmmo } from "../../data/ammo";
import { countRooms } from "./building";
import { AIRCRAFT, type AircraftKind } from "../../data/aircraft";
import { ITEM_LOAD, ITEMS, sampleOf, type ItemId } from "../../data/equipment";
import { addStock, stockAt } from "../people/equipment";
import { distanceNm } from "../core/geo";
import { acquireAircraft, freeCells, occupantsAt, quartersOf } from "../people/personnel";
import { questioning } from "./research";
import { AIRLINE_KN } from "../missions/airline";
import { AGNES } from "../../data/bloodlines";
import { tissueHome } from "../campaign/story";
import {
  addLog,
  type Agent,
  type Aircraft,
  type Cargo,
  type GameState,
  type Installation,
  type StaffMember,
  isCraftDeployed,
  isDeployed,
  craftById,
  installationById,
  readyBase,
} from "../core/state";
import type { LatLon } from "../core/time";
import { DAY } from "../core/time";

/** Load each thing takes against an aircraft's capacity (docs/design/base.md). */
export const LOAD = { person: 1, captive: 2 };
/** Items in a load: rounds count by the box (a batch), the rest one each. */
export const itemCount = (items: Partial<Record<ItemId, number>> | undefined) =>
  (Object.entries(items ?? {}) as [ItemId, number][]).reduce(
    (t: number, [x, n]) =>
      t + (isAmmo(x) ? Math.ceil((n ?? 0) / CALIBRES[AMMO[x].calibre].batch) : (n ?? 0)),
    0,
  );
/** Load one item takes aboard: a tissue sample nothing, a box of rounds by the batch, the rest a quarter seat. */
export const itemLoad = (x: ItemId) =>
  sampleOf(x) ? 0 : isAmmo(x) ? ITEM_LOAD / CALIBRES[AMMO[x].calibre].batch : ITEM_LOAD;
export const cargoLoad = (c: Cargo | undefined) =>
  c
    ? c.captives.length * LOAD.captive +
      itemCount(Object.fromEntries(Object.entries(c.items ?? {}).filter(([x]) => !sampleOf(x)))) *
        ITEM_LOAD
    : 0;
export const capacityOf = (kind: keyof typeof AIRCRAFT) => AIRCRAFT[kind].seats;
/** Airline: a fee a head, and a day's travel plus the flight. */
export const AIRLINE_FEE = 3_000;

export type Person = { kind: "agent"; p: Agent } | { kind: "staff"; p: StaffMember };

/** People at a base who can travel now: agents at home and not busy, staff not on a project. */
export function movablePeople(s: GameState, baseId: string): Person[] {
  const busy = new Set(s.coverUps.filter((c) => c.startedAt).flatMap((c) => c.agentIds));
  const agents: Person[] = s.agents
    .filter((a) => a.baseId === baseId && !isDeployed(s, a) && !busy.has(a.id))
    .map((p) => ({ kind: "agent", p }));
  const staff: Person[] = s.staff
    .filter((p) => p.baseId === baseId && !p.arriveAt)
    .map((p) => ({ kind: "staff", p }));
  return [...agents, ...staff];
}

function peopleBlocker(
  s: GameState,
  from: Installation,
  to: Installation,
  ids: string[],
): string | null {
  if (!ids.length) return "Choose who goes.";
  const movable = new Map(movablePeople(s, from.id).map((x) => [x.p.id, x]));
  if (ids.some((id) => !movable.has(id))) return "Someone chosen is busy or not here.";
  if (occupantsAt(s, to.id) + ids.length > quartersOf(to)) return `${to.name} hasn't the beds.`;
  return null;
}

function move(s: GameState, ids: string[], toId: string, arriveAt: number, airlineFrom?: LatLon) {
  for (const p of [...s.agents, ...s.staff])
    if (ids.includes(p.id)) {
      p.baseId = toId;
      p.arriveAt = arriveAt;
      if (airlineFrom) p.airlineFrom = airlineFrom;
      else delete p.airlineFrom;
    }
}

// ----- Loading an aircraft at its base -----

/** Captives (by id) and armoury items to load from a base. */
export interface CargoPick {
  captives: string[];
  items?: Partial<Record<ItemId, number>>;
}

/** Who and what an aircraft at home would carry: people at the base (its crew and anyone riding
 *  along), and crates and captives from the base, against its capacity. */
export function loadBlocker(
  s: GameState,
  aircraftId: string,
  ids: string[],
  pick: CargoPick,
): string | null {
  const c = craftById(s, aircraftId);
  if (!c || isCraftDeployed(s, c)) return "The aircraft is away.";
  const base = readyBase(s, c.baseId);
  if (!base) return "Its base isn't ready.";
  const here = new Set([...movablePeople(s, base.id).map((x) => x.p.id), ...c.aboard]);
  if (ids.some((id) => !here.has(id))) return "Someone chosen is busy or not here.";
  // What's aboard already counts as at the base for this.
  const captives = new Set([
    ...(base.captives ?? []).map((x) => x.id),
    ...(c.cargo?.captives ?? []).map((x) => x.id),
  ]);
  if (pick.captives.some((id) => !captives.has(id))) return "That captive isn't here.";
  if (pick.captives.some((id) => questioning(s, id)))
    return "A captive chosen is being questioned.";
  for (const [x, n] of Object.entries(pick.items ?? {}) as [ItemId, number][])
    if (!Number.isInteger(n) || n < 0 || n > stockAt(base, x) + (c.cargo?.items?.[x] ?? 0))
      return `Not that many ${ITEMS[x].name.toLowerCase()}s in the armoury.`;
  const load =
    ids.length * LOAD.person +
    pick.captives.length * LOAD.captive +
    cargoLoad({ captives: [], items: pick.items ?? {} });
  if (load > capacityOf(c.kind)) return "Over capacity.";
  return null;
}

/** Sets who and what an aircraft at home carries: what was aboard goes back to the base first. */
export function loadAircraft(
  s: GameState,
  aircraftId: string,
  ids: string[],
  pick: CargoPick,
): string | null {
  const why = loadBlocker(s, aircraftId, ids, pick);
  if (why) return why;
  const c = craftById(s, aircraftId)!;
  const base = readyBase(s, c.baseId)!;
  // Back to the base, then aboard again.
  if (c.cargo) {
    for (const [x, n] of Object.entries(c.cargo.items ?? {}) as [ItemId, number][])
      addStock(base, x, n ?? 0);
    (base.captives ??= []).push(...c.cargo.captives);
    delete c.cargo;
  }
  for (const other of s.aircraft)
    if (other !== c) other.aboard = other.aboard.filter((id) => !ids.includes(id));
  c.aboard = [...ids];
  const items: Partial<Record<ItemId, number>> = {};
  for (const [x, n] of Object.entries(pick.items ?? {}) as [ItemId, number][])
    if (n > 0) {
      items[x] = n;
      addStock(base, x, -n);
    }
  const going = (base.captives ?? []).filter((x) => pick.captives.includes(x.id));
  base.captives = (base.captives ?? []).filter((x) => !pick.captives.includes(x.id));
  if (going.length || Object.keys(items).length)
    c.cargo = { captives: going, ...(Object.keys(items).length ? { items } : {}) };
  return null;
}

// ----- Airline -----

export function airlineDays(s: GameState, fromBaseId: string, toBaseId: string): number {
  const from = readyBase(s, fromBaseId),
    to = readyBase(s, toBaseId);
  if (!from || !to) return 0;
  return Math.max(1, Math.ceil((12 + distanceNm(from.pos, to.pos) / AIRLINE_KN) / 24));
}

export function airlineBlocker(
  s: GameState,
  fromBaseId: string,
  toBaseId: string,
  ids: string[],
): string | null {
  const from = readyBase(s, fromBaseId),
    to = readyBase(s, toBaseId);
  if (!from || !to) return "Choose a base.";
  if (from === to) return "They are already there.";
  const why = peopleBlocker(s, from, to, ids);
  if (why) return why;
  if (s.funds < ids.length * AIRLINE_FEE) return "Not enough funds.";
  return null;
}

/** Sends people by airline, unarmed. */
export function sendByAirline(
  s: GameState,
  fromBaseId: string,
  toBaseId: string,
  ids: string[],
): string | null {
  const why = airlineBlocker(s, fromBaseId, toBaseId, ids);
  if (why) return why;
  s.funds -= ids.length * AIRLINE_FEE;
  move(
    s,
    ids,
    toBaseId,
    s.time + airlineDays(s, fromBaseId, toBaseId) * DAY,
    readyBase(s, fromBaseId)!.pos,
  );
  addLog(
    s,
    `${ids.length} ${ids.length === 1 ? "person flies" : "people fly"} commercially from ${readyBase(s, fromBaseId)!.name} to ${readyBase(s, toBaseId)!.name}.`,
  );
  return null;
}

// ----- Courier -----

/** Per item sent by courier, and how long it takes (like the airline). */
export const COURIER_FEE = 150;

export function courierBlocker(
  s: GameState,
  fromBaseId: string,
  toBaseId: string,
  items: Partial<Record<ItemId, number>>,
): string | null {
  const from = readyBase(s, fromBaseId),
    to = readyBase(s, toBaseId);
  if (!from || !to) return "Choose a base.";
  if (from === to) return "It is already there.";
  if (!countRooms(to, "storage")) return `${to.name} has no storage to take it.`;
  const n = itemCount(items);
  if (!n) return "Choose what to send.";
  const full = storageBlocker(s, to, itemsSpace(items));
  if (full) return full;
  for (const [x, k] of Object.entries(items) as [ItemId, number][]) {
    if (!ITEMS[x].courier) return `${ITEMS[x].name}s can't go by courier.`;
    if (!Number.isInteger(k) || k < 0 || k > stockAt(from, x))
      return `Not that many ${ITEMS[x].name.toLowerCase()}s here.`;
  }
  if (s.funds < n * COURIER_FEE) return "Not enough funds.";
  return null;
}

export function sendByCourier(
  s: GameState,
  fromBaseId: string,
  toBaseId: string,
  items: Partial<Record<ItemId, number>>,
): string | null {
  const why = courierBlocker(s, fromBaseId, toBaseId, items);
  if (why) return why;
  const from = readyBase(s, fromBaseId)!;
  const sent: Partial<Record<ItemId, number>> = {};
  for (const [x, n] of Object.entries(items) as [ItemId, number][])
    if (n > 0) {
      sent[x] = n;
      addStock(from, x, -n);
    }
  s.funds -= itemCount(sent) * COURIER_FEE;
  (s.shipments ??= []).push({
    id: `ship-${s.nextId++}`,
    toBaseId,
    arriveAt: s.time + airlineDays(s, fromBaseId, toBaseId) * DAY,
    items: sent,
  });
  addLog(
    s,
    `${itemCount(sent)} items go by courier from ${from.name} to ${readyBase(s, toBaseId)!.name}.`,
  );
  return null;
}

// ----- Arrivals -----

export function hourlyTransfers(s: GameState) {
  for (const a of s.agents) if (a.arriveAt && a.arriveAt <= s.time) delete a.arriveAt;
  for (const p of s.staff) if (p.arriveAt && p.arriveAt <= s.time) delete p.arriveAt;
  for (const x of [...(s.shipments ?? [])]) {
    if (x.arriveAt > s.time) continue;
    s.shipments = s.shipments!.filter((y) => y !== x);
    const to = installationById(s, x.toBaseId);
    if (!to) continue; // the base is gone, and the parcel with it
    for (const [k, n] of Object.entries(x.aircraft ?? {}) as [AircraftKind, number][]) {
      for (let i = 0; i < (n ?? 0); i++) acquireAircraft(s, to.id, k, true);
      if (n)
        addLog(
          s,
          `${n === 1 ? "A" : n} ${AIRCRAFT[k].name.toLowerCase()}${n === 1 ? "" : "s"} land${n === 1 ? "s" : ""} at ${to.name}, ours now.`,
          "good",
        );
    }
    if (!itemCount(x.items)) continue;
    for (const [k, n] of Object.entries(x.items) as [ItemId, number][]) addStock(to, k, n ?? 0);
    addLog(
      s,
      x.darkWeb
        ? `A dark-web parcel arrives at ${to.name}: ${itemCount(x.items)} item${itemCount(x.items) === 1 ? "" : "s"} to the armoury.`
        : `A courier delivers ${itemCount(x.items)} items to ${to.name}.`,
      x.darkWeb ? "good" : undefined,
    );
  }
}

/** On landing at a base: crates to the armoury, captives to the cells kept for them. Returns what was unloaded. */
export function unloadCargo(s: GameState, c: Aircraft, base: Installation): string[] {
  const cargo = c.cargo;
  delete c.cargo; // first, so the cells kept for these captives are free again
  if (!cargo) return [];
  const out: string[] = [];
  for (const [x, n] of Object.entries(cargo.items ?? {}) as [ItemId, number][])
    addStock(base, x, n ?? 0);
  if (itemCount(cargo.items)) out.push(`${itemCount(cargo.items)} items to the armoury`);
  let hers = false;
  for (const x of cargo.captives) {
    if (freeCells(base, s) > 0) {
      (base.captives ??= []).push(x);
      out.push(`a captive ${x.kind} to the cells`);
      if (x.kind === "vampire" && x.bloodline === AGNES) hers = true;
    } else addLog(s, `No cell for the ${x.kind} aboard ${c.name}: released.`, "bad");
  }
  if (cargo.devices?.length) {
    (base.devices ??= []).push(...cargo.devices);
    out.push("seized devices for DOMEX");
  }
  if (Object.keys(cargo.items ?? {}).some((x) => sampleOf(x)?.house === AGNES)) hers = true;
  if (out.length) addLog(s, `${c.name} unloads at ${base.name}: ${out.join(", ")}.`);
  // Her tissue, or one of hers alive, is home: she will come for it.
  if (hers) tissueHome(s, AGNES);
  return out;
}
