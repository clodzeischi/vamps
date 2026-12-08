// What an aircraft carries (docs/design/base.md, cargo): people and captives in its seats, kit in its
// hold, a grid like a backpack's. A leaf module, so that the armoury (sim/people/equipment.ts) can
// weigh a jet's hold as well.
import { AMMO, CALIBRES, isAmmo } from "../../data/ammo";
import { AIRCRAFT } from "../../data/aircraft";
import { sampleOf, type ItemId } from "../../data/equipment";
import { packGrid, piecesOf, sizeOf, type Piece } from "../people/inventory";
import type { Aircraft, Cargo, HoldSpot } from "../core/state";

/** Seats each takes: a person one, a captive one. */
export const LOAD = { person: 1, captive: 1 };
/** Items in a load: rounds count by the box (a batch), the rest one each. */
export const itemCount = (items: Partial<Record<ItemId, number>> | undefined) =>
  (Object.entries(items ?? {}) as [ItemId, number][]).reduce(
    (t: number, [x, n]) =>
      t + (isAmmo(x) ? Math.ceil((n ?? 0) / CALIBRES[AMMO[x].calibre].batch) : (n ?? 0)),
    0,
  );

/** What a jet's seats and hold are worked out from: its kind, how many seats are cargo space, and
 *  where the player put its crates. */
type Fit = Pick<Aircraft, "kind" | "cargoSeats"> & { cargo?: Pick<Cargo, "laid"> };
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
type Laid = { p: Piece; x: number; y: number };
const overlaps = (a: Laid, x: number, y: number, w: number, h: number) => {
  const [aw, ah] = sizeOf(a.p.item);
  return a.x < x + w && x < a.x + aw && a.y < y + h && y < a.y + ah;
};
/** Whether a piece of `item` lies whole in the hold at (x, y), clear of the others. */
export function spotClear(a: Fit, laid: readonly Laid[], item: ItemId, x: number, y: number) {
  const [w, h] = holdOf(a),
    [iw, ih] = sizeOf(item);
  return (
    x >= 0 && y >= 0 && x + iw <= w && y + ih <= h && !laid.some((l) => overlaps(l, x, y, iw, ih))
  );
}
/** A hold's items as they lie in it, rounds by the stack, and what wouldn't fit: each piece where the
 *  player put it (`spots`, the hold's own by default) if that place is still clear, the rest packed
 *  into the gaps. */
export function packHold(
  a: Fit,
  items: Partial<Record<ItemId, number>> | undefined,
  spots: readonly HoldSpot[] = a.cargo?.laid ?? [],
) {
  const [w, h] = holdOf(a);
  const solid = Object.fromEntries(
    Object.entries(items ?? {}).filter(([x]) => inHold(x as ItemId)),
  ) as Partial<Record<ItemId, number>>;
  const rest = piecesOf(solid);
  const placed: Laid[] = [];
  for (const sp of spots) {
    const i = rest.findIndex((p) => p.item === sp.item);
    if (i < 0 || !spotClear(a, placed, sp.item, sp.x, sp.y)) continue;
    placed.push({ p: rest[i]!, x: sp.x, y: sp.y });
    rest.splice(i, 1);
  }
  const packed = packGrid<Piece>(rest, w, h, placed);
  return { laid: [...placed, ...packed.laid], left: packed.left };
}
/** The places of pieces as laid, to keep. */
export const spotsOf = (laid: readonly Laid[]): HoldSpot[] =>
  laid.map((l) => ({ item: l.p.item, x: l.x, y: l.y }));
/** Pins every crate where it lies now, so that what comes and goes later leaves the rest in place. */
export function pinHold(c: Aircraft) {
  if (!c.cargo) return;
  const spots = spotsOf(packHold(c, c.cargo.items).laid);
  if (spots.length) c.cargo.laid = spots;
  else delete c.cargo.laid;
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
