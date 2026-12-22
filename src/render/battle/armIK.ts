import * as THREE from "three";

const delta = new THREE.Quaternion(),
  parent = new THREE.Quaternion();
const start = new THREE.Vector3(),
  elbow = new THREE.Vector3(),
  wrist = new THREE.Vector3();
const direction = new THREE.Vector3(),
  pole = new THREE.Vector3(),
  bend = new THREE.Vector3();
const current = new THREE.Vector3(),
  desired = new THREE.Vector3();

export function rotateWorld(bone: THREE.Bone, rotation: THREE.Quaternion) {
  bone.parent!.getWorldQuaternion(parent);
  rotation.multiply(parent).premultiply(parent.invert());
  bone.quaternion.premultiply(rotation);
  bone.updateWorldMatrix(false, false);
}

/** Two rigid segments, with the animated elbow choosing the bend plane. */
export function solveArm(
  arm: THREE.Bone,
  fore: THREE.Bone,
  hand: THREE.Bone,
  target: THREE.Vector3,
) {
  start.setFromMatrixPosition(arm.matrixWorld);
  elbow.setFromMatrixPosition(fore.matrixWorld);
  wrist.setFromMatrixPosition(hand.matrixWorld);
  const a = elbow.distanceTo(start),
    b = wrist.distanceTo(elbow);
  direction.subVectors(target, start);
  const reach = direction.length();
  if (reach < 1e-5 || Math.min(a, b) < 1e-5) return;
  direction.divideScalar(reach);
  const d = THREE.MathUtils.clamp(reach, Math.abs(a - b) + 1e-6, a + b - 1e-6);
  const along = (a * a - b * b + d * d) / (2 * d);
  pole.subVectors(elbow, start);
  pole.addScaledVector(direction, -pole.dot(direction));
  if (pole.lengthSq() < 1e-8) {
    if (Math.abs(direction.y) < 0.99) pole.set(0, -1, 0);
    else pole.set(1, 0, 0);
    pole.addScaledVector(direction, -pole.dot(direction));
  }
  bend
    .copy(direction)
    .multiplyScalar(along)
    .addScaledVector(pole.normalize(), Math.sqrt(Math.max(0, a * a - along * along)));
  rotateWorld(
    arm,
    delta.setFromUnitVectors(
      current.subVectors(elbow, start).normalize(),
      desired.copy(bend).normalize(),
    ),
  );
  hand.updateWorldMatrix(true, false);
  current.setFromMatrixPosition(hand.matrixWorld).sub(start).sub(bend).normalize();
  desired.copy(direction).multiplyScalar(d).sub(bend).normalize();
  rotateWorld(fore, delta.setFromUnitVectors(current, desired));
}

// The mixer can skip writes to unchanged tracks. Keep the original local pose
// so the next animation frame never starts from an IK correction.
export class ArmIK {
  private readonly saved = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  private readonly bones: THREE.Bone[];
  private active = false;
  readonly goal = new THREE.Vector3();
  private readonly shoulder = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private reach = 0;

  constructor(
    private upper: THREE.Bone,
    private lower: THREE.Bone,
    private hand: THREE.Bone,
  ) {
    this.bones = [upper, lower, hand];
  }

  restore() {
    if (!this.active) return;
    for (let i = 0; i < 3; i++) this.bones[i]!.quaternion.copy(this.saved[i]!);
    this.active = false;
  }

  // Preserve the animated wrist orientation, with an optional change of grip.
  aim(palm: THREE.Vector3, target: THREE.Vector3, turn?: THREE.Quaternion) {
    for (let i = 0; i < 3; i++) this.saved[i]!.copy(this.bones[i]!.quaternion);
    this.active = true;
    this.shoulder.setFromMatrixPosition(this.upper.matrixWorld);
    elbow.setFromMatrixPosition(this.lower.matrixWorld);
    this.goal.setFromMatrixPosition(this.hand.matrixWorld);
    this.reach = this.shoulder.distanceTo(elbow) + elbow.distanceTo(this.goal) - 0.003;
    this.hand.getWorldQuaternion(this.rotation);
    this.goal.sub(palm);
    if (turn) {
      this.goal.applyQuaternion(turn);
      this.rotation.premultiply(turn);
    }
    this.goal.add(target);
  }

  // Pull the weapon back with the firing arm when a long fore-end would
  // otherwise leave a shorter rig reaching beyond full extension.
  correction(out: THREE.Vector3) {
    out.subVectors(this.shoulder, this.goal);
    const d = out.length();
    return out.multiplyScalar(d > this.reach ? 1 - this.reach / d : 0);
  }

  apply(weight: number) {
    solveArm(this.upper, this.lower, this.hand, this.goal);
    this.lower.getWorldQuaternion(parent);
    this.hand.quaternion.copy(parent.invert().multiply(this.rotation));
    if (weight < 1)
      for (let i = 0; i < 3; i++) this.bones[i]!.quaternion.slerp(this.saved[i]!, 1 - weight);
  }
}
