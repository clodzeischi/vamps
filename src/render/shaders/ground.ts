// Open ground: grass and dirt. World space, top faces mostly.
import type { Feature } from "./patch";

/** Blades: one to a cell of a grid (p in cells), from a random root, leaning a random way, tapering
 *  to the tip. x: coverage 0..1, y: how far up the blade (0 root, 1 tip), z: the blade's hash. Of
 *  blades that overlap, the one higher up there is on top. `len` and `wid` in cells (len ≤ 1). */
const GR_DECL = /* glsl */ `
vec3 grBlades(vec2 p, float len, float wid) {
  vec2 n = floor(p), f = fract(p);
  vec3 best = vec3(0.0);
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 h = sHash2(n + g);
      vec2 r = f - (g + h);
      float a = h.x * 6.2832 + h.y * 3.0;
      vec2 dir = vec2(cos(a), sin(a));
      float l = len * (0.7 + 0.3 * h.y);
      float t = dot(r, dir) / l;
      if (t <= 0.0 || t >= 1.0) continue;
      float w = wid * (1.0 - t * t) + 0.01;
      float c = 1.0 - smoothstep(w * 0.55, w, abs(dot(r, vec2(-dir.y, dir.x))));
      if (c > 0.02 && (best.x < 0.02 || t > best.y)) best = vec3(c, t, sHash(n + g + 7.31));
    }
  return best;
}
`;

/** The blades' look near, faded to their average far off: long blades (about 14 cm) over short
 *  ones, lighter up toward their tips, the earth dark between them. Strong, as the scenery tone
 *  keeps under half of it. Needs ground (vec3) in scope; sets grA, grCol, grRelief, grFadeA. */
const grBladesGlsl = (long: number, gap: number) => /* glsl */ `
  float grFadeA = sFadeAt(7.0, sPx);
  vec3 grA = grBlades(sUV * 7.0, 0.95, 0.13);
  grA.x *= step(1.0 - ${long.toFixed(2)}, fract(grA.z * 3.7));
  float grFadeB = sFadeAt(15.0, sPx);
  vec3 grB = grBlades(sUV * 15.0 + 5.0, 0.9, 0.2);
  vec3 grShort = ground * mix(vec3(0.92, 1.03, 0.85), vec3(1.1, 1.06, 0.78), grB.z) * (0.75 + 0.6 * grB.y);
  vec3 grUnder = mix(ground * ${gap.toFixed(2)}, grShort, grB.x * grFadeB + (1.0 - grFadeB) * 0.55);
  vec3 grLong = ground * mix(vec3(0.85, 1.05, 0.9), vec3(1.2, 1.12, 0.7), grA.z) * (0.85 + 0.75 * grA.y);
  vec3 grCol = mix(ground * 0.82, mix(grUnder, grLong, grA.x), grFadeA);
  float grRelief = (grA.x * (0.4 + grA.y) * 0.012 * grFadeA + grB.x * grB.y * 0.005 * grFadeB);
`;

/** Bare earth and daisies over a grass colour (col, in scope); sets bare. */
const GR_EARTH = /* glsl */ `
  float bareN = sFbm(sUV * 0.3 + 31.0, 4);
  float bare = smoothstep(0.74, 0.8, bareN);
  col = mix(col, vec3(0.16, 0.12, 0.075) * (0.85 + 0.3 * sNoise(sUV * 5.0)), bare * 0.75);
  col *= 1.0 - 0.1 * smoothstep(0.66, 0.74, bareN) * (1.0 - bare);
  vec3 fl = sCells(sUV * 3.0 + 9.0);
  float daisy = step(0.965, fl.z) * (1.0 - smoothstep(0.03, 0.05, fl.x)) * sFade(sUV.x * 3.0 * 6.0) * (1.0 - bare);
  col = mix(col, fl.x < 0.015 ? vec3(0.8, 0.6, 0.05) : vec3(0.8), daisy);
`;

/** Grass as a meadow: blades, a wider range of greens across the metres, straw where it's dry,
 *  dark clumps of clover where it's lush. */
const GR_MEADOW = /* glsl */ `
  vec3 base = diffuseColor.rgb * vec3(1.02, 1.0, 0.9);
  float lush = sFbm(sUV * 0.11, 4);
  float dry = smoothstep(0.5, 0.3, lush);
  vec3 ground = mix(base * vec3(1.45, 1.25, 0.6), base * vec3(0.74, 1.02, 0.98), smoothstep(0.3, 0.68, lush));
  ground *= 0.82 + 0.36 * sFbm(sUV * 0.6 + 4.0, 3);
  ${grBladesGlsl(1.0, 0.4)}
  // Straw: blades gone pale where it's dry.
  float straw = step(1.0 - 0.8 * dry, grA.z) * grA.x * grFadeA;
  grCol = mix(grCol, vec3(0.62, 0.55, 0.32) * (0.75 + 0.45 * grA.y), straw);
  // Clover: small round dark leaves in clumps where it's lush.
  float clump = smoothstep(0.56, 0.64, sFbm(sUV * 0.9 + 17.0, 3)) * (1.0 - dry);
  vec3 cl = sCells(sUV * 16.0 + 3.0);
  float leaf = (1.0 - smoothstep(0.3, 0.4, cl.x)) * sFadeAt(16.0, sPx);
  grCol = mix(grCol, base * vec3(0.55, 0.85, 0.78) * (0.7 + 0.5 * cl.z) * mix(0.55, 1.0, leaf), clump * 0.9);
  vec3 col = grCol;
  ${GR_EARTH}
`;

/** The battle's grass (with render/battle/grassShells.ts standing blades over it). */
export const GRASS: Feature = {
  name: "grass",
  bump: 1.6,
  decl: GR_DECL,
  color: /* glsl */ `
{
  ${GR_MEADOW}
  diffuseColor.rgb = col;
  sH = (grRelief + clump * leaf * 0.004) * (1.0 - bare);
}
`,
};

/** After the snow and rain: blades under snow are buried, and those in a puddle drowned (the
 *  puddle's mirror is drawn on the ground under them). */
export const GRASS_SHELL_BURIED: Feature = {
  name: "grass-shell-buried",
  color: "if ( snCover > 0.5 || rnPud > 0.3 ) discard;",
};

/** Shells of grass over the ground (render/battle/grassShells.ts): each layer keeps the blades that
 *  reach its height, thinner and lighter toward their tips, darker toward the roots. */
export const GRASS_SHELL: Feature = {
  name: "grass-shell",
  decl: GR_DECL + "uniform float uShellBase;\nuniform float uShellHeight;\n",
  uniforms: { uShellBase: { value: 0 }, uShellHeight: { value: 0.07 } },
  color: /* glsl */ `
{
  float shH = clamp((sGroundY - uShellBase) / uShellHeight, 0.0, 1.0);
  ${GR_MEADOW}
  // A blade from above runs from its root (t 0) to its tip (t 1): it rises along it, so a layer
  // keeps the stretch of each blade at its own height, each blade its own height.
  vec3 sb = grBlades(sUV * 9.0 + 2.0, 0.95, 0.16);
  float tall = 0.45 + 0.55 * fract(sb.z * 13.7);
  float keep = sb.x * step(abs(sb.y * tall - shH), 0.11) * (1.0 - bare);
  if (keep < 0.5 || sFadeAt(9.0, sPx) < 0.05) discard;
  vec3 bl = base * mix(vec3(0.85, 1.05, 0.9), vec3(1.2, 1.12, 0.7), sb.z);
  col = mix(bl, col, 0.35) * mix(0.55, 1.35, shH / tall);
  diffuseColor.rgb = col;
}
`,
};

/**
 * Dirt: earth with a crumbly tone, damp darker patches, pebbles of
 * different colours (raised), and tyre or cart ruts where it's a track.
 */
export const DIRT: Feature = {
  name: "dirt",
  bump: 1.8,
  color: /* glsl */ `
{
  vec3 base = diffuseColor.rgb;
  vec3 col = base * (0.8 + 0.4 * sFbm(sUV * 0.4, 4));
  float crumbs = (sFbm(sUV * 9.0, 3) - 0.5) * sFade(sUV.x * 9.0);
  col *= 1.0 + 0.35 * crumbs;
  float damp = smoothstep(0.55, 0.8, sFbm(sUV * 0.3 + 12.0, 3));
  col *= 1.0 - 0.3 * damp;
  // Pebbles: round, a few colours, raised.
  vec3 pb = sCells(sUV * 9.0);
  float r = 0.07 + 0.14 * fract(pb.z * 31.0);
  float stone = step(0.78, pb.z) * (1.0 - smoothstep(r * 0.6, r, pb.x)) * sFade(sUV.x * 9.0);
  vec3 pc = base * mix(vec3(0.75, 0.78, 0.82), vec3(1.15, 1.0, 0.85), fract(pb.z * 7.0));
  col = mix(col, pc * (0.8 + 0.3 * sNoise(sUV * 60.0)), stone);
  diffuseColor.rgb = col;
  sH = crumbs * 0.006 + stone * (r - pb.x) * 0.06 - damp * 0.003;
}
`,
};
