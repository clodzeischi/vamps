import * as THREE from "three";
import type { Skin } from "../../tactical/map/map";
import { LEVEL_H, SLAB } from "../battle/scale";

// One texel per tile. Filtering the dirt and grass channels gives both surfaces
// the same continuous edge, even at corners and across merged floor rectangles.
export function vergeMap(w: number, h: number, floor: (x: number, y: number) => Skin | null) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const skin = floor(x, y);
      const i = (y * w + x) * 4;
      if (skin === "dirt") data[i] = 255;
      if (skin === "grass") data[i + 1] = 255;
    }

  // Country lanes in blockgen.drawRoad have four dirt tiles between verges.
  // Encode the cross-road coordinate in blue and fade tracks out at junctions.
  function scan(lines: number, length: number, across: number, along: number) {
    const step = 4 * across;
    const stride = 4 * along;
    for (let x = 1; x + 4 < length; x++) {
      // Five consecutive sections exclude square yards and single-tile paths.
      let run = 0;
      for (let l = 0; l <= lines; l++) {
        const i = l * stride + x * step;
        if (
          l < lines &&
          data[i - step + 1] &&
          data[i + 4 * step + 1] &&
          data[i] &&
          data[i + step] &&
          data[i + 2 * step] &&
          data[i + 3 * step]
        ) {
          run++;
          continue;
        }
        if (run >= 5) {
          for (let j = 1; j <= run; j++)
            for (let k = 0; k < 4; k++) {
              const pixel = i - j * stride + k * step;
              data[pixel + 2] = k * 85;
              data[pixel + 3] = 255;
            }
        }
        run = 0;
      }
    }
  }
  scan(h, w, 1, w);
  scan(w, h, w, 1);
  const tex = new THREE.DataTexture(data, w, h);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const empty = new THREE.DataTexture(new Uint8Array(4), 1, 1);
empty.needsUpdate = true;
const uniforms = { vergeMapTex: { value: empty }, vergeY: { value: -1000 } };
export function setVergeMap(tex: THREE.DataTexture | null, ground = 0) {
  uniforms.vergeMapTex.value = tex ?? empty;
  uniforms.vergeY.value = tex ? ground * LEVEL_H + SLAB : -1000;
}

export const VERGE = {
  uniforms,
  decl: /* glsl */ `
uniform sampler2D vergeMapTex;
uniform float vergeY;
vec4 vergeSample(vec3 world, vec3 normal) {
  if (normal.y < 0.9 || abs(world.y - vergeY) > 0.2) return vec4(0.0);
  return texture(vergeMapTex, world.xz / (S_TILE * vec2(textureSize(vergeMapTex, 0))));
}
// x: amount of shared shoulder material, y: grass versus worn soil.
vec2 vergeCover(vec4 mask, vec2 p) {
  float overlap = smoothstep(0.0, 0.27, min(mask.r, mask.g)) * smoothstep(0.5, 0.72, mask.r + mask.g);
  if (overlap == 0.0) return vec2(0.0);
  float drift = (sNoise(p * 0.79) - 0.5) * 0.98 + (sNoise(p * 4.7) - 0.5) * 0.54;
  return vec2(overlap, smoothstep(-0.39, 0.39, mask.g - mask.r + drift));
}
`,
  edge: /* glsl */ `
{
  vec2 verge = vergeCover(vergeMask, sP.xz);
  if (verge.x > 0.0) {
    float grains = sNoise(sP.xz * 13.0);
    vec3 worn = mix(vec3(0.16,0.111,0.060),vec3(0.083,0.108,0.044),verge.y);
    // tone() pulls scenery back towards sBase. Both sides must share that tint too.
    sBase = mix(sBase, worn, verge.x);
    diffuseColor.rgb = mix(diffuseColor.rgb,worn * (0.71 + 0.58 * grains),verge.x);
    sH = mix(sH, grains * 0.008, verge.x);
  }
}
`,
};
