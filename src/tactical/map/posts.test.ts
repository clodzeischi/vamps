// Posts stand on grid corners (map.ts cornerOf): street lamps, bollards and
// signs, corner pieces (a hydrant, a mailbox). No tile is in their way, and
// no diagonal step goes through one.
import { describe, expect, it } from "vitest";
import { canStep, cornerOf, emptyMap, lampPost, postAt, setTile, T, type BattleMap } from "./map";

/** Pavement with a road along its south side (y = 7). */
function street(): BattleMap {
  const m = emptyMap(8, 8, 1, 0, "urban", 0);
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) setTile(m, x, y, 0, T.FLOOR, y === 7 ? "road" : "pavement");
  return m;
}

describe("posts on grid corners", () => {
  it("a piece's corner is on its front side; each facing picks a different one", () => {
    expect(cornerOf(3, 3, 0, 1)).toEqual({ x: 3, y: 4 });
    expect(cornerOf(3, 3, 1, 0)).toEqual({ x: 4, y: 4 });
    expect(cornerOf(3, 3, 0, -1)).toEqual({ x: 4, y: 3 });
    expect(cornerOf(3, 3, -1, 0)).toEqual({ x: 3, y: 3 });
  });

  it("a street lamp's post is on its tile's corner by the road; fittings, wall lamps and firelight have none", () => {
    const m = street();
    expect(lampPost(m, { x: 3, y: 6, z: 0 })).toEqual({ x: 3, y: 7 });
    expect(lampPost(m, { x: 3, y: 6, z: 0, ceiling: true })).toBeNull();
    expect(lampPost(m, { x: 3, y: 6, z: 0, wall: [0, -1] })).toBeNull();
    expect(lampPost(m, { x: 3, y: 6, z: 0, fire: true })).toBeNull();
  });

  it("its tiles stay walkable; only a diagonal step through the post's corner is blocked", () => {
    const m = street();
    m.lights = [{ x: 3, y: 6, z: 0 }];
    expect(postAt(m, 3, 7, 0)).toBe(true);
    expect(canStep(m, 3, 6, 0, -1, 1)).toBe(false); // (3, 6) → (2, 7) passes the corner (3, 7)
    expect(canStep(m, 2, 6, 0, 1, 1)).toBe(false); // (2, 6) → (3, 7)
    expect(canStep(m, 3, 6, 0, 0, 1)).toBe(true);
    expect(canStep(m, 3, 6, 0, 1, 1)).toBe(true); // through (4, 7): clear
  });

  it("corner pieces and corner dressing block the same way", () => {
    const m = street();
    m.furniture = [{ x: 1, y: 1, z: 0, w: 1, h: 1, kind: "fire_hydrant", dx: 1, dy: 0 }];
    m.decor = [{ kind: "bollard", x: 5, y: 3, z: 0, dx: 0, dy: 1 }];
    expect(canStep(m, 1, 1, 0, 1, 1)).toBe(false); // the hydrant on (2, 2)
    expect(canStep(m, 4, 2, 0, 1, 1)).toBe(false); // the bollard on (5, 3)
    expect(canStep(m, 1, 1, 0, -1, -1)).toBe(true);
  });
});
