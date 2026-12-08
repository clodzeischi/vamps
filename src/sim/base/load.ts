// What an aircraft carries (docs/design/base.md, cargo): people and captives in its seats, kit in its
// hold, a grid like a backpack's. A leaf module, so that the armoury (sim/people/equipment.ts) can
// weigh a jet's hold as well.
import { AMMO, CALIBRES, isAmmo } from "../../data/ammo";
import { AIRCRAFT } from "../../data/aircraft";
import { sampleOf, type ItemId } from "../../data/equipment";
import { packGrid, piecesOf, sizeOf, type Piece } from "../people/inventory";
import type { Aircraft } from "../core/state";

/** Seats each takes: a person one, a captive one. */
export const LOAD = { person: 1, captive: 1 };
/** Items in a load: rounds count by the box (a batch), the rest one each. */
export const itemCount = (items: Partial<Record<ItemId, number>> | undefined) =>
  (Object.entries(items ?? {}) as [ItemId, number][]).reduce(
    (t: number, [x, n]) =>
      t + (isAmmo(x) ? Math.ceil((n ?? 0) / CALIBRES[AMMO[x].calibre].batch) : (n ?? 0)),
    0,
  );

/** What a jet's seats and hold are worked out from: its kind, and how many seats are cargo space. */
type Fit = Pick<Aircraft, "kind" | "cargoSeats">;
/** Seats taken out for cargo space (the kind's usual number if never changed). */
export const cargoSeatsOf = (a: Fit) => a.cargoSeats ?? AIRCRAFT[a.kind].cargoSeats;
/** Seats fitted: the kind's seats, less those taken out for cargo. */
export const seatsOf = (a: Fit) => AIRCRAFT[a.kind].seats - cargoSeatsOf(a);
/** Seats taken: everyone aboard, captives too. */
export const seatsTaken = (a: Pick<Aircraft, "aboard" | "cargo">) =>
  a.aboard.length * LOAD.person + (a.cargo?.captives.length ?? 0) * LOAD.captive;
export const seatsLeft = (a: Fit & Pick<Aircraft, "aboard" | "cargo">) =>
  seatsOf(a) - seatsTaken(a);

/** The hold's grid, width and height in cells: each seat taken out gives a block of cells. */
export const holdOf = (a: Fit): [number, number] => {
  const [w, h] = AIRCRAFT[a.kind].seatCells;
  return [w * cargoSeatsOf(a), h];
};
/** What takes room in a hold: tissue samples ride in their cold box, and weigh nothing. */
export const inHold = (x: ItemId) => !sampleOf(x);
/** A hold's items as they'd lie in it: each at its place, rounds by the stack; and what wouldn't fit. */
export function packHold(a: Fit, items: Partial<Record<ItemId, number>> | undefined) {
  const [w, h] = holdOf(a);
  const solid = Object.fromEntries(
    Object.entries(items ?? {}).filter(([x]) => inHold(x as ItemId)),
  ) as Partial<Record<ItemId, number>>;
  return packGrid<Piece>(piecesOf(solid), w, h);
}
/** Whether these items all fit in the kind's hold. */
export const holdFits = (a: Fit, items: Partial<Record<ItemId, number>> | undefined) =>
  !packHold(a, items).left.length;
/** Columns of the hold with nothing in them, as it's packed. */
export function emptyColumns(a: Fit, items: Partial<Record<ItemId, number>> | undefined) {
  const [w] = holdOf(a);
  const used = new Set<number>();
  for (const l of packHold(a, items).laid)
    for (let x = l.x; x < l.x + sizeOf(l.p.item)[0]; x++) used.add(x);
  return w - used.size;
}
/** Cells taken in a hold, of all of them. */
export function holdCells(a: Fit, items: Partial<Record<ItemId, number>> | undefined) {
  const [w, h] = holdOf(a);
  const used = packHold(a, items).laid.reduce((t, l) => {
    const [iw, ih] = sizeOf(l.p.item);
    return t + iw * ih;
  }, 0);
  return { used, total: w * h };
}
