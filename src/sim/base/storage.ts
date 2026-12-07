// Storage space at a base (docs/design/base.md, "Storage"): the armoury's stock takes room; storage
// rooms give it. Nothing new is bought, made or couriered into a full store. What teams carry home, and kit taken off an operative,
// always goes in (a store can be over full, and then takes nothing new).
import { AMMO, CALIBRES, isAmmo } from "../../data/ammo";
import { FACILITIES } from "../../data/installations";
import { ITEMS, type ItemId } from "../../data/equipment";
import type { GameState, Installation } from "../core/state";
import { countRooms } from "./building";

/** Space so many of an item take: its inventory cells; rounds by the full stack. */
export function itemSpace(item: ItemId, n: number): number {
  if (isAmmo(item)) {
    const c = CALIBRES[AMMO[item].calibre];
    return (n / c.stack) * c.size[0] * c.size[1];
  }
  const d = ITEMS[item];
  return d ? d.size[0] * d.size[1] * n : n;
}

export const itemsSpace = (items: Partial<Record<ItemId, number>> | undefined): number =>
  Object.entries(items ?? {}).reduce((t, [x, n]) => t + itemSpace(x as ItemId, n ?? 0), 0);

/** Space the base has: its storage rooms. */
export const storageCapacity = (b: Installation): number =>
  countRooms(b, "storage") * FACILITIES.storage.holds!;

/** Space taken now: the armoury's stock. */
export const storageUsed = (b: Installation): number => Math.ceil(itemsSpace(b.armoury));

/** Space promised to parcels and couriers still on their way here. */
export const storageIncoming = (s: GameState, baseId: string): number =>
  Math.ceil(
    (s.shipments ?? [])
      .filter((x) => x.toBaseId === baseId)
      .reduce((t, x) => t + itemsSpace(x.items), 0),
  );

/** Space left once everything on its way has arrived (negative when over full). */
export const storageFree = (s: GameState, b: Installation): number =>
  storageCapacity(b) - storageUsed(b) - storageIncoming(s, b.id);

/** Why so much can't come into a base's store, or null if it fits. */
export function storageBlocker(s: GameState, b: Installation, space: number): string | null {
  if (!countRooms(b, "storage")) return `${b.name} has no storage.`;
  const free = storageFree(s, b);
  if (Math.ceil(space) <= free) return null;
  return free > 0
    ? `Storage at ${b.name} is nearly full: ${Math.ceil(space)} needed, ${free} free.`
    : `Storage at ${b.name} is full.`;
}
