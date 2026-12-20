// Grass in 3D: thin layers stacked over the grass floor, each keeping the stretch of every blade
// at its height (shaders/ground.ts GRASS_SHELL), with the ground's weather and lamps; blades under
// snow or in a puddle are gone.
import * as THREE from "three";
import { GRASS_SHELL, GRASS_SHELL_BURIED } from "../shaders/ground";
import { LAMPS } from "../shaders/lamps";
import { shaded, tone } from "../shaders/patch";
import { RAIN } from "../shaders/rain";
import { SNOW } from "../shaders/snow";

/** Layers, and how tall the grass stands (metres). */
const LAYERS = 8;
const HEIGHT = 0.07;

interface Top {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  c: number;
}

let geo: THREE.BufferGeometry | null = null;
/** LAYERS horizontal unit squares, the first just over the ground, the last at 1. */
function layers(): THREE.BufferGeometry {
  if (geo) return geo;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < LAYERS; i++) {
    const y = (i + 1) / LAYERS;
    const v = pos.length / 3;
    pos.push(-0.5, y, -0.5, 0.5, y, -0.5, 0.5, y, 0.5, -0.5, y, 0.5);
    idx.push(v, v + 2, v + 1, v, v + 3, v + 2);
  }
  geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute(
    "normal",
    new THREE.Float32BufferAttribute(
      pos.map((_, i) => (i % 3 === 1 ? 1 : 0)),
      3,
    ),
  );
  geo.setIndex(idx);
  return geo;
}

/** The shells over these grass floor boxes, or null with none. `level`: a storey's height (m). */
export function grassShells(boxes: Top[], level: number, contrast: number): THREE.Mesh | null {
  if (!boxes.length) return null;
  const top = boxes[0]!.y + boxes[0]!.sy / 2;
  const mat = shaded(
    new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, side: THREE.DoubleSide }),
    GRASS_SHELL,
    tone(contrast),
    SNOW,
    RAIN,
    GRASS_SHELL_BURIED,
    LAMPS,
  );
  GRASS_SHELL.uniforms!.uShellBase!.value = (((top % level) + level) % level) - 0.1;
  GRASS_SHELL.uniforms!.uShellHeight!.value = HEIGHT;
  const mesh = new THREE.InstancedMesh(layers(), mat, boxes.length);
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  boxes.forEach((b, i) => {
    m.makeScale(b.sx, HEIGHT, b.sz).setPosition(b.x, b.y + b.sy / 2, b.z);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, col.setHex(b.c));
  });
  mesh.receiveShadow = true;
  return mesh;
}
