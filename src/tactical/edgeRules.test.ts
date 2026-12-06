// What edges do to what flies at them (map.ts EDGE_INFO): fences hide, cover
// and break by their rules, the way glass does.
import { describe, expect, it } from "vitest";
import { deviate, muzzle, pointAim, toWorld, trace } from "./ballistics";
import { breakEdges, brittleAround } from "./doors";
import { layFences } from "./map/fences";
import {
  E,
  edgeAt,
  emptyMap,
  setTile,
  T,
  type BattleMap,
  type FurnitureKind,
  type Pt3,
} from "./map/map";
import { coverAround, lineOfSight, throwLine } from "./rules";
import type { Battle } from "./battle";

const P = (x: number, y: number, z = 0): Pt3 => ({ x, y, z });

/** Open ground with a two-tile fence piece standing on the east edges of (6, 4) and (6, 5). */
function fenced(kind: FurnitureKind): BattleMap {
  const m = emptyMap(16, 16, 1, 0, "urban", 1);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) setTile(m, x, y, 0, T.FLOOR, "grass");
  m.furniture = layFences(m, [{ x: 6, y: 4, z: 0, w: 1, h: 2, kind, dx: 1, dy: 0 }]);
  return m;
}
const fig = (id: string, p: Pt3) => ({ id, ...p, h: 1.78, r: 0.3 });
/** A round (or a rocket) from (2, 5) at (12, 5): at chest height, or low (0.2 m at the target). */
function shoot(m: BattleMap, { low = false, rocket = false } = {}) {
  const a = muzzle(P(2, 5), "agent");
  const aim = low ? toWorld(P(12, 5), 0.2) : pointAim(P(12, 5));
  return trace(m, a, deviate(a, aim, 0, 0), [fig("t", P(12, 5))], "me", rocket);
}
const battle = (m: BattleMap) => ({ map: m }) as Battle;
const EAST = { x: 6, y: 5, z: 0, dx: 1, dy: 0 };

describe("edges: cover, sight and what breaks them", () => {
  it("a board fence hides and covers like a wall; one round into it breaks the whole piece", () => {
    const m = fenced("privacy_fence");
    expect(lineOfSight(m, P(2, 5), P(12, 5))).toBe(false);
    expect(coverAround(m, P(7, 5))[1]).toBe(2); // from the west
    const shot = shoot(m);
    expect(shot.unit).toBeNull();
    expect(shot.broke).toEqual([EAST]);
    breakEdges(battle(m), shot.broke, P(2, 5));
    expect(edgeAt(m, 6, 5, 0, 1, 0)).toBe(E.NONE);
    expect(edgeAt(m, 6, 4, 0, 1, 0)).toBe(E.NONE); // both its tiles
    expect(lineOfSight(m, P(2, 5), P(12, 5))).toBe(true);
    expect(coverAround(m, P(7, 5))[1]).toBe(0);
  });

  it("a low fence is half cover: a low round stops in it and breaks it, a round over it flies on", () => {
    const m = fenced("picket_fence");
    expect(lineOfSight(m, P(2, 5), P(12, 5))).toBe(true);
    expect(coverAround(m, P(7, 5))[1]).toBe(1);
    expect(shoot(m).unit).toBe("t");
    expect(shoot(m).broke).toEqual([]);
    const low = shoot(m, { low: true });
    expect(low.unit).toBeNull();
    expect(low.broke).toEqual([EAST]);
    const ev = breakEdges(battle(m), low.broke, P(2, 5));
    expect(ev).toMatchObject([{ kind: "break" }]);
    expect(edgeAt(m, 6, 4, 0, 1, 0)).toBe(E.NONE);
  });

  it("wire is no cover and hides nothing: rounds fly through, a rocket goes off on it, a blast tears it", () => {
    const m = fenced("chainlink_fence");
    expect(edgeAt(m, 6, 5, 0, 1, 0)).toBe(E.WIRE);
    expect(lineOfSight(m, P(2, 5), P(12, 5))).toBe(true);
    expect(coverAround(m, P(7, 5))[1]).toBe(0);
    const round = shoot(m, { low: true });
    expect(round.unit).toBe("t");
    expect(round.broke).toEqual([]);
    const rocket = shoot(m, { rocket: true });
    expect(rocket.unit).toBeNull();
    expect(rocket.at.x).toBeCloseTo(7 * 1.5, 0);
    // A fire doesn't break wire; a blast does, the whole piece.
    expect(brittleAround(battle(m), [P(6, 5)], "hit")).toEqual([]);
    breakEdges(battle(m), brittleAround(battle(m), [P(6, 5)], "blast"), P(6, 5));
    expect(edgeAt(m, 6, 4, 0, 1, 0)).toBe(E.NONE);
    expect(edgeAt(m, 6, 5, 0, 1, 0)).toBe(E.NONE);
  });

  it("barbed wire is low: a rocket flies over it", () => {
    const m = fenced("barbed_fence");
    expect(edgeAt(m, 6, 5, 0, 1, 0)).toBe(E.BARBED);
    expect(shoot(m, { rocket: true }).unit).toBe("t");
  });

  it("a grenade can't be thrown through chain-link over head height; it's lobbed over anything lower", () => {
    expect(throwLine(fenced("chainlink_fence"), P(2, 5), P(12, 5))).toBe(false);
    expect(throwLine(fenced("barbed_fence"), P(2, 5), P(12, 5))).toBe(true);
    expect(throwLine(fenced("picket_fence"), P(2, 5), P(12, 5))).toBe(true);
  });

  it("a metal gate is half cover that nothing breaks; a fire burns a wooden fence", () => {
    const gate = fenced("farm_gate");
    expect(edgeAt(gate, 6, 5, 0, 1, 0)).toBe(E.RAIL);
    expect(shoot(gate, { low: true }).broke).toEqual([]);
    expect(brittleAround(battle(gate), [P(6, 5)], "blast")).toEqual([]);
    const wood = fenced("rail_fence");
    expect(brittleAround(battle(wood), [P(6, 5)], "hit")).toHaveLength(1);
  });
});
