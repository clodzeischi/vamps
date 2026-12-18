import { describe, expect, it } from "vitest";
import { ascii, blockMap, type Layout } from "./blockgen";
import { BANK } from "./blockbank";
import { compile, familyOf, VAMPIRE_PIECES, type Terrain } from "./blocks";
import { generateMap } from "./mapgen";
import {
  doorStyleAt,
  doorUnit,
  edgeAt,
  flightEnds,
  idx,
  isDoor,
  reachable,
  skinAt,
  walkable,
  type Setting,
} from "./map";

declare const process: { env: Record<string, string | undefined> };

describe("block bank (proof of concept)", () => {
  it("every block: all its floors reachable from its front, every flight with both ends standable", () => {
    const bad: string[] = [];
    for (const b of BANK) {
      const m = compile(b);
      const g = b.below;
      // From the front row: the tile that reaches most (a hedge may close off a corner of a verge).
      const fronts = Array.from({ length: m.w }, (_, x) => ({ x, y: m.h - 1, z: g })).filter((p) =>
        walkable(m, p.x, p.y, p.z),
      );
      if (!fronts.length) {
        bad.push(`${b.id}: no way in from the front`);
        continue;
      }
      // From every walkable tile on the front: each of them is on the road.
      const seen = fronts.map((p) => reachable(m, p)).reduce((a, b) => a.map((v, i) => v | b[i]!));
      const lost: string[] = [];
      for (let z = 0; z < m.levels; z++)
        for (let y = 0; y < m.h; y++)
          for (let x = 0; x < m.w; x++) {
            if (!walkable(m, x, y, z) || seen[idx(m, x, y, z)]) continue;
            // Roofs with no stair up are out of reach by design.
            if (skinAt(m, x, y, z) === "roof") continue;
            lost.push(`${x},${y},${z}`);
          }
      if (lost.length) bad.push(`${b.id}: ${lost.length} cut off, ${lost.slice(0, 6).join(" ")}`);
      for (const f of m.flights ?? [])
        for (const e of flightEnds(f)) {
          if (!walkable(m, e.foot.x, e.foot.y, e.foot.z))
            bad.push(`${b.id}: foot ${JSON.stringify(e.foot)}`);
          if (!walkable(m, e.head.x, e.head.y, e.head.z))
            bad.push(`${b.id}: head ${JSON.stringify(e.head)}`);
        }
    }
    expect(bad).toEqual([]);
  });
});

const SETTINGS: [Setting, Terrain][] = [
  ["urban", "light"],
  ["rural", "rural"],
  ["apartments", "dense"],
  ["industrial", "industrial"],
];

describe("block maps (proof of concept)", () => {
  it("a building a town has one of (a church, the doctor's) stands once on a map; others up to twice", () => {
    const once = new Set(BANK.filter((b) => b.once).map((b) => b.id));
    expect(once.size).toBeGreaterThan(0);
    let twice = 0;
    for (const terrain of ["rural", "light"] as Terrain[])
      for (let seed = 1; seed <= 40; seed++) {
        const count = new Map<string, number>();
        for (const l of blockMap({ seed, terrain }).plan.lots)
          if (l.block) count.set(familyOf(l.block), (count.get(familyOf(l.block)) ?? 0) + 1);
        for (const [f, n] of count) {
          if (once.has(f)) expect(n, `${terrain} ${seed}: ${f}`).toBe(1);
          if (n === 2) twice++;
        }
      }
    expect(twice).toBeGreaterThan(0); // the rest still repeat (two petrol stations at a crossroads)
  }, 60_000); // 80 maps: ~2.8 s here, past the 5 s default on the CI runner

  it("where churches don't belong (Tehran), no block that shows one; elsewhere they stand", () => {
    const church = new Set(BANK.filter((b) => b.church).map((b) => b.id));
    const terrains = [...new Set(BANK.filter((b) => b.church).flatMap((b) => b.terrains))];
    const seen = (churches: boolean) => {
      let n = 0;
      for (const terrain of terrains)
        for (let seed = 1; seed <= 30; seed++)
          for (const l of blockMap({ seed, terrain, churches }).plan.lots)
            if (l.block && church.has(l.block.id)) n++;
      return n;
    };
    expect(seen(false)).toBe(0);
    expect(seen(true)).toBeGreaterThan(0);
  }, 60_000); // 60 maps or more: ~2 s here, past the 5 s default on the CI runner

  it("roller and sliding doors: on doorways however the block is turned, two tiles wide", () => {
    let seen = 0;
    for (const setting of ["urban", "rural", "apartments", "industrial"] as Setting[])
      for (let seed = 1; seed <= 12; seed++) {
        const m = generateMap({ setting, size: "den", seed, thralls: 4, vampires: 1 });
        for (const d of m.doorStyles ?? []) {
          seen++;
          expect(isDoor(edgeAt(m, d.x, d.y, d.z, d.dx, d.dy)), `${setting} ${seed}`).toBe(true);
          expect(doorStyleAt(m, d.x + d.dx, d.y + d.dy, d.z, -d.dx, -d.dy)).toBe(d.style);
          const u = doorUnit(m, d.x, d.y, d.z, d.dx, d.dy);
          expect(u.w, `${setting} ${seed} ${d.style} at ${d.x},${d.y}`).toBe(2);
        }
      }
    expect(seen).toBeGreaterThan(20);
  }, 60_000); // 48 maps: slow on the CI runner

  it("every terrain, square and long: connected, spawns reachable", { timeout: 60000 }, () => {
    for (const [setting] of SETTINGS)
      for (const layout of ["square", "long"] as const)
        for (let seed = 1; seed <= 4; seed++) {
          const m = generateMap({ setting, size: "nest", seed, thralls: 4, vampires: 2, layout });
          const seen = reachable(m, m.lz[0]!);
          for (const s of m.spawns)
            expect(seen[idx(m, s.x, s.y, s.z)], `${setting} ${layout} ${seed}`).toBe(1);
          expect(m.spawns.filter((s) => s.side === "vampire")).toHaveLength(2);
        }
  });

  it("report", { timeout: 300000 }, () => {
    const n = Number(process.env.BLOCKGEN_REPORT ?? 0);
    if (!n) return;
    const rows: string[] = [];
    for (const [, terrain] of SETTINGS)
      for (const layout of ["square", "long"] as Layout[])
        for (let seed = 1; seed <= n; seed++) {
          const bm = blockMap({ seed, terrain, layout, size: 5 });
          const s = bm.score;
          rows.push(
            `${terrain.padEnd(10)} ${layout.padEnd(6)} seed ${String(seed).padStart(2)}  score ${s.total.toFixed(0).padStart(4)}  len ${s.length}  street fast/quiet ${s.fastStreet}/${s.quietStreet}  bare ${s.bareRun}  sight ${s.sightline}  road ${(s.roadShare * 100).toFixed(0)}%  crosses ${s.crossesRoad ? "y" : "n"}  overlook ${s.overlooks}  height ${s.height}  blocks ${s.variety}`,
          );
          if (seed <= Number(process.env.BLOCKGEN_ASCII ?? 0)) rows.push(ascii(bm), "");
        }
    console.log(rows.join("\n"));
  });

  it("only the hideout keeps its vampire layer: the neighbours are just houses", () => {
    let kept = 0;
    for (const terrain of ["light", "rural", "dense", "industrial"] as Terrain[])
      for (let seed = 1; seed <= 4; seed++) {
        const bm = blockMap({ seed, terrain, size: 6, target: "den", candidates: 6 });
        const t = bm.buildings[0]!.rect;
        for (const f of bm.m.furniture.filter((f) => VAMPIRE_PIECES.has(f.kind))) {
          const inside = f.x >= t.x0 && f.x <= t.x1 && f.y >= t.y0 && f.y <= t.y1;
          expect(inside, `${terrain} ${seed} ${f.kind} at ${f.x},${f.y}`).toBe(true);
          kept++;
        }
      }
    expect(kept).toBeGreaterThan(0); // and the hideouts have theirs
  });
});
