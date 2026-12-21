import { describe, expect, it } from "vitest";
import { E, T, emptyMap, setEdge, setTile } from "../../tactical/map/map";
import { snowMap } from "./snow";

describe("winter surface mask", () => {
  it("keeps roof heights exact and uses the ground under vehicles", () => {
    const m = emptyMap(4, 1, 3, 1, "rural", 1);
    setTile(m, 0, 0, 1, T.FLOOR, "grass");
    setTile(m, 1, 0, 1, T.LOW, "car");
    setTile(m, 2, 0, 1, T.FLOOR, "road");
    setTile(m, 3, 0, 2, T.FLOOR, "roof");
    const data = snowMap(m, (x) => (x === 1 ? "dirt" : null)).image.data!;
    expect([data[0], data[4], data[8], data[12]]).toEqual([1, 1, 1, 2]);
    expect(data[1]).toBeGreaterThan(data[5]!);
    expect(data[5]).toBeGreaterThan(data[9]!);
    expect(data[6]).toBeGreaterThan(data[2]!);
    expect(data[6]).toBeLessThan(data[10]!);
    expect(data[14]).toBe(0);
  });

  it("banks against walls, fences, hedges and kerbs and leaves doorways clear", () => {
    const m = emptyMap(3, 3, 1, 0, "urban", 1);
    setTile(m, 1, 1, 0, T.FLOOR, "road");
    setTile(m, 2, 1, 0, T.HIGH, "hedge");
    setTile(m, 1, 2, 0, T.FLOOR, "pavement");
    setTile(m, 0, 0, 0, T.HIGH, "tree");
    setEdge(m, 1, 1, 0, -1, 0, E.WALL);
    setEdge(m, 1, 1, 0, 0, -1, E.FENCE);
    const flags = () => snowMap(m, () => null).image.data!;
    expect(flags()[3]).toBe(16);
    expect(flags()[19]).toBe(15);
    setEdge(m, 1, 1, 0, 0, -1, E.DOOR);
    expect(flags()[19]).toBe(13);
  });
});
