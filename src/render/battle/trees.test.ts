import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { FoliageBatch } from "./trees";

function tree(seed: number, winter: boolean, crown = true, open = () => true) {
  const batch = new FoliageBatch();
  batch.tree(0, 0, 0, { seed, winter, crown, open, cut: 2.4 }, 0x2f5a2a, 0x4a3626);
  return batch.meshes((key) => {
    const mat = new THREE.MeshBasicMaterial();
    mat.name = key;
    return mat;
  });
}

describe("battle trees", () => {
  it("keeps only the trunk below the crown level", () => {
    for (let seed = 0; seed < 5; seed++) {
      const [trunk, ...rest] = tree(seed, false, false);
      expect(rest).toHaveLength(0);
      expect(trunk!.count).toBe(1);
      const matrix = new THREE.Matrix4();
      trunk!.getMatrixAt(0, matrix);
      expect(new THREE.Vector3().setFromMatrixScale(matrix).y).toBeCloseTo(2.4);
    }
  });
  it("keeps evergreen foliage and drops deciduous leaves without moving the trunks", () => {
    let evergreens = 0;
    for (let seed = 0; seed < 5; seed++) {
      const summer = tree(seed, false),
        winter = tree(seed, true);
      const leafy = (m: THREE.InstancedMesh) => (m.material as THREE.Material).name === "leaves";
      expect(summer.some(leafy)).toBe(true);
      if (winter.some(leafy)) evergreens++;
      expect(winter[0]!.instanceMatrix.array).toEqual(summer[0]!.instanceMatrix.array);
      expect(tree(seed, false, true, () => false).some(leafy)).toBe(false);
    }
    expect(evergreens).toBe(1);
  });
});
