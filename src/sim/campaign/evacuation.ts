// Getting out of a fallen base (docs/design/story.md, the fall): each jet at home takes
// people in its seats (operators first, then staff) and fills what's left of its hold
// from the base's stores, the dearest first. It then waits at an airfield nearby for the
// player's orders, or, out of Padova, flies on to the refuge.
import { AMMO, CALIBRES, isAmmo } from "../../data/ammo";
import { ITEMS, sampleOf, type ItemId } from "../../data/equipment";
import { holdFits, pinHold, seatsLeft } from "../base/load";
import { distanceNm } from "../core/geo";
import { addStock } from "../people/equipment";
import { aircraftAt, hangarsOf } from "../people/personnel";
import { flightPlan, flyTo } from "../missions/flight";
import { isCraftDeployed, type Aircraft, type GameState, type Installation } from "../core/state";

/** What a piece of kit is worth, for loading the dearest first: rounds by the box. */
const pieceCost = (x: ItemId) =>
  isAmmo(x) ? AMMO[x].cost * CALIBRES[AMMO[x].calibre].batch : (ITEMS[x]?.cost ?? 0);

/** The jets at home at a base. */
export const jetsHome = (s: GameState, b: Installation) =>
  s.aircraft.filter((a) => a.baseId === b.id && !isCraftDeployed(s, a));

/** Seats the jets at home have for an evacuation (no one aboard yet). */
export const seatsHome = (s: GameState, b: Installation) =>
  jetsHome(s, b).reduce((t, a) => t + seatsLeft({ ...a, aboard: [] }), 0);

/**
 * Loads the jets at a base for getting out: everyone aboard comes off first, then `people`
 * board in order while there are seats; the holds are filled from the base's stores (tissue
 * samples aside: they go with the work). Returns who got a seat.
 */
export function loadOut(base: Installation, jets: Aircraft[], people: string[]): string[] {
  for (const a of jets) a.aboard = [];
  const queue = [...people];
  for (const a of jets) a.aboard = queue.splice(0, Math.max(0, seatsLeft(a)));
  const stores = base.armoury ?? {};
  const kit = (Object.entries(stores) as [ItemId, number][])
    .filter(([x, n]) => n > 0 && !sampleOf(x))
    .sort(([x], [y]) => pieceCost(y) - pieceCost(x));
  for (const a of jets)
    for (const [x] of kit) {
      const have = stores[x] ?? 0;
      if (have <= 0) continue;
      const aboard = a.cargo?.items?.[x] ?? 0;
      // The most of it that still fits, by halving.
      let lo = 0,
        hi = have;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (holdFits(a, { ...a.cargo?.items, [x]: aboard + mid })) lo = mid;
        else hi = mid - 1;
      }
      if (!lo) continue;
      const cargo = (a.cargo ??= { captives: [] });
      (cargo.items ??= {})[x] = aboard + lo;
      addStock(base, x, -lo);
    }
  for (const a of jets) pinHold(a);
  return jets.flatMap((a) => a.aboard);
}

/** A jet on the ground at an airfield by a base that is gone, waiting for orders. */
export function parkNear(a: Aircraft, base: Installation) {
  a.pos = { lat: base.pos.lat + 0.08, lon: base.pos.lon + 0.08 };
  a.at = {
    kind: "field",
    city: base.name.replace(/^(Base|Cell) /, ""),
    regionId: base.regionId,
  };
}

/** Where a jet out of Padova flies: the nearest of these bases it can reach with a hangar free
 *  (`taken`: hangars there already promised to other jets out; the refuge's are always kept
 *  for them), or null. */
export function evacuationBase(
  s: GameState,
  a: Aircraft,
  bases: Installation[],
  refuge: Installation | null,
  taken: (b: Installation) => number = () => 0,
): Installation | null {
  const near = [...bases].sort((x, y) => distanceNm(a.pos, x.pos) - distanceNm(a.pos, y.pos));
  return (
    near.find(
      (b) =>
        (b === refuge || aircraftAt(s, b.id).length + taken(b) < hangarsOf(b)) &&
        !!flightPlan(s, a.id, { kind: "base", id: b.id }),
    ) ?? null
  );
}

/** Sends a jet off to a base, paid for even into debt. False: it couldn't go. */
export function flyOut(s: GameState, a: Aircraft, to: Installation): boolean {
  const home = a.baseId;
  a.baseId = to.id; // its hangar there now, so the room it needs there is its own
  if (flyTo(s, a.id, { kind: "base", id: to.id }, true) === null) return true;
  a.baseId = home;
  return false;
}
