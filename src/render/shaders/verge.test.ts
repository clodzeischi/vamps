import { describe, expect, it } from "vitest";
import { vergeMap } from "./verge";

describe("rural verges", () => {
  it.each([true, false])("encodes tracks across a straight lane (vertical %s)", (vertical) => {
    const map = vergeMap(6, 6, (x, y) => ([0, 5].includes(vertical ? x : y) ? "grass" : "dirt"));
    const data = map.image.data!;
    for (let i = 0; i < 6; i++) {
      const offset = 4 * (vertical ? i + 12 : 2 + i * 6);
      expect(Array.from(data.slice(offset, offset + 4))).toEqual(
        i === 0 || i === 5 ? [0, 255, 0, 0] : [255, 0, (i - 1) * 85, 255],
      );
    }
  });

  it("does not mark wheel tracks through square yards or covered ground", () => {
    const map = vergeMap(6, 6, (x, y) =>
      y === 0 ? null : x === 0 || x === 5 || y === 5 ? "grass" : "dirt",
    );
    expect(Array.from(map.image.data!.slice(0, 24))).toEqual(Array(24).fill(0));
    expect(map.image.data!.some((v, i) => i % 4 === 3 && v !== 0)).toBe(false);
  });
});
