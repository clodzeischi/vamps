// Trees and bushes, semi-procedural. A handful of shapes are grown once from
// fixed seeds: crown clumps, leafy shrubs, forked branches and trunks.
// Each tile selects, positions and tints shared shapes deterministically.
// Each shape is drawn in one instanced mesh.
//
// Tile seeds select the species and branch pattern. Deciduous trees lose
// their leaves in winter. Pines retain their tiered sprays under snow.
// Bushes have woody stems and sprays of leaves; in winter a browner, thinner mass (a
// beech hedge keeps its dead leaves) with twigs poking out.
//
// A tree is never scaled to fit: by a building a bough that would go
// into it turns away, or isn't there.
//
// Looks only: the rules still see one tile of high cover.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { MaterialKey } from "../shaders/materials";
import { HIGH, TILE } from "./scale";

/** A small seeded generator (mulberry32). */
function rand(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Rand = () => number;
const span = (r: Rand, a: number, b: number) => a + (b - a) * r();

/** Keeps only the position and normal (so shapes merge). */
function bare(g: THREE.BufferGeometry): THREE.BufferGeometry {
  for (const k of Object.keys(g.attributes))
    if (k !== "position" && k !== "normal") g.deleteAttribute(k);
  return g.index ? g.toNonIndexed() : g;
}

// Dimensions in metres. The same tile keeps its species and branch structure across seasons.
const SPECIES = [
  {
    name: "oak",
    height: 5.35,
    spread: 2.12,
    girth: 1.03,
    depth: 0.67,
    branches: 10,
    colour: 0x52682c,
  },
  {
    name: "birch",
    height: 5.93,
    spread: 1.33,
    girth: 0.56,
    depth: 0.86,
    branches: 10,
    colour: 0x6c823f,
  },
  {
    name: "poplar",
    height: 6.55,
    spread: 0.76,
    girth: 0.62,
    depth: 1.5,
    branches: 11,
    colour: 0x576e35,
  },
  {
    name: "maple",
    height: 5.18,
    spread: 1.83,
    girth: 0.82,
    depth: 0.82,
    branches: 11,
    colour: 0x47662d,
  },
  {
    name: "pine",
    height: 6.12,
    spread: 1.73,
    girth: 0.73,
    depth: 0.36,
    branches: 20,
    colour: 0x365742,
  },
] as const;

/** A scalloped leaf cluster with sprays along its exposed edges. Unit radius. */
function crownSpray(seed: number, interior = false) {
  const r = rand(seed);
  const shell = new THREE.IcosahedronGeometry(1, 1);
  shell.deleteAttribute("normal");
  shell.deleteAttribute("uv");
  const g = mergeVertices(shell);
  const points: number[] = [];
  const idx = Array.from(g.index!.array);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    v.multiplyScalar(span(r, 0.61, 1.04));
    points.push(v.x, v.y, v.z);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  if (interior) return g;
  const normals = Array.from(g.getAttribute("normal").array);
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    if (Math.abs(v.y) > 0.8 || r() < 0.22) continue;
    const side = new THREE.Vector3(-v.z, 0, v.x).normalize();
    const root = v.clone().multiplyScalar(0.86);
    const n = v.clone().normalize();
    n.y += 0.44;
    n.normalize();
    for (const f of [-1, 1]) {
      const tip = v
        .clone()
        .multiplyScalar(span(r, 1.08, 1.26))
        .addScaledVector(side, f * 0.21);
      tip.y += span(r, -0.22, 0.24);
      const mid = root.clone().lerp(tip, 0.48);
      const a = points.length / 3;
      for (const q of [
        root,
        mid.clone().addScaledVector(side, -0.19),
        tip,
        mid.addScaledVector(side, 0.19),
      ]) {
        points.push(q.x, q.y, q.z);
        normals.push(n.x, n.y, n.z);
      }
      idx.push(a, a + 2, a + 1, a, a + 3, a + 2);
    }
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  g.setIndex(idx);
  return g;
}

/** A fork growing along local +Z. The leaf pads sit on the terminal forks. */
function fork(seed: number) {
  const r = rand(seed);
  const root = new THREE.Vector3();
  const bend = new THREE.Vector3(span(r, -0.11, 0.11), span(r, -0.08, 0.04), 0.44);
  const parts = [limb(root, bend, 0.092, 0.055)];
  for (const i of [-1, 0, 1]) {
    const end = new THREE.Vector3(i * 0.3, span(r, -0.12, 0.19), i === 0 ? 1 : 0.8);
    parts.push(limb(bend, end, 0.043, 0.011, 4));
    for (const j of [-1, 1]) {
      const mid = bend.clone().lerp(end, span(r, 0.4, 0.76));
      const tip = mid.clone().add(new THREE.Vector3(j * 0.14, span(r, 0.06, 0.24), 0.19));
      parts.push(limb(mid, tip, 0.018, 0.004, 3));
    }
  }
  return mergeGeometries(parts)!;
}

/** A hedge section in unit coordinates. Broad shoulders meet the next section;
 * shoots at different heights break up the skyline. */
function shrub(seed: number): THREE.BufferGeometry {
  const r = rand(seed);
  const n = 16;
  const outline = Array.from({ length: n }, (_, i) => {
    const a = ((i + span(r, -0.24, 0.24)) * Math.PI * 2) / n;
    const x = Math.cos(a),
      z = Math.sin(a);
    const d = Math.pow(x ** 4 + z ** 4, -0.25);
    return { x: x * d, z: z * d, rise: span(r, -0.09, 0.09) };
  });
  const positions: number[] = [];
  const faces: number[] = [];
  const rings = [
    [0.09, 0.26],
    [0.23, 0.43],
    [0.48, 0.49],
    [0.68, 0.48],
    [0.8, 0.415],
    [0.86, 0.27],
  ] as const;
  for (const [j, [height, width]] of rings.entries()) {
    for (const [i, { x, z, rise }] of outline.entries()) {
      const radius = width + span(r, -0.06, 0.06);
      positions.push(x * radius, height + rise * height + span(r, -0.045, 0.045), z * radius);
      if (!j) continue;
      const a = j * n + i,
        b = j * n + ((i + 1) % n);
      faces.push(a - n, a, b, a - n, b, b - n);
    }
  }
  const last = (rings.length - 1) * n;
  positions.push(0, 0.88, 0);
  const sides = faces.length / 3;
  for (let i = 0; i < n; i++) faces.push(last + i, last + n, last + ((i + 1) % n));
  for (let i = 1; i < n - 1; i++) faces.push(0, i, i + 1);

  // Sprays start on the skin. Three pointed leaves fan out around each stem.
  const vertex = (i: number) => new THREE.Vector3().fromArray(positions, 3 * i);
  const firstLeaf = positions.length / 3;
  for (let j = 0; j < 92; j++) {
    const k = 3 * (j < n ? sides + j : Math.floor(r() * sides));
    const root = vertex(faces[k]!)
      .lerp(vertex(faces[k + 1]!), r())
      .lerp(vertex(faces[k + 2]!), r() * 0.6);
    const outward = new THREE.Vector3(root.x, 0, root.z).normalize();
    const side = new THREE.Vector3(-outward.z, 0, outward.x);
    const length = span(r, 0.1, 0.196);
    for (const f of [-1, 0, 1]) {
      const tip = root
        .clone()
        .addScaledVector(outward, length * span(r, 0.45, 1.0))
        .addScaledVector(side, f * length * 0.75);
      tip.y += length * (f === 0 ? 0.69 : span(r, -0.17, 0.39));
      const mid = root.clone().lerp(tip, 0.44).addScaledVector(outward, 0.025);
      const w = span(r, 0.039, 0.068);
      const a = positions.length / 3;
      for (const p of [
        root,
        mid.clone().addScaledVector(side, -w),
        tip,
        mid.addScaledVector(side, w),
      ])
        positions.push(p.x, p.y, p.z);
      faces.push(a, a + 2, a + 1, a, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(faces);
  g.computeVertexNormals();
  // Light each spray like the surrounding foliage, including its thin raised edges.
  const normals = g.getAttribute("normal");
  for (let i = firstLeaf; i < positions.length / 3; i += 4) {
    const direction = vertex(i);
    direction.y = span(r, 0.18, 0.72);
    direction.normalize();
    for (let j = 0; j < 4; j++) normals.setXYZ(i + j, direction.x, direction.y, direction.z);
  }
  return g;
}

/** A tapered limb from `a` to `b` (radii ra, rb): a prism, open-ended unless `capped`. */
function limb(
  a: THREE.Vector3,
  b: THREE.Vector3,
  ra: number,
  rb: number,
  sides = 5,
  capped = false,
) {
  const d = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(rb, ra, d.length(), sides, 1, !capped);
  g.translate(0, d.length() / 2, 0);
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()),
  );
  g.translate(a.x, a.y, a.z);
  return bare(g);
}

/** A direction turned away from `d` by `ang`, about a random axis across it. */
function bend(r: Rand, d: THREE.Vector3, ang: number) {
  const side = new THREE.Vector3(span(r, -1, 1), span(r, -1, 1), span(r, -1, 1))
    .cross(d)
    .normalize();
  return d.clone().applyAxisAngle(side, ang).normalize();
}

/**
 * A bare branch cluster, grown up +Y from the origin: a bough forking two or
 * three times into thinner, shorter limbs, each fork bending away a little
 * and, with gravity, a little down at the tips.
 */
function branches(seed: number, len: number, r0: number, depth = 3): THREE.BufferGeometry {
  const r = rand(seed);
  const parts: THREE.BufferGeometry[] = [];
  const grow = (from: THREE.Vector3, dir: THREE.Vector3, l: number, rad: number, n: number) => {
    // Two segments with a kink, so no limb is dead straight.
    const mid = from.clone().addScaledVector(dir, l * 0.5);
    const dir2 = bend(r, dir, span(r, 0.1, 0.3));
    const to = mid.clone().addScaledVector(dir2, l * 0.5);
    const rm = rad * 0.82,
      rt = rad * 0.65;
    parts.push(limb(from, mid, rad, rm), limb(mid, to, rm, rt));
    if (n === 0) return;
    const kids = n === depth ? 3 : 2 + (r() < 0.4 ? 1 : 0);
    for (let k = 0; k < kids; k++) {
      const at = k === 0 ? to : from.clone().lerp(to, span(r, 0.45, 0.85));
      const d = bend(r, dir2, span(r, 0.35, 0.75));
      d.y -= 0.08 * (depth - n + 1);
      grow(at, d.normalize(), l * span(r, 0.55, 0.72), rt * span(r, 0.6, 0.8), n - 1);
    }
  };
  grow(new THREE.Vector3(), new THREE.Vector3(0, 1, 0), len, r0, depth);
  return mergeGeometries(parts)!;
}

/**
 * A trunk: one continuous tapered tube from 0 to `h`, kinking a little as it
 * rises, its top capped (where it's cut). The rings share one orientation and
 * the sides smooth normals, so it reads as one stem, not stacked lengths.
 */
function trunk(seed: number, h: number, r0: number, r1: number): THREE.BufferGeometry {
  const r = rand(seed);
  const SIDES = 10,
    RINGS = 6;
  // The stem's line: drifting a few centimetres off true, more higher up.
  const centre: THREE.Vector3[] = [new THREE.Vector3()];
  for (let i = 1; i <= RINGS; i++) {
    const prev = centre[i - 1]!;
    centre.push(
      new THREE.Vector3(
        prev.x + span(r, -0.02, 0.02),
        (h * i) / RINGS,
        prev.z + span(r, -0.02, 0.02),
      ),
    );
  }
  const pos: number[] = [],
    nor: number[] = [],
    index: number[] = [];
  centre.forEach((c, i) => {
    // Tapering, with a slight flare at the foot.
    const t = i / RINGS;
    const rad = r1 + (r0 - r1) * (1 - t) + (i === 0 ? 0.04 : 0);
    for (let k = 0; k < SIDES; k++) {
      const a = (k / SIDES) * Math.PI * 2;
      // A little out of round, so the bark doesn't look turned on a lathe.
      const bump = 1 + 0.06 * Math.sin(a * 3 + seed);
      const nx = Math.cos(a),
        nz = Math.sin(a);
      pos.push(c.x + nx * rad * bump, c.y, c.z + nz * rad * bump);
      nor.push(nx, 0, nz);
    }
  });
  for (let i = 0; i < RINGS; i++)
    for (let k = 0; k < SIDES; k++) {
      const a = i * SIDES + k,
        b = i * SIDES + ((k + 1) % SIDES),
        c = a + SIDES,
        d = b + SIDES;
      index.push(a, c, b, b, c, d);
    }
  // The cut top: a fan round its centre.
  const top = centre[RINGS]!;
  const mid = pos.length / 3;
  pos.push(top.x, top.y, top.z);
  nor.push(0, 1, 0);
  const rim = pos.length / 3;
  for (let k = 0; k < SIDES; k++) {
    const j = RINGS * SIDES + k;
    pos.push(pos[j * 3]!, pos[j * 3 + 1]!, pos[j * 3 + 2]!);
    nor.push(0, 1, 0);
  }
  for (let k = 0; k < SIDES; k++) index.push(mid, rim + ((k + 1) % SIDES), rim + k);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(index);
  return g.toNonIndexed();
}

/** The shapes, grown on first use and shared by every map. */
let shapes: {
  leader: THREE.BufferGeometry;
  inner: THREE.BufferGeometry;
  tip: THREE.BufferGeometry;
  clump: THREE.BufferGeometry[];
  bush: THREE.BufferGeometry[];
  stems: THREE.BufferGeometry;
  bough: THREE.BufferGeometry[];
  twigs: THREE.BufferGeometry[];
  trunk: THREE.BufferGeometry[];
} | null = null;

function grown() {
  if (shapes) return shapes;

  return (shapes = {
    inner: crownSpray(61, true),
    tip: branches(103, 1.0, 0.04, 1),
    leader: limb(new THREE.Vector3(), new THREE.Vector3(0, 1, 0), 0.17, 0.019, 7, true),
    clump: [11, 23, 37, 43].map((seed) => crownSpray(seed)),
    bush: [41, 53, 67].map(shrub),
    stems: mergeGeometries(
      [-1, 0, 1].map((i) =>
        limb(
          new THREE.Vector3(i * 0.08, 0, 0),
          new THREE.Vector3(i * 0.3, 0.36, i === 0 ? -0.21 : 0.14),
          0.032,
          0.012,
          4,
        ),
      ),
    )!,
    bough: [71, 83, 97, 101].map(fork),
    twigs: [113, 127].map((s) => branches(s, 1.0, 0.05, 2)),
    trunk: [131, 137].map((s) => trunk(s, 1.0, 0.3, 0.17)),
  });
}

/** Colour, a little off: lightness and hue nudged by up to `l` and `h`. */
function tint(r: Rand, hex: number, l: number, h: number) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  return c.setHSL(hsl.h + span(r, -h, h), hsl.s, hsl.l * (1 + span(r, -l, l))).getHex();
}

/** A colour times k. */
const shade = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k).getHex();

/** Open air for a crown at a world point (x, z): no building there. */
export type Open = (x: number, z: number) => boolean;

/**
 * Foliage gathered while a level is built, then drawn as one instanced mesh
 * per shape.
 */
export class FoliageBatch {
  private readonly at = new Map<
    THREE.BufferGeometry,
    { key: MaterialKey; list: { m: THREE.Matrix4; c: number }[] }
  >();

  private put(g: THREE.BufferGeometry, key: MaterialKey, m: THREE.Matrix4, c: number) {
    (this.at.get(g) ?? this.at.set(g, { key, list: [] }).get(g)!).list.push({ m, c });
  }

  /** A shape at p, turned yaw about the vertical then tipped by (pitch, roll), scaled s. */
  private static mtx(p: THREE.Vector3, yaw: number, pitch: number, roll: number, s: THREE.Vector3) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, "YXZ"));
    return new THREE.Matrix4().compose(p, q, s);
  }

  /**
   * A tree on the floor at (x, y top, z); `seed` from its tile. Its crown (or
   * winter boughs) fills the storey above, kept out of buildings (`open`)
   * without being shrunk; with `crown` false (the storey above isn't shown)
   * only the trunk stands, cut at the walls' height.
   */
  tree(
    x: number,
    top: number,
    z: number,
    o: { seed: number; winter: boolean; crown: boolean; open: Open; cut: number },
    leaf: number,
    bark: number,
  ) {
    const { winter, open } = o;
    const r = rand(o.seed);
    const S = grown();
    const kind = SPECIES[(o.seed >>> 0) % SPECIES.length]!;
    const pine = kind.name === "pine";
    const birch = kind.name === "birch";
    const tall = span(r, 0.91, 1.08);
    const yaw = r() * Math.PI * 2;
    const barkC = tint(r, birch ? 0xbcb4a0 : bark, 0.13, 0.01);
    const green = tint(
      r,
      new THREE.Color(kind.colour).lerp(new THREE.Color(leaf), 0.12).getHex(),
      0.13,
      0.018,
    );
    const girth = kind.girth * span(r, 0.93, 1.1);
    const height = kind.height * tall;
    const trunkH = 2.9 * tall;
    const lean = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(span(r, -0.05, 0.05), yaw, span(r, -0.05, 0.05), "YXZ"),
    );
    const base = new THREE.Vector3(x, top, z);
    const on = (h: number) => new THREE.Vector3(0, h, 0).applyQuaternion(lean).add(base);
    this.put(
      S.trunk[Math.floor(r() * S.trunk.length)]!,
      "bark",
      new THREE.Matrix4().compose(
        base,
        lean,
        new THREE.Vector3(girth, o.crown ? trunkH : Math.min(trunkH, o.cut), girth),
      ),
      barkC,
    );
    if (!o.crown) return;
    this.put(
      S.leader,
      "bark",
      new THREE.Matrix4().compose(
        on(trunkH - 0.18),
        lean,
        new THREE.Vector3(girth, height - trunkH + 0.18, girth),
      ),
      barkC,
    );

    // Turn each branch independently into open space. Prune the whole fork if
    // none of the eight directions fits, so a wall cannot leave detached leaves.
    const spread = kind.spread * span(r, 0.89, 1.1);
    const clear = (p: THREE.Vector3, w: number) =>
      open(p.x, p.z) &&
      open(p.x + w, p.z) &&
      open(p.x - w, p.z) &&
      open(p.x, p.z + w) &&
      open(p.x, p.z - w);
    for (let i = 0; i < kind.branches; i++) {
      const tier = pine ? (Math.floor(i / 4) * 4) / kind.branches : i / kind.branches;
      const angle = yaw + (pine ? (i * Math.PI) / 2 + tier * 3.6 : i * 2.4) + span(r, -0.18, 0.18);
      const reach =
        spread * (pine ? 1 - tier * 0.87 : 1 - tier * tier * 0.61) * span(r, 0.83, 1.04);
      const rise = pine
        ? -0.21 * reach
        : (kind.name === "poplar" ? 1.18 : 0.69) * tall * span(r, 0.73, 1.19);
      const start = on(
        2.28 * tall + tier * (height - 2.28 * tall - Math.max(0, rise)) + span(r, -0.14, 0.14),
      );
      const width = (pine ? 0.29 + 0.38 * reach : 0.32 + 0.26 * reach) * span(r, 0.91, 1.17);
      const length = Math.hypot(rise, reach);
      const bough = S.bough[Math.floor(r() * S.bough.length)]!;
      const pad = S.clump[Math.floor(r() * S.clump.length)]!;
      const colour = tint(r, shade(green, 0.73 + 0.43 * tier), 0.08, 0.009);
      for (let step = 0; step < 8; step++) {
        const a = angle + (step * Math.PI) / 4;
        const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
        const tip = start.clone().addScaledVector(dir, reach);
        tip.y += rise;
        if (!clear(tip, width) || !clear(start.clone().lerp(tip, 0.5), width)) continue;
        const thickness = Math.min(length, 1.34) * girth;
        this.put(
          bough,
          "bark",
          FoliageBatch.mtx(
            start,
            a,
            -Math.atan2(rise, reach),
            0,
            new THREE.Vector3(Math.min(reach, 1.35), thickness, length),
          ),
          barkC,
        );
        if (winter && !pine && i % 2 === 0) {
          this.put(
            S.tip,
            "bark",
            FoliageBatch.mtx(
              start.clone().lerp(tip, 0.78),
              a,
              0.71,
              0,
              new THREE.Vector3(width * 0.74, 0.6, width * 0.74),
            ),
            barkC,
          );
        }
        if (!winter || pine) {
          const centre = start.clone().lerp(tip, pine ? 0.57 : 0.83);
          const depth = pine ? kind.depth : width * kind.depth;
          this.put(
            pad,
            "leaves",
            FoliageBatch.mtx(
              centre,
              a,
              pine ? 0.31 : birch ? 0.77 : -0.16,
              0,
              new THREE.Vector3(width, depth, pine ? reach * 0.77 : width * 1.22),
            ),
            colour,
          );
          if (!pine) {
            const offset = new THREE.Vector3(dir.z, 0, -dir.x).multiplyScalar(width * 0.57);
            const inner = start.clone().lerp(tip, 0.58).add(offset);
            inner.y += birch ? -0.24 : 0.21;
            this.put(
              S.inner,
              "leaves",
              FoliageBatch.mtx(
                inner,
                a + 1,
                0.32,
                0,
                new THREE.Vector3(width * 0.84, depth, width * 0.83),
              ),
              shade(colour, 0.91),
            );
          }
        }
        break;
      }
    }
    const peak = on(height);
    if (winter && !pine && clear(peak, 0.7)) {
      this.put(
        S.twigs[0]!,
        "bark",
        FoliageBatch.mtx(on(height - 0.72), yaw, 0.16, 0, new THREE.Vector3(0.64, 0.6, 0.64)),
        barkC,
      );
    }
    if (pine && clear(peak, 0.68)) {
      for (let i = 0; i < 5; i++) {
        const a = yaw + i * 2.4;
        this.put(
          S.clump[i % S.clump.length]!,
          "leaves",
          FoliageBatch.mtx(
            on(height - 0.45 + i * 0.18),
            a,
            0.52,
            0,
            new THREE.Vector3(0.49 - i * 0.06, 0.3, 0.69 - i * 0.1),
          ),
          shade(green, 1 + i * 0.046),
        );
      }
    }
    if ((!winter || pine) && clear(peak, 0.5)) {
      this.put(
        S.clump[0]!,
        "leaves",
        FoliageBatch.mtx(
          peak,
          yaw,
          0,
          0,
          pine ? new THREE.Vector3(0.21, 0.77, 0.21) : new THREE.Vector3(0.64, 0.61, 0.65),
        ),
        shade(green, 1.17),
      );
    }
  }

  /** A bush (a tile of hedge) on the floor at (x, y top, z). */
  bush(
    x: number,
    top: number,
    z: number,
    seed: number,
    winter: boolean,
    leaf: number,
    dry: number,
    bark: number,
    row: "x" | "z" | null,
  ) {
    const r = rand(seed);
    const S = grown();
    const H = HIGH.h * span(r, 0.86, 0.98);
    const width = TILE * (winter ? 0.9 : 1.04);
    const yaw = row
      ? (row === "x" ? 0 : Math.PI / 2) + (r() < 0.5 ? Math.PI : 0)
      : r() * Math.PI * 2;
    const centre = new THREE.Vector3(x, top, z);
    this.put(
      S.bush[Math.floor(r() * S.bush.length)]!,
      "hedge",
      FoliageBatch.mtx(centre, yaw, 0, 0, new THREE.Vector3(row ? TILE * 1.15 : width, H, width)),
      winter ? tint(r, dry, 0.16, 0.012) : tint(r, leaf, 0.14, 0.025),
    );
    this.put(
      S.stems,
      "bark",
      FoliageBatch.mtx(centre, yaw, 0, 0, new THREE.Vector3(width, H, width)),
      bark,
    );
    if (!winter) return;
    // Twigs up through the top.
    for (let i = 0; i < 2; i++) {
      const s = span(r, 0.55, 0.8);
      this.put(
        S.twigs[i]!,
        "bark",
        FoliageBatch.mtx(
          new THREE.Vector3(x + span(r, -0.3, 0.3), top + H * 0.45, z + span(r, -0.3, 0.3)),
          r() * Math.PI * 2,
          span(r, -0.4, 0.4),
          span(r, -0.4, 0.4),
          new THREE.Vector3(s, s, s),
        ),
        tint(r, bark, 0.1, 0.01),
      );
    }
  }

  /** One instanced mesh per shape; `mat` gives each material. Shapes are shared: dispose only the instances. */
  meshes(mat: (key: MaterialKey) => THREE.Material): THREE.InstancedMesh[] {
    const out: THREE.InstancedMesh[] = [];
    const col = new THREE.Color();
    for (const [g, { key, list }] of this.at) {
      const mesh = new THREE.InstancedMesh(g, mat(key), list.length);
      list.forEach(({ m, c }, i) => (mesh.setMatrixAt(i, m), mesh.setColorAt(i, col.setHex(c))));
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = mesh.receiveShadow = true;
      out.push(mesh);
    }
    return out;
  }
}
