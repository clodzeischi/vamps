// Per-agent equipment (docs/design/base.md, docs/design/inventory.md): the
// armoury at each base, buying, equipping, and what a kit lets each agent
// take along. The loadout is a grid (sim/people/inventory.ts); here it meets the
// armoury, which is a plain count per item.
import { allowedWith, ITEMS, MEDKIT_HEAL, STANDARD_ISSUE, type ItemId } from "../../data/equipment";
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
  takeOut,
  unload,
  WORN,
  type Gear,
  type Load,
  type Place,
  type Stowed,
  type WornSlot,
} from "./inventory";
import { ammoOf, isAmmo } from "../../data/ammo";
import {
  addLog,
  type Agent,
  type GameState,
  type Installation,
  isDeployed,
  agentById,
  readyBase,
} from "../core/state";

/** Every operative has two loadouts of their own: Low viz (plainclothes things only) and Full tactical.
 *  The team's kit picks which one goes: tactical the full one, plainclothes and civilian the low-viz one
 *  (civilian leaves all but a knife behind). Both hold real items, drawn from the armoury. */
export type Layout = "lowViz" | "tactical";
export const LAYOUT_NAMES: Record<Layout, string> = {
  lowViz: "Low viz",
  tactical: "Full tactical",
};
export const layoutForKit = (kit: KitId): Layout => (kit === "tactical" ? "tactical" : "lowViz");

type Kitted = Pick<Agent, "gear" | "lowViz">;
/** An agent's loadout (Full tactical unless asked); a save without a low-viz one gets standard issue. */
export const gearOf = (a: Kitted, which: Layout = "tactical"): Gear =>
  which === "tactical" ? (a.gear ?? emptyGear()) : (a.lowViz ?? standardIssue());
/** The loadout itself, to change it. */
const gearRef = (a: Agent, which: Layout): Gear =>
  which === "tactical" ? (a.gear ??= emptyGear()) : (a.lowViz ??= standardIssue());
/** Everything an agent owns, in both loadouts. */
export const allGear = (a: Kitted): ItemId[] => [
  ...allItems(gearOf(a, "tactical")),
  ...allItems(gearOf(a, "lowViz")),
];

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

/** What an agent takes with a kit: that kit's loadout less what the kit doesn't allow; a knife when no weapon goes along. */
export function carried(
  a: Kitted,
  kit: KitId,
): {
  gear: Gear;
  weapon: ItemId;
  armour: ItemId | null;
  helmet: ItemId | null;
  stowed: Stowed[];
  leftBehind: ItemId[];
} {
  const g = cloneGear(gearOf(a, layoutForKit(kit)));
  const left: ItemId[] = [];
  for (const slot of WORN) {
    const x = g[slot];
    if (x && !allowedWith(x, kit)) {
      left.push(x);
      delete g[slot];
    }
  }
  g.stowed = g.stowed.filter((x) => allowedWith(x.item, kit) || (left.push(x.item), false));
  return {
    gear: g,
    weapon: g.weapon ?? "knife",
    armour: g.armour ?? null,
    helmet: g.helmet ?? null,
    stowed: g.stowed,
    leftBehind: left,
  };
}

export const agentFirepower = (a: Kitted, kit: KitId) =>
  ITEMS[carried(a, kit).weapon].firepower ?? 0.55;
/** Armour and helmet together (capped by the caller). */
export const agentArmour = (a: Kitted, kit: KitId) => {
  const c = carried(a, kit);
  return (
    (c.armour ? (ITEMS[c.armour].armour ?? 0) : 0) + (c.helmet ? (ITEMS[c.helmet].armour ?? 0) : 0)
  );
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

/** An agent who can change kit now: at their base, not away. */
function atHome(s: GameState, agentId: string): { a: Agent; b: Installation } | string {
  const a = agentById(s, agentId);
  if (!a) return "No such operative.";
  if (isDeployed(s, a)) return `${a.name} is away.`;
  const b = readyBase(s, a.baseId);
  return b ? { a, b } : "Not at an operational base.";
}

/** Why an item can't go in a loadout (low viz takes plainclothes things only), or null. */
export const layoutBlocker = (which: Layout, item: ItemId): string | null =>
  which === "lowViz" && !allowedWith(item, "plainclothes") ? "Not low viz: tactical only" : null;

/** Rearranges one of an agent's loadouts: from one place to another (a worn item swaps if the slot is taken). */
export function moveGear(
  s: GameState,
  agentId: string,
  from: Place,
  to: Place,
  which: Layout = "tactical",
  split = false,
): string | null {
  const at = atHome(s, agentId);
  if (typeof at === "string") return at;
  return moveWithin(gearRef(at.a, which), from, to, split);
}

/** Unloads the gun in a loadout's hand: its rounds back as a stack (what finds no room, to the armoury). */
export function unloadGear(
  s: GameState,
  agentId: string,
  which: Layout = "tactical",
): string | null {
  const at = atHome(s, agentId);
  if (typeof at === "string") return at;
  const out = unload(gearRef(at.a, which));
  if (typeof out === "string") return out;
  if (out.left > 0) addStock(at.b, out.item, out.left);
  delete gearRef(at.a, which).loaded;
  return null;
}

/** Takes one from the base's armoury into a place in a loadout. A worn item already there goes back to the armoury. */
export function fromArmoury(
  s: GameState,
  agentId: string,
  item: ItemId,
  to?: Place,
  which: Layout = "tactical",
): string | null {
  const at = atHome(s, agentId);
  if (typeof at === "string") return at;
  const { a, b } = at;
  if (item === "knife") return "Every operative has one.";
  if (stockAt(b, item) <= 0) return `None in ${b.name}'s armoury.`;
  const why = layoutBlocker(which, item);
  if (why) return why;
  const g = gearRef(a, which);
  // Rounds come a stack at a time (as many as the armoury has, up to a stack); onto the gun, they load it.
  if (isAmmo(item)) {
    const n = Math.min(stockAt(b, item), stackCap(item));
    const stack: Stowed = { item, in: "pack", x: -9, y: -9, count: n };
    if (to && "slot" in to) {
      if (to.slot !== "weapon") return "That doesn't go there.";
      const loaded = loadFrom({ ...g, stowed: [stack] }, stack);
      if (typeof loaded === "string") return loaded;
      g.ammo = (g.ammo ?? 0) + loaded;
      g.loaded = item;
      addStock(b, item, -loaded);
      return null;
    }
    if (to) {
      const there = stowedAt(g, to.in, to.x, to.y);
      if (there && there.item !== item) return "Different rounds don't stack.";
      if (there) {
        const k = Math.min(n, stackCap(item) - (there.count ?? 1));
        if (k <= 0) return "That stack is full.";
        there.count = (there.count ?? 1) + k;
        addStock(b, item, -k);
        return null;
      }
      if (!canPut(g, item, to)) return "It doesn't fit there.";
      putIn(g, item, to, { count: n });
      addStock(b, item, -n);
      return null;
    }
    const left = stowRounds(g, item, n);
    if (left === n) return "No room for it.";
    addStock(b, item, -(n - left));
    return null;
  }
  if (!to) {
    if (!stowAnywhere(g, item)) return "No room for it.";
  } else {
    if ("slot" in to && ITEMS[item].slot !== to.slot) return "That doesn't go there.";
    if ("slot" in to && g[to.slot]) addStock(b, takeOut(g, to)!.item, 1);
    if (!canPut(g, item, to)) return "It doesn't fit there.";
    putIn(g, item, to);
  }
  addStock(b, item, -1);
  return null;
}

/** Puts what's at a place in a loadout back in the base's armoury. */
export function toArmoury(
  s: GameState,
  agentId: string,
  from: Place,
  which: Layout = "tactical",
): string | null {
  const at = atHome(s, agentId);
  if (typeof at === "string") return at;
  const out = takeOut(gearRef(at.a, which), from);
  if (!out) return "Nothing there.";
  addStock(at.b, out.item, out.count ?? 1);
  if (out.loaded && out.ammo) addStock(at.b, out.loaded, out.ammo);
  return null;
}

/** Puts an item from the armoury in a worn slot (null empties it); what was there goes back to the armoury. */
export function equip(
  s: GameState,
  agentId: string,
  slot: WornSlot,
  item: ItemId | null,
  which: Layout = "tactical",
): string | null {
  const at = atHome(s, agentId);
  if (typeof at === "string") return at;
  if (!item || item === "knife") {
    if (gearOf(at.a, which)[slot]) return toArmoury(s, agentId, { slot }, which);
    return null;
  }
  if (ITEMS[item].slot !== slot) return "That doesn't go there.";
  return fromArmoury(s, agentId, item, { slot }, which);
}

const score = {
  weapon: (x: ItemId) => ITEMS[x].firepower ?? 0,
  armour: (x: ItemId) => ITEMS[x].armour ?? 0,
  helmet: (x: ItemId) => ITEMS[x].armour ?? 0,
} satisfies Record<WornSlot, (x: ItemId) => number>;

/** Fills the loadout a kit takes with the best the armoury has for it (keeps what's already better), with magazines. */
export function issueBest(s: GameState, agentId: string, kit: KitId): string | null {
  const at = atHome(s, agentId);
  if (typeof at === "string") return at;
  const { a, b } = at;
  const which = layoutForKit(kit);
  const best = (slot: WornSlot, current?: ItemId) => {
    const options = (Object.keys(ITEMS) as ItemId[]).filter(
      (x) => ITEMS[x].slot === slot && allowedWith(x, kit) && x !== "knife" && stockAt(b, x) > 0,
    );
    const pick = options.sort(
      (x, y) => score[slot](y) - score[slot](x) || ITEMS[y].cost - ITEMS[x].cost,
    )[0]; // ties: the dearer one
    const cur = current && allowedWith(current, kit) ? score[slot](current) : -1;
    return pick && score[slot](pick) > cur ? pick : null;
  };
  for (const slot of WORN) {
    const x = best(slot, gearOf(a, which)[slot]);
    if (x) equip(s, a.id, slot, x, which);
  }
  // Rounds for the weapon in hand (it loaded, and two loads more: the type there's most of), an
  // incendiary with tactical kit, a medkit: while there's room.
  const gun = gearOf(a, which).weapon;
  const cal = calibreOf(gun);
  if (gun && cal) {
    const kinds = ammoOf(cal).filter((x) => stockAt(b, x) > 0 && allowedWith(x, kit));
    const pick =
      kinds.find((x) => x === gearOf(a, which).loaded) ??
      kinds.sort((x, y) => stockAt(b, y) - stockAt(b, x))[0];
    if (pick) {
      if (!gearOf(a, which).ammo) fromArmoury(s, a.id, pick, { slot: "weapon" }, which);
      const want = clipOf(gun) * 2 - countOf(gearOf(a, which), pick);
      if (want > 0) {
        const g = gearRef(a, which);
        const n = Math.min(want, stockAt(b, pick));
        const left = stowRounds(g, pick, n);
        addStock(b, pick, -(n - left));
      }
    }
  }
  const wants: ItemId[] = ["incendiary", "medkit"];
  const have: Partial<Record<ItemId, number>> = {};
  for (const want of wants) {
    have[want] = (have[want] ?? 0) + 1;
    if (
      countOf(gearOf(a, which), want) >= have[want]! ||
      !allowedWith(want, kit) ||
      stockAt(b, want) <= 0
    )
      continue;
    fromArmoury(s, a.id, want, undefined, which);
  }
  return null;
}

/** Whether the base's armoury has something better for this agent and kit (a weapon, armour or a helmet). */
export function issueWouldHelp(s: GameState, a: Agent, kit: KitId): boolean {
  const b = readyBase(s, a.baseId);
  if (!b || isDeployed(s, a)) return false;
  const c = carried(a, kit);
  const cur = { weapon: c.weapon, armour: c.armour, helmet: c.helmet };
  return WORN.some((slot) => {
    const now = cur[slot] ? score[slot](cur[slot]!) : 0;
    return (Object.keys(ITEMS) as ItemId[]).some(
      (x) =>
        ITEMS[x].slot === slot &&
        allowedWith(x, kit) &&
        x !== "knife" &&
        stockAt(b, x) > 0 &&
        score[slot](x) > now,
    );
  });
}

/** Everything in both an agent's loadouts goes back to the armoury (released from service). */
export function returnGear(s: GameState, a: Agent) {
  const b = readyBase(s, a.baseId);
  if (!b) return;
  stockFrom(b, gearOf(a, "tactical"));
  stockFrom(b, gearOf(a, "lowViz"));
  a.gear = emptyGear();
  a.lowViz = emptyGear();
}

/** Takes one of a used-up item out of the loadout a kit took (from the backpack before the pockets: those are for what's needed fast). */
export function useUp(a: Agent, item: ItemId, kit: KitId) {
  const g = gearRef(a, layoutForKit(kit));
  const all = g.stowed.filter((x) => x.item === item);
  const one = all.find((x) => x.in === "pack") ?? all[0];
  if (one) g.stowed = g.stowed.filter((x) => x !== one);
}

/** After a fight: each trauma kit the team carried patches the worst wound left, an advanced
 *  one twice. Returns how many kits were used. */
export function useMedkits(s: GameState, team: Agent[], kit: KitId): number {
  let used = 0;
  const worst = () =>
    team
      .filter((t) => t.hp > 0 && t.hp < t.vitality)
      .sort((p, q) => p.hp / p.vitality - q.hp / q.vitality)[0];
  for (const a of team) {
    for (const x of carried(a, kit).stowed.filter((y) => ITEMS[y.item].use === "heal")) {
      if (!worst()) break;
      for (let n = ITEMS[x.item].uses ?? 1; n > 0; n--) {
        const hurt = worst();
        if (!hurt) break;
        hurt.hp = Math.min(hurt.vitality, hurt.hp + (ITEMS[x.item].heals ?? MEDKIT_HEAL));
      }
      useUp(a, x.item, kit);
      used++;
    }
  }
  if (used) addLog(s, `Field dressings: ${used} trauma kit${used === 1 ? "" : "s"} used.`);
  return used;
}

/**
 * After a battle the player fought: the loadout the kit took comes home with
 * what they carried out (picked up, used up, swapped). What the kit left at
 * home goes back where it was if there's room, else into the armoury.
 */
export function bringHome(s: GameState, a: Agent, kit: KitId, fought: Gear) {
  const which = layoutForKit(kit);
  // Guns come home as loaded as they went out; kits are refilled.
  const home = cloneGear(fought);
  for (const x of home.stowed) if (!x.loaded) delete x.ammo;
  const b = readyBase(s, a.baseId);
  const before = gearOf(a, which);
  const stayed: { item: ItemId; place: Place; load: Load }[] = [];
  for (const slot of WORN) {
    const x = before[slot];
    if (x && !allowedWith(x, kit))
      stayed.push({ item: x, place: { slot }, load: slot === "weapon" ? before : {} });
  }
  for (const x of before.stowed)
    if (!allowedWith(x.item, kit))
      stayed.push({ item: x.item, place: { in: x.in, x: x.x, y: x.y }, load: x });
  for (const { item, place, load } of stayed) {
    const l: Load = { ammo: load.ammo, count: load.count, loaded: load.loaded };
    if (canPut(home, item, place)) putIn(home, item, place, l);
    else if (!stowAnywhere(home, item, l, false) && b) {
      addStock(b, item, l.count ?? 1);
      if (l.loaded && l.ammo) addStock(b, l.loaded, l.ammo);
    }
  }
  // Picked up in battle and no good in low viz: into the armoury.
  if (which === "lowViz" && b) {
    for (const slot of WORN)
      if (home[slot] && layoutBlocker(which, home[slot]!))
        addStock(b, takeOut(home, { slot })!.item, 1);
    for (const x of [...home.stowed])
      if (layoutBlocker(which, x.item)) {
        const out = takeOut(home, { in: x.in, x: x.x, y: x.y })!;
        addStock(b, out.item, out.count ?? 1);
      }
  }
  if (which === "tactical") a.gear = home;
  else a.lowViz = home;
}
