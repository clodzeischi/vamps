// Item models for the battle view: the low-detail models in
// public/assets/items/models/ (built by scripts/build-items.py --low;
// docs/design/item-art.md), held in units' hands and lying on the ground.
// Only their geometry is used, drawn with the props' palette material.
//
// Model space (glTF): metres, +Y up. Held items: the origin at the firing
// hand, the muzzle toward +Z, the left side toward +X. Carried items stand on
// their base, its middle at the origin.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { loadProps, propMaterial } from "./props";
import { shadedObject, type Feature } from "../shaders/patch";

const geometries = new Map<string, THREE.BufferGeometry>();
/** Long guns: where the support hand holds it (the model's `<id>_support` marker), in model space. */
const supports = new Map<string, THREE.Vector3>();

// The marker lies in the grip. Palm centres sit just outside its surface.
// Distances in mm from the marker to the underside of the in-game handguard.
const underside: Record<string, number> = {
  rifle: 7,
  smg: 4,
  shotgun: 8,
  "shotgun-semi": 4,
  m110: 8,
  cadex: -9,
  m249: 26,
  m240b: 16,
  crossbow: 4,
};
const vertical = new Set(["rpg", "lumen-365", "lumen-405", "excimer-lance"]);

export function supportGrip(name: string, marker: THREE.Vector3) {
  const palm = marker.clone();
  if (vertical.has(name)) {
    // Fingers close around the forward face, thumb above the fist.
    palm.x += 0.026;
    palm.z += 0.015;
    return { palm, vertical: true };
  }
  palm.y -= ((underside[name.replace(/-sd$/, "")] ?? 0) + 16) / 1000;
  return { palm, vertical: false };
}
const fetching = new Map<string, Promise<void>>();
const gltf = new GLTFLoader();

function fetchItem(name: string): Promise<void> {
  let p = fetching.get(name);
  if (!p) {
    p = gltf.loadAsync(`${import.meta.env.BASE_URL}assets/items/models/${name}.glb`).then((g) => {
      let mesh: THREE.Mesh | null = null;
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        if (o instanceof THREE.Mesh && !mesh) mesh = o;
      });
      if (!mesh) return;
      const m = mesh as THREE.Mesh;
      const geo = (m.geometry as THREE.BufferGeometry).clone();
      geo.computeBoundingBox();
      geometries.set(name, geo);
      const support = g.scene.getObjectByName(`${name}_support`);
      if (support) {
        const at = support.getWorldPosition(new THREE.Vector3());
        supports.set(name, m.worldToLocal(at));
      }
    });
    p.catch((err) => console.warn(`item model ${name}:`, err));
    fetching.set(name, p);
  }
  return p;
}

/** A long gun's support point (model space), or null: one-handed, or not in yet. */
export const itemSupport = (name: string) => supports.get(name) ?? null;

/** Has this model been asked for (in, on its way, or failed)? */
export const itemRequested = (name: string) => fetching.has(name);

/** Fetches these item models (and the palette); resolves when they're in, or failed. */
export function loadItems(names: Iterable<string>): Promise<void> {
  const missing = [...new Set(names)].filter((n) => !geometries.has(n));
  return Promise.allSettled([loadProps(), ...missing.map(fetchItem)]).then(() => undefined);
}

/** Seconds, for the shimmer: UnitLayer sets it every frame. */
export const shimmerTime: THREE.IUniform<number> = { value: 0 };

/**
 * Items lying about catch the eye: a band of light sweeps up each one every
 * three seconds or so (each spot on the map in its turn), and a faint rim.
 */
const SHIMMER: Feature = {
  name: "shimmer",
  uniforms: { uShimmerT: shimmerTime },
  decl: "uniform float uShimmerT;",
  light: `{
    float shS = dot( vWPos, vec3( 0.37, 0.9, 0.23 ) );
    float shPh = fract( uShimmerT / 3.2 - shS * 0.35 - floor( vWPos.x / 1.5 ) * 0.31 - floor( vWPos.z / 1.5 ) * 0.17 );
    float shBand = smoothstep( 0.0, 0.025, shPh ) * ( 1.0 - smoothstep( 0.025, 0.06, shPh ) );
    float shRim = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 3.0 );
    reflectedLight.directDiffuse += vec3( 1.0, 0.9, 0.7 ) * ( shBand * 0.9 + shRim * 0.12 );
  }`,
};
let floorMat: THREE.MeshStandardMaterial | null = null;

/**
 * A mesh of the item model, or null while it (or the palette) is still loading;
 * `floor`: lying on the ground, it shimmers.
 * Its geometry and material are shared: marked so disposeTree leaves them.
 */
export function itemMesh(name: string, floor = false): THREE.Mesh | null {
  const geo = geometries.get(name);
  const props = propMaterial();
  if (floor && props && !floorMat) floorMat = shadedObject(props.clone(), SHIMMER);
  const mat = floor ? floorMat : props;
  if (!geo || !mat) return null;
  const m = new THREE.Mesh(geo, mat);
  m.userData.shared = true;
  m.castShadow = true;
  return m;
}
