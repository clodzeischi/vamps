// A defence (docs/design/levels.md, Defence): our base, attacked. The team
// holds it against waves from the edges. The staff (scientists, engineers,
// analysts) aren't ours to command; in an ordinary raid or assault they
// shelter in their rooms. A captive in containment stays where it is:
// unarmed, no part of the fight, and nobody can take it out.
// The fall of Padova (doomed) is different: each turn, before the enemy moves,
// each of the staff runs from cover to cover for the stairs, up to the roof and
// onto the helipad, and is out; and from the first moment the fusion centre and
// the SIGINT centre burn: the Order destroys what it knows before it can be taken.
import { idx, type Pt3 } from "./map/map";
import { coverAround } from "./rules";
import { battleRng, onMap, type Battle, type BattleEvent, type Unit } from "./battle";
import { canStand, fromIdx, pathTo, reach, walk } from "./movement";
import type { ItemId } from "../data/equipment";
import { allItems } from "../sim/people/inventory";

/** Turns the destruction fires burn (the battle, near enough). */
export const PURGE_TURNS = 40;
/** Tiles alight in each fusion centre and SIGINT room. */
const PURGE_TILES = 4;

/** A staff member's role: the room they start in. */
export type StaffRole = "scientist" | "engineer" | "analyst";
const ROOMS_OF: Record<StaffRole, string[]> = {
  scientist: ["lab", "bsl4"],
  engineer: ["workshop"],
  analyst: ["sigint", "fusion"],
};

/** Free tiles in the base's rooms of these kinds (any room, if none). */
function roomTiles(b: Battle, kinds: string[]): Pt3[] {
  const rooms = (b.map.baseRooms ?? []).filter((r) => kinds.includes(r.kind));
  const out: Pt3[] = [];
  for (const r of rooms)
    for (let y = r.y0; y <= r.y1; y++)
      for (let x = r.x0; x <= r.x1; x++) {
        const p = { x, y, z: r.z };
        if (canStand(b, p) && !(b.fire[idx(b.map, x, y, r.z)] ?? 0)) out.push(p);
      }
  return out;
}

/** A tile for a staff member: in their own kind of room, else quarters or an office. */
export function staffSpot(b: Battle, role: StaffRole): Pt3 | null {
  const r = battleRng(b);
  for (const kinds of [ROOMS_OF[role], ["quarters", "office"], ["lobby"]]) {
    const tiles = roomTiles(b, kinds);
    if (tiles.length) return r.pick(tiles);
  }
  return null;
}

/** A tile for the Perfecti Sample: in the laboratory, else wherever a scientist would be. */
export const sampleSpot = (b: Battle): Pt3 | null => staffSpot(b, "scientist");

/** Whether an operator who got out (or stood at a win) carries this item. */
export const carriedOut = (b: Battle, item: ItemId) =>
  b.units.some(
    (u) =>
      u.kind === "agent" &&
      u.alive &&
      (u.evacuated || b.result === "won") &&
      allItems(u.gear).includes(item),
  );

/** A tile in containment for a captive (inside a cell if it can). */
export const captiveSpot = (b: Battle): Pt3 | null => {
  const tiles = roomTiles(b, ["containment"]);
  return tiles.length ? battleRng(b).pick(tiles) : null;
};

/** The fusion centre and the SIGINT room set alight. */
export function purge(b: Battle) {
  const r = battleRng(b);
  for (const room of (b.map.baseRooms ?? []).filter(
    (x) => x.kind === "fusion" || x.kind === "sigint",
  )) {
    const tiles = r.shuffle(roomTiles(b, [room.kind]).filter((p) => inRoom(room, p)));
    for (const p of tiles.slice(0, PURGE_TILES)) b.fire[idx(b.map, p.x, p.y, p.z)] = PURGE_TURNS;
  }
}
const inRoom = (r: { z: number; x0: number; y0: number; x1: number; y1: number }, p: Pt3) =>
  p.z === r.z && p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1;

const onLz = (b: Battle, p: Pt3) => b.map.lz.some((q) => q.x === p.x && q.y === p.y && q.z === p.z);

/**
 * The staff's move: each makes for the helipad, as far as its time goes, and
 * stops in cover where it can (the farthest tile along that has some, if it's
 * nearly as far along as any). On the helipad, it's out.
 */
export function staffTurn(b: Battle): BattleEvent[] {
  const events: BattleEvent[] = [];
  const staff = b.units.filter((u) => u.kind === "staff" && onMap(u));
  if (!staff.length || !b.map.lz.length) return events;
  // How far every tile is from the helipad (the way back from it). Going round anyone in the way
  // (but not each other: they all move); where nobody leaves a way round, as the map lies, so
  // they come as near as they can rather than stand still behind a unit on the stairs.
  const pad = b.map.lz[4] ?? b.map.lz[0]!;
  const from = (units: Unit[]) =>
    reach({ ...b, units }, { ...staff[0]!, ...pad, tu: 100_000 } as Unit, 100_000).cost;
  const around = from(b.units.filter((o) => o.kind !== "staff")),
    bare = from([]);
  for (const u of staff) {
    if (onLz(b, u)) {
      events.push(...out(u));
      continue;
    }
    const toPad = around.has(idx(b.map, u.x, u.y, u.z)) ? around : bare;
    u.tu = u.maxTu;
    const r = reach(b, u, u.tu);
    let best: { p: Pt3; left: number } | null = null;
    for (const [i] of r.cost) {
      const p = fromIdx(b.map, i);
      const left = toPad.get(i);
      if (left === undefined || !canStand(b, p)) continue;
      if (!best || left < best.left) best = { p, left };
    }
    if (!best) continue;
    // Cover, if a tile with it is nearly as far along.
    let stop = best.p;
    if (!onLz(b, stop)) {
      let covered: { p: Pt3; left: number } | null = null;
      for (const [i] of r.cost) {
        const p = fromIdx(b.map, i);
        const left = toPad.get(i);
        if (left === undefined || left > best.left + 8 || !canStand(b, p)) continue;
        if (!coverAround(b.map, p).some((c) => c > 0)) continue;
        if (!covered || left < covered.left) covered = { p, left };
      }
      if (covered) stop = covered.p;
    }
    const path = pathTo(b, r, stop);
    if (!path?.length) continue;
    u.tu = 0;
    events.push(...walk(b, u, path));
    if (onMap(u) && onLz(b, u)) events.push(...out(u));
  }
  return events;
}

function out(u: Unit): BattleEvent[] {
  u.evacuated = true;
  return [{ kind: "status", unit: u.id, text: "Got out", seen: true }];
}

/** The staff: how many got out, of how many. */
export function staffOut(b: Battle): { out: number; of: number; dead: number } {
  const s = b.units.filter((u) => u.kind === "staff");
  return {
    out: s.filter((u) => u.evacuated && u.alive).length,
    of: s.length,
    dead: s.filter((u) => !u.alive).length,
  };
}
