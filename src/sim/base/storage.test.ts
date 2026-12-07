import { expect, it } from "vitest";
import { newCampaign } from "../campaign/campaign";
import { orderBlocker } from "../economy/market";
import { setRooms } from "./building";
import { itemSpace, storageCapacity, storageFree, storageUsed } from "./storage";

it("storage takes kit; a full store takes nothing new", () => {
  const s = newCampaign("inquisitor", 1);
  s.funds = 1e9;
  const padova = s.installations.find((b) => b.kind === "base")!;
  expect(storageCapacity(padova)).toBe(300);
  const kit = storageUsed(padova);
  expect(kit).toBeGreaterThan(0);
  expect(kit).toBeLessThan(220); // the founding armoury leaves room

  // Fill it to the last few cells: an order that won't fit is refused.
  const one = itemSpace("rifle", 1);
  padova.armoury!.rifle = (padova.armoury!.rifle ?? 0) + Math.floor((300 - kit) / one);
  expect(storageFree(s, padova)).toBeLessThan(one);
  expect(orderBlocker(s, { items: { rifle: 2 }, info: [], baseId: padova.id })).toMatch(/full/);

  // A second storage room: room again.
  setRooms(padova, "storage", 2);
  expect(orderBlocker(s, { items: { rifle: 2 }, info: [], baseId: padova.id })).toBeNull();
});
