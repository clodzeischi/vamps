import * as THREE from "three";
import { solveArm, rotateWorld } from "./armIK";

// Degrees of forward spine rotation and barrel correction relative to the
// animated forearm. Keep the variation within each clip, especially recoil.
const stance: Record<string, [number, number]> = {
  carry_idle: [0, 0],
  carry_familiar_idle: [0, 0],
  carry_unarmed_walk: [0, 0],
  pistol_idle: [7, 12],
  pistol_crouch: [10, 14],
  pistol_run: [3, 10],
  pistol_sneak: [5, 14],
  pistol_fire: [2, 2],
};

const axis = new THREE.Vector3(),
  delta = new THREE.Quaternion(),
  parent = new THREE.Quaternion();
const current = new THREE.Vector3();
const offset = new THREE.Vector3(),
  target = new THREE.Vector3(),
  orientation = new THREE.Quaternion();
const radians = Math.PI / 180;

export class PistolPose {
  private readonly saved: { bone: THREE.Bone; q: THREE.Quaternion }[];
  private applied = false;
  private weight = 0;
  private firingHandWeight = 0;
  constructor(
    private spine: THREE.Bone,
    private arm: THREE.Bone,
    private fore: THREE.Bone,
    private hand: THREE.Bone,
    private middle: THREE.Bone,
    private right: THREE.Bone,
    private wrap: { left: THREE.Quaternion; right: THREE.Quaternion },
  ) {
    this.saved = [spine, arm, fore, hand, right].map((bone) => ({
      bone,
      q: new THREE.Quaternion(),
    }));
  }

  // Three can skip writes to constant tracks. Never feed last frame's IK back into the mixer.
  restore() {
    if (this.applied) for (const { bone, q } of this.saved) bone.quaternion.copy(q);
    this.applied = false;
  }

  prepare(
    root: THREE.Object3D,
    mixer: THREE.AnimationMixer,
    clips: Map<string, THREE.AnimationClip>,
  ) {
    let lean = 0,
      correction = 0;
    this.weight = this.firingHandWeight = 0;
    for (const name in stance) {
      const clip = clips.get(name);
      const action = clip && mixer.existingAction(clip);
      if (!action?.enabled || !action.isScheduled()) continue;
      const w = action.getEffectiveWeight();
      this.firingHandWeight += w;
      if (name.startsWith("carry_")) continue;
      this.weight += w;
      lean += w * stance[name]![0];
      correction += w * stance[name]![1];
    }
    if (!this.firingHandWeight) return 0;
    const norm = Math.max(1, this.firingHandWeight);
    this.weight /= norm;
    lean /= norm;
    correction /= norm;
    for (const { bone, q } of this.saved) q.copy(bone.quaternion);
    this.applied = true;
    if (!lean) return 0;
    axis.setFromMatrixColumn(root.matrixWorld, 0).normalize();
    rotateWorld(this.spine, delta.setFromAxisAngle(axis, lean * radians));
    this.spine.updateWorldMatrix(false, true);
    return (lean - correction) * radians;
  }

  alignWrist(basis: THREE.Matrix4) {
    if (!this.applied) return;
    this.right.parent!.getWorldQuaternion(parent);
    orientation.setFromRotationMatrix(basis).multiply(this.wrap.right).premultiply(parent.invert());
    this.right.quaternion.slerp(orientation, Math.min(this.firingHandWeight, 1));
  }

  support(palm: THREE.Vector3, basis: THREE.Matrix4) {
    if (!this.weight) return;
    // A closed support hand beside and slightly below the firing palm.
    // Convert its palm target to a wrist target using this rig's knuckle offset.
    orientation.setFromRotationMatrix(basis).multiply(this.wrap.left);
    offset
      .setFromMatrixPosition(this.middle.matrixWorld)
      .sub(current.setFromMatrixPosition(this.hand.matrixWorld));
    this.hand.getWorldQuaternion(delta);
    offset.applyQuaternion(delta.invert()).applyQuaternion(orientation).multiplyScalar(0.5);
    target.set(0.044, -0.023, 0.014).applyMatrix4(basis).add(palm).sub(offset);
    solveArm(this.arm, this.fore, this.hand, target);
    this.fore.getWorldQuaternion(parent);
    this.hand.quaternion.copy(parent.invert().multiply(orientation));
    for (const { bone, q } of this.saved)
      if (bone !== this.spine && bone !== this.right)
        bone.quaternion.slerp(q, 1 - Math.min(1, this.weight));
  }
}
