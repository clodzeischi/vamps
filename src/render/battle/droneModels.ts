// The drones in flight, modelled in Blender (scripts/build-drone.py, low poly):
// the recon drone after the DJI Matrice 4T, the FPV after the strike drones
// flown at the front (a carbon X, a blue Li-ion pack strapped on top, XT60s on
// its leads, a PG-7 warhead slung under). Each model is a body and four props,
// prop_<corner>_<cw|ccw>, spun on their axes (UnitLayer.update). The nose is
// +x, up +y, the right side +z; metres, drawn larger so they read from the camera.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { makeMaterial } from "../shaders/materials";
import { glowing, SIDE_COLOURS } from "./palette";
import type { DroneKind } from "../../tactical/battle";

/** A prop's spin, radians a second (opposite ways on the diagonals, as on the real thing). */
export const PROP_SPIN = 34;

export interface DroneModel {
  root: THREE.Group;
  /** The props, each turned about its own y; `userData.spin` is its direction (±1). In once loaded. */
  props: THREE.Object3D[];
}

/** A small light that shines whatever the lighting (navigation lights). */
const lamp = (colour: number) => new THREE.MeshBasicMaterial({ color: colour });

/** A prop blade is one surface: drawn from both sides. */
const blades = (colour: number) =>
  Object.assign(makeMaterial("polymer", colour), { side: THREE.DoubleSide });

/** Each drone's model (real size, drawn `scale` times larger) and its materials by the names the
 *  model gives them: the game's own, so lamps and the night light them. */
const MODELS: Record<
  DroneKind,
  { url: string; scale: number; materials: () => Record<string, THREE.Material> }
> = {
  recon: {
    url: "assets/drones/recon.glb",
    scale: 1.45,
    materials: () => ({
      shell: glowing(makeMaterial("polymer", 0x8a8d91), SIDE_COLOURS.drone, 0.08),
      battery: makeMaterial("polymer", 0x6c6f74),
      dark: makeMaterial("polymer", 0x26282b),
      glass: makeMaterial("gunMetal", 0x0e1216),
      prop: blades(0x2b2d30),
      lamp_red: lamp(0xff3322),
      lamp_green: lamp(0x33ff66),
    }),
  },
  fpv: {
    url: "assets/drones/fpv.glb",
    scale: 1.25,
    materials: () => ({
      carbon: glowing(makeMaterial("carbon", 0x2a2b2e), SIDE_COLOURS.drone, 0.05),
      alu: makeMaterial("gunMetal", 0xa4a7ab),
      pcb: makeMaterial("gunMetal", 0x2e5a3a),
      anodised: makeMaterial("gunMetal", 0xb8352a),
      dark: makeMaterial("polymer", 0x1e1f22),
      glass: makeMaterial("gunMetal", 0x0c0e10),
      pack: makeMaterial("polymer", 0x2766c8),
      strap: makeMaterial("canvas", 0x161616),
      xt60: makeMaterial("polymer", 0xe0b020),
      wire_red: makeMaterial("polymer", 0xa81c1c),
      wire_black: makeMaterial("polymer", 0x151515),
      olive: makeMaterial("polymer", 0x56603a),
      printed: makeMaterial("polymer", 0x2e2f31),
      prop: blades(0x3a3d42),
    }),
  },
};

const fetched = new Map<DroneKind, Promise<THREE.Object3D>>();
/** Fetched once a kind; each drone clones it, sharing its geometry and materials (kept when a drone goes). */
function fetchModel(kind: DroneKind) {
  let p = fetched.get(kind);
  if (!p) {
    const spec = MODELS[kind];
    p = new GLTFLoader().loadAsync(import.meta.env.BASE_URL + spec.url).then((g) => {
      const mats = spec.materials();
      const fallback = Object.values(mats)[0]!;
      g.scene.traverse((o) => {
        o.userData.shared = true;
        if (o instanceof THREE.Mesh) {
          const name = (o.material as THREE.Material).name;
          (o.material as THREE.Material).dispose();
          o.material = mats[name] ?? fallback;
          o.castShadow = true;
        }
      });
      return g.scene;
    });
    fetched.set(kind, p);
  }
  return p;
}

/** A drone's model: an empty group at once, the model in it once fetched. */
export function makeDroneModel(kind: DroneKind | undefined): DroneModel {
  const k = kind ?? "recon";
  const root = new THREE.Group();
  const props: THREE.Object3D[] = [];
  root.scale.setScalar(MODELS[k].scale);
  void fetchModel(k)
    .then((scene) => {
      const m = scene.clone(true);
      m.traverse((o) => {
        // prop_<corner>_<cw|ccw>: spun about its own axis (seen from above, ccw is +).
        const spin = /^prop_\w+_(c?cw)$/.exec(o.name)?.[1];
        if (spin) {
          o.userData.spin = spin === "ccw" ? 1 : -1;
          props.push(o);
        }
      });
      root.add(m);
    })
    .catch((err) => console.warn(`${k} drone model:`, err));
  return { root, props };
}
