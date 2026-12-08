// A thrown grenade's flight: a lob that lands where it's thrown on open ground,
// bounces off what it meets, and falls down a stairwell.
import { describe, expect, it } from "vitest";
import { E, emptyMap, setEdge, setTile, T, type BattleMap, type Pt3 } from "./map/map";
import { throwFlight } from "./throwing";
import { LEVEL_H } from "./map/geometry";

const P = (x: number, y: number, z = 0): Pt3 => ({ x, y, z });

/** `levels` storeys of floor, 16 × 12, and over them open sky, or with `roof` a roof (the floor of
 *  one more level). */
function building(levels: number, roof = false): BattleMap {
  const m = emptyMap(16, 12, levels + 1, 0, "urban", 1);
  for (let z = 0; z < m.levels; z++)
    for (let y = 0; y < 12; y++)
      for (let x = 0; x < 16; x++)
        if (z < levels || roof) setTile(m, x, y, z, T.FLOOR, z === 0 ? "grass" : "concrete");
  return m;
}
/** A wall all the way along the east edge of column `x`, on the given levels. */
function wall(m: BattleMap, x: number, levels: number[]) {
  for (const z of levels) for (let y = 0; y < m.h; y++) setEdge(m, x, y, z, 1, 0, E.WALL, "brick");
}

describe("throwing", () => {
  it("lands where it's thrown on open ground, without a bounce off anything", () => {
    const m = building(1);
    const f = throwFlight(m, P(2, 5), P(9, 6));
    expect(f.land).toEqual(P(9, 6));
    expect(f.caroms).toBe(0);
    // An arc: it rises above the hand before it comes down.
    expect(Math.max(...f.path.map((p) => p.y))).toBeGreaterThan(2.5);
  });

  it("goes over a garden wall when the lob clears it", () => {
    const m = building(1);
    wall(m, 5, [0]); // one storey high; nothing above
    const f = throwFlight(m, P(3, 5), P(8, 5));
    expect(f.land).toEqual(P(8, 5));
  });

  it("bounces back off a wall too high to clear, and lies on the thrower's side", () => {
    const m = building(1, true); // a roofed single storey: the lob meets the ceiling and the wall
    wall(m, 5, [0]);
    const f = throwFlight(m, P(2, 5), P(7, 5));
    expect(f.caroms).toBeGreaterThan(0);
    expect(f.land.x).toBeLessThanOrEqual(5);
  });

  it("stays under a ceiling indoors: a flat lob lands on the spot", () => {
    const m = building(1, true); // a storey with a roof over it
    const f = throwFlight(m, P(2, 5, 0), P(8, 5, 0));
    expect(f.land).toEqual(P(8, 5, 0));
    expect(Math.max(...f.path.map((p) => p.y))).toBeLessThan(LEVEL_H);
  });

  it("falls down a stairwell to the floor below", () => {
    const m = building(2, true);
    // The well: no floor on level 1 over (9..10, 4..6); the flight down on level 0.
    for (let y = 4; y <= 6; y++)
      for (let x = 9; x <= 10; x++) {
        setTile(m, x, y, 1, T.VOID, "none");
        if (x === 10) setTile(m, x, y, 0, T.STAIRS, "concrete");
      }
    const f = throwFlight(m, P(5, 5, 1), P(9, 5, 0));
    expect(f.land.z).toBe(0);
    expect(Math.abs(f.land.x - 9) + Math.abs(f.land.y - 5)).toBeLessThanOrEqual(1);
  });

  it("goes through a window's glass, breaking it", () => {
    const m = building(1, true);
    for (let y = 0; y < m.h; y++) setEdge(m, 5, y, 0, 1, 0, y === 5 ? E.WINDOW : E.WALL, "brick");
    const f = throwFlight(m, P(3, 5), P(8, 5));
    expect(f.land.x).toBeGreaterThan(5);
    expect(f.broke).toContainEqual({ x: 5, y: 5, z: 0, dx: 1, dy: 0 });
  });
});
