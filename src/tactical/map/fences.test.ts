import { describe, expect, it } from "vitest";
import { compile } from "./blocks";
import { BLOCKS } from "../../data/blockBank";
import { fenceEdge, isFence, layFences } from "./fences";
import { E, edgeAt, emptyMap, setEdge, setTile, T, tileAt, type Furniture } from "./map";

const ground = (w = 8, h = 8) => {
  const m = emptyMap(w, h, 1, 0, "urban", 0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) setTile(m, x, y, 0, T.FLOOR, "grass");
  return m;
};
const fence = (x: number, y: number, w: number, h: number, dx: number, dy: number): Furniture => ({
  x,
  y,
  z: 0,
  w,
  h,
  kind: "picket_fence",
  dx,
  dy,
});

describe("fences on the borders", () => {
  it("stand on the edge each piece faces; their tiles stay open ground", () => {
    const m = ground();
    const out = layFences(m, [fence(2, 3, 2, 1, 0, 1)]);
    expect(tileAt(m, 2, 3, 0)).toBe(T.FLOOR);
    expect(edgeAt(m, 2, 3, 0, 0, 1)).toBe(E.FENCE);
    expect(edgeAt(m, 3, 3, 0, 0, 1)).toBe(E.FENCE);
    expect(edgeAt(m, 2, 3, 0, 0, -1)).toBe(E.NONE);
    expect(out).toEqual([fence(2, 3, 2, 1, 0, 1)]);
  });

  it("facing out of a plot, the corner is filled: a one-tile piece along the run", () => {
    // A column down x = 0 facing west, a row along y = 0 from x = 1 facing north.
    const m = ground();
    const out = layFences(m, [fence(0, 0, 1, 2, -1, 0), fence(1, 0, 2, 1, 0, -1)]);
    // The corner tile's north edge, drawn by a piece along the row (merged with the next tile).
    for (const x of [0, 1, 2]) expect(edgeAt(m, x, 0, 0, 0, -1)).toBe(E.FENCE);
    expect(out.filter((f) => f.dy === -1)).toEqual([
      fence(0, 0, 2, 1, 0, -1),
      fence(2, 0, 1, 1, 0, -1),
    ]);
  });

  it("facing into a court, the end sticking out past the corner is left off", () => {
    // A column down x = 5 facing west (rows 0–3), a row along y = 3 facing north (x 3–4).
    const m = ground();
    const out = layFences(m, [
      fence(5, 0, 1, 2, -1, 0),
      fence(5, 2, 1, 2, -1, 0),
      fence(3, 3, 2, 1, 0, -1),
    ]);
    // The column's line (x = 5) runs down to the row's line (y = 3) and stops there.
    expect(edgeAt(m, 5, 2, 0, -1, 0)).toBe(E.FENCE);
    expect(edgeAt(m, 5, 3, 0, -1, 0)).toBe(E.NONE);
    expect(edgeAt(m, 4, 3, 0, 0, -1)).toBe(E.FENCE);
    expect(out).toContainEqual(fence(5, 2, 1, 1, -1, 0));
  });

  it("a board fence hides like a wall; a wall already there is kept", () => {
    const m = ground();
    setEdge(m, 1, 1, 0, 0, 1, E.WALL, "brick");
    const out = layFences(m, [{ ...fence(0, 1, 2, 1, 0, 1), kind: "privacy_fence" }]);
    expect(edgeAt(m, 0, 1, 0, 0, 1)).toBe(E.BOARDS);
    expect(edgeAt(m, 1, 1, 0, 0, 1)).toBe(E.WALL);
    expect(out).toEqual([{ ...fence(0, 1, 1, 1, 0, 1), kind: "privacy_fence" }]);
  });

  it("in every block of the bank, fences leave their tiles open and stand on edges", () => {
    for (const [, b] of BLOCKS) {
      const m = compile(b);
      for (const f of m.furniture.filter((f) => isFence(f.kind)))
        for (let y = f.y; y < f.y + f.h; y++)
          for (let x = f.x; x < f.x + f.w; x++) {
            expect(tileAt(m, x, y, f.z), `${b.id} ${f.kind} ${x},${y}`).not.toBe(T.LOW);
            expect(edgeAt(m, x, y, f.z, f.dx, f.dy), `${b.id} ${f.kind} ${x},${y}`).toBe(
              fenceEdge(f.kind),
            );
          }
    }
  });
});
