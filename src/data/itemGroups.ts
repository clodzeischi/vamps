// The shelves equipment is listed under (workshops, the dark web, stores): one group an item.
import { isAmmo } from "./ammo";
import { ITEMS, sampleOf, type ItemId } from "./equipment";

export type ItemGroup =
  "weapons" | "ammo" | "armour" | "grenades" | "medical" | "equipment" | "samples";

export const ITEM_GROUPS: { id: ItemGroup; name: string }[] = [
  { id: "weapons", name: "Weapons" },
  { id: "ammo", name: "Ammunition" },
  { id: "armour", name: "Armour" },
  { id: "grenades", name: "Grenades" },
  { id: "medical", name: "Medical" },
  { id: "equipment", name: "Equipment" },
  { id: "samples", name: "Samples" },
];

export function itemGroup(id: ItemId): ItemGroup {
  if (sampleOf(id)) return "samples";
  if (isAmmo(id)) return "ammo";
  const d = ITEMS[id];
  if (!d) return "equipment";
  if (d.slot === "weapon") return "weapons";
  if (d.slot === "armour" || (d.slot === "helmet" && !d.optics)) return "armour";
  if (d.use === "throw") return "grenades";
  if (d.use === "heal" || d.use === "inject" || d.heals || d.regen) return "medical";
  return "equipment";
}

/** Things listed in group order (stable within a group), as [group, things] for the groups that have any. */
export function byGroup<T>(xs: T[], idOf: (x: T) => ItemId | undefined) {
  const out = new Map<ItemGroup, T[]>();
  for (const x of xs) {
    const id = idOf(x);
    const g = id ? itemGroup(id) : "equipment";
    out.set(g, [...(out.get(g) ?? []), x]);
  }
  return ITEM_GROUPS.filter((g) => out.has(g.id)).map((g) => ({ ...g, items: out.get(g.id)! }));
}
