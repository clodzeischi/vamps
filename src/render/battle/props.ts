// The battlescape prop kit: low-poly models from public/assets/props/ (built
// by scripts/build-props.py; docs/design/tooling.md, "Props"). Every prop
// shares one material: a palette of flat swatches for colour, roughness and
// metalness, and glow, each face's UVs on one swatch. The models are only
// looks: the rules still see tiles and edges.
//
// Model space (glTF): metres, +Y up, the front (the street, for a piece on an
// outside wall) toward +Z. Edge pieces run along X, centred on the tile
// edge; corner pieces have the building toward +X and -Z.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FIRE_PIECES } from "../../tactical/map/blocks";
import { LAMPS } from "../shaders/lamps";
import { shaded } from "../shaders/patch";
import { RAIN } from "../shaders/rain";
import { SNOW } from "../shaders/snow";
import type { FireAnchor } from "./fire";

const PROP_NAMES = [
  "window_casement",
  "window_modern",
  "window_blinds",
  "plinth",
  "plinth_corner",
  "band_course",
  "band_corner",
  "cornice",
  "cornice_corner",
  "quoins",
  "downpipe",
  "gutter",
  "awning",
  "ac_unit",
  "wall_lamp",
  "street_lamp",
  "bollard",
  "bench",
  "litter_bin",
  "dumpster",
  "jersey_barrier",
  "utility_pole",
  "utility_cabinet",
  "manhole",
  "drain_grate",
  "planter",
  "crate",
  "pallet",
  "oil_drum",
  "cardboard_boxes",
  "desk",
  "desk_computer",
  "office_chair",
  "chair",
  "table",
  "filing_cabinet",
  "shelving",
  "wardrobe",
  "bed",
  "sofa",
  "tv_stand",
  "server_rack",
  "locker",
  "concrete_barrier",
  "railing_low",
  "stop_sign",
] as const;
export type PropName = (typeof PROP_NAMES)[number];

const geometries = new Map<string, THREE.BufferGeometry>();
/**
 * Vehicles' body panels, split off their models when they load: the faces on
 * the paint swatch (enamel white, which only a vehicle's paintwork uses),
 * drawn tinted with each vehicle's own colour.
 */
const paintGeometries = new Map<string, THREE.BufferGeometry>();
const PAINTED = new Set(["car_sedan", "car_hatchback", "pickup", "box_truck"]);
/** The paint swatch's UV centre (glTF: v down): column 4, row 3 of the 8 × 8 palette. */
const PAINT_UV = [4.5 / 8, 3.5 / 8] as const;

/** A swatch's UV centre (glTF: v down), by column and row of the 8 × 8 palette (scripts/blender_kit.py). */
const swatch = (col: number, row: number) => [(col + 0.5) / 8, (row + 0.5) / 8] as const;
/** The flame swatch ("fire") and the warm glow ("lamp_warm") a flame's core is drawn in. */
const FLAME_UV = swatch(1, 7),
  GLOW_UV = swatch(2, 5);
/**
 * Models with a fire in them: their flames (faces on the flame swatch, and
 * the warm glow inside them) are taken off when they load and burn live
 * instead (fire.ts), from anchors found where those faces were.
 */
const FLAMING = new Set([...FIRE_PIECES, "media_wall"]);
const flameAnchors = new Map<string, FireAnchor[]>();
/** Flames moved off where the model drew them: the grand fireplace's stood half inside its firebox (a solid block). */
const FLAME_NUDGE: Record<string, [number, number, number]> = { fireplace_grand: [0, 0, 0.16] };

const onSwatch = (uv: THREE.BufferAttribute, t: number, at: readonly [number, number]) =>
  Math.abs(uv.getX(t * 3) - at[0]) < 0.02 && Math.abs(uv.getY(t * 3) - at[1]) < 0.02;

/** Splits a model's triangles in two: those `test` picks, and the rest. */
function split(
  geo: THREE.BufferGeometry,
  test: (uv: THREE.BufferAttribute, t: number) => boolean,
): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const uv = g.getAttribute("uv") as THREE.BufferAttribute,
    n = uv.count / 3;
  const picked = Array.from({ length: n }, (_, t) => test(uv, t));
  const pick = (want: boolean) => {
    const out = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(g.attributes)) {
      const a = attr as THREE.BufferAttribute,
        size = a.itemSize,
        data: number[] = [];
      for (let t = 0; t < n; t++)
        if (picked[t] === want)
          for (let k = 0; k < 3; k++)
            for (let c = 0; c < size; c++) data.push(a.array[(t * 3 + k) * size + c]!);
      out.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
    }
    return out;
  };
  return [pick(false), pick(true)];
}

/** Splits a model into the faces on the paint swatch and the rest. */
export const splitPaint = (geo: THREE.BufferGeometry) =>
  split(geo, (uv, t) => onSwatch(uv, t, PAINT_UV));

/**
 * Where a model's flames burn: each separate flame (a cone or a strip of
 * faces on the flame swatch, its triangles joined by shared corners) gives a
 * fire at the middle of its foot, as big as the flame was; a long strip (a
 * gas fire) gives a row of small ones along it.
 */
export function findFlames(flames: THREE.BufferGeometry): FireAnchor[] {
  const pos = flames.getAttribute("position") as THREE.BufferAttribute;
  const n = pos.count / 3;
  const key = (i: number) =>
    `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
  // Union-find over triangles that share a corner.
  const parent = Array.from({ length: n }, (_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)));
  const seen = new Map<string, number>();
  for (let t = 0; t < n; t++)
    for (let k = 0; k < 3; k++) {
      const c = key(t * 3 + k),
        o = seen.get(c);
      if (o === undefined) seen.set(c, t);
      else parent[root(t)] = root(o);
    }
  const boxes = new Map<number, THREE.Box3>();
  for (let t = 0; t < n; t++) {
    const r = root(t);
    const b = boxes.get(r) ?? boxes.set(r, new THREE.Box3()).get(r)!;
    for (let k = 0; k < 3; k++)
      b.expandByPoint(new THREE.Vector3().fromBufferAttribute(pos, t * 3 + k));
  }
  const out: FireAnchor[] = [];
  for (const b of boxes.values()) {
    const s = b.getSize(new THREE.Vector3()),
      c = b.getCenter(new THREE.Vector3());
    const long = Math.max(s.x, s.z),
      across = Math.min(s.x, s.z);
    if (long > 0.4 && long > 3 * across) {
      // A strip: small fires a hand apart along it.
      const count = Math.round(long / 0.2),
        alongX = s.x > s.z;
      for (let i = 0; i < count; i++) {
        const f = (i + 0.5) / count - 0.5;
        out.push({
          at: new THREE.Vector3(
            c.x + (alongX ? f * s.x : 0),
            b.min.y,
            c.z + (alongX ? 0 : f * s.z),
          ),
          size: 0.16,
        });
      }
    } else
      out.push({
        at: new THREE.Vector3(c.x, b.min.y, c.z),
        size: Math.max(s.y * 0.95, long),
      });
  }
  return out;
}

/** Pieces' models (tactical/map/pieces.ts), fetched the first time a map uses them. */
const fetching = new Map<string, Promise<void>>();
let material: THREE.MeshStandardMaterial | null = null;
let loading: Promise<void> | null = null;

/** A palette texture: one flat colour per swatch, so no filtering or mipmaps (they'd bleed neighbours in). */
function swatches(tex: THREE.Texture, colour: boolean) {
  tex.flipY = false; // glTF's UV convention
  tex.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

/** Loads the kit once (all props and the palette); resolves when every prop is in. */
export function loadProps(): Promise<void> {
  if (loading) return loading;
  const base = `${import.meta.env.BASE_URL}assets/props/`;
  const tl = new THREE.TextureLoader();
  const tex = (name: string, colour: boolean) =>
    tl.loadAsync(base + name).then((t) => swatches(t, colour));
  loading = Promise.all([
    tex("palette.png", true),
    tex("palette_mr.png", false),
    tex("palette_em.png", true),
    ...PROP_NAMES.map((n) => fetchModel(n)),
  ]).then(([map, mr, em]) => {
    // Lit like the rest of the scenery: snow on what faces the sky, the lamps' baked light.
    material = shaded(
      new THREE.MeshStandardMaterial({
        map,
        roughnessMap: mr,
        metalnessMap: mr,
        roughness: 1,
        metalness: 1,
        emissive: 0xffffff,
        emissiveMap: em,
        emissiveIntensity: 1,
      }),
      SNOW,
      RAIN,
      LAMPS,
    );
  });
  loading.catch((err) => console.warn("battlescape props:", err));
  return loading;
}

const gltf = new GLTFLoader();

/** One model's geometry, fetched once. */
function fetchModel(name: string): Promise<void> {
  let p = fetching.get(name);
  if (!p) {
    p = gltf.loadAsync(`${import.meta.env.BASE_URL}assets/props/${name}.glb`).then((g) => {
      let geo: THREE.BufferGeometry | null = null;
      g.scene.traverse((o) => {
        if (o instanceof THREE.Mesh && !geo) geo = (o.geometry as THREE.BufferGeometry).clone();
      });
      if (!geo) return;
      if (FLAMING.has(name)) {
        const [rest, flame] = split(
          geo,
          (uv, t) => onSwatch(uv, t, FLAME_UV) || onSwatch(uv, t, GLOW_UV),
        );
        const [, cones] = split(flame, (uv, t) => onSwatch(uv, t, FLAME_UV));
        const nudge = FLAME_NUDGE[name];
        flameAnchors.set(
          name,
          findFlames(cones).map((f) => (nudge && f.at.add(new THREE.Vector3(...nudge)), f)),
        );
        geo = rest;
      }
      if (PAINTED.has(name)) {
        const [rest, paint] = splitPaint(geo);
        geometries.set(name, rest);
        paintGeometries.set(name, paint);
      } else geometries.set(name, geo);
    });
    p.catch((err) => console.warn(`battlescape prop ${name}:`, err));
    fetching.set(name, p);
  }
  return p;
}

/** Fetches the models not in the base kit that a map uses (pieces); resolves when they're in (or failed). */
export function loadModels(names: Iterable<string>): Promise<void> {
  const missing = [...new Set(names)].filter((n) => !geometries.has(n));
  return Promise.allSettled(missing.map(fetchModel)).then(() => undefined);
}

/** Has this model loaded? */
export const hasModel = (name: string) => geometries.has(name);

export const propsReady = () => material !== null && PROP_NAMES.every((n) => geometries.has(n));

/** The shared palette material, once loadProps has it (item models use it too). */
export const propMaterial = () => material;

/**
 * Props gathered while a level is built, then drawn as one instanced mesh
 * per kind.
 */
export class PropBatch {
  private readonly at = new Map<string, THREE.Matrix4[]>();
  private readonly painted = new Map<string, { m: THREE.Matrix4; c: THREE.Color }[]>();
  /** The flames of the models placed with a fire in them, where they stand. */
  readonly flames: FireAnchor[] = [];

  /** A model placed by m; a vehicle's `paint` colours its body panels. */
  add(name: PropName | (string & {}), m: THREE.Matrix4, paint?: number) {
    (this.at.get(name) ?? this.at.set(name, []).get(name)!).push(m.clone());
    const scale = m.getMaxScaleOnAxis();
    for (const f of flameAnchors.get(name) ?? [])
      this.flames.push({ at: f.at.clone().applyMatrix4(m), size: f.size * scale });
    if (paint !== undefined && paintGeometries.has(name))
      (this.painted.get(name) ?? this.painted.set(name, []).get(name)!).push({
        m: m.clone(),
        c: new THREE.Color(paint),
      });
  }

  meshes(): THREE.InstancedMesh[] {
    const out: THREE.InstancedMesh[] = [];
    for (const [name, ms] of this.at) {
      const geo = geometries.get(name);
      if (!geo || !material || !ms.length) continue;
      const mesh = new THREE.InstancedMesh(geo, material, ms.length);
      ms.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.props = true; // shared geometry: dispose the instances only
      out.push(mesh);
    }
    for (const [name, list] of this.painted) {
      const geo = paintGeometries.get(name);
      if (!geo || !material || !list.length) continue;
      const mesh = new THREE.InstancedMesh(geo, material, list.length);
      list.forEach(({ m, c }, i) => (mesh.setMatrixAt(i, m), mesh.setColorAt(i, c)));
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.props = true;
      out.push(mesh);
    }
    return out;
  }
}

const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);

/** Placed at (x, y, z), turned `rot` about the vertical (0: front toward +Z), optionally scaled. */
export function place(
  x: number,
  y: number,
  z: number,
  rot = 0,
  scale: number | THREE.Vector3 = 1,
): THREE.Matrix4 {
  const s = typeof scale === "number" ? new THREE.Vector3(scale, scale, scale) : scale;
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.setFromAxisAngle(_up, rot), s);
}

/** The turn that points a model's front (+Z) along (dx, dz). */
export const facing = (dx: number, dz: number) => Math.atan2(dx, dz);

/** The turn for a corner piece whose building lies toward (bx, bz) (each ±1). */
export const cornerTurn = (bx: number, bz: number) =>
  bx > 0 ? (bz < 0 ? 0 : -Math.PI / 2) : bz < 0 ? Math.PI / 2 : Math.PI;

/** One prop as its own mesh (lamps, which the lamp group shows and hides by level), or null before the kit is in. */
export function propMesh(name: PropName): THREE.Mesh | null {
  const geo = geometries.get(name);
  if (!geo || !material) return null;
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
