// After the fight, and leaving: the haul aboard the aircraft on the ground, and a mission ending (its
// aircraft stay where they are, waiting for orders).
import { cargoLoad, capacityOf, itemLoad, LOAD } from "../base/transfers";
import { ITEMS, type ItemId } from "../../data/equipment";
import {
  addLog,
  type GameState,
  type Mission,
  type Aircraft,
  leadById,
  missionById,
  siteById,
} from "../core/state";
import { missionCraft } from "./dispatch";

/** Seats left aboard an aircraft: its capacity less the people aboard and the cargo. */
export const roomAboard = (a: Aircraft) =>
  capacityOf(a.kind) - a.aboard.length * LOAD.person - cargoLoad(a.cargo);

/** Each aircraft at a mission and the room it has left. */
export function haulSeats(s: GameState, m: Mission): { a: Aircraft; room: number }[] {
  return missionCraft(s, m).map((a) => ({ a, room: roomAboard(a) }));
}

/** Puts what a team took aboard the aircraft at a mission: tissue samples (they weigh nothing) on the
 *  first, crates where there's room, the dearest first. Returns what had to be left behind. */
export function stowHaul(s: GameState, m: Mission, items: ItemId[]): ItemId[] {
  const craft = missionCraft(s, m);
  if (!craft.length) return items;
  const left: ItemId[] = [];
  for (const x of [...items].sort((a, b) => (ITEMS[b]?.cost ?? 0) - (ITEMS[a]?.cost ?? 0))) {
    const into = craft.find((a) => !itemLoad(x) || roomAboard(a) >= itemLoad(x));
    if (!into) {
      left.push(x);
      continue;
    }
    const cargo = (into.cargo ??= { captives: [] });
    const held = (cargo.items ??= {});
    held[x] = (held[x] ?? 0) + 1;
  }
  return left;
}

/** Moves a captive (by id) from one aircraft on the ground to another. */
export function moveHaul(
  s: GameState,
  missionId: string,
  fromId: string,
  toId: string,
  captiveId: string,
): string | null {
  const m = missionById(s, missionId);
  if (!m?.haul) return "Nothing is being loaded there.";
  const seats = haulSeats(s, m);
  const from = seats.find((x) => x.a.id === fromId),
    to = seats.find((x) => x.a.id === toId);
  if (!from || !to || from === to) return "Choose two aircraft on the ground.";
  if (to.room < LOAD.captive) return `No room aboard ${to.a.name}.`;
  const x = from.a.cargo?.captives.find((c) => c.id === captiveId);
  if (!x) return "That captive isn't aboard.";
  from.a.cargo!.captives = from.a.cargo!.captives.filter((c) => c !== x);
  (to.a.cargo ??= { captives: [] }).captives.push(x);
  tidy(from.a);
  return null;
}

/** An empty hold is no hold. */
export function tidy(a: Aircraft) {
  const c = a.cargo;
  if (c && !c.captives.length && !Object.keys(c.items ?? {}).length && !c.devices?.length)
    delete a.cargo;
}

/** Leaves part of the haul behind to make room: a captive let go (a vampire destroyed). */
export function dropHaul(
  s: GameState,
  missionId: string,
  aircraftId: string,
  captiveId: string,
): string | null {
  const m = missionById(s, missionId);
  if (!m) return "Nothing is being loaded there.";
  const a = missionCraft(s, m).find((x) => x.id === aircraftId);
  if (!a?.cargo) return "Nothing aboard.";
  const x = a.cargo.captives.find((c) => c.id === captiveId);
  if (!x) return "That captive isn't aboard.";
  a.cargo.captives = a.cargo.captives.filter((c) => c !== x);
  addLog(
    s,
    x.kind === "vampire"
      ? `${m.city}: the captive vampire is destroyed on site.`
      : `${m.city}: the thrall is let go, hooded, by a roadside.`,
  );
  tidy(a);
  return null;
}

/** Done loading: the mission is over, and its aircraft wait for orders. */
export function finishHaul(s: GameState, missionId: string): string | null {
  const m = missionById(s, missionId);
  if (!m?.haul) return "Nothing is being loaded there.";
  endMission(s, m);
  return null;
}

/** Lets go of a mission's target (a site that had moved on was only kept for this team). */
function freeTarget(s: GameState, m: Mission) {
  if (m.target.kind === "lead") {
    const l = leadById(s, m.target.id);
    if (l?.missionId === m.id) l.missionId = null;
  } else {
    const x = siteById(s, m.target.id);
    if (x?.missionId === m.id) x.missionId = null;
    if (x?.moved) s.sites = s.sites.filter((y) => y !== x);
  }
  s.events = s.events.filter(
    (e) => !((e.kind === "arrival" || e.kind === "haul") && e.refId === m.id),
  );
}

/** A mission is over: its aircraft stay on the ground there (at the airfield, if the target is gone). */
export function endMission(s: GameState, m: Mission) {
  freeTarget(s, m);
  s.missions = s.missions.filter((x) => x !== m);
  const still = m.target.kind === "lead" ? !!leadById(s, m.target.id) : !!siteById(s, m.target.id);
  for (const a of missionCraft(s, m)) {
    if (!still) a.at = { kind: "field", city: m.city, regionId: m.regionId };
    tidy(a);
  }
}

/** An aircraft takes off from a mission not yet begun; the last to go ends it. */
export function leaveMission(s: GameState, m: Mission, a: Aircraft) {
  m.craftIds = m.craftIds.filter((id) => id !== a.id);
  if (m.craftIds.length) return;
  freeTarget(s, m);
  s.missions = s.missions.filter((x) => x !== m);
}
