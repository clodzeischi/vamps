// Trees and bushes, semi-procedural. A handful of shapes are grown once from
// fixed seeds: crown clumps, leafy shrubs, forked branches and trunks.
// Each tile selects, positions and tints shared shapes deterministically.
// Each shape is drawn in one instanced mesh.
//
// Summer: a trunk forking into limbs, and a crown of a few dozen leaf clumps
// filling an ellipsoid (flatter underneath), darker inside and below, lighter
// on top, with gaps the limbs show through. Winter: a taller trunk and four or
// five bare boughs round its top (the snow shader lays snow on what faces up).
// Bushes have woody stems and sprays of leaves; in winter a browner, thinner mass (a
// beech hedge keeps its dead leaves) with twigs poking out.
//
// A tree is never scaled to fit: by a building its crown leans away from it
// and stops flat at the wall, as a real one is pruned; a bough that would go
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

/**
 * A lump: a sphere pushed in and out by a few random waves, so it bulges in
 * lobes; flattened underneath, like a crown's shaded underside.
 */
function lump(r: Rand, radius: number, detail = 2): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  g = mergeVertices(g);
  const waves = Array.from({ length: 5 }, () => ({
    d: new THREE.Vector3(span(r, -1, 1), span(r, -1, 1), span(r, -1, 1)).normalize(),
    k: span(r, 2, 4.5),
    p: span(r, 0, Math.PI * 2),
    a: span(r, 0.05, 0.11),
  }));
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let s = 1;
    for (const w of waves) s += w.a * Math.sin(w.k * v.dot(w.d) + w.p);
    v.multiplyScalar(s * radius);
    if (v.y < 0) v.y *= 0.65;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return bare(g);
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
  /** Leaf clumps: lumps of radius 1. */
  clump: THREE.BufferGeometry[];
  bush: THREE.BufferGeometry[];
  stems: THREE.BufferGeometry;
  bough: THREE.BufferGeometry[];
  /** Some of each bough's points (every few vertices), to measure its spread as placed. */
  boughPts: THREE.Vector3[][];
  twigs: THREE.BufferGeometry[];
  trunk: THREE.BufferGeometry[];
} | null = null;

function grown() {
  if (shapes) return shapes;
  const bough = [71, 83, 97, 101].map((s) => branches(s, 1.0, 0.1));
  return (shapes = {
    clump: [11, 23, 37, 43].map((s) => lump(rand(s), 1, 2)),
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
    bough,
    boughPts: bough.map((g) => {
      const p = g.getAttribute("position");
      const out: THREE.Vector3[] = [];
      for (let i = 0; i < p.count; i += 5) out.push(new THREE.Vector3().fromBufferAttribute(p, i));
      return out;
    }),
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

/** A tree's own green: the leaf colour shifted toward a yellower (lime, birch) or bluer, darker
 *  (oak, beech) green, and lighter or darker. */
function species(r: Rand, hex: number) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  const k = span(r, -1, 1);
  return c
    .setHSL(hsl.h - 0.035 * k, hsl.s * (1 + 0.15 * k), hsl.l * (1 + span(r, -0.18, 0.18) + 0.1 * k))
    .getHex();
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
    const tall = span(r, 0.9, 1.12);
    const yaw0 = r() * Math.PI * 2;
    const barkC = tint(r, bark, 0.15, 0.01);
    const trunkH = (winter ? 3.9 : 3.2) * tall;
    const girth = span(r, 1.0, 1.2);
    const lx = span(r, -0.05, 0.05),
      lz = span(r, -0.05, 0.05);
    const base = new THREE.Vector3(x, top, z);
    this.put(
      S.trunk[Math.floor(r() * S.trunk.length)]!,
      "bark",
      FoliageBatch.mtx(
        base,
        yaw0,
        lx,
        lz,
        new THREE.Vector3(girth, o.crown ? trunkH : Math.min(trunkH, o.cut), girth),
      ),
      barkC,
    );
    if (!o.crown) return;
    // Where a height up the (leaning) trunk is.
    const lean = new THREE.Quaternion().setFromEuler(new THREE.Euler(lx, yaw0, lz, "YXZ"));
    const on = (h: number) => new THREE.Vector3(0, h, 0).applyQuaternion(lean).add(base);
    // The crown's radius, about two metres; leaning up to 0.8 m away from what's built round it.
    const R = span(r, 1.9, 2.3);
    let ax = 0,
      az = 0;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      if (!open(x + Math.cos(a) * R, z + Math.sin(a) * R))
        ((ax -= Math.cos(a)), (az -= Math.sin(a)));
    }
    const al = Math.hypot(ax, az);
    const shift = al ? Math.min(0.8, 0.25 * al) / al : 0;
    const away = new THREE.Vector3(ax * shift, 0, az * shift);
    if (!winter) {
      // Limbs: three or four boughs forking up from the trunk into the crown.
      const limbs = 3 + (r() < 0.5 ? 1 : 0);
      for (let i = 0; i < limbs; i++)
        this.bough(on(trunkH * span(r, 0.62, 0.85)), r, span(r, 1.0, 1.3) * tall, barkC, open, {
          yaw: yaw0 + (i / limbs) * Math.PI * 2 + span(r, -0.4, 0.4),
          pitch: span(r, 0.35, 0.7),
          roll: span(r, -0.15, 0.15),
        });
      // The crown: clumps through an ellipsoid, most toward its skin, few underneath.
      const H = span(r, 1.4, 1.7) * tall;
      const centre = on(trunkH + H * 0.55).add(away);
      const c = species(r, leaf);
      const u = new THREE.Vector3();
      const clear = (p: THREE.Vector3, m: number) =>
        open(p.x, p.z) &&
        open(p.x + m, p.z) &&
        open(p.x - m, p.z) &&
        open(p.x, p.z + m) &&
        open(p.x, p.z - m);
      for (let i = 0; i < 40; i++) {
        u.set(span(r, -1, 1), span(r, -1, 1), span(r, -1, 1));
        if (u.lengthSq() > 1 || u.lengthSq() < 0.01) continue;
        u.normalize();
        if (u.y < -0.35 && r() < 0.6) continue;
        const f = Math.sqrt(span(r, 0.3, 1.0));
        const p = new THREE.Vector3(u.x * R * f, u.y * H * f * (u.y < 0 ? 0.7 : 1), u.z * R * f)
          .multiplyScalar(0.66)
          .add(centre);
        const cr = span(r, 0.62, 0.95) * (0.75 + 0.25 * f);
        if (!clear(p, cr * 0.6)) continue;
        // Lit on top and at the skin; in its own shade inside and below.
        const lit = 0.7 + 0.32 * ((u.y * f + 1) / 2) + 0.12 * f;
        this.put(
          S.clump[Math.floor(r() * S.clump.length)]!,
          "leaves",
          FoliageBatch.mtx(
            p,
            r() * Math.PI * 2,
            span(r, -0.4, 0.4),
            span(r, -0.4, 0.4),
            new THREE.Vector3(cr, cr * span(r, 0.75, 0.95), cr),
          ),
          tint(r, shade(c, lit), 0.06, 0.012),
        );
      }
      return;
    }
    // Winter: four or five boughs round the trunk's top half, and a leader.
    const n = 4 + (r() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const yaw = yaw0 + (i / n) * Math.PI * 2 + span(r, -0.4, 0.4);
      this.bough(on(trunkH * span(r, 0.6, 0.9)), r, span(r, 1.3, 1.7) * tall, barkC, open, {
        yaw,
        pitch: span(r, 0.45, 0.85),
        roll: span(r, -0.15, 0.15),
      });
    }
    this.bough(on(trunkH * 0.95), r, span(r, 0.8, 1.05) * tall, barkC, open, {
      yaw: r() * 6.3,
      pitch: span(r, -0.2, 0.2),
      roll: span(r, -0.2, 0.2),
    });
  }

  /** A bough at `at`, `size` long, turned as asked; turned round in steps of 45° while it would
   *  reach into a building, and left out if it can't help it (never shrunk). */
  private bough(
    at: THREE.Vector3,
    r: Rand,
    size: number,
    c: number,
    open: Open,
    turn: { yaw: number; pitch: number; roll: number },
  ) {
    const S = grown();
    const k = Math.floor(r() * S.bough.length);
    const v = new THREE.Vector3();
    for (let step = 0; step < 8; step++) {
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(turn.pitch, turn.yaw + (step * Math.PI) / 4, turn.roll, "YXZ"),
      );
      const fits = S.boughPts[k]!.every((p) => {
        v.copy(p).applyQuaternion(q).multiplyScalar(size).add(at);
        return open(v.x, v.z);
      });
      if (!fits) continue;
      this.put(
        S.bough[k]!,
        "bark",
        new THREE.Matrix4().compose(at, q, new THREE.Vector3(size, size, size)),
        c,
      );
      return;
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
