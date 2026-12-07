// What an aircraft carries (docs/design/base.md, cargo): people and captives in its seats, kit in its
// hold, a grid like a backpack's. A leaf module, so that the armoury (sim/people/equipment.ts) can
// weigh a jet's hold as well.
import { AMMO, CALIBRES, isAmmo } from "../../data/ammo";
import { AIRCRAFT, type AircraftKind } from "../../data/aircraft";
import { sampleOf, type ItemId } from "../../data/equipment";
import { packGrid, piecesOf, sizeOf, type Piece } from "../people/inventory";
import type { Aircraft } from "../core/state";

/** Seats each takes: a person one, a captive two (a stretcher). */
export const LOAD = { person: 1, captive: 2 };
/** Items in a load: rounds count by the box (a batch), the rest one each. */
export const itemCount = (items: Partial<Record<ItemId, number>> | undefined) =>
  (Object.entries(items ?? {}) as [ItemId, number][]).reduce(
    (t: number, [x, n]) =>
      t + (isAmmo(x) ? Math.ceil((n ?? 0) / CALIBRES[AMMO[x].calibre].batch) : (n ?? 0)),
    0,
  );

export const seatsOf = (kind: AircraftKind) => AIRCRAFT[kind].seats;
/** Seats taken: everyone aboard, and two a captive. */
export const seatsTaken = (a: Pick<Aircraft, "aboard" | "cargo">) =>
  a.aboard.length * LOAD.person + (a.cargo?.captives.length ?? 0) * LOAD.captive;
export const seatsLeft = (a: Pick<Aircraft, "kind" | "aboard" | "cargo">) =>
  seatsOf(a.kind) - seatsTaken(a);

/** The hold's grid: width and height in cells. */
export const holdOf = (kind: AircraftKind) => AIRCRAFT[kind].hold;
/** What takes room in a hold: tissue samples ride in their cold box, and weigh nothing. */
export const inHold = (x: ItemId) => !sampleOf(x);
/** A hold's items as they'd lie in it: each at its place, rounds by the stack; and what wouldn't fit. */
export function packHold(kind: AircraftKind, items: Partial<Record<ItemId, number>> | undefined) {
  const [w, h] = holdOf(kind);
  const solid = Object.fromEntries(
    Object.entries(items ?? {}).filter(([x]) => inHold(x as ItemId)),
  ) as Partial<Record<ItemId, number>>;
  return packGrid<Piece>(piecesOf(solid), w, h);
}
/** Whether these items all fit in the kind's hold. */
export const holdFits = (kind: AircraftKind, items: Partial<Record<ItemId, number>> | undefined) =>
  !packHold(kind, items).left.length;
/** Cells taken in a hold, of all of them. */
export function holdCells(kind: AircraftKind, items: Partial<Record<ItemId, number>> | undefined) {
  const [w, h] = holdOf(kind);
  const used = packHold(kind, items).laid.reduce((t, l) => {
    const [iw, ih] = sizeOf(l.p.item);
    return t + iw * ih;
  }, 0);
  return { used, total: w * h };
}
