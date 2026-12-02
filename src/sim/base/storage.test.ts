import { expect, it } from "vitest";
import { newCampaign } from "../campaign/campaign";
import { orderBlocker } from "../economy/market";
import { setRooms } from "./building";
import { REMAINS_SPACE, storageCapacity, storageFree, storageUsed } from "./storage";
import { unloadCargo } from "./transfers";

it("storage takes kit and remains; a full store takes nothing new and burns what doesn't fit", () => {
  const s = newCampaign("inquisitor", 1);
  s.funds = 1e9;
  const padua = s.installations.find((b) => b.kind === "base")!;
  expect(storageCapacity(padua)).toBe(300);
  const kit = storageUsed(padua);
  expect(kit).toBeGreaterThan(0);
  expect(kit).toBeLessThan(220); // the founding armoury leaves room

  // Remains take a drawer each.
  padua.remains = 2;
  expect(storageUsed(padua)).toBe(kit + 2 * REMAINS_SPACE);

  // Fill it to the last few cells: an order that won't fit is refused.
  padua.remains = Math.floor((300 - kit) / REMAINS_SPACE);
  const free = storageFree(s, padua);
  expect(free).toBeLessThan(REMAINS_SPACE);
  expect(orderBlocker(s, { items: { rifle: 2 }, info: [], baseId: padua.id })).toMatch(/full/);

  // A helicopter lands with remains: none fit, all burned.
  const heli = s.aircraft.find((a) => a.kind === "jet")!;
  const before = padua.remains;
  heli.cargo = { remains: 2, captives: [] };
  unloadCargo(s, heli, padua);
  expect(padua.remains).toBe(before);

  // A second storage room: room again.
  setRooms(padua, "storage", 2);
  expect(orderBlocker(s, { items: { rifle: 2 }, info: [], baseId: padua.id })).toBeNull();
});
