// Per-agent equipment (docs/design/base.md, docs/design/inventory.md): the
// armoury at each base, buying, equipping, and what a kit lets each agent
// take along. The loadout is a grid (sim/people/inventory.ts); here it meets the
// armoury, which is a plain count per item.
import {
  allowedWith,
  ITEMS,
  MEDKIT_HEAL,
  profileOf,
  STANDARD_ISSUE,
  type ItemId,
} from "../../data/equipment";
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
  helmet: ItemId | null;
  stowed: Stowed[];
} {
  const g = cloneGear(gearOf(a));
  return {
    gear: g,
    weapon: g.weapon ?? "knife",
    armour: g.armour ?? null,
    helmet: g.helmet ?? null,
    stowed: g.stowed,
  };
}

export const agentFirepower = (a: Kitted) => ITEMS[carried(a).weapon].firepower ?? 0.55;
/** Armour and helmet together (capped by the caller). */
export const agentArmour = (a: Kitted) => {
  const c = carried(a);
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

/** Rearranges an agent's loadout: from one place to another (a worn item swaps if the slot is taken). */
export function moveGear(
  s: GameState,
  agentId: string,
  from: Place,
  to: Place,
  split = false,
): string | null {
  const at = atHome(s, agentId);
  if (typeof at === "string") return at;
  return moveWithin(gearRef(at.a), from, to, split);
}

/** Unloads the gun in a loadout's hand: its rounds back as a stack (what finds no room, to the armoury). */
export function unloadGear(s: GameState, agentId: string): string | null {
  const at = atHome(s, agentId);
  if (typeof at === "string") return at;
  const out = unload(gearRef(at.a));
  if (typeof out === "string") return out;
  if (out.left > 0) addStock(at.b, out.item, out.left);
  delete gearRef(at.a).loaded;
  return null;
}

/** Takes one from the base's armoury into a place in a loadout. A worn item already there goes back to the armoury, its rounds too. */
export function fromArmoury(
  s: GameState,
  agentId: string,
  item: ItemId,
  to?: Place,
): string | null {
  const at = atHome(s, agentId);
  if (typeof at === "string") return at;
  const { a, b } = at;
  if (item === "knife") return "Every operative has one.";
  if (stockAt(b, item) <= 0) return `None in ${b.name}'s armoury.`;
  const g = gearRef(a);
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
    if ("slot" in to && g[to.slot]) {
      // What was worn goes back to the armoury, with the rounds in it.
      const old = takeOut(g, to)!;
      addStock(b, old.item, 1);
      if (old.loaded && old.ammo) addStock(b, old.loaded, old.ammo);
    }
    if (!canPut(g, item, to)) return "It doesn't fit there.";
    putIn(g, item, to);
  }
  addStock(b, item, -1);
  return null;
}

/** Puts what's at a place in a loadout back in the base's armoury. */
export function toArmoury(s: GameState, agentId: string, from: Place): string | null {
  const at = atHome(s, agentId);
  if (typeof at === "string") return at;
  const out = takeOut(gearRef(at.a), from);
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
): string | null {
  const at = atHome(s, agentId);
  if (typeof at === "string") return at;
  if (!item || item === "knife") {
    if (gearOf(at.a)[slot]) return toArmoury(s, agentId, { slot });
    return null;
  }
  if (ITEMS[item].slot !== slot) return "That doesn't go there.";
  return fromArmoury(s, agentId, item, { slot });
}

const score = {
  weapon: (x: ItemId) => ITEMS[x].firepower ?? 0,
  armour: (x: ItemId) => ITEMS[x].armour ?? 0,
  helmet: (x: ItemId) => ITEMS[x].armour ?? 0,
} satisfies Record<WornSlot, (x: ItemId) => number>;

/** Kits an operative out for a posture (the bots' quartermaster): what that posture wouldn't carry goes
 *  back to the armoury, then the best the armoury has for it (keeping what's already better), with magazines. */
export function issueBest(s: GameState, agentId: string, kit: KitId): string | null {
  const at = atHome(s, agentId);
  if (typeof at === "string") return at;
  const { a, b } = at;
  const g0 = gearRef(a);
  for (const slot of WORN)
    if (g0[slot] && !allowedWith(g0[slot]!, kit)) toArmoury(s, a.id, { slot });
  for (const x of [...g0.stowed])
    if (!allowedWith(x.item, kit)) toArmoury(s, a.id, { in: x.in, x: x.x, y: x.y });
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
    const x = best(slot, gearOf(a)[slot]);
    if (x) equip(s, a.id, slot, x);
  }
  // Rounds for the weapon in hand (it loaded, and two loads more: the type there's most of), an
  // M67 and an incendiary with tactical kit, a medkit: while there's room.
  const gun = gearOf(a).weapon;
  const cal = calibreOf(gun);
  if (gun && cal) {
    const kinds = ammoOf(cal).filter((x) => stockAt(b, x) > 0 && allowedWith(x, kit));
    const pick =
      kinds.find((x) => x === gearOf(a).loaded) ??
      kinds.sort((x, y) => stockAt(b, y) - stockAt(b, x))[0];
    if (pick) {
      if (!gearOf(a).ammo) fromArmoury(s, a.id, pick, { slot: "weapon" });
      const want = clipOf(gun) * 2 - countOf(gearOf(a), pick);
      if (want > 0) {
        const g = gearRef(a);
        const n = Math.min(want, stockAt(b, pick));
        const left = stowRounds(g, pick, n);
        addStock(b, pick, -(n - left));
      }
    }
  }
  const wants: ItemId[] = ["frag", "incendiary", "medkit"];
  const have: Partial<Record<ItemId, number>> = {};
  for (const want of wants) {
    have[want] = (have[want] ?? 0) + 1;
    if (countOf(gearOf(a), want) >= have[want]! || !allowedWith(want, kit) || stockAt(b, want) <= 0)
      continue;
    fromArmoury(s, a.id, want);
  }
  return null;
}

/** Whether the base's armoury has something better for this agent and kit (a weapon, armour or a helmet). */
export function issueWouldHelp(s: GameState, a: Agent, kit: KitId): boolean {
  const b = readyBase(s, a.baseId);
  if (!b || isDeployed(s, a)) return false;
  const c = carried(a);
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
