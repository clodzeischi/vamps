// What an operative wears beyond the figure itself (docs/design/characters.md, "Worn"):
// head gear on the head, a long gun from the backpack slung across the back, the best
// trauma kit on the back of the belt. Item models (items.ts) hung on the figure's bones.
//
// Each character is measured once at rest (`measureMounts`): its head (the vertices
// skinned to the Head bone), the back at the shoulder blades and the back of the
// belt. A piece is placed in model space (metres, +Y up, the figure facing +Z, its
// left toward +X), then carried into its bone's space, so it works on any Tripo rig
// whatever its bones' rolls.
import * as THREE from "three";
import { itemMesh } from "./items";

/** What a figure wears (UnitSpec's head, lowered, slung and belt). */
export interface WornLook {
  head?: string;
  lowered?: boolean;
  slung?: string;
  belt?: string;
}

/** A place on the figure: a point in model space at rest, and its bone. */
interface Anchor {
  bone: string;
  /** The bone's rest matrix in model space, inverted: model space to the bone's. */
  inv: THREE.Matrix4;
  at: THREE.Vector3;
}

export interface Mounts {
  /** The centre of the head, as the head-gear models' origin is; `scale` fits their band to it. */
  head: Anchor & { scale: number };
  /** The middle of the back, on its surface, at the shoulder blades. */
  back: Anchor;
  /** The back of the belt, on its surface, at the middle. */
  belt: Anchor;
}

/** Bone names without Mixamo's prefix (three.js strips the colon). */
const short = (name: string) => name.replace(/^mixamorig:?/, "");

/** The head gear models' band: half its width (m), outside to outside (build-items.py, mount_band). */
const BAND_HALF = 0.101;
/** The eyes below the crown of the skull (m). */
const EYES_DOWN = 0.115;
/** The head gear models' origin over the eyes, and behind the tip of the nose (m). */
const EYES_UNDER = 0.028;
const NOSE_AHEAD = 0.13;
/** A helmet built into the figure (the ops-core kit) stands this far over the skull (m). */
const SHELL = 0.035;

/**
 * Measures where worn things go on a character, from its skinned vertices at rest.
 * `helmet`: the figure has one built in (the head's top is the shell's, not the skull's).
 */
export function measureMounts(scene: THREE.Object3D, helmet: boolean): Mounts | null {
  scene.updateMatrixWorld(true);
  const bones = new Map<string, THREE.Bone>();
  scene.traverse((o) => {
    if (o instanceof THREE.Bone) bones.set(short(o.name), o);
  });
  const head = bones.get("Head"),
    spine = bones.get("Spine2") ?? bones.get("Spine1"),
    hips = bones.get("Hips");
  if (!head || !spine || !hips) return null;
  // Each vertex at rest in model space, by the bone that has most of it.
  const by = new Map<string, THREE.Vector3[]>();
  const v = new THREE.Vector3();
  scene.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh)) return;
    const g = o.geometry as THREE.BufferGeometry;
    const idx = g.getAttribute("skinIndex"),
      wt = g.getAttribute("skinWeight");
    for (let i = 0; i < g.getAttribute("position").count; i++) {
      let best = 0;
      for (let j = 1; j < 4; j++) if (wt.getComponent(i, j) > wt.getComponent(i, best)) best = j;
      const name = short(o.skeleton.bones[idx.getComponent(i, best)]?.name ?? "");
      o.getVertexPosition(i, v);
      o.applyBoneTransform(i, v);
      v.applyMatrix4(o.matrixWorld);
      let list = by.get(name);
      if (!list) by.set(name, (list = []));
      list.push(v.clone());
    }
  });
  const anchor = (b: THREE.Bone, at: THREE.Vector3): Anchor => ({
    bone: short(b.name),
    inv: b.matrixWorld.clone().invert(),
    at,
  });
  const pos = (b: THREE.Bone) => b.getWorldPosition(new THREE.Vector3());

  // The head: the crown of the skull (under any helmet), the eyes below it, the nose before them.
  const hv = by.get("Head") ?? [];
  if (!hv.length) return null;
  const box = new THREE.Box3().setFromPoints(hv);
  const crown = box.max.y - (helmet ? SHELL : 0);
  const cx = (box.min.x + box.max.x) / 2;
  const eyes = crown - EYES_DOWN;
  const face = hv.filter((p) => Math.abs(p.y - eyes) < 0.03 && Math.abs(p.x - cx) < 0.04);
  const nose = face.length ? Math.max(...face.map((p) => p.z)) : box.max.z;
  // The half-width at the brow, ears aside: how wide the head is just above the eyes.
  const brow = hv.filter((p) => Math.abs(p.y - (eyes + 0.045)) < 0.015);
  const half = brow.length ? Math.max(...brow.map((p) => Math.abs(p.x - cx))) : 0.08;
  const headAt = new THREE.Vector3(cx, eyes + EYES_UNDER, nose - NOSE_AHEAD);
  // A helmet's shell and ear cups are no measure of the head under it: true size there.
  const scale = helmet ? 1 : THREE.MathUtils.clamp((half + 0.006) / BAND_HALF, 0.75, 1.15);

  // What's near the middle of the torso (pouches and arms aside), at a height.
  const torso = ["Spine2", "Spine1", "Spine", "Hips"].flatMap((n) => by.get(n) ?? []);
  const backAt = (y: number, fallback: number) => {
    const at = torso.filter((p) => Math.abs(p.y - y) < 0.04 && Math.abs(p.x) < 0.08);
    return at.length ? Math.min(...at.map((p) => p.z)) : fallback;
  };
  // The back at the shoulder blades; the back of the belt.
  const sy = pos(spine).y + 0.06;
  const backZ = backAt(sy, pos(spine).z - 0.12);
  const hy = pos(hips).y + 0.06;
  const beltZ = backAt(hy, pos(hips).z - 0.12);

  return {
    head: { ...anchor(head, headAt), scale },
    back: anchor(spine, new THREE.Vector3(0, sy, backZ)),
    belt: anchor(hips, new THREE.Vector3(0, hy, beltZ)),
  };
}

/** Where an optic's arm hinges on the band, in the models' space (build-items.py, OPTIC_HINGE). */
const HINGE = new THREE.Vector3(0, 0.04, 0.112);
/** An optic flipped up by day: turned about the hinge (radians, the tubes swing up). */
const FLIPPED = -1.85;
/** Goggles (UAS, multispectral) pushed up on the forehead: turned about the head's centre (radians). */
const PUSHED_UP = -0.62;
/** Goggles pushed up on a helmet: further back, and let out to go round the shell. */
const PUSHED_UP_SHELL = -0.8;
const SHELL_FIT = 1.18;
/** On a built-in helmet, the optic's arm sits on the shell's shroud: forward and up (m). */
const ON_SHELL = new THREE.Vector3(0, 0.015, 0);
/** A slung long gun: its bore from low on the left hip to over the right shoulder. */
const SLING = new THREE.Vector3(-0.55, 0.84, 0).normalize();

/** A kit on the belt: its detailed model (build-items.py, LOW_PARTS), not the floor's boxes. */
const BELT_PIECES: Record<string, string> = {
  medkit: "worn-medkit",
  "trauma-kit-adv": "worn-trauma",
};

/** The pieces a head item is drawn with: a band (bare heads only) and what turns. */
const HEAD_PIECES: Record<string, { band?: string; part: string; pivot: "hinge" | "head" }> = {
  "night-optics": { part: "night-optics", pivot: "head" },
  "thermal-sight": { band: "worn-band-olive", part: "worn-thermal", pivot: "hinge" },
  "uas-goggles": { part: "uas-goggles", pivot: "head" },
};

/** The item models a look needs (to fetch them). */
export function wornModels(look: WornLook): string[] {
  const p = look.head ? HEAD_PIECES[look.head] : undefined;
  return [
    ...(p ? [p.part, ...(p.band ? [p.band] : [])] : []),
    ...(look.slung ? [look.slung] : []),
    ...(look.belt && BELT_PIECES[look.belt] ? [BELT_PIECES[look.belt]!] : []),
  ];
}

/** A key for a look: the same key, nothing to change. */
export const wornKey = (look: WornLook) =>
  [look.head ?? "", look.lowered ? 1 : 0, look.slung ?? "", look.belt ?? ""].join("|");

/**
 * Hangs a look's pieces on a figure's bones (`bones` by short name). Returns what was added
 * (to take it off again), or null if a model isn't in yet.
 */
export function wear(
  bones: Map<string, THREE.Bone>,
  m: Mounts,
  look: WornLook,
  helmet: boolean,
): THREE.Object3D[] | null {
  const need = wornModels(look).map((n) => [n, itemMesh(n)] as const);
  if (need.some(([, mesh]) => !mesh)) return null;
  const mesh = new Map(need);
  const out: THREE.Object3D[] = [];
  /** Puts `o`, placed by `model` (model space), under the anchor's bone. */
  const hang = (a: Anchor, o: THREE.Object3D, model: THREE.Matrix4) => {
    const bone = bones.get(a.bone);
    if (!bone) return;
    new THREE.Matrix4().multiplyMatrices(a.inv, model).decompose(o.position, o.quaternion, o.scale);
    bone.add(o);
    out.push(o);
  };

  const p = look.head ? HEAD_PIECES[look.head] : undefined;
  if (p) {
    const h = m.head;
    // The head's frame: at its centre, scaled to it.
    const frame = new THREE.Object3D();
    frame.scale.setScalar(h.scale);
    if (p.band && !helmet) frame.add(mesh.get(p.band)!);
    const turn = new THREE.Object3D();
    const part = mesh.get(p.part)!;
    if (p.pivot === "hinge") {
      // The optic turns about its hinge: flipped up unless lowered.
      turn.position.copy(HINGE);
      if (helmet) turn.position.add(ON_SHELL);
      part.position.copy(HINGE).negate();
      turn.rotation.x = look.lowered ? 0 : FLIPPED;
    } else if (look.lowered) turn.rotation.x = 0;
    else if (helmet) {
      // Pushed up on a helmet: over the shell's front, the strap let out round it.
      turn.rotation.x = PUSHED_UP_SHELL;
      turn.scale.setScalar(SHELL_FIT);
    } else turn.rotation.x = PUSHED_UP;
    turn.add(part);
    frame.add(turn);
    hang(h, frame, new THREE.Matrix4().makeTranslation(h.at));
  }

  if (look.slung) {
    // Flat across the back, its left side out, its middle at the middle of the back.
    const g = mesh.get(look.slung)!;
    const bb = g.geometry.boundingBox!;
    const left = new THREE.Vector3(0, 0, -1);
    const up = SLING.clone().cross(left);
    const centre = new THREE.Vector3(
      (bb.min.x + bb.max.x) / 2,
      (bb.min.y + bb.max.y) / 2,
      (bb.min.z + bb.max.z) / 2,
    );
    const at = m.back.at.clone().addScaledVector(left, (bb.max.x - bb.min.x) / 2 + 0.01);
    const basis = new THREE.Matrix4().makeBasis(left, up, SLING);
    const model = new THREE.Matrix4()
      .makeTranslation(at)
      .multiply(basis)
      .multiply(new THREE.Matrix4().makeTranslation(centre.negate()));
    hang(m.back, g, model);
  }

  // The kit in the middle of the back of the belt, its front out, its back against the belt.
  const kit = look.belt ? BELT_PIECES[look.belt] : undefined;
  if (kit) {
    const k = mesh.get(kit)!;
    const bb = k.geometry.boundingBox!;
    // Turned half round (its front, -Z, out): its middle x lands at -x, its back (min z) at +z.
    const at = new THREE.Vector3(
      (bb.min.x + bb.max.x) / 2,
      m.belt.at.y - (bb.max.y - bb.min.y) * 0.55 - bb.min.y,
      m.belt.at.z + bb.min.z - 0.005,
    );
    const model = new THREE.Matrix4()
      .makeTranslation(at)
      .multiply(new THREE.Matrix4().makeRotationY(Math.PI));
    hang(m.belt, k, model);
  }
  return out;
}
