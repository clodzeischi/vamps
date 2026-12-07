// What things weigh aboard an aircraft, against its seats (docs/design/base.md, cargo): a leaf
// module, so that the armoury (sim/people/equipment.ts) can weigh a jet's hold as well.
import { AMMO, CALIBRES, isAmmo } from "../../data/ammo";
import { AIRCRAFT } from "../../data/aircraft";
import { ITEM_LOAD, sampleOf, type ItemId } from "../../data/equipment";
import type { Aircraft, Cargo } from "../core/state";

/** Load each thing takes against an aircraft's capacity (docs/design/base.md). */
export const LOAD = { person: 1, captive: 2 };
/** Items in a load: rounds count by the box (a batch), the rest one each. */
export const itemCount = (items: Partial<Record<ItemId, number>> | undefined) =>
  (Object.entries(items ?? {}) as [ItemId, number][]).reduce(
    (t: number, [x, n]) =>
      t + (isAmmo(x) ? Math.ceil((n ?? 0) / CALIBRES[AMMO[x].calibre].batch) : (n ?? 0)),
    0,
  );
/** Load one item takes aboard: a tissue sample nothing, a box of rounds by the batch, the rest a quarter seat. */
export const itemLoad = (x: ItemId) =>
  sampleOf(x) ? 0 : isAmmo(x) ? ITEM_LOAD / CALIBRES[AMMO[x].calibre].batch : ITEM_LOAD;
export const cargoLoad = (c: Cargo | undefined) =>
  c
    ? c.captives.length * LOAD.captive +
      itemCount(Object.fromEntries(Object.entries(c.items ?? {}).filter(([x]) => !sampleOf(x)))) *
        ITEM_LOAD
    : 0;
export const capacityOf = (kind: keyof typeof AIRCRAFT) => AIRCRAFT[kind].seats;

/** Seats left aboard an aircraft: its capacity less the people aboard and the cargo. */
export const roomAboard = (a: Aircraft) =>
  capacityOf(a.kind) - a.aboard.length * LOAD.person - cargoLoad(a.cargo);
