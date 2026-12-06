import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { findFlames, splitPaint } from "./props";

describe("vehicle paint", () => {
  it("splits off the faces on the paint swatch, the rest kept", () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1], 3),
    );
    // The first triangle on the paint swatch (u 4.5/8, v 3.5/8), the second on another.
    g.setAttribute(
      "uv",
      new THREE.Float32BufferAttribute(
        [
          0.5625, 0.4375, 0.5625, 0.4375, 0.5625, 0.4375, 0.1875, 0.3125, 0.1875, 0.3125, 0.1875,
          0.3125,
        ],
        2,
      ),
    );
    const [rest, paint] = splitPaint(g);
    expect(paint.getAttribute("position").count).toBe(3);
    expect(rest.getAttribute("position").count).toBe(3);
    expect(paint.getAttribute("position").getZ(0)).toBe(0);
    expect(rest.getAttribute("position").getZ(0)).toBe(1);
  });
});

describe("modelled flames", () => {
  const geo = (...parts: THREE.BufferGeometry[]) => {
    const pos: number[] = [];
    for (const p of parts) {
      const g = p.toNonIndexed();
      pos.push(...(g.getAttribute("position").array as Float32Array));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    return g;
  };

  it("gives a fire at the foot of each separate flame, as big as it was", () => {
    const tall = new THREE.ConeGeometry(0.2, 0.6, 5).translate(0, 1.2, 0);
    const small = new THREE.ConeGeometry(0.1, 0.3, 5).translate(0.5, 1.05, 0);
    const fires = findFlames(geo(tall, small)).sort((a, b) => b.size - a.size);
    expect(fires).toHaveLength(2);
    expect(fires[0]!.at.y).toBeCloseTo(0.9);
    expect(fires[0]!.size).toBeGreaterThan(fires[1]!.size);
    expect(fires[1]!.at.x).toBeCloseTo(0.5);
  });

  it("gives a long strip (a gas fire) a row of small fires along it", () => {
    const strip = new THREE.BoxGeometry(1.6, 0.08, 0.01);
    const fires = findFlames(geo(strip));
    expect(fires).toHaveLength(8);
    expect(new Set(fires.map((f) => f.at.z.toFixed(2))).size).toBe(1);
  });
});
