// A rank's picture for the Archive's Adversary: its battle figure (render/battle/figures.ts),
// posed at rest with a weapon its kind was seen with, lit like a surveillance still and drawn
// once into an image. One small renderer for all of them, made when first asked; the pictures
// are kept for the session.
import * as THREE from "three";
import { loadCharacters, makeFigure, characterOf } from "../battle/figures";
import { itemMesh, loadItems } from "../battle/items";
import type { UnitSpec } from "../battle/BattleView";

export interface PortraitOf {
  tier: string;
  vampire: boolean;
  /** The Eldest: the house whose eldest is drawn. */
  house?: string;
  /** The item model in hand, if any. */
  held?: string;
}

const W = 240;
const H = 300;
const pictures = new Map<string, Promise<string | null>>();
let renderer: THREE.WebGLRenderer | null = null;
/** One at a time: the renderer and its canvas are shared. */
let queue: Promise<unknown> = Promise.resolve();

const keyOf = (p: PortraitOf) => `${p.tier}|${p.house ?? ""}|${p.held ?? ""}`;

/** The picture as a data URL, or null where there's no WebGL (or the figure won't load). */
export function adversaryPortrait(p: PortraitOf): Promise<string | null> {
  const k = keyOf(p);
  let out = pictures.get(k);
  if (!out) {
    out = queue.then(() => draw(p)).catch(() => null);
    queue = out;
    pictures.set(k, out);
  }
  return out;
}

async function draw(p: PortraitOf): Promise<string | null> {
  const spec: UnitSpec = {
    id: `adversary-${p.tier}`,
    x: 0,
    y: 0,
    z: 0,
    side: p.vampire ? "vampire" : "thrall",
    tier: p.tier as UnitSpec["tier"],
    ...(p.house && p.tier === "elder" ? { elder: p.house } : {}),
    ...(p.held ? { held: p.held } : {}),
    female: false,
  };
  await Promise.all([loadCharacters([characterOf(spec)]), p.held ? loadItems([p.held]) : null]);
  const fig = makeFigure(spec, () => undefined);
  if (!fig) return null;
  renderer ??= new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  // Cold overhead light and a low warm fill: a figure caught under a street lamp.
  scene.add(new THREE.HemisphereLight(0x9aa4c0, 0x1a1418, 1.1));
  const key = new THREE.DirectionalLight(0xfff1dc, 2.4);
  key.position.set(3, 5, 2);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x7f9cd8, 1.6);
  rim.position.set(-3, 3, -3);
  scene.add(rim);

  fig.root.rotation.y = 0.35; // its front (+Z) toward the camera, a little turned
  scene.add(fig.root);
  if (p.held) {
    const m = itemMesh(p.held);
    if (m) fig.hold(m, p.held);
  }
  fig.freeze(spec, "idle", 0.3);
  fig.root.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(fig.root);
  const h = Math.max(1, box.max.y - box.min.y);
  const centre = box.getCenter(new THREE.Vector3());
  const camera = new THREE.PerspectiveCamera(24, W / H, 0.1, 50);
  const dist = (h * 0.62) / Math.tan(THREE.MathUtils.degToRad(12));
  camera.position.set(centre.x + dist * 0.12, centre.y + h * 0.08, centre.z + dist);
  camera.lookAt(centre.x, centre.y, centre.z);

  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL("image/png");
  scene.remove(fig.root);
  fig.dispose();
  return url;
}
