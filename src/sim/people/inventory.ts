// The agent's inventory as a grid (docs/design/inventory.md), Paradise
// Cracked style: a weapon in the hand, armour and head gear worn, two 2 × 2
// pockets and a 4 × 5 backpack. Every item takes width × height cells (long
// things stand upright). Pure functions over a Gear: the base (with the
// armoury) and the battle (with time units and the floor) wrap them.
import { ITEMS, type ItemId, type Slot } from "../../data/equipment";
import { AMMO, CALIBRES, isAmmo, type AmmoId } from "../../data/ammo";
import { WEAPONS } from "../../tactical/rules";

export type Container = "pocket0" | "pocket1" | "pack";
export const CONTAINERS: Record<Container, { w: number; h: number; name: string }> = {
  pocket0: { w: 2, h: 2, name: "Left pocket" },
  pocket1: { w: 2, h: 2, name: "Right pocket" },
  pack: { w: 4, h: 5, name: "Backpack" },
};
const CONTAINER_IDS = Object.keys(CONTAINERS) as Container[];
/** Worn places: one item each. */
export type WornSlot = Exclude<Slot, "carried">;
export const WORN: WornSlot[] = ["weapon", "armour", "head"];

/** Something in a pocket or the backpack, its top-left cell at (x, y). */
export interface Stowed {
  item: ItemId;
  in: Container;
  x: number;
  y: number;
  /** A gun put away: rounds in it (with `loaded`); a kit: uses left. */
  ammo?: number;
  /** A stack of rounds (data/ammo.ts): how many. */
  count?: number;
  /** A gun put away: the type of round in it. */
  loaded?: AmmoId;
}

/** An agent's loadout. */
export interface Gear {
  /** In the hand (none: a knife). */
  weapon?: ItemId;
  /** Rounds in the hand weapon (none: empty). */
  ammo?: number;
  /** The type of round in the hand weapon. */
  loaded?: AmmoId;
  armour?: ItemId;
  /** On the head: optics or UAS goggles. */
  head?: ItemId;
  stowed: Stowed[];
}

/** A place in the inventory: a worn slot, or a cell of a container. */
export type Place = { slot: WornSlot } | { in: Container; x: number; y: number };

export const emptyGear = (): Gear => ({ stowed: [] });
export const sizeOf = (item: ItemId) => ITEMS[item].size;
export const cloneGear = (g: Gear): Gear => ({ ...g, stowed: g.stowed.map((x) => ({ ...x })) });
export const samePlace = (a: Place, b: Place) =>
  "slot" in a
    ? "slot" in b && a.slot === b.slot
    : !("slot" in b) && a.in === b.in && a.x === b.x && a.y === b.y;

/** Every item an agent has, worn and carried. */
export const allItems = (g: Gear): ItemId[] => [
  ...WORN.map((s) => g[s]).filter((x): x is ItemId => !!x),
  ...g.stowed.map((x) => x.item),
];
/** How many of an item an agent has: rounds for a stack, else items. */
export const countOf = (g: Gear, item: ItemId) =>
  (WORN.some((s) => g[s] === item) ? WORN.filter((s) => g[s] === item).length : 0) +
  g.stowed.filter((x) => x.item === item).reduce((n, x) => n + (x.count ?? 1), 0);

// ---------------------------------------------------------------------------
// Stacks of rounds (docs/design/inventory.md, Ammunition)

/** Most rounds of this type in one stack. */
export const stackCap = (item: ItemId) => (isAmmo(item) ? CALIBRES[AMMO[item].calibre].stack : 1);
/** What a Shift-drag splits off a stack of `count`: the remainder over the calibre's step (all of a step). */
export function splitOff(item: ItemId, count: number): number {
  if (!isAmmo(item)) return count;
  const step = CALIBRES[AMMO[item].calibre].split;
  return count % step || Math.min(step, count);
}
/** The calibre a hand weapon item takes, if any. */
export const calibreOf = (weapon: ItemId | undefined) =>
  weapon && ITEMS[weapon].weapon ? WEAPONS[ITEMS[weapon].weapon!].calibre : undefined;
/** Rounds a hand weapon item holds when full. */
export const clipOf = (weapon: ItemId) =>
  ITEMS[weapon].weapon ? WEAPONS[ITEMS[weapon].weapon!].clip : 0;

/** What travels with an item when it moves: a gun's rounds and their type, a kit's uses, a stack's count. */
export interface Load {
  ammo?: number;
  count?: number;
  loaded?: AmmoId;
}
const loadOf = (x: Load): Load => ({
  ...(x.ammo !== undefined ? { ammo: x.ammo } : {}),
  ...(x.count !== undefined ? { count: x.count } : {}),
  ...(x.loaded !== undefined ? { loaded: x.loaded } : {}),
});

/** What's stowed over a cell. */
export function stowedAt(g: Gear, c: Container, x: number, y: number): Stowed | undefined {
  return g.stowed.find((s) => {
    const [w, h] = sizeOf(s.item);
    return s.in === c && x >= s.x && x < s.x + w && y >= s.y && y < s.y + h;
  });
}

/** Whether an item fits with its top-left at (x, y) of a container (`ignore`: a stowed item being moved). */
export function fits(
  g: Gear,
  item: ItemId,
  c: Container,
  x: number,
  y: number,
  ignore?: Stowed,
): boolean {
  const [w, h] = sizeOf(item);
  const box = CONTAINERS[c];
  if (x < 0 || y < 0 || x + w > box.w || y + h > box.h) return false;
  for (let dy = 0; dy < h; dy++)
    for (let dx = 0; dx < w; dx++) {
      const o = stowedAt(g, c, x + dx, y + dy);
      if (o && o !== ignore) return false;
    }
  return true;
}

/** The first spot an item fits, trying containers in order (pockets first), top to bottom. */
export function findSpot(
  g: Gear,
  item: ItemId,
  order: Container[] = CONTAINER_IDS,
): { in: Container; x: number; y: number } | null {
  for (const c of order) {
    const box = CONTAINERS[c];
    for (let y = 0; y < box.h; y++)
      for (let x = 0; x < box.w; x++) if (fits(g, item, c, x, y)) return { in: c, x, y };
  }
  return null;
}

/** Whether a worn slot takes this item. */
export const slotTakes = (slot: WornSlot, item: ItemId) =>
  ITEMS[item].slot === slot && item !== "knife";

/** What's at a place: a worn item, or the stowed item over that cell. */
export function itemAt(g: Gear, p: Place): ({ item: ItemId; stowed?: Stowed } & Load) | null {
  if ("slot" in p) {
    const item = g[p.slot];
    return item ? { item, ...(p.slot === "weapon" ? loadOf(g) : {}) } : null;
  }
  const s = stowedAt(g, p.in, p.x, p.y);
  return s ? { item: s.item, ...loadOf(s), stowed: s } : null;
}

/** Whether an item can go to a place (empty, or only `ignore` there). */
export function canPut(g: Gear, item: ItemId, p: Place, ignore?: Stowed): boolean {
  if (item === "knife") return false;
  if ("slot" in p) return slotTakes(p.slot, item) && !g[p.slot];
  return fits(g, item, p.in, p.x, p.y, ignore);
}

/** Takes the item at a place out (the place it's anchored at, for a stowed one). */
export function takeOut(g: Gear, p: Place): ({ item: ItemId; from: Place } & Load) | null {
  if ("slot" in p) {
    const item = g[p.slot];
    if (!item) return null;
    const load = p.slot === "weapon" ? loadOf(g) : {};
    delete g[p.slot];
    if (p.slot === "weapon") {
      delete g.ammo;
      delete g.loaded;
    }
    return { item, ...load, from: p };
  }
  const s = stowedAt(g, p.in, p.x, p.y);
  if (!s) return null;
  g.stowed = g.stowed.filter((x) => x !== s);
  return { item: s.item, ...loadOf(s), from: { in: s.in, x: s.x, y: s.y } };
}

/** Puts an item at a place (the caller checked it fits), with what travels with it. */
export function putIn(g: Gear, item: ItemId, p: Place, load: Load | number = {}) {
  const l: Load = typeof load === "number" ? { ammo: load } : load;
  if ("slot" in p) {
    g[p.slot] = item;
    if (p.slot === "weapon") {
      delete g.ammo;
      delete g.loaded;
      Object.assign(g, loadOf({ ammo: l.ammo, loaded: l.loaded }));
    }
    return;
  }
  g.stowed.push({ item, in: p.in, x: p.x, y: p.y, ...loadOf(l) });
}

/**
 * Loads the hand weapon from a stack: if it's empty, or holds the same type,
 * as many rounds as it takes (the rest stay). Returns the rounds loaded, or
 * why not.
 */
export function loadFrom(g: Gear, s: Stowed): number | string {
  if (!isAmmo(s.item) || !g.weapon) return "That doesn't go there.";
  if (calibreOf(g.weapon) !== AMMO[s.item].calibre) return "Wrong calibre.";
  const inGun = g.ammo ?? 0;
  if (inGun > 0 && g.loaded && g.loaded !== s.item)
    return "Another round is loaded: unload it first.";
  const n = Math.min(clipOf(g.weapon) - inGun, s.count ?? 1);
  if (n <= 0) return "It's full.";
  g.ammo = inGun + n;
  g.loaded = s.item;
  s.count = (s.count ?? 1) - n;
  if (s.count <= 0) g.stowed = g.stowed.filter((x) => x !== s);
  return n;
}

/**
 * Unloads the hand weapon: its rounds back as a stack (into one of the same
 * type with room, else a free cell). Returns the rounds that found no room
 * (for the ground), or why not.
 */
export function unload(g: Gear): { left: number; item: AmmoId } | string {
  if (!g.weapon || !g.ammo || !g.loaded) return "It's empty.";
  const item = g.loaded;
  let left = g.ammo;
  delete g.ammo;
  for (const s of stowedOf(g, (x) => x === item)) {
    const room = stackCap(item) - (s.count ?? 1);
    const n = Math.min(room, left);
    s.count = (s.count ?? 1) + n;
    left -= n;
  }
  while (left > 0) {
    const spot = findSpot(g, item);
    if (!spot) break;
    const n = Math.min(stackCap(item), left);
    g.stowed.push({ item, ...spot, count: n });
    left -= n;
  }
  return { left, item };
}

/**
 * Moves what's at `from` to `to` in the same inventory. If a worn slot is
 * taken, what's there swaps to where the item came from (if it fits there).
 * A stack of rounds: onto the gun it loads it, onto a stack of its type it
 * merges (up to the cap; the rest stays), onto anything else it goes back;
 * `split` (Shift) moves only splitOff of it. Returns null, or why not.
 */
export function moveWithin(g: Gear, from: Place, to: Place, split = false): string | null {
  const got = itemAt(g, from);
  if (!got) return "Nothing there.";
  if (samePlace(from, to)) return null;
  if (got.stowed && isAmmo(got.item)) return moveStack(g, got.stowed, to, split);
  if ("slot" in to && !slotTakes(to.slot, got.item)) return "That doesn't go there.";
  const work = cloneGear(g);
  const out = takeOut(work, from)!;
  if (canPut(work, out.item, to)) {
    putIn(work, out.item, to, out);
  } else if ("slot" in to && work[to.slot]) {
    // A swap: the worn item goes where this one came from.
    const other = takeOut(work, to)!;
    putIn(work, out.item, to, out);
    if (!canPut(work, other.item, out.from))
      return `No room for the ${ITEMS[other.item].name.toLowerCase()} there.`;
    putIn(work, other.item, out.from, other);
  } else return "It doesn't fit there.";
  replaceGear(g, work);
  return null;
}

/** A stack (or a Shift-split of it) dropped on a place. */
function moveStack(g: Gear, s: Stowed, to: Place, split: boolean): string | null {
  const count = s.count ?? 1;
  const n = split ? splitOff(s.item, count) : count;
  if ("slot" in to) {
    if (to.slot !== "weapon") return "That doesn't go there.";
    const part: Stowed = { ...s, count: n };
    const loaded = loadFrom(g, part);
    if (typeof loaded === "string") return loaded;
    s.count = count - loaded;
    if (s.count <= 0) g.stowed = g.stowed.filter((x) => x !== s);
    return null;
  }
  const there = stowedAt(g, to.in, to.x, to.y);
  if (there && there !== s) {
    // Onto its own kind: merged up to the cap, the rest left where it was. Anything else: back.
    if (there.item !== s.item) return "Different rounds don't stack.";
    const moved = Math.min(n, stackCap(s.item) - (there.count ?? 1));
    if (moved <= 0) return "That stack is full.";
    there.count = (there.count ?? 1) + moved;
    s.count = count - moved;
    if (s.count <= 0) g.stowed = g.stowed.filter((x) => x !== s);
    return null;
  }
  if (!fits(g, s.item, to.in, to.x, to.y, n === count ? s : undefined))
    return "It doesn't fit there.";
  if (n === count) Object.assign(s, { in: to.in, x: to.x, y: to.y });
  else {
    s.count = count - n;
    g.stowed.push({ item: s.item, in: to.in, x: to.x, y: to.y, count: n });
  }
  return null;
}

/** Overwrites a gear in place with another's contents. */
function replaceGear(g: Gear, by: Gear) {
  for (const k of Object.keys(g)) delete (g as unknown as Record<string, unknown>)[k];
  Object.assign(g, cloneGear(by));
}

/** Puts an item where it belongs, or anywhere it fits: worn if the slot is free, else pockets, then the backpack. */
export function stowAnywhere(
  g: Gear,
  item: ItemId,
  ammo?: number | Load,
  wear = true,
): Place | null {
  const slot = ITEMS[item].slot;
  if (wear && slot !== "carried" && item !== "knife" && !g[slot]) {
    putIn(g, item, { slot }, ammo);
    return { slot };
  }
  // Long things go in the backpack first, so the pockets stay free for what's small.
  const [w, h] = sizeOf(item);
  const order: Container[] = w * h > 2 ? ["pack", "pocket0", "pocket1"] : CONTAINER_IDS;
  const spot = findSpot(g, item, order);
  if (!spot) return null;
  putIn(g, item, spot, ammo);
  return spot;
}

/**
 * Packs `n` rounds of a type: topping up stacks of it first, then new stacks
 * in free cells. Returns the rounds that found no room.
 */
export function stowRounds(g: Gear, item: AmmoId, n: number): number {
  let left = n;
  for (const s of stowedOf(g, (x) => x === item)) {
    const k = Math.min(stackCap(item) - (s.count ?? 1), left);
    s.count = (s.count ?? 1) + k;
    left -= k;
  }
  while (left > 0) {
    const k = Math.min(stackCap(item), left);
    if (!stowAnywhere(g, item, { count: k })) break;
    left -= k;
  }
  return left;
}

/** A loadout from a list of items (into `gear`, else new): worn ones worn, the rest packed.
 *  Returns what didn't fit too. */
export function packGear(items: ItemId[], gear = emptyGear()): { gear: Gear; left: ItemId[] } {
  const left: ItemId[] = [];
  // Big things first, so they find room.
  const sorted = [...items].sort(
    (a, b) => sizeOf(b)[0] * sizeOf(b)[1] - sizeOf(a)[0] * sizeOf(a)[1],
  );
  for (const x of sorted) if (x !== "knife" && !stowAnywhere(gear, x)) left.push(x);
  return { gear, left };
}

/** Stowed items of one kind, quickest to hand first (pockets before the backpack). */
export const stowedOf = (g: Gear, test: (item: ItemId) => boolean) =>
  g.stowed
    .filter((s) => test(s.item))
    .sort((a, b) => (a.in === "pack" ? 1 : 0) - (b.in === "pack" ? 1 : 0));

/** Is this gear, as saved: known items, each where it can go? */
export function isGear(x: unknown, isItem: (x: unknown) => x is ItemId): boolean {
  const g = x as Partial<Gear> | null;
  if (!g || typeof g !== "object" || !Array.isArray(g.stowed)) return false;
  return (
    WORN.every((s) => g[s] == null || (isItem(g[s]) && slotTakes(s, g[s]))) &&
    g.stowed.every(
      (s) =>
        !!s &&
        isItem(s.item) &&
        s.in in CONTAINERS &&
        Number.isInteger(s.x) &&
        Number.isInteger(s.y),
    )
  );
}

// ---------------------------------------------------------------------------
// Packing loose things into a grid (an aircraft's hold, the armoury and the ground on screen)

/** A thing to pack: an item, and for a stack of rounds how many. */
export interface Piece {
  item: ItemId;
  count?: number;
  /** Told apart from others of its item (the ground's ids). */
  id?: string;
}

/** Packs pieces into a grid `cols` wide, the tallest first, each at the first cell it fits, row by row
 *  (`byColumn`: column by column, from the left, for a bounded grid). With `rows`, what finds no room
 *  is `left` (in packing order); `fixed`, pieces already in place (not returned), whose cells are
 *  taken. Deterministic: what's shown is what's checked. */
export function packGrid<P extends Piece>(
  pieces: readonly P[],
  cols: number,
  rows = Infinity,
  fixed: readonly { p: Piece; x: number; y: number }[] = [],
  byColumn = false,
): { laid: { p: P; x: number; y: number }[]; left: P[] } {
  const laid: { p: P; x: number; y: number }[] = [];
  const left: P[] = [];
  const taken = new Set<number>();
  const key = (x: number, y: number) => y * 1000 + x;
  for (const f of fixed) {
    const [w, h] = sizeOf(f.p.item);
    for (let dy = 0; dy < h; dy++)
      for (let dx = 0; dx < w; dx++) taken.add(key(f.x + dx, f.y + dy));
  }
  const free = (x: number, y: number, w: number, h: number) => {
    if (x + w > cols || y + h > rows) return false;
    for (let dy = 0; dy < h; dy++)
      for (let dx = 0; dx < w; dx++) if (taken.has(key(x + dx, y + dy))) return false;
    return true;
  };
  const sorted = [...pieces].sort(
    (a, b) =>
      sizeOf(b.item)[1] - sizeOf(a.item)[1] ||
      sizeOf(b.item)[0] - sizeOf(a.item)[0] ||
      (a.id ?? a.item).localeCompare(b.id ?? b.item) ||
      (b.count ?? 1) - (a.count ?? 1),
  );
  for (const p of sorted) {
    const [w, h] = sizeOf(p.item);
    let spot: [number, number] | null = null;
    if (byColumn && rows !== Infinity) {
      for (let x = 0; x + w <= cols && !spot; x++)
        for (let y = 0; y + h <= rows && !spot; y++) if (free(x, y, w, h)) spot = [x, y];
    } else {
      // Unbounded, a free row always comes (if it's narrow enough).
      for (let y = 0; w <= cols && y + h <= rows && !spot; y++)
        for (let x = 0; x + w <= cols && !spot; x++) if (free(x, y, w, h)) spot = [x, y];
    }
    if (!spot) {
      left.push(p);
      continue;
    }
    for (let dy = 0; dy < h; dy++)
      for (let dx = 0; dx < w; dx++) taken.add(key(spot[0] + dx, spot[1] + dy));
    laid.push({ p, x: spot[0], y: spot[1] });
  }
  return { laid, left };
}

/** Counts of items as pieces: rounds as full stacks and a last part one, the rest one piece each. */
export function piecesOf(items: Partial<Record<ItemId, number>>): Piece[] {
  const out: Piece[] = [];
  for (const [x, n] of Object.entries(items) as [ItemId, number][]) {
    if (!n || n <= 0) continue;
    if (isAmmo(x)) {
      const cap = stackCap(x);
      for (let k = n; k > 0; k -= cap) out.push({ item: x, count: Math.min(cap, k) });
    } else for (let i = 0; i < n; i++) out.push({ item: x });
  }
  return out;
}
