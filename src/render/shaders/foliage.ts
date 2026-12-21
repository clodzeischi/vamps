// Plants: leaves (tree crowns, hedges), bark, hay. World space.
import type { Feature } from "./patch";

// A skewed world projection keeps the pattern continuous around the sprays.
// Geometry provides the silhouette, so no nearest-cell searches are needed.
export const TREE_LEAVES: Feature = {
  name: "leaves",
  bump: 0.85,
  color: /* glsl */ `
{
  vec2 p = sP.xz + vec2(0.63, -0.84) * sP.y;
  float light = smoothstep(-0.56, 0.93, sN.y);
  float cluster = sNoise(p * 3.8);
  float fleck = (sNoise(p * 13.0) - 0.5) * sFadeAt(13.0, sPx);
  diffuseColor.rgb *= mix(vec3(0.48,0.56,0.57), vec3(1.31,1.22,0.91), light);
  diffuseColor.rgb *= 0.64 + 0.68 * cluster + 0.95 * fleck;
  sH = fleck * 0.018;
}
`,
};

// Hedge silhouettes come from the mesh. Warm new growth catches the light
// above darker stems, with one continuous pattern across adjoining bushes.
export const HEDGE_LEAVES: Feature = {
  name: "hedge",
  bump: 0.7,
  color: /* glsl */ `
{
  vec2 p = sP.xz + sP.y * vec2(0.73, -0.91);
  float tips = smoothstep(-0.3, 0.95, sN.y);
  float hedgePatch = sNoise(p * 3.5);
  float leaf = (sNoise(p * 16.0) - 0.5) * sFadeAt(16.0, sPx);
  diffuseColor.rgb *= mix(vec3(0.54,0.62,0.60), vec3(1.26,1.21,0.92), tips);
  diffuseColor.rgb *= 0.58 + 0.79 * hedgePatch + 0.95 * leaf;
  sH = leaf * 0.016;
}
`,
};

/** Bark: deep vertical furrows, ridges catching the light, moss on one side. */
export const BARK: Feature = {
  name: "bark",
  bump: 1.5,
  color: /* glsl */ `
{
  vec3 base = diffuseColor.rgb;
  float r = sFbm(vec2(sUV.x * 16.0, sUV.y * 1.6), 4);
  float furrow = smoothstep(0.35, 0.6, r);
  vec3 col = base * (0.5 + 0.8 * furrow);
  col *= 0.9 + 0.2 * sNoise(vec2(sUV.x * 40.0, sUV.y * 8.0));
  float moss = smoothstep(0.2, 0.9, sN.z) * smoothstep(0.4, 0.7, sNoise(sUV * 3.0));
  col = mix(col, vec3(0.06, 0.1, 0.03), moss * 0.7);
  diffuseColor.rgb = col;
  sH = furrow * 0.012;
}
`,
};

/** Hay: straw in fibres along the bale, golden with paler and greyer strands. */
export const HAY: Feature = {
  name: "hay",
  bump: 1,
  color: /* glsl */ `
{
  vec3 base = diffuseColor.rgb;
  vec2 q = abs(sN.y) > 0.5 ? sUV : vec2(sUV.x, sUV.y);
  float s1 = sNoise(vec2(q.x * 3.0, q.y * 90.0)) * sFade(q.y * 90.0);
  float s2 = sNoise(vec2(q.x * 5.0 + 3.0, q.y * 40.0 + q.x * 6.0)) * sFade(q.y * 40.0);
  vec3 col = base * (0.75 + 0.45 * s1) * (0.85 + 0.3 * s2);
  col = mix(col, col * vec3(0.8, 0.8, 0.75), smoothstep(0.6, 0.8, sFbm(q * 1.5, 3)));
  diffuseColor.rgb = col;
  sH = (s1 * 0.6 + s2 * 0.4) * 0.006;
}
`,
};
