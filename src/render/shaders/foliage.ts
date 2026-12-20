// Plants: leaves (tree crowns, hedges), bark, hay. World space.
import type { Feature } from "./patch";

const f = (x: number) => x.toFixed(4);

/** 3D cells, for foliage (patterns on a lumpy crown with no seams where a 2D projection would
 *  switch planes): x the distance to the nearest point, y its hash. */
const LF_DECL = /* glsl */ `
vec3 lfHash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
vec2 lfCells(vec3 p) {
  vec3 n = floor(p), f = fract(p);
  float md = 8.0, id = 0.0;
  for (int k = -1; k <= 1; k++)
    for (int j = -1; j <= 1; j++)
      for (int i = -1; i <= 1; i++) {
        vec3 g = vec3(float(i), float(j), float(k));
        vec3 o = lfHash3(n + g);
        vec3 r = g + o - f;
        float d = dot(r, r);
        if (d < md) { md = d; id = o.x; }
      }
  return vec2(sqrt(md), id);
}
`;

/**
 * Leaves: clusters of leaves (3D cells), each its own shade, deep shade
 * between them; single leaves within, catching the light; the underside in
 * shadow; sun-yellowed patches. `size`: clusters a metre.
 */
export function leaves(name: string, size: number): Feature {
  return {
    name,
    bump: 1.4,
    decl: LF_DECL,
    color: /* glsl */ `
{
  vec3 base = diffuseColor.rgb;
  vec3 lp = sP * ${f(size)};
  vec2 c1 = lfCells(lp);
  vec2 c2 = lfCells(lp * 3.1 + 17.0);
  float d1 = sFadeAt(${f(size)}, sPx), d2 = sFadeAt(${f(size * 3.1)}, sPx);
  float dome1 = 1.0 - smoothstep(0.0, 0.85, c1.x);
  float dome2 = 1.0 - smoothstep(0.0, 0.7, c2.x);
  vec3 col = base * mix(1.0, 0.74 + 0.52 * c1.y, d1);
  col *= mix(0.86, 0.55 + 0.6 * dome1, d1);
  col *= mix(1.0, 0.72 + 0.42 * dome2, d2);
  col = mix(col, col * vec3(1.12, 1.18, 0.82), dome2 * c2.y * 0.6 * d2);
  col *= mix(0.45, 1.08, smoothstep(-0.7, 0.75, sN.y));
  col *= mix(vec3(1.0), vec3(1.16, 1.05, 0.68), smoothstep(0.55, 0.8, sFbm(sP.xz * 0.5, 3)) * 0.45);
  diffuseColor.rgb = col;
  sH = dome1 * 0.04 * d1 + dome2 * 0.015 * d2;
}
`,
  };
}

export const TREE_LEAVES = leaves("leaves", 4.0);
export const HEDGE_LEAVES = leaves("hedge", 7.0);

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
