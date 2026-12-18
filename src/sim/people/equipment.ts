// Per-agent equipment (docs/design/base.md, docs/design/inventory.md): the
// armoury at each base, buying, equipping, and what a kit lets each agent
// take along. The loadout is a grid (sim/people/inventory.ts); here it meets the
// armoury, which is a plain count per item.
import {
  allowedWith,
  ITEMS,
  MEDKIT_HEAL,
  profileOf,
  sampleOf,
  STANDARD_ISSUE,
  type ItemId,
} from "../../data/equipment";
import { fitsWith, holdFits, landing, packHold, pinHold, spotsOf } from "../base/load";
import type { KitId } from "../../data/kit";
import {
  allItems,
  calibreOf,
  canPut,
  clipOf,
  cloneGear,
  countOf,
  emptyGear,
  loadFrom,
  moveWithin,
  putIn,
  stackCap,
  stowAnywhere,
  stowedAt,
  stowRounds,
  itemAt,
  takeOut,
  unload,
  WORN,
  type Gear,
  type Place,
  slotTakes,
  type Stowed,
  type WornSlot,
} from "./inventory";
import { ammoOf, isAmmo } from "../../data/ammo";
import {
  addLog,
  type Agent,
  type Aircraft,
  type GameState,
  type Installation,
  isDeployed,
  agentById,
  readyBase,
} from "../core/state";

/** Every operative has one loadout (docs/design/inventory.md), and takes all of it. What they carry
 *  sets their profile: how much they look like what they are. The team's posture follows from it. */
type Kitted = Pick<Agent, "gear">;
/** An agent's loadout. Missing weapon: a knife. */
export const gearOf = (a: Kitted): Gear => a.gear ?? emptyGear();
/** The loadout itself, to change it. */
const gearRef = (a: Agent): Gear => (a.gear ??= emptyGear());
/** Everything an agent owns. */
export const allGear = (a: Kitted): ItemId[] => allItems(gearOf(a));

/** An operative's profile: the sum of what they carry (rounds and a knife count for nothing). */
export const agentProfile = (a: Kitted): number =>
  allItems(gearOf(a)).reduce((t, x) => t + profileOf(x), 0);
/** Highest profile a team can show and still pass for armed plainclothes; above it, tactical. */
export const PLAINCLOTHES_PROFILE = 3;
/** The team's posture, from the highest profile among them: nothing to see (civilian), armed but
 *  concealed (plainclothes), or tactical. */
export function postureOf(team: readonly Kitted[]): KitId {
  const top = Math.max(0, ...team.map(agentProfile));
  return top === 0 ? "civilian" : top <= PLAINCLOTHES_PROFILE ? "plainclothes" : "tactical";
}

export function standardIssue(): Gear {
  const g: Gear = { weapon: STANDARD_ISSUE.weapon, armour: STANDARD_ISSUE.armour, stowed: [] };
  for (const x of STANDARD_ISSUE.carried) stowAnywhere(g, x);
  for (const [item, n] of STANDARD_ISSUE.rounds) stowRounds(g, item, n);
  // The pistol comes loaded.
  const s = g.stowed.find((x) => isAmmo(x.item));
  if (s) loadFrom(g, s);
  return g;
}

/** What a loadout puts back in an armoury: each item, a stack's rounds, a gun's rounds as well as the gun. */
function stockFrom(b: Installation, g: Gear) {
  for (const slot of WORN) if (g[slot] && g[slot] !== "knife") addStock(b, g[slot]!, 1);
  if (g.loaded && g.ammo) addStock(b, g.loaded, g.ammo);
  for (const x of g.stowed) {
    addStock(b, x.item, x.count ?? 1);
    if (x.loaded && x.ammo) addStock(b, x.loaded, x.ammo);
  }
}

/** What an agent takes: their whole loadout; a knife when no weapon goes along. */
export function carried(a: Kitted): {
  gear: Gear;
  weapon: ItemId;
  armour: ItemId | null;
  head: ItemId | null;
  stowed: Stowed[];
} {
  const g = cloneGear(gearOf(a));
  return {
    gear: g,
    weapon: g.weapon ?? "knife",
    armour: g.armour ?? null,
    head: g.head ?? null,
    stowed: g.stowed,
  };
}

export const agentFirepower = (a: Kitted) => ITEMS[carried(a).weapon].firepower ?? 0.55;
/** Armour (capped by the caller). */
export const agentArmour = (a: Kitted) => {
  const c = carried(a);
  return c.armour ? (ITEMS[c.armour].armour ?? 0) : 0;
};

// ----- The armoury -----

export const stockAt = (b: Installation, item: ItemId) => b.armoury?.[item] ?? 0;
export const addStock = (b: Installation, item: ItemId, n: number) => {
  const left = stockAt(b, item) + n;
  b.armoury ??= {};
  if (left > 0) b.armoury[item] = left;
  else delete b.armoury[item];
};
export const itemKnown = (s: GameState, item: ItemId) =>
  !ITEMS[item].requires ||
  s.research.done.includes(ITEMS[item].requires!) ||
  s.engineering.done.includes(ITEMS[item].requires!);

// Buying is on the dark web (sim/economy/market.ts): a cart, shipped to a base in 40 hours.

/** Where an operative takes kit from and puts it back: their base's armoury at home, or the hold of
 *  the aircraft they're aboard away from home (docs/design/inventory.md). */
export interface Stock {
  /** "armoury", or the aircraft's id for its hold. */
  id: string;
  name: string;
  /** The aircraft, when it's a hold. */
  craft?: Aircraft;
  count(item: ItemId): number;
  add(item: ItemId, n: number): void;
  /** Whether these would fit (a hold has only its seats; an armoury takes anything). */
  fits(items: [ItemId, number][]): boolean;
}

function armouryStock(b: Installation): Stock {
  return {
    id: "armoury",
    name: `${b.name}'s armoury`,
    count: (x) => stockAt(b, x),
    add: (x, n) => addStock(b, x, n),
    fits: () => true,
  };
}

function holdStock(c: Aircraft): Stock {
  const items = () => c.cargo?.items ?? {};
  return {
    id: c.id,
    name: `${c.name}'s hold`,
    craft: c,
    // Tissue samples stay in their cold box.
    count: (x) => (sampleOf(x) ? 0 : (items()[x] ?? 0)),
    add: (x, n) => {
      const cargo = (c.cargo ??= { captives: [] });
      const left = (cargo.items?.[x] ?? 0) + n;
      cargo.items ??= {};
      if (left > 0) cargo.items[x] = left;
      else delete cargo.items[x];
      if (!cargo.captives.length && !Object.keys(cargo.items).length && !cargo.devices?.length)
        delete c.cargo;
      pinHold(c);
    },
    fits: (more) => {
      const next = { ...items() };
      for (const [x, n] of more) next[x] = (next[x] ?? 0) + n;
      return holdFits(c, next);
    },
  };
}

/** Where an operative can change kit now, and from what: every store within reach (docs/design/
 *  inventory.md). At home, the armoury, and the hold of the aircraft they're aboard if it's home too;
 *  aboard an aircraft away, its hold (not while at work on the ground, or on a covert job). The first
 *  is where unloaded rounds go. */
export function kitStores(s: GameState, agentId: string): { a: Agent; stores: Stock[] } | string {
  const a = agentById(s, agentId);
  if (!a) return "No such operative.";
  const c = s.aircraft.find((x) => x.aboard.includes(a.id));
  if (!isDeployed(s, a)) {
    const b = readyBase(s, a.baseId);
    if (!b) return "Not at an operational base.";
    return { a, stores: [armouryStock(b), ...(c ? [holdStock(c)] : [])] };
  }
  if (!c) return `${a.name} is away.`;
  const m = s.missions.find((x) => x.craftIds.includes(c.id));
  if (m && (m.option || m.battle) && m.agentIds.includes(a.id)) return `${a.name} is at work.`;
  return { a, stores: [holdStock(c)] };
}

/** Where an operative changes kit, and the store to use: the one named (by its id), else the first. */
export function kitAt(
  s: GameState,
  agentId: string,
  storeId?: string,
): { a: Agent; stock: Stock } | string {
  const at = kitStores(s, agentId);
  if (typeof at === "string") return at;
  const stock = storeId ? at.stores.find((x) => x.id === storeId) : at.stores[0];
  return stock ? { a: at.a, stock } : "That isn't within reach.";
}

/** Rearranges an agent's loadout: from one place to another (a worn item swaps if the slot is taken). */
export function moveGear(
  s: GameState,
  agentId: string,
  from: Place,
  to: Place,
  split = false,
): string | null {
  const at = kitAt(s, agentId);
  if (typeof at === "string") return at;
  return moveWithin(gearRef(at.a), from, to, split);
}

/** Unloads the gun in a loadout's hand: its rounds back as a stack (what finds no room, to the stock). */
export function unloadGear(s: GameState, agentId: string): string | null {
  const at = kitAt(s, agentId);
  if (typeof at === "string") return at;
  const out = unload(gearRef(at.a));
  if (typeof out === "string") return out;
  if (out.left > 0) at.stock.add(out.item, out.left);
  delete gearRef(at.a).loaded;
  return null;
}

/** What goes back to the stock with an item taken out of a loadout: it, and the rounds in it. */
const returned = (x: { item: ItemId; count?: number; loaded?: ItemId; ammo?: number }) =>
  [[x.item, x.count ?? 1], ...(x.loaded && x.ammo ? [[x.loaded, x.ammo]] : [])] as [
    ItemId,
    number,
  ][];

/** A cell of a hold: where a crate lies, or where one is dropped. */
type Cell = { x: number; y: number };
const spotsNow = (c: Aircraft) => spotsOf(packHold(c, c.cargo?.items).laid);
/** The crate of `item` lying at `at` is the one that leaves the hold next (not whichever packs last). */
function liftFrom(c: Aircraft, item: ItemId, at: Cell) {
  if (!c.cargo) return;
  const spots = spotsNow(c);
  const i = spots.findIndex((p) => p.item === item && p.x === at.x && p.y === at.y);
  if (i >= 0) c.cargo.laid = spots.filter((_, k) => k !== i);
}
/** The next piece of `item` put in the hold lies at `at`. */
function layAt(c: Aircraft, item: ItemId, at: Cell) {
  (c.cargo ??= { captives: [] }).laid = [{ item, x: at.x, y: at.y }, ...spotsNow(c)];
}
/** The hold's items with these added (negative: taken out). */
function withItems(c: Aircraft, more: [ItemId, number][]) {
  const next = { ...(c.cargo?.items ?? {}) };
  for (const [x, n] of more) {
    next[x] = (next[x] ?? 0) + n;
    if (next[x]! <= 0) delete next[x];
  }
  return next;
}

/** What's at a place in a loadout, dropped on a cell of a hold: where it lies (null: wherever there's
 *  room), and the crate it lands on if that crate goes where it came from (a worn slot's), which comes
 *  out in its place: a swap (user). Dropped on what it can't swap with, it goes wherever there's room. */
function holdReturn(c: Aircraft, g: Gear, from: Place, at: Cell) {
  const there = itemAt(g, from)!;
  const on = landing(c, c.cargo?.items, there.item, at);
  const back = returned(there);
  if (on === null) {
    const spots = [{ item: there.item, ...at }, ...spotsNow(c)];
    if (fitsWith(c, withItems(c, back), spots)) return { lay: at, swap: null };
  }
  if (
    on &&
    on !== "blocked" &&
    "slot" in from &&
    slotTakes(from.slot, on.item) &&
    !isAmmo(on.item)
  ) {
    const next = withItems(c, [...back, [on.item, -1]]);
    const spots = spotsNow(c).filter((p) => !(p.item === on.item && p.x === on.x && p.y === on.y));
    const lay = { x: on.x, y: on.y };
    if (fitsWith(c, next, [{ item: there.item, ...lay }, ...spots])) return { lay, swap: on };
    if (fitsWith(c, next, spots)) return { lay: null, swap: on };
  }
  return { lay: null, swap: null };
}

/** Takes one from the stock (the armoury, or the hold) into a place in a loadout. A worn item already
 *  there goes back to the stock, its rounds too: from a hold (`at`, the cell the piece was lifted
 *  from), it lies where the piece taken out lay (user). */
export function fromArmoury(
  s: GameState,
  agentId: string,
  item: ItemId,
  to?: Place,
  storeId?: string,
  cell?: Cell,
): string | null {
  const at = kitAt(s, agentId, storeId);
  if (typeof at === "string") return at;
  const { a, stock: st } = at;
  const c = cell && st.craft ? st.craft : null;
  if (item === "knife") return "Every operative has one.";
  if (st.count(item) <= 0) return `None in ${st.name}.`;
  const g = gearRef(a);
  // Rounds come a stack at a time (as many as there are, up to a stack); onto the gun, they load it.
  if (isAmmo(item)) {
    const n = Math.min(st.count(item), stackCap(item));
    const stack: Stowed = { item, in: "pack", x: -9, y: -9, count: n };
    if (to && "slot" in to) {
      if (to.slot !== "weapon") return "That doesn't go there.";
      const loaded = loadFrom({ ...g, stowed: [stack] }, stack);
      if (typeof loaded === "string") return loaded;
      g.ammo = (g.ammo ?? 0) + loaded;
      g.loaded = item;
      st.add(item, -loaded);
      return null;
    }
    if (to) {
      const there = stowedAt(g, to.in, to.x, to.y);
      if (there && there.item !== item) return "Different rounds don't stack.";
      if (there) {
        const k = Math.min(n, stackCap(item) - (there.count ?? 1));
        if (k <= 0) return "That stack is full.";
        there.count = (there.count ?? 1) + k;
        st.add(item, -k);
        return null;
      }
      if (!canPut(g, item, to)) return "It doesn't fit there.";
      putIn(g, item, to, { count: n });
      st.add(item, -n);
      return null;
    }
    const left = stowRounds(g, item, n);
    if (left === n) return "No room for it.";
    st.add(item, -(n - left));
    return null;
  }
  let taken = false;
  const take = () => {
    if (c) liftFrom(c, item, cell!);
    st.add(item, -1);
    taken = true;
  };
  if (!to) {
    if (!stowAnywhere(g, item)) return "No room for it.";
  } else {
    if ("slot" in to && ITEMS[item].slot !== to.slot) return "That doesn't go there.";
    if ("slot" in to && g[to.slot]) {
      // What was worn goes back to the stock, with the rounds in it: from a hold, where this lay.
      const worn = itemAt(g, to)!;
      if (!st.fits([...returned(worn), [item, -1]])) return `No room in ${st.name}.`;
      const old = takeOut(g, to)!;
      if (c) {
        take();
        const spots = [{ item: old.item, ...cell! }, ...spotsNow(c)];
        if (fitsWith(c, withItems(c, returned(old)), spots)) layAt(c, old.item, cell!);
      }
      for (const [x, n] of returned(old)) st.add(x, n);
    }
    if (!canPut(g, item, to)) return "It doesn't fit there.";
    putIn(g, item, to);
  }
  if (!taken) take();
  return null;
}

/** Why what's at a place in a loadout can't go back in a store (the armoury, or a hold without room). */
export function toArmouryBlocker(
  s: GameState,
  agentId: string,
  from: Place,
  storeId?: string,
  cell?: Cell,
): string | null {
  const at = kitAt(s, agentId, storeId);
  if (typeof at === "string") return at;
  const there = itemAt(gearOf(at.a), from);
  if (!there) return "Nothing there.";
  const c = at.stock.craft;
  if (c && cell && holdReturn(c, gearOf(at.a), from, cell).swap) return null;
  return at.stock.fits(returned(there)) ? null : `No room in ${at.stock.name}.`;
}

/** Puts what's at a place in a loadout back in the stock (the armoury, or the hold if there's room).
 *  Into a hold at a cell (`cell`), it lies there; dropped on a crate that goes where it came from, the
 *  two change places (user). */
export function toArmoury(
  s: GameState,
  agentId: string,
  from: Place,
  storeId?: string,
  cell?: Cell,
): string | null {
  const why = toArmouryBlocker(s, agentId, from, storeId, cell);
  if (why) return why;
  const at = kitAt(s, agentId, storeId);
  if (typeof at === "string") return at;
  const st = at.stock;
  const g = gearRef(at.a);
  const c = st.craft;
  const plan = c && cell ? holdReturn(c, g, from, cell) : null;
  if (plan?.swap) {
    liftFrom(c!, plan.swap.item, plan.swap);
    st.add(plan.swap.item, -1);
  }
  const out = takeOut(g, from)!;
  if (plan?.lay) layAt(c!, out.item, plan.lay);
  for (const [x, n] of returned(out)) st.add(x, n);
  if (plan?.swap) putIn(g, plan.swap.item, from);
  return null;
}

/** Puts an item from the armoury in a worn slot (null empties it); what was there goes back to the armoury. */
export function equip(
  s: GameState,
  agentId: string,
  slot: WornSlot,
  item: ItemId | null,
): string | null {
  const at = kitAt(s, agentId);
  if (typeof at === "string") return at;
  if (!item || item === "knife") {
    if (gearOf(at.a)[slot]) return toArmoury(s, agentId, { slot });
    return null;
  }
  if (ITEMS[item].slot !== slot) return "That doesn't go there.";
  return fromArmoury(s, agentId, item, { slot });
}

/** Flies a drone by hand (a recon or an FPV drone carried): wants UAS goggles. */
export const fliesDrones = (g: Gear) => g.stowed.some((x) => ITEMS[x.item].use === "launch");

/** How good a worn item is for this gear (below 0: never chosen). On the head: UAS goggles for a
 *  drone's pilot, else the thermal sight before the multispectral goggles. */
const score = {
  weapon: (x: ItemId) => ITEMS[x].firepower ?? 0,
  armour: (x: ItemId) => ITEMS[x].armour ?? 0,
  head: (x: ItemId, g: Gear) =>
    x === "uas-goggles" ? (fliesDrones(g) ? 3 : -1) : ITEMS[x].optics === "thermal" ? 2 : 1,
} satisfies Record<WornSlot, (x: ItemId, g: Gear) => number>;

/** Kits an operative out for a posture (the bots' quartermaster, and the kit window's Low-vis and
 *  Tactical kit buttons): what that posture wouldn't carry goes back to the first store in reach (the
 *  armoury at home, else the jet's hold), then the best that every store in reach has for it (the hold
 *  of the jet they're aboard first; keeping what's already better), with magazines. A worn piece
 *  swapped out goes back where the new one came from. */
export function issueBest(s: GameState, agentId: string, kit: KitId): string | null {
  const at = kitStores(s, agentId);
  if (typeof at === "string") return at;
  const a = at.a;
  // Taken from the jet's hold first (their kit rides with them), then the armoury.
  const stores = [...at.stores].sort((x, y) => (y.craft ? 1 : 0) - (x.craft ? 1 : 0));
  const count = (x: ItemId) => stores.reduce((t, st) => t + st.count(x), 0);
  const from = (x: ItemId) => stores.find((st) => st.count(x) > 0)!;
  /** In a hold, the cell the crate taken lies at: what's swapped out lies there (as with a drag). */
  const cellIn = (st: Stock, x: ItemId) =>
    st.craft ? spotsNow(st.craft).find((p) => p.item === x) : undefined;
  const g0 = gearRef(a);
  for (const slot of WORN)
    if (g0[slot] && !allowedWith(g0[slot]!, kit)) toArmoury(s, a.id, { slot });
  for (const x of [...g0.stowed])
    if (!allowedWith(x.item, kit)) toArmoury(s, a.id, { in: x.in, x: x.x, y: x.y });
  // What the hold has is chosen first (user): the armoury only for what it lacks.
  const pools = [stores.filter((st) => st.craft), stores].filter((p) => p.length);
  const inPool = (p: Stock[], x: ItemId) => p.some((st) => st.count(x) > 0);
  const best = (slot: WornSlot, current?: ItemId) => {
    const g = gearOf(a);
    const cur = current && allowedWith(current, kit) ? score[slot](current, g) : -1;
    for (const p of pools) {
      const options = (Object.keys(ITEMS) as ItemId[]).filter(
        (x) => ITEMS[x].slot === slot && allowedWith(x, kit) && x !== "knife" && inPool(p, x),
      );
      const pick = options.sort(
        (x, y) => score[slot](y, g) - score[slot](x, g) || ITEMS[y].cost - ITEMS[x].cost,
      )[0]; // ties: the dearer one
      if (pick && score[slot](pick, g) >= 0 && score[slot](pick, g) > cur) return pick;
    }
    return null;
  };
  for (const slot of WORN) {
    const x = best(slot, gearOf(a)[slot]);
    if (x) fromArmoury(s, a.id, x, { slot }, from(x).id, cellIn(from(x), x));
  }
  // Rounds for the weapon in hand (it loaded, and two loads more: the type there's most of), an
  // M67 and an incendiary with tactical kit, a medkit: while there's room.
  const gun = gearOf(a).weapon;
  const cal = calibreOf(gun);
  if (gun && cal) {
    const kinds = ammoOf(cal).filter((x) => count(x) > 0 && allowedWith(x, kit));
    const held = (x: ItemId) => (inPool(pools[0] ?? [], x) ? 1 : 0);
    const pick =
      kinds.find((x) => x === gearOf(a).loaded) ??
      kinds.sort((x, y) => held(y) - held(x) || count(y) - count(x))[0];
    if (pick) {
      if (!gearOf(a).ammo) fromArmoury(s, a.id, pick, { slot: "weapon" }, from(pick).id);
      let want = clipOf(gun) * 2 - countOf(gearOf(a), pick);
      for (const st of stores) {
        if (want <= 0) break;
        const n = Math.min(want, st.count(pick));
        if (n <= 0) continue;
        const left = stowRounds(gearRef(a), pick, n);
        st.add(pick, -(n - left));
        want -= n - left;
        if (left) break; // no more room
      }
    }
  }
  const wants: ItemId[] = ["frag", "incendiary", "medkit"];
  const have: Partial<Record<ItemId, number>> = {};
  for (const want of wants) {
    have[want] = (have[want] ?? 0) + 1;
    if (countOf(gearOf(a), want) >= have[want]! || !allowedWith(want, kit) || count(want) <= 0)
      continue;
    fromArmoury(s, a.id, want, undefined, from(want).id);
  }
  return null;
}

/** Whether the base's armoury has something better for this agent and kit (a weapon, armour or head gear). */
export function issueWouldHelp(s: GameState, a: Agent, kit: KitId): boolean {
  const b = readyBase(s, a.baseId);
  if (!b || isDeployed(s, a)) return false;
  const c = carried(a);
  const cur = { weapon: c.weapon, armour: c.armour, head: c.head };
  return WORN.some((slot) => {
    const now = cur[slot] ? score[slot](cur[slot]!, c.gear) : 0;
    return (Object.keys(ITEMS) as ItemId[]).some(
      (x) =>
        ITEMS[x].slot === slot &&
        allowedWith(x, kit) &&
        x !== "knife" &&
        stockAt(b, x) > 0 &&
        score[slot](x, c.gear) > now,
    );
  });
}

/** Everything an agent carries goes back to the armoury (released from service). */
export function returnGear(s: GameState, a: Agent) {
  const b = readyBase(s, a.baseId);
  if (!b) return;
  stockFrom(b, gearOf(a));
  a.gear = emptyGear();
}

/** Takes one of a used-up item out of the loadout (from the backpack before the pockets: those are for what's needed fast). */
export function useUp(a: Agent, item: ItemId) {
  const g = gearRef(a);
  const all = g.stowed.filter((x) => x.item === item);
  const one = all.find((x) => x.in === "pack") ?? all[0];
  if (one) g.stowed = g.stowed.filter((x) => x !== one);
}

/** After a fight: each trauma kit the team carried patches the worst wound left, an advanced
 *  one twice. Returns how many kits were used. */
export function useMedkits(s: GameState, team: Agent[]): number {
  let used = 0;
  const worst = () =>
    team
      .filter((t) => t.hp > 0 && t.hp < t.vitality)
      .sort((p, q) => p.hp / p.vitality - q.hp / q.vitality)[0];
  for (const a of team) {
    for (const x of carried(a).stowed.filter((y) => ITEMS[y.item].use === "heal")) {
      if (!worst()) break;
      for (let n = ITEMS[x.item].uses ?? 1; n > 0; n--) {
        const hurt = worst();
        if (!hurt) break;
        hurt.hp = Math.min(hurt.vitality, hurt.hp + (ITEMS[x.item].heals ?? MEDKIT_HEAL));
      }
      useUp(a, x.item);
      used++;
    }
  }
  if (used) addLog(s, `Field dressings: ${used} trauma kit${used === 1 ? "" : "s"} used.`);
  return used;
}

/** After a battle the player fought: the loadout comes home as they carried it out (picked up, used
 *  up, swapped). Guns come home as loaded as they went out; kits are refilled. */
export function bringHome(a: Agent, fought: Gear) {
  const home = cloneGear(fought);
  for (const x of home.stowed) if (!x.loaded) delete x.ammo;
  a.gear = home;
}
