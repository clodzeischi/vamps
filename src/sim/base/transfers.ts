// Moving people and things between bases (docs/design/base.md): aboard one of
// our aircraft (loaded at a base, then flown wherever: sim/missions/flight.ts),
// by airline (a fee a head, no aircraft needed), or crates by courier. On
// landing at a base an aircraft sets down captives to the cells, seized devices
// for DOMEX and tissue samples for the lab (her tissue home starts her clock);
// the kit stays in its hold for the next mission (user).
import { itemsSpace, storageBlocker } from "./storage";
import { countRooms } from "./building";
import { AIRCRAFT, type AircraftKind } from "../../data/aircraft";
import { ITEMS, sampleOf, type ItemId } from "../../data/equipment";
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
  staffAway,
  craftById,
  installationById,
  readyBase,
} from "../core/state";
import type { LatLon } from "../core/time";
import { DAY } from "../core/time";

export {
  LOAD,
  itemCount,
  cargoSeatsOf,
  seatsOf,
  seatsTaken,
  seatsLeft,
  holdOf,
  holdFits,
  holdCells,
  packHold,
  type HoldOrder,
} from "./load";
import {
  LOAD,
  arrangedSpots,
  type HoldOrder,
  cargoSeatsOf,
  emptyColumns,
  itemCount,
  seatsOf,
  seatsTaken,
  holdFits,
  holdOf,
  inHold,
  packHold,
  pinHold,
  spotClear,
  spotsOf,
} from "./load";
import type { HoldSpot } from "../core/state";
import { sizeOf } from "../people/inventory";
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
    .filter((p) => p.baseId === baseId && !staffAway(s, p))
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
  if (ids.length * LOAD.person + pick.captives.length * LOAD.captive > seatsOf(c))
    return "Not enough seats.";
  if (!holdFits(c, pick.items)) return "It doesn't fit in the hold.";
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
  const laid = c.cargo?.laid;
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
    c.cargo = {
      captives: going,
      ...(Object.keys(items).length ? { items } : {}),
      ...(laid ? { laid } : {}),
    };
  pinHold(c);
  return null;
}

// One change at a time, as the jet's sheet makes them (each is a whole load, checked as one).

/** What's aboard an aircraft now, as a load. */
const loadNow = (c: Aircraft) => ({
  ids: [...c.aboard],
  pick: {
    captives: (c.cargo?.captives ?? []).map((x) => x.id),
    items: { ...(c.cargo?.items ?? {}) },
  } satisfies CargoPick,
});

/** Someone at the base boards, or someone aboard gets off. */
export function boardBlocker(s: GameState, aircraftId: string, personId: string) {
  const c = craftById(s, aircraftId);
  if (!c) return "No such aircraft.";
  // One jet at a time: someone aboard another gets off it there first (dispatch, which sets a
  // whole crew with loadAircraft, still takes them across).
  const other = s.aircraft.find((x) => x !== c && x.aboard.includes(personId));
  if (other) return `Aboard ${other.name}: off it first.`;
  const { ids, pick } = loadNow(c);
  const next = ids.includes(personId) ? ids.filter((x) => x !== personId) : [...ids, personId];
  return loadBlocker(s, aircraftId, next, pick);
}
export function toggleAboard(s: GameState, aircraftId: string, personId: string) {
  const why = boardBlocker(s, aircraftId, personId);
  if (why) return why;
  const { ids, pick } = loadNow(craftById(s, aircraftId)!);
  const next = ids.includes(personId) ? ids.filter((x) => x !== personId) : [...ids, personId];
  return loadAircraft(s, aircraftId, next, pick);
}

/** A captive from the cells is carried aboard, or one aboard goes back to them. */
export function captiveBlocker(s: GameState, aircraftId: string, captiveId: string) {
  const c = craftById(s, aircraftId);
  if (!c) return "No such aircraft.";
  const { ids, pick } = loadNow(c);
  const caps = pick.captives.includes(captiveId)
    ? pick.captives.filter((x) => x !== captiveId)
    : [...pick.captives, captiveId];
  return loadBlocker(s, aircraftId, ids, { ...pick, captives: caps });
}
export function toggleCaptive(s: GameState, aircraftId: string, captiveId: string) {
  const why = captiveBlocker(s, aircraftId, captiveId);
  if (why) return why;
  const { ids, pick } = loadNow(craftById(s, aircraftId)!);
  const caps = pick.captives.includes(captiveId)
    ? pick.captives.filter((x) => x !== captiveId)
    : [...pick.captives, captiveId];
  return loadAircraft(s, aircraftId, ids, { ...pick, captives: caps });
}

/** `n` of an item from the base's armoury into the hold (negative: from the hold back to the armoury). */
/** A cell of the hold: where a piece lies, or where one is dropped. */
export type HoldCell = { x: number; y: number };
/** The hold's places with a piece added at `at` (into it), or the piece at `at` taken away (out). */
function spotsWith(c: Aircraft, item: ItemId, n: number, at: HoldCell): HoldSpot[] {
  const spots = spotsOf(packHold(c, c.cargo?.items).laid);
  if (n > 0) return [{ item, ...at }, ...spots];
  const i = spots.findIndex((p) => p.item === item && p.x === at.x && p.y === at.y);
  return i < 0 ? spots : spots.filter((_, k) => k !== i);
}

/** Into the hold (`n` > 0) or out of it: why not, or null. `at`: the cell it's dropped on, or lifted from. */
export function stowBlocker(
  s: GameState,
  aircraftId: string,
  item: ItemId,
  n: number,
  at?: HoldCell,
) {
  const c = craftById(s, aircraftId);
  if (!c) return "No such aircraft.";
  const { ids, pick } = loadNow(c);
  const k = (pick.items[item] ?? 0) + n;
  if (k < 0) return "Not that many aboard.";
  if (at && n > 0 && inHold(item)) {
    if (!spotClear(c, packHold(c, c.cargo?.items).laid, item, at.x, at.y)) return "No room there.";
    if (packHold(c, { ...pick.items, [item]: k }, spotsWith(c, item, n, at)).left.length)
      return "It doesn't fit in the hold.";
  }
  return loadBlocker(s, aircraftId, ids, { ...pick, items: { ...pick.items, [item]: k } });
}
export function stow(s: GameState, aircraftId: string, item: ItemId, n: number, at?: HoldCell) {
  const why = stowBlocker(s, aircraftId, item, n, at);
  if (why) return why;
  const c = craftById(s, aircraftId)!;
  const spots = at ? spotsWith(c, item, n, at) : null;
  const { ids, pick } = loadNow(c);
  const items = { ...pick.items, [item]: (pick.items[item] ?? 0) + n };
  if (!items[item]) delete items[item];
  if (spots && c.cargo) c.cargo.laid = spots;
  const err = loadAircraft(s, aircraftId, ids, { ...pick, items });
  if (!err && spots && c.cargo) {
    c.cargo.laid = spots;
    pinHold(c);
  }
  return err;
}

/** Moving a crate within the hold, from where it lies to another cell: why not, or null. */
/** Its team is fighting (or the operation is under way) right now. */
const craftInBattle = (s: GameState, c: { id: string }) =>
  s.missions.some((m) => m.craftIds.includes(c.id) && (m.option || m.battle));
/** Where a crate lifted from `from` and dropped at `to` would go: its new place, and the one crate
 *  it lands on, if any, which takes the lifted one's old place (a swap); null if it can't. */
function holdDrop(c: Aircraft, from: HoldCell, to: HoldCell) {
  const laid = packHold(c, c.cargo?.items).laid;
  const piece = laid.find((l) => l.x === from.x && l.y === from.y);
  if (!piece) return "Nothing there.";
  const others = laid.filter((l) => l !== piece);
  if (spotClear(c, others, piece.p.item, to.x, to.y)) return { laid, piece, other: null };
  // Onto one other crate: the two change places, if each fits where the other was.
  const [w, h] = sizeOf(piece.p.item);
  const hit = others.filter((l) => {
    const [lw, lh] = sizeOf(l.p.item);
    return l.x < to.x + w && to.x < l.x + lw && l.y < to.y + h && to.y < l.y + lh;
  });
  if (hit.length !== 1) return "No room there.";
  const other = hit[0]!;
  const rest = others.filter((l) => l !== other);
  const moved = { ...piece, x: other.x, y: other.y };
  if (!spotClear(c, rest, piece.p.item, other.x, other.y)) return "No room there.";
  if (!spotClear(c, [...rest, moved], other.p.item, piece.x, piece.y)) return "No room there.";
  return { laid, piece, other };
}
export function holdMoveBlocker(s: GameState, aircraftId: string, from: HoldCell, to: HoldCell) {
  const c = craftById(s, aircraftId);
  if (!c) return "No such aircraft.";
  // Rearranging what's already aboard is allowed anywhere: room made in the field, to swap kit.
  if (craftInBattle(s, c)) return "Not during the fight.";
  const d = holdDrop(c, from, to);
  return typeof d === "string" ? d : null;
}
/** Moves a crate within the hold; dropped on another crate, the two change places (user). */
export function moveInHold(s: GameState, aircraftId: string, from: HoldCell, to: HoldCell) {
  const why = holdMoveBlocker(s, aircraftId, from, to);
  if (why) return why;
  const c = craftById(s, aircraftId)!;
  const d = holdDrop(c, from, to);
  if (typeof d === "string") return d;
  // The swapped crate takes the lifted one's old place; the lifted one, the swapped one's.
  const there = d.other ? { x: d.other.x, y: d.other.y } : to;
  c.cargo!.laid = d.laid.map((l) =>
    l === d.piece
      ? { item: l.p.item, ...there }
      : l === d.other
        ? { item: l.p.item, x: d.piece.x, y: d.piece.y }
        : { item: l.p.item, x: l.x, y: l.y },
  );
  pinHold(c);
  return null;
}

/** Why the hold can't be put in order now, or null. */
export function arrangeBlocker(s: GameState, aircraftId: string, order: HoldOrder) {
  const c = craftById(s, aircraftId);
  if (!c) return "No such aircraft.";
  if (craftInBattle(s, c)) return "Not during the fight.";
  if (!packHold(c, c.cargo?.items).laid.length) return "The hold is empty.";
  return arrangedSpots(c, c.cargo?.items, order) ? null : "It won't pack any other way.";
}
/** Puts the hold in order: packed from the left (optimize), or like with like (sort). */
export function arrangeHold(s: GameState, aircraftId: string, order: HoldOrder) {
  const why = arrangeBlocker(s, aircraftId, order);
  if (why) return why;
  const c = craftById(s, aircraftId)!;
  c.cargo!.laid = arrangedSpots(c, c.cargo?.items, order)!;
  pinHold(c);
  return null;
}
/** As many of an item as the hold takes, up to `n` (by the stack for rounds): how many that is. */
export function stowMost(s: GameState, aircraftId: string, item: ItemId, n: number): number {
  const c = craftById(s, aircraftId);
  const base = c && readyBase(s, c.baseId);
  if (!c || !base) return 0;
  let lo = 0,
    hi = Math.min(n, stockAt(base, item));
  // The most that fits: fitting only gets harder with more.
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (stowBlocker(s, aircraftId, item, mid)) hi = mid - 1;
    else lo = mid;
  }
  return lo;
}

// ----- Seats and cargo space -----

/** Why a jet can't have `cargoSeats` of its seats taken out for cargo space (or put back), or null.
 *  Only in its hangar; a seat comes out only if one is free, and goes back only where the hold has a
 *  seat's width of empty columns. */
export function refitBlocker(s: GameState, aircraftId: string, cargoSeats: number): string | null {
  const c = craftById(s, aircraftId);
  if (!c) return "No such aircraft.";
  if (isCraftDeployed(s, c)) return "Only in its hangar are seats taken out or put back.";
  if (!Number.isInteger(cargoSeats) || cargoSeats < 0 || cargoSeats > AIRCRAFT[c.kind].seats)
    return cargoSeats < 0 ? "Every seat is fitted." : "Every seat is out.";
  const next = { kind: c.kind, cargoSeats };
  if (seatsTaken(c) > seatsOf(next)) return "Every seat is taken.";
  const fewer = cargoSeatsOf(c) - cargoSeats;
  if (fewer > 0 && emptyColumns(c, c.cargo?.items) < fewer * AIRCRAFT[c.kind].seatCells[0])
    return `The hold needs ${AIRCRAFT[c.kind].seatCells[0]} empty columns.`;
  return null;
}
/** Takes seats out (the hold grows on the right) or puts them back: the hold loses empty columns,
 *  the rightmost first, and what lies beyond them closes up, as it was arranged. */
export function refitSeats(s: GameState, aircraftId: string, cargoSeats: number): string | null {
  const why = refitBlocker(s, aircraftId, cargoSeats);
  if (why) return why;
  const c = craftById(s, aircraftId)!;
  const fewer = cargoSeatsOf(c) - cargoSeats;
  if (fewer > 0 && c.cargo) {
    const laid = packHold(c, c.cargo.items).laid;
    const used = new Set<number>();
    for (const l of laid) for (let x = l.x; x < l.x + sizeOf(l.p.item)[0]; x++) used.add(x);
    const gone: number[] = [];
    for (
      let x = holdOf(c)[0] - 1;
      x >= 0 && gone.length < fewer * AIRCRAFT[c.kind].seatCells[0];
      x--
    )
      if (!used.has(x)) gone.push(x);
    c.cargo.laid = spotsOf(laid).map((p) => ({
      ...p,
      x: p.x - gone.filter((g) => g < p.x).length,
    }));
  }
  c.cargoSeats = cargoSeats;
  pinHold(c);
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

/**
 * On landing at a base: captives to the cells kept for them, seized devices for DOMEX, tissue
 * samples to the lab. The kit (everything else in crates) stays in the hold, where it lies, for
 * the next mission (user): it comes off only when dragged to the armoury. Returns what was unloaded.
 */
export function unloadCargo(s: GameState, c: Aircraft, base: Installation): string[] {
  const cargo = c.cargo;
  if (!cargo) return [];
  const samples = (Object.entries(cargo.items ?? {}) as [ItemId, number][]).filter(
    ([x, n]) => n && sampleOf(x),
  );
  const kit = Object.fromEntries(
    (Object.entries(cargo.items ?? {}) as [ItemId, number][]).filter(([x, n]) => n && !sampleOf(x)),
  ) as Cargo["items"];
  // The captives off first, so the cells kept for them are free again; the kit stays as laid.
  if (itemCount(kit))
    c.cargo = { captives: [], items: kit, ...(cargo.laid ? { laid: cargo.laid } : {}) };
  else delete c.cargo;
  const out: string[] = [];
  for (const [x, n] of samples) addStock(base, x, n);
  const tissue = samples.reduce((t, [, n]) => t + n, 0);
  if (tissue) out.push(`${tissue} tissue sample${tissue === 1 ? "" : "s"} to the lab`);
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
  if (samples.some(([x]) => sampleOf(x)?.house === AGNES)) hers = true;
  if (out.length) addLog(s, `${c.name} unloads at ${base.name}: ${out.join(", ")}.`);
  // Her tissue, or one of hers alive, is home: she will come for it.
  if (hers) tissueHome(s, AGNES);
  return out;
}
