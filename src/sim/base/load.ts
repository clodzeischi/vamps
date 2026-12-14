// What an aircraft carries (docs/design/base.md, cargo): people and captives in its seats, kit in its
// hold, a grid like a backpack's. A leaf module, so that the armoury (sim/people/equipment.ts) can
// weigh a jet's hold as well.
import { AMMO, CALIBRES, isAmmo } from "../../data/ammo";
import { AIRCRAFT } from "../../data/aircraft";
import { ITEMS, sampleOf, type ItemId } from "../../data/equipment";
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

/** How the player can have a hold put in order: `optimize` packs everything from the left, the gaps
 *  filled; `sort` lays like items together, each kind from the column after the last (gaps allowed). */
export type HoldOrder = "optimize" | "sort";
/** The order kinds are laid in by `sort`: weapons, armour, helmets, rounds, the rest; then by name. */
const sortKey = (x: ItemId) =>
  ITEMS[x].slot === "weapon"
    ? 0
    : ITEMS[x].slot === "armour"
      ? 1
      : ITEMS[x].slot === "helmet"
        ? 2
        : isAmmo(x)
          ? 3
          : 4;
/** The hold's places in that order, or null if it can't be done (a piece would find no room). */
export function arrangedSpots(
  a: Fit,
  items: Partial<Record<ItemId, number>> | undefined,
  order: HoldOrder,
): HoldSpot[] | null {
  const [w, h] = holdOf(a);
  const solid = Object.fromEntries(
    Object.entries(items ?? {}).filter(([x]) => inHold(x as ItemId)),
  ) as Partial<Record<ItemId, number>>;
  const pieces = piecesOf(solid);
  if (order === "optimize") {
    const packed = packGrid<Piece>(pieces, w, h, [], true);
    return packed.left.length ? null : spotsOf(packed.laid);
  }
  const kinds = [...new Set(pieces.map((p) => p.item))].sort(
    (x, y) => sortKey(x) - sortKey(y) || ITEMS[x].name.localeCompare(ITEMS[y].name),
  );
  const laid: Laid[] = [];
  let start = 0;
  for (const kind of kinds) {
    const group = pieces
      .filter((p) => p.item === kind)
      .sort((p, q) => (q.count ?? 1) - (p.count ?? 1));
    const [iw, ih] = sizeOf(kind);
    let right = start;
    for (const p of group) {
      // From the kind's first column, column by column; failing that, any gap to the left of it.
      let spot: [number, number] | null = null;
      for (const from of [start, 0])
        for (let x = from; x + iw <= w && !spot; x++)
          for (let y = 0; y + ih <= h && !spot; y++)
            if (!laid.some((l) => overlaps(l, x, y, iw, ih))) spot = [x, y];
      if (!spot) return null;
      laid.push({ p, x: spot[0], y: spot[1] });
      if (spot[0] >= start) right = Math.max(right, spot[0] + iw);
    }
    start = right;
  }
  return spotsOf(laid);
}

/** What a piece of `item` dropped at a cell of the hold lands on: nothing (null), the one crate it
 *  covers, or "blocked" (off the edge, or over more than one). */
export function landing(
  a: Fit,
  items: Partial<Record<ItemId, number>> | undefined,
  item: ItemId,
  at: { x: number; y: number },
): HoldSpot | null | "blocked" {
  const [w, h] = holdOf(a),
    [iw, ih] = sizeOf(item);
  if (at.x < 0 || at.y < 0 || at.x + iw > w || at.y + ih > h) return "blocked";
  const hit = packHold(a, items).laid.filter((l) => overlaps(l, at.x, at.y, iw, ih));
  if (!hit.length) return null;
  return hit.length === 1 ? { item: hit[0]!.p.item, x: hit[0]!.x, y: hit[0]!.y } : "blocked";
}
/** Whether these items all fit in the hold with pieces at these places first. */
export const fitsWith = (
  a: Fit,
  items: Partial<Record<ItemId, number>> | undefined,
  spots: readonly HoldSpot[],
) => !packHold(a, items, spots).left.length;
