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
const fetching = new Map<string, Promise<void>>();
const gltf = new GLTFLoader();

function fetchItem(name: string): Promise<void> {
  let p = fetching.get(name);
  if (!p) {
    p = gltf.loadAsync(`${import.meta.env.BASE_URL}assets/items/models/${name}.glb`).then((g) => {
      let geo: THREE.BufferGeometry | null = null;
      g.scene.traverse((o) => {
        if (o instanceof THREE.Mesh && !geo) geo = (o.geometry as THREE.BufferGeometry).clone();
      });
      if (geo) {
        (geo as THREE.BufferGeometry).computeBoundingBox();
        geometries.set(name, geo);
      }
    });
    p.catch((err) => console.warn(`item model ${name}:`, err));
    fetching.set(name, p);
  }
  return p;
}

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
