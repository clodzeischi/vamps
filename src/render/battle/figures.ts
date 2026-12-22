// Character figures for the battle view: the skinned models in
// public/assets/characters/ (docs/design/characters.md), one shared Mixamo
// skeleton, and the clips in animations.glb played on them.
//
// Model space (glTF): metres, +Y up, the figure facing +Z. The battle's
// figures face +x, so a figure is turned a quarter about Y in its unit's body.
//
// Each unit gets its own clone (SkeletonUtils) and AnimationMixer; geometry,
// textures and materials are shared per character.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { litByLamps } from "../shaders/lamps";
import { ArmIK } from "./armIK";
import { PistolPose } from "./pistol";
import { itemSupport, supportGrip } from "./items";
import { measureMounts, wear, wornKey, type Mounts, type WornLook } from "./worn";
import type { UnitSpec } from "./BattleView";

const BASE = `${import.meta.env.BASE_URL}assets/characters/`;
const gltf = new GLTFLoader();

/** The characters there are, and who wears which. */
export type Character =
  | "civilian_m"
  | "civilian_f"
  | "scientist_m"
  | "scientist_f"
  | "engineer_m"
  | "engineer_f"
  | "analyst_m"
  | "analyst_f"
  | "familiar"
  | "operator_lowvis_f"
  | "operator_lowvis_m"
  | "operator_opscore_f"
  | "operator_opscore_m"
  | "thrall"
  | "vamp_m"
  | "vamp_f"
  | "feral"
  | "elder_ashgrove"
  | "elder_carcassonne"
  | "elder_huaca"
  | "elder_jade"
  | "elder_nullarbor"
  | "elder_sahel";

/** Each house's elder, by bloodline (a house without one is drawn with the common vampires). */
const ELDER_FIGURES: Record<string, Character> = {
  carcassonne: "elder_carcassonne",
  jade: "elder_jade",
  nullarbor: "elder_nullarbor",
  sahel: "elder_sahel",
  ashgrove: "elder_ashgrove",
  huaca: "elder_huaca",
};

/** Which character draws a unit (until the battle says more: tier). */
export function characterOf(
  u: Pick<UnitSpec, "id" | "side" | "kit" | "female" | "tier" | "elder" | "role">,
): Character {
  if (u.side === "agent")
    return `operator_${u.kit === "tactical" ? "opscore" : "lowvis"}_${u.female ? "f" : "m"}`;
  if (u.side === "thrall") return u.tier === "familiar" ? "familiar" : "thrall";
  if (u.side === "vampire" && u.tier === "feral" && !u.elder) return "feral";
  if (u.side === "vampire")
    return (
      (u.elder && ELDER_FIGURES[u.elder]) || ((u.female ?? hash(u.id) % 2) ? "vamp_f" : "vamp_m")
    );
  const f = u.female ?? hash(u.id) % 2;
  return `${u.role ?? "civilian"}_${f ? "f" : "m"}`;
}

const hash = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
};

interface Loaded {
  scene: THREE.Object3D;
  /** The clips with the hips' travel scaled to this character's height. */
  clips: Map<string, THREE.AnimationClip>;
  grips: Partial<Record<"rifle" | "pistol", Grip>>;
  /** Height at rest (m): the top of the head. */
  height: number;
  /** Where worn things go (worn.ts); null if the rig lacks a bone for them. */
  mounts: Mounts | null;
}

const loaded = new Map<Character, Loaded>();
const fetching = new Map<Character, Promise<void>>();
let clipsIn: Promise<{ clips: THREE.AnimationClip[]; hipsY: number; rig: THREE.Object3D }> | null =
  null;

const hipsOf = (root: THREE.Object3D) => {
  let y = 0;
  root.traverse((o) => {
    if (o instanceof THREE.Bone && o.name.endsWith("Hips") && !y)
      y = o.getWorldPosition(new THREE.Vector3()).y;
  });
  return y;
};

function fetchClips() {
  clipsIn ??= gltf.loadAsync(BASE + "animations.glb").then((g) => {
    g.scene.updateMatrixWorld(true);
    return { clips: g.animations, hipsY: hipsOf(g.scene), rig: g.scene };
  });
  return clipsIn;
}

/**
 * The clips, fitted to a character's rig. They were keyed on one reference
 * rig (the skeleton in animations.glb), and a track holds each bone's whole
 * turn from its parent. Tripo's rigs put the same bones in the same places
 * but roll them differently, so the reference's values would twist another
 * rig's bones (90° and more). Each bone gets a fixed correction instead:
 *
 *   local' = C(parent)⁻¹ · local · C(bone),  C = refRest⁻¹ · align · ownRest
 *
 * (rests in world space; align turns this rig's rest direction onto the
 * reference's). It keeps every bone's turn from rest in world space, as the
 * Blender retarget does (scripts/unit_kit.py). The hips' travel is turned
 * the same way and scaled by the hips' heights.
 */
function fitClips(
  ref: THREE.Object3D,
  own: THREE.Object3D,
  clips: THREE.AnimationClip[],
  k: number,
): Map<string, THREE.AnimationClip> {
  const bonesOf = (root: THREE.Object3D) => {
    const m = new Map<string, THREE.Object3D>();
    root.traverse((o) => {
      if (o instanceof THREE.Bone) m.set(o.name, o);
    });
    return m;
  };
  const R = bonesOf(ref),
    O = bonesOf(own);
  const worldQ = (o: THREE.Object3D) => o.getWorldQuaternion(new THREE.Quaternion());
  const dir = (o: THREE.Object3D) => {
    const child = o.children.find((c) => c instanceof THREE.Bone);
    if (!child) return null;
    const a = o.getWorldPosition(new THREE.Vector3());
    return child.getWorldPosition(new THREE.Vector3()).sub(a).normalize();
  };
  const C = new Map<string, THREE.Quaternion>();
  const corr = (r: THREE.Object3D, o: THREE.Object3D, bone: boolean) => {
    const align = new THREE.Quaternion();
    const dr = bone ? dir(r) : null,
      d0 = bone ? dir(o) : null;
    if (dr && d0) align.setFromUnitVectors(d0, dr);
    return worldQ(r).invert().multiply(align).multiply(worldQ(o));
  };
  for (const [name, r] of R) {
    const o = O.get(name);
    if (o) C.set(name, corr(r, o, true));
  }
  // The parents above the first bone (the armature's node): no direction to align.
  const parentC = (name: string) => {
    const r = R.get(name)!,
      o = O.get(name)!;
    if (r.parent instanceof THREE.Bone) return C.get(r.parent.name)!;
    return r.parent && o.parent ? corr(r.parent, o.parent, false) : new THREE.Quaternion();
  };
  const q = new THREE.Quaternion(),
    pInv = new THREE.Quaternion(),
    v = new THREE.Vector3();
  const out = new Map<string, THREE.AnimationClip>();
  for (const clip of clips) {
    const fit = clip.clone();
    // Only the hips travel and nothing scales: another bone's position track would put the
    // reference rig's bone lengths on this one.
    fit.tracks = fit.tracks.filter((t) =>
      t.name.endsWith(".quaternion")
        ? true
        : t.name.endsWith(".position") && t.name.slice(0, t.name.lastIndexOf(".")).endsWith("Hips"),
    );
    for (const t of fit.tracks) {
      const dot = t.name.lastIndexOf(".");
      const name = t.name.slice(0, dot),
        prop = t.name.slice(dot + 1);
      if (!C.has(name)) continue;
      pInv.copy(parentC(name)).invert();
      const vals = t.values;
      if (prop === "quaternion") {
        const c = C.get(name)!;
        for (let i = 0; i < vals.length; i += 4) {
          q.fromArray(vals, i);
          q.premultiply(pInv).multiply(c).toArray(vals, i);
        }
      } else if (prop === "position") {
        for (let i = 0; i < vals.length; i += 3) {
          v.fromArray(vals, i).applyQuaternion(pInv).multiplyScalar(k).toArray(vals, i);
        }
      }
    }
    out.set(clip.name, fit);
  }
  // Keep the pistol fingers curled through recoil and the one-handed carries.
  // Share the body tracks so the original unarmed clips stay untouched.
  const idle = out.get("pistol_idle");
  if (idle) {
    for (const name of ["idle", "unarmed_walk", "familiar_idle", "pistol_fire"]) {
      const original = out.get(name);
      if (!original) continue;
      const fingers = idle.tracks.filter(
        (t) =>
          /Hand(Index|Middle|Ring|Pinky|Thumb)/.test(t.name) &&
          (name === "pistol_fire" || t.name.includes("RightHand")),
      );
      const names = new Set(fingers.map((t) => t.name));
      const key = name === "pistol_fire" ? name : "carry_" + name;
      out.set(
        key,
        new THREE.AnimationClip(key, original.duration, [
          ...original.tracks.filter((t) => !names.has(t.name)),
          ...fingers,
        ]),
      );
    }
  }
  return out;
}

function fetchCharacter(c: Character): Promise<void> {
  let p = fetching.get(c);
  if (!p) {
    p = Promise.all([gltf.loadAsync(`${BASE}${c}.glb`), fetchClips()]).then(([g, a]) => {
      const scene = g.scene;
      scene.updateMatrixWorld(true);
      // The game's own lighting, matte: colour only (Tripo's PBR reads as plastic here).
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const old = o.material as THREE.MeshStandardMaterial;
        o.material = litByLamps(
          new THREE.MeshStandardMaterial({ map: old.map, roughness: 1, metalness: 0 }),
        );
        old.dispose();
        o.castShadow = true;
        o.receiveShadow = false;
        o.frustumCulled = false; // a posed figure leaves its rest bounds
        o.userData.shared = true;
      });
      // The clips were made on one reference rig: fitted to this one (its bones' rolls, its height).
      const k = a.hipsY ? hipsOf(scene) / a.hipsY : 1;
      const clips = fitClips(a.rig, scene, a.clips, k);
      const height = new THREE.Box3().setFromObject(scene).max.y;
      const mounts = measureMounts(scene, HELMETED.test(c));
      loaded.set(c, { scene, clips, grips: measureGrips(scene, clips), height, mounts });
    });
    p.catch((err) => console.warn(`character ${c}:`, err));
    fetching.set(c, p);
  }
  return p;
}

/** The characters with a helmet built in (the ops-core kit): head gear goes on its shell. */
const HELMETED = /opscore/;

/** Fetches these characters and the clips; resolves when in, or failed. */
export function loadCharacters(cs: Iterable<Character>): Promise<void> {
  return Promise.allSettled([...new Set(cs)].map(fetchCharacter)).then(() => undefined);
}

/** What a figure is doing: a loop held until told otherwise, or a one-off. */
export type Pose =
  "idle" | "crouch" | "move" | "sneak" | "fire" | "melee" | "throw" | "death" | "torpor";

/** How a weapon is carried: the clips differ. */
type Carry = "rifle" | "pistol" | "unarmed";

const carryOf = (held?: string): Carry =>
  !held || held.includes("knife") ? "unarmed" : held.startsWith("pistol") ? "pistol" : "rifle";

/** The clip for a pose, by side and carry. Deaths pick one of three by the unit. */
function clipFor(u: UnitSpec, pose: Pose): string {
  const carry = carryOf(u.held);
  const vampire = u.side === "vampire";
  const people = u.side === "civilian" || u.side === "hostage";
  // A feral has its own idle, lope and attacks (a bite, or for some a headbutt).
  if (vampire && u.tier === "feral") {
    if (pose === "idle") return "feral_idle";
    if (pose === "move") return "feral_run";
    if (pose === "melee") return hash(u.id) % 3 ? "feral_bite" : "feral_headbutt";
  }
  // A familiar waits in his own slouch (a long gun needs both hands: the rifle idle).
  if (u.side === "thrall" && u.tier === "familiar" && pose === "idle" && carry !== "rifle")
    return carry === "pistol" ? "carry_familiar_idle" : "familiar_idle";
  switch (pose) {
    // A vampire with a long gun holds it in both hands like anyone else; otherwise its own stance.
    case "idle":
      if (vampire && carry === "pistol") return "carry_idle";
      return people ? "civilian_idle" : vampire && carry !== "rifle" ? "idle" : `${carry}_idle`;
    case "crouch":
      return people ? "unarmed_crouch" : `${carry}_crouch`;
    case "move":
      // Vampires don't hurry: they walk, a long gun in both hands, anything less held like nothing.
      if (vampire && carry === "pistol") return "carry_unarmed_walk";
      if (vampire) return carry === "rifle" ? "rifle_walk" : "unarmed_walk";
      return people ? "unarmed_run" : `${carry}_run`;
    case "sneak":
      return people ? "unarmed_sneak" : `${carry}_sneak`;
    case "fire":
      return carry === "pistol" ? "pistol_fire" : "rifle_fire";
    case "melee":
      return vampire ? "vamp_bite" : "knife_attack";
    case "throw":
      return "throw";
    case "torpor":
      return "vamp_torpor";
    case "death":
      return `die${(hash(u.id) % 3) + 1}`;
  }
}

/** Poses that play once and hold their last frame (the rest loop). */
const ONCE = new Set<Pose>(["fire", "melee", "throw", "death", "torpor"]);

/**
 * How fast each locomotion clip carries a 1.78 m figure over the ground, in
 * m/s: measured off its planted feet by scripts/clip-speeds.py (the clips are
 * In Place). A figure moves at its clip's pace, scaled to its height, so its
 * feet don't slide.
 */
const CLIP_SPEED: Record<string, number> = {
  rifle_run: 2.86,
  pistol_run: 4.67,
  unarmed_run: 5.14,
  feral_run: 2.75,
  rifle_walk: 1.08,
  unarmed_walk: 1.51,
  carry_unarmed_walk: 1.51,
  rifle_sneak: 1.86,
  pistol_sneak: 2.36,
  unarmed_sneak: 1.22,
};
/** Moves are this much brisker than the clips (the clip plays faster by as much). */
export const MOVE_RATE = 1.875;
/** The figure height CLIP_SPEED was measured on. */
const MEASURED_ON = 1.78;

/** A held item's place in the right hand bone's frame. */
interface Grip {
  wrap?: { left: THREE.Quaternion; right: THREE.Quaternion };
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
}

/**
 * The grips, measured on the character itself (a clone posed a third of the
 * way into its firing clip): the item's origin in the right palm, up kept up,
 * the muzzle toward the left palm (a long gun) or along the forearm (a
 * pistol: the left hand wraps the right).
 */
function measureGrips(scene: THREE.Object3D, clips: Map<string, THREE.AnimationClip>) {
  const grips: Partial<Record<Exclude<Carry, "unarmed">, Grip>> = {};
  for (const carry of ["rifle", "pistol"] as const) {
    const clip = clips.get(`${carry}_fire`);
    if (!clip) continue;
    const c = SkeletonUtils.clone(scene);
    const hands = new Hands(c);
    const mixer = new THREE.AnimationMixer(c);
    mixer.clipAction(clip).play();
    mixer.setTime(clip.duration / 3);
    c.updateMatrixWorld(true);
    const want = new THREE.Matrix4();
    const r = hands.palm("Right", new THREE.Vector3());
    if (carry === "rifle") {
      longGun(r, hands.palm("Left", new THREE.Vector3()), RIFLE_SUPPORT, UP, want);
    } else {
      // Arms out, the pistol points along them: shoulder to palm.
      const fwd = r.clone().sub(hands.at("RightArm", new THREE.Vector3())).normalize();
      const left = UP.clone().cross(fwd).normalize();
      const up = fwd.clone().cross(left).normalize();
      // Its grip's middle sits a little down in the fist, not at the palm's centre.
      want.makeBasis(left, up, fwd).setPosition(r.addScaledVector(up, -PISTOL_DROP));
    }
    const local = hands.bone("RightHand").matrixWorld.clone().invert().multiply(want);
    const pos = new THREE.Vector3(),
      quat = new THREE.Quaternion(),
      scale = new THREE.Vector3();
    local.decompose(pos, quat, scale);
    grips[carry] = { pos, quat };
    const idle = clips.get("pistol_idle");
    if (carry === "pistol" && idle) {
      mixer.stopAllAction();
      mixer.clipAction(idle).play();
      mixer.setTime(0);
      grips[carry].wrap = {
        left: hands.bone("LeftHand").getWorldQuaternion(new THREE.Quaternion()),
        right: hands.bone("RightHand").getWorldQuaternion(new THREE.Quaternion()),
      };
    }
    mixer.stopAllAction();
    mixer.uncacheRoot(c);
  }
  return grips;
}

const UP = new THREE.Vector3(0, 1, 0);
/** A typical long gun's support point (the 416's), for the socket measured on load. */
const RIFLE_SUPPORT = new THREE.Vector3(0, 0.075, 0.31);
/** How far a pistol's grip sits below the palm's centre, in the fist (m). */
const PISTOL_DROP = 0.015;
/** Long guns are held two-handed while the palms are this far apart (m); else the socket. */
const TWO_HANDS = { near: 0.1, far: 0.8 };
// Turn the cupped hand upright, then around the handle so the wrist stays
// behind it and the thumb rests on top.
const FOREGRIP_TURN = new THREE.Quaternion().setFromEuler(
  new THREE.Euler(-Math.PI / 2, Math.PI / 3, 0, "YXZ"),
);
const RIFLE_CLIPS = [
  "rifle_idle",
  "rifle_fire",
  "rifle_crouch",
  "rifle_run",
  "rifle_walk",
  "rifle_sneak",
];

/** A figure's hand bones, by Mixamo name; the palm is between the wrist and the middle knuckle. */
class Hands {
  private readonly bones = new Map<string, THREE.Bone>();
  constructor(root: THREE.Object3D) {
    root.traverse((o) => {
      if (o instanceof THREE.Bone) this.bones.set(o.name.replace(/^mixamorig:?/, ""), o);
    });
  }
  bone(n: string) {
    return this.bones.get(n)!;
  }
  at(n: string, out: THREE.Vector3) {
    return this.bones.get(n)!.getWorldPosition(out);
  }
  private readonly tmp = new THREE.Vector3();
  palm(side: "Left" | "Right", out: THREE.Vector3) {
    this.at(`${side}Hand`, out);
    return out.add(this.at(`${side}HandMiddle1`, this.tmp)).multiplyScalar(0.5);
  }
}

const _d = new THREE.Vector3(),
  _left = new THREE.Vector3(),
  _up = new THREE.Vector3(),
  _pitch = new THREE.Matrix4();
/**
 * A long gun's place in the world: its grip (the model's origin) at the right
 * palm `r`, turned so its support point `s` (model space) lies toward the
 * left palm `l`, rolled to keep its top toward `upRef`.
 */
function longGun(
  r: THREE.Vector3,
  l: THREE.Vector3,
  s: THREE.Vector3,
  upRef: THREE.Vector3,
  out: THREE.Matrix4,
) {
  const d = _d.copy(l).sub(r).normalize();
  _left.copy(upRef).cross(d);
  if (_left.lengthSq() < 1e-6) _left.copy(UP).cross(d);
  _left.normalize();
  _up.copy(d).cross(_left).normalize();
  // The basis points the gun's +Z along d; first pitch the gun so its support point lies on +Z.
  out.makeBasis(_left, _up, d).multiply(_pitch.makeRotationX(Math.atan2(s.y, s.z)));
  return out.setPosition(r);
}

/** A unit's figure: its clone, its mixer, what it's doing. */
export class Figure {
  readonly root: THREE.Object3D;
  readonly mixer: THREE.AnimationMixer;
  readonly hand: THREE.Bone | null = null;
  private action: THREE.AnimationAction | null = null;
  pose: Pose | null = null;
  private clipName = "";

  /** The item in hand, its socket, and a long gun's support point (held two-handed when it can). */
  private held: THREE.Object3D | null = null;
  private socket: Grip | null = null;
  private support: THREE.Vector3 | null = null;
  private readonly hands: Hands;

  constructor(
    readonly character: Character,
    private readonly data: Loaded,
  ) {
    this.root = SkeletonUtils.clone(data.scene);
    this.root.rotation.y = Math.PI / 2; // +Z (the model's front) to +x (the battle's)
    this.mixer = new THREE.AnimationMixer(this.root);
    this.hands = new Hands(this.root);
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Bone)) return;
      if (o.name.endsWith("RightHand")) (this as { hand: THREE.Bone | null }).hand = o;
      if (o.name.endsWith("Hips")) (this as { hips: THREE.Bone | null }).hips = o;
    });
  }

  readonly hips: THREE.Bone | null = null;

  /** What it wears beyond itself (worn.ts), and the look that was put on. */
  private worn: THREE.Object3D[] = [];
  private wornAs: string | null = null;

  /**
   * Puts on a look: head gear, a long gun slung, kits on the belt (the old one comes off).
   * False while a model it needs is still loading (asked again when it's in).
   */
  wear(look: WornLook): boolean {
    const key = wornKey(look);
    if (key === this.wornAs) return true;
    if (!this.data.mounts) return true;
    const bones = new Map<string, THREE.Bone>();
    this.root.traverse((o) => {
      if (o instanceof THREE.Bone) bones.set(o.name.replace(/^mixamorig:?/, ""), o);
    });
    const added = wear(bones, this.data.mounts, look, HELMETED.test(this.character));
    if (!added) return false;
    for (const o of this.worn) o.removeFromParent();
    this.worn = added;
    this.wornAs = key;
    return true;
  }

  /** Where the body is, over the ground (the hips: a fall carries them off the tile's middle). */
  bodyAt(out: THREE.Vector3) {
    return this.hips ? this.hips.getWorldPosition(out) : this.root.getWorldPosition(out);
  }

  /**
   * Plays the pose's clip: a loop crossfaded in, or a one-off that holds its
   * last frame. `atEnd`: straight to the last frame (a body already down).
   * Resolves when a one-off is done (a loop: at once).
   */
  play(u: UnitSpec, pose: Pose, atEnd = false): Promise<void> {
    const name = clipFor(u, pose);
    if (name === this.clipName && this.pose === pose && !ONCE.has(pose)) return Promise.resolve();
    const clip = this.data.clips.get(name);
    if (!clip) return Promise.resolve();
    const next = this.mixer.clipAction(clip);
    const once = ONCE.has(pose);
    next.reset();
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once;
    // Idles start somewhere along, so a squad doesn't breathe in step.
    if (!once && pose !== "move") next.time = ((hash(u.id) % 100) / 100) * clip.duration;
    if (atEnd) next.time = clip.duration;
    next.play();
    if (this.action && this.action !== next) {
      if (atEnd) this.action.stop();
      else next.crossFadeFrom(this.action, once ? 0.12 : 0.25, false);
    }
    this.action = next;
    this.pose = pose;
    this.clipName = name;
    // A throw is thrown with the right hand: the weapon's slung for it.
    if (this.held) this.held.visible = pose !== "throw";
    if (atEnd) this.mixer.update(0);
    if (!once || atEnd) return Promise.resolve();
    return new Promise((res) => {
      const done = (e: { action: THREE.AnimationAction }) => {
        if (e.action !== next) return;
        this.mixer.removeEventListener("finished", done);
        res();
      };
      this.mixer.addEventListener("finished", done);
    });
  }

  /** Puts a held model in the right hand, placed for how it's carried. */
  hold(m: THREE.Object3D, held: string) {
    this.restorePose();
    if (!this.hand) return false;
    const carry = carryOf(held);
    const g = this.data.grips[carry === "unarmed" ? "pistol" : carry];
    if (!g) return false;
    m.position.copy(g.pos);
    m.quaternion.copy(g.quat);
    this.hand.add(m);
    this.held = m;
    this.socket = g;
    const marker = carry === "rifle" ? itemSupport(held) : null;
    this.support = null;
    if (marker) {
      const grip = supportGrip(held, marker);
      this.support = grip.palm;
      this.verticalGrip = grip.vertical;
      const arm = (side: string) =>
        new ArmIK(
          this.hands.bone(side + "Arm"),
          this.hands.bone(side + "ForeArm"),
          this.hands.bone(side + "Hand"),
        );
      this.leftArm ??= arm("Left");
      this.rightArm ??= arm("Right");
    }
    this.pistol = carry === "pistol";
    if (this.pistol && g.wrap) {
      const bone = (name: string) => this.hands.bone(name);
      this.pistolPose ??= new PistolPose(
        bone("Spine"),
        bone("LeftArm"),
        bone("LeftForeArm"),
        bone("LeftHand"),
        bone("LeftHandMiddle1"),
        this.hand,
        g.wrap,
      );
    }
    this.grip();
    return true;
  }

  private leftArm?: ArmIK;
  private rightArm?: ArmIK;
  private verticalGrip = false;
  private restorePose() {
    this.pistolPose?.restore();
    this.leftArm?.restore();
    this.rightArm?.restore();
  }

  private pistolPose?: PistolPose;
  private pistol = false;
  private readonly _f = new THREE.Vector3();
  private readonly _fore = new THREE.Vector3();

  private readonly _r = new THREE.Vector3();
  private readonly _l = new THREE.Vector3();
  private readonly _ref = new THREE.Vector3();
  private readonly _q = new THREE.Quaternion();
  private readonly _inverseAim = new THREE.Quaternion();
  private readonly _m = new THREE.Matrix4();
  private readonly _inv = new THREE.Matrix4();
  private readonly _s = new THREE.Vector3();

  /**
   * Each frame, the item in hand. A long gun in both hands: its grip in the
   * right palm, aimed by the unmodified rifle clip. The left arm reaches the
   * model’s grip. When the hand lets go, fall back to the wrist socket. A pistol:
   * in the right fist, pointing the way the figure faces, pitched with the
   * forearm (the left hand wraps the right, so the hands give no line).
   */
  private grip() {
    const m = this.held,
      g = this.socket;
    if (!m || !g || m.parent !== this.hand) {
      this.held = null;
      return;
    }
    m.position.copy(g.pos);
    m.quaternion.copy(g.quat);
    if (!this.hand || (!this.support && !this.pistol)) return;
    this.root.updateMatrixWorld(true);
    if (this.pistol) {
      const adjust = this.pistolPose?.prepare(this.root, this.mixer, this.data.clips) ?? 0;
      const r = this.hands.palm("Right", this._r);
      const fore = this._fore.copy(r).sub(this.hands.at("RightForeArm", this._l)).normalize();
      const pitch = THREE.MathUtils.clamp(Math.asin(fore.y) + adjust, -1.1, 0.5);
      // The figure's front (its root's +Z), level, then pitched.
      const f = this._f.setFromMatrixColumn(this.root.matrixWorld, 2).setY(0).normalize();
      f.multiplyScalar(Math.cos(pitch)).addScaledVector(UP, Math.sin(pitch));
      const left = this._ref.copy(UP).cross(f).normalize();
      const up = this._s.copy(f).cross(left).normalize();
      this._m.makeBasis(left, up, f);
      this.pistolPose?.alignWrist(this._m);
      this.hands.palm("Right", r);
      this.pistolPose?.support(r, this._m);
      this._m.setPosition(r.addScaledVector(up, -PISTOL_DROP));
      this._inv.copy(this.hand.matrixWorld).invert().multiply(this._m);
      this._inv.decompose(m.position, m.quaternion, this._s);
      return;
    }
    if (!this.support || !this.leftArm || !this.rightArm) return;
    let weight = 0;
    for (const name of RIFLE_CLIPS) {
      const clip = this.data.clips.get(name);
      const action = clip && this.mixer.existingAction(clip);
      if (action?.enabled && action.isScheduled()) weight += action.getEffectiveWeight();
    }
    if (!weight) return;
    weight = Math.min(1, weight);
    const r = this.hands.palm("Right", this._r);
    const l = this.hands.palm("Left", this._l);
    const apart = r.distanceTo(l);
    if (apart < TWO_HANDS.near || apart > TWO_HANDS.far) return;
    // The socket's up, in the world: the roll the hand gives the gun.
    this.hand.getWorldQuaternion(this._q).multiply(g.quat);
    const ref = this._ref.copy(UP).applyQuaternion(this._q);
    // All clips were authored with the same rifle. Use the unmodified animation
    // for aim, then take the actual weapon's marker into world space.
    longGun(r, l, RIFLE_SUPPORT, ref, this._m);
    const target = this._f.copy(this.support).applyMatrix4(this._m);
    if (this.verticalGrip) {
      // Express the local wrist turn in the weapon's current world frame.
      this._q.setFromRotationMatrix(this._m);
      this._inverseAim.copy(this._q).invert();
      this._q.multiply(FOREGRIP_TURN).multiply(this._inverseAim);
    }
    this.leftArm.aim(l, target, this.verticalGrip ? this._q : undefined);
    const shift = this.leftArm.correction(this._s);
    if (shift.lengthSq() > 1e-10) {
      this.rightArm.aim(r, r);
      this.rightArm.goal.add(shift);
      this.rightArm.apply(weight);
      this.hands.palm("Right", this._ref);
      this._m.setPosition(this._ref);
      this.leftArm.goal.add(this._ref.sub(r));
    }
    this.leftArm.apply(weight);
    this._inv.copy(this.hand.matrixWorld).invert().multiply(this._m);
    this._inv.decompose(m.position, m.quaternion, this._s);
    if (weight < 1) {
      m.position.lerp(g.pos, 1 - weight);
      m.quaternion.slerp(g.quat, 1 - weight);
    }
  }

  /** For looking (scene.html): plays a pose's clip and stops it `share` of the way in, no crossfade. */
  freeze(u: UnitSpec, pose: Pose, share: number) {
    this.restorePose();
    this.mixer.stopAllAction();
    this.action = null;
    this.pose = null;
    void this.play(u, pose);
    const a = this.action as THREE.AnimationAction | null;
    if (a) a.time = share * a.getClip().duration;
    this.mixer.timeScale = 0;
    this.mixer.update(0);
    this.grip();
  }

  /** How fast this figure moves for a pose (m/s), at MOVE_RATE; null if the clip wasn't measured. */
  speedFor(u: UnitSpec, pose: "move" | "sneak") {
    const v = CLIP_SPEED[clipFor(u, pose)];
    return v ? v * MOVE_RATE * (this.height / MEASURED_ON) : null;
  }

  /** Its height at rest (m), the top of the head. */
  private get height() {
    return this.data.height;
  }

  /** Quickens or slows every clip (1: as made). */
  setSpeed(rate: number) {
    this.mixer.timeScale = rate;
  }

  update(dt: number) {
    this.restorePose();
    this.mixer.update(dt);
    if (this.held) this.grip();
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
  }
}

/** A figure for this unit, or null while its character is loading (it's fetched then). */
export function makeFigure(u: UnitSpec, onLoaded: () => void): Figure | null {
  const c = characterOf(u);
  const d = loaded.get(c);
  if (d) return new Figure(c, d);
  if (!fetching.has(c)) void fetchCharacter(c).then(onLoaded);
  return null;
}
