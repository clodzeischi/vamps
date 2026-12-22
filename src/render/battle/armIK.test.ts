import { expect, it } from "vitest";
import { Bone, Group, Vector3 } from "three";
import { ArmIK, solveArm } from "./armIK";

function rig() {
  const root = new Group(),
    arm = new Bone(),
    fore = new Bone(),
    hand = new Bone();
  root.add(arm);
  arm.add(fore);
  fore.add(hand);
  root.position.set(1, 2, 3);
  root.rotation.y = 0.73;
  fore.position.z = 0.3;
  hand.position.z = 0.25;
  root.updateMatrixWorld(true);
  return { root, arm, fore, hand };
}

it("aligns the wrist on a rotated figure without stretching either bone", () => {
  const { root, arm, fore, hand } = rig();
  const goal = root.localToWorld(new Vector3(0.08, -0.1, 0.41));
  solveArm(arm, fore, hand, goal);
  expect(hand.getWorldPosition(new Vector3()).distanceTo(goal)).toBeLessThan(1e-6);
  expect(fore.position.length()).toBeCloseTo(0.3);
  expect(hand.position.length()).toBeCloseTo(0.25);
});

it("keeps a straight arm finite at both reach limits", () => {
  for (const [distance, limit] of [
    [2, 0.55],
    [0.01, 0.05],
  ] as const) {
    const { root, arm, fore, hand } = rig();
    solveArm(arm, fore, hand, root.localToWorld(new Vector3(0, 0, distance)));
    expect(hand.getWorldPosition(new Vector3()).distanceTo(root.position)).toBeCloseTo(limit, 4);
  }
});

it("places an offset palm at the grip and restores the original pose before the next frame", () => {
  const { root, arm, fore, hand } = rig();
  const ik = new ArmIK(arm, fore, hand);
  const offset = new Vector3(0.04, 0.01, 0);
  const palm = hand.localToWorld(offset.clone());
  const goal = root.localToWorld(new Vector3(0.1, -0.12, 0.4));
  ik.aim(palm, goal);
  ik.apply(1);
  expect(hand.localToWorld(offset.clone()).distanceTo(goal)).toBeLessThan(1e-6);
  ik.restore();
  expect(hand.localToWorld(offset.clone()).distanceTo(palm)).toBeLessThan(1e-6);
});

it("moves a long weapon only enough to bring its grip within reach", () => {
  const { root, arm, fore, hand } = rig();
  const ik = new ArmIK(arm, fore, hand);
  const palm = hand.getWorldPosition(new Vector3());
  const goal = root.localToWorld(new Vector3(0, 0, 0.72));
  ik.aim(palm, goal);
  const shift = ik.correction(new Vector3());
  expect(shift.length()).toBeCloseTo(0.173, 4);
  ik.goal.add(shift);
  ik.apply(1);
  expect(hand.getWorldPosition(new Vector3()).distanceTo(goal.add(shift))).toBeLessThan(1e-6);
});
