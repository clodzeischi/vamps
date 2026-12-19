// The inventory (sim/people/inventory.ts) on the battlescape: moving things costs TU; the ground is the tiles near by.
import { type Pt3 } from "./map/map";
import { lineOfSight, WEAPONS } from "./rules";
import { type ShotMode } from "./ballistics";
import { ITEMS, type ItemId } from "../data/equipment";
import {
  canPut,
  cloneGear,
  itemAt,
  moveWithin,
  putIn,
  samePlace,
  takeOut,
  type Place,
  splitOff,
  type Gear,
} from "../sim/people/inventory";
import {
  type Battle,
  type FloorItem,
  INV_TU,
  type Unit,
  active,
  fireMode,
  isDown,
  modesOf,
} from "./battle";
import { holding, short } from "./commands";
import { dropItem } from "./harm";
import { handWeapon } from "./setup";

/** A place an item can be: in the inventory, or a floor item (by id). */
export type InvRef = Place | { floor: string };
const isFloor = (r: InvRef): r is { floor: string } => "floor" in r;

/** Within reach: this tile and the eight round it, with nothing in the way. */
const inReach = (b: Battle, u: Pt3, p: Pt3) =>
  p.z === u.z &&
  Math.max(Math.abs(p.x - u.x), Math.abs(p.y - u.y)) <= 1 &&
  ((p.x === u.x && p.y === u.y) || lineOfSight(b.map, u, p));

/** Items within reach on the ground. */
export const floorNear = (b: Battle, u: Pt3) => b.floor.filter((f) => inReach(b, u, f));

/** An item a downed operative carries, offered to a teammate as if on the ground. */
type KitItem = FloorItem & { owner: Unit; place: Place };

/** What downed operatives within reach carry (not what they wear): theirs to take. */
export function kitNear(b: Battle, u: Unit): KitItem[] {
  return b.units
    .filter((o) => o !== u && o.kind === "agent" && o.alive && isDown(o) && inReach(b, u, o))
    .flatMap((o) => {
      const at = { x: o.x, y: o.y, z: o.z, ours: true, owner: o };
      const hand: Place = { slot: "weapon" };
      const out: KitItem[] = o.gear.weapon
        ? [
            {
              ...at,
              id: `kit:${o.id}:weapon`,
              item: o.gear.weapon,
              ammo: o.ammo,
              ...(o.loaded ? { loaded: o.loaded } : {}),
              place: hand,
            },
          ]
        : [];
      for (const s of o.gear.stowed)
        out.push({
          ...at,
          id: `kit:${o.id}:${s.in}:${s.x}:${s.y}`,
          item: s.item,
          ...(s.ammo !== undefined ? { ammo: s.ammo } : {}),
          ...(s.count !== undefined ? { count: s.count } : {}),
          ...(s.loaded ? { loaded: s.loaded } : {}),
          place: { in: s.in, x: s.x, y: s.y },
        });
      return out;
    });
}

/** The ground near by, with the kit of downed teammates in reach. */
export const groundNear = (b: Battle, u: Unit): FloorItem[] => [
  ...floorNear(b, u),
  ...kitNear(b, u),
];

const refTu = (r: InvRef) =>
  isFloor(r)
    ? INV_TU.floor
    : "slot" in r
      ? INV_TU.hand
      : r.in === "pack"
        ? INV_TU.pack
        : INV_TU.pocket;
/** What moving an item costs: out of one place and into another; a shuffle within one container. */
export function inventoryCost(from: InvRef, to: InvRef): number {
  if (!isFloor(from) && !isFloor(to) && !("slot" in from) && !("slot" in to) && from.in === to.in)
    return INV_TU.shuffle;
  if (isFloor(from) && isFloor(to)) return 0;
  return refTu(from) + refTu(to);
}

/** The item at a reference: in the inventory, or on the ground near by. */
function itemAtRef(b: Battle, u: Unit, r: InvRef): { item: ItemId; ammo?: number } | null {
  if (isFloor(r)) {
    const f = groundNear(b, u).find((x) => x.id === r.floor);
    return f ? { item: f.item, ammo: f.ammo ?? f.count } : null;
  }
  if ("slot" in r && r.slot === "weapon" && u.gear.weapon)
    return { item: u.gear.weapon, ammo: u.ammo };
  return itemAt(u.gear, r);
}

/** The worn slots that can't change mid-fight. */
const lockedSlot = (r: InvRef) => !isFloor(r) && "slot" in r && r.slot !== "weapon";

/** Why an item can't move from one place to another now (null: it can). */
export function inventoryBlocker(
  b: Battle,
  u: Unit,
  from: InvRef,
  to: InvRef,
  split = false,
): string | null {
  if (b.result) return "The battle is over";
  if (b.side !== "agent" || u.side !== "agent" || u.kind === "drone" || !active(u))
    return "Not now";
  const got = itemAtRef(b, u, from);
  if (!got) return "Nothing there";
  if (lockedSlot(from) || lockedSlot(to)) return "Armour stays on in a fight";
  const hold = holding(u);
  if (hold) return hold;
  const tired = short(u, inventoryCost(from, to));
  if (tired) return tired;
  if (isFloor(to)) return null;
  if (isFloor(from)) {
    if (canPut(u.gear, got.item, to)) return null;
    if ("slot" in to && to.slot === "weapon" && ITEMS[got.item].slot === "weapon") return null; // the one in hand goes down
    return "slot" in to ? "That doesn't go there" : "It doesn't fit there";
  }
  const trial = cloneGear(u.gear);
  syncGear(u, trial);
  return moveWithin(trial, from, to, split);
}

/** The gun in hand's rounds, as the battle has them, into a gear. */
function syncGear(u: Unit, g: Gear = u.gear) {
  if (!g.weapon) return;
  g.ammo = u.ammo;
  if (u.loaded) g.loaded = u.loaded;
  else delete g.loaded;
}

/** Moves an item, paying its time. The weapon in hand's rounds go with it; the hand takes up what's put there. */
export function commandInventory(
  b: Battle,
  u: Unit,
  from: InvRef,
  to: InvRef,
  split = false,
): string | null {
  const why = inventoryBlocker(b, u, from, to, split);
  if (why) return why;
  if (!isFloor(from) && !isFloor(to) && samePlace(from, to)) return null;
  u.tu -= inventoryCost(from, to);
  syncGear(u);
  if (isFloor(to) && isFloor(from)) return null;
  if (isFloor(from) && !isFloor(to)) {
    const f = groundNear(b, u).find((x) => x.id === from.floor)!;
    if ("slot" in to && u.gear[to.slot]) {
      const old = takeOut(u.gear, to)!;
      dropItem(b, u, old.item, old, true);
    }
    putIn(u.gear, f.item, to, f);
    const k = kitNear(b, u).find((x) => x.id === f.id);
    if (k) {
      syncGear(k.owner);
      takeOut(k.owner.gear, k.place);
      syncHand(k.owner);
    } else b.floor = b.floor.filter((x) => x.id !== f.id);
  } else if (isFloor(to) && !isFloor(from)) {
    const at = itemAt(u.gear, from);
    if (split && at?.stowed && at.count !== undefined) {
      // Part of a stack to the ground.
      const n = splitOff(at.item, at.count);
      at.stowed.count = at.count - n;
      if (at.stowed.count <= 0) u.gear.stowed = u.gear.stowed.filter((x) => x !== at.stowed);
      dropItem(b, u, at.item, { count: n }, true);
    } else {
      const out = takeOut(u.gear, from)!;
      dropItem(b, u, out.item, out, true);
    }
  } else if (!isFloor(from) && !isFloor(to)) moveWithin(u.gear, from, to, split);
  syncHand(u);
  return null;
}

/** After the hand changes: the weapon, its rounds, and a fire mode it has. */
function syncHand(u: Unit) {
  const before = u.gear.weapon;
  u.weapon = handWeapon(u.gear);
  // The rounds (and their type) go with the gun they were loaded into.
  if (u.gear.weapon !== before) {
    u.loaded = u.gear.loaded;
    u.lastLoaded = u.gear.loaded ?? u.lastLoaded;
  }
  const w = WEAPONS[u.weapon];
  u.ammo = u.gear.weapon ? Math.min(w.clip, u.gear.ammo ?? 0) : w.clip;
  if (u.gear.weapon) u.gear.ammo = u.ammo;
  u.mode = fireMode(u, u.mode);
}

/** Sets the fire mode for the weapon in hand. */
export function setMode(u: Unit, mode: ShotMode): string | null {
  if (!modesOf(u).includes(mode)) return `The ${WEAPONS[u.weapon].name} doesn't fire that way`;
  u.mode = mode;
  return null;
}
