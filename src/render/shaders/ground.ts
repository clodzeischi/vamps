// Open ground: grass and dirt. World space, top faces mostly.
import { VERGE } from "./verge";
import type { Feature } from "./patch";

// The floor and standing blades share the same dry patches, clumps and worn earth.
// Keep this inexpensive: each visible patch is also evaluated on the shells.
const MEADOW = /* glsl */ `
  float moisture = sNoise(sUV * 0.24 + 13.0);
  float tuft = sNoise(sUV * 2.7 + 4.0);
  float bare = smoothstep(0.73, 0.84, sNoise(sUV * 0.43 + 31.0) * 0.8 + tuft * 0.2);
  vec3 grass = diffuseColor.rgb * mix(vec3(1.26, 1.06, 0.78), vec3(0.71, 0.92, 0.86), moisture);
  grass *= 0.75 + 0.46 * tuft;
`;

export const GRASS: Feature = {
  name: "grass",
  uniforms: VERGE.uniforms,
  decl: VERGE.decl,
  bump: 1.2,
  color: /* glsl */ `
vec4 vergeMask = vergeSample(sP, sN);
{
  ${MEADOW}
  // Fine thatch stays on the floor. Fade it out before it becomes pixel noise.
  float grain = (sNoise(sUV * vec2(15.0, 7.0) + tuft * 3.0) - 0.5) * sFadeAt(18.0, sPx);
  float clover = smoothstep(0.48, 0.76, moisture * tuft);
  grass *= (0.84 + 0.90 * grain) * (1.0 - 0.21 * clover);
  vec3 earth = vec3(0.135, 0.096, 0.055) * (0.87 + 0.26 * tuft);
  vec3 col = mix(grass, earth, bare);
  // Keep flowers within their cell so finding the nearest neighbour is unnecessary.
  vec2 cell = sUV * 3.0 + 9.0;
  vec2 seed = sHash2(floor(cell));
  float radius = length(fract(cell) - (0.1 + 0.8 * seed));
  float flower = step(0.965, fract(seed.x * 7.3)) * (1.0 - smoothstep(0.03, 0.06, radius));
  vec3 petal = radius < 0.018 ? vec3(0.8, 0.55, 0.05) : vec3(0.75);
  diffuseColor.rgb = mix(col, petal, flower * sFadeAt(18.0, sPx) * (1.0 - bare));
  sH = (0.016 * grain + 0.014 * tuft) * (1.0 - bare);
}
${VERGE.edge}
`,
};

/** After the snow and rain: blades under snow are buried, and those in a puddle drowned (the
 *  puddle's mirror is drawn on the ground under them). */
export const GRASS_SHELL_BURIED: Feature = {
  name: "grass-shell-buried",
  color: "if ( snCover > 0.5 || rnPud > 0.3 ) discard;",
};

/** Sample one tapered blade per cell. Moving the sampling grid with height makes
 * neighbouring blades lean together without searching surrounding cells. */
export const GRASS_SHELL: Feature = {
  name: "grass-shell",
  decl: VERGE.decl + "uniform float uShellBase;\nuniform float uShellHeight;\n",
  uniforms: { ...VERGE.uniforms, uShellBase: { value: 0 }, uShellHeight: { value: 0.13 } },
  color: /* glsl */ `
{
  float h = clamp((sGroundY - uShellBase) / uShellHeight, 0.0, 1.0);
  float fade = sFadeAt(12.0, sPx);
  ${MEADOW}
  vec2 verge = vergeCover(vergeSample(sP, sN), sP.xz);
  bare = max(bare, verge.x * (1.0 - verge.y));
  vec2 lean = vec2(tuft - 0.35, sNoise(sUV * 2.2) - 0.5);
  vec2 cell = sUV * 12.0 - lean * h * (1.25 + h) + 1.3 * lean.yx;
  vec2 seed = sHash2(floor(cell));
  float tall = 0.23 + 0.52 * tuft + 0.39 * seed.x;
  vec2 offset = fract(cell) - 0.5 - (seed - 0.5) * 0.60;
  offset.x += (seed.y - 0.5) * offset.y;
  float t = h / tall;
  float width = (0.32 - 0.12 * t) * fade * (1.0 - bare);
  if (t > 1.0 || length(offset * vec2(1.1, 0.64)) >= width) discard;
  vec3 tip = mix(vec3(1.37, 1.26, 0.91), vec3(1.11, 1.21, 1.02), moisture);
  diffuseColor.rgb = grass * mix(vec3(0.60), tip, t) * (0.73 + 0.52 * seed.y);
}
`,
};

/**
 * Dirt: earth with a crumbly tone, damp darker patches, pebbles of
 * different colours (raised), and tyre or cart ruts where it's a track.
 */
export const DIRT: Feature = {
  name: "dirt",
  uniforms: VERGE.uniforms,
  decl: VERGE.decl,
  bump: 1.8,
  color: /* glsl */ `
vec4 vergeMask = vergeSample(sP, sN);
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
  if (vergeMask.a > 0.0) {
    float lateral = (vergeMask.b / vergeMask.a - 0.5) * 3.0 * S_TILE;
    float wobble = (sNoise(sUV * 0.39) - 0.5) * 0.32 + crumbs * 0.13;
    float d = abs(lateral + wobble);
    float rut = (1.0 - smoothstep(0.065, 0.29, abs(d - 0.82))) * vergeMask.a;
    sTrack = rut;
    col *= 1.0 - rut * (0.18 + 0.21 * damp);
    col = mix(col, vec3(0.097,0.105,0.042), (1.0 - smoothstep(0.08,0.57,d)) * vergeMask.a * smoothstep(0.28,0.8,sNoise(sUV*1.6)));
    sH -= rut * 0.012;
  }
  diffuseColor.rgb = col;
  sH += crumbs * 0.006 + stone * (r - pb.x) * 0.06 - damp * 0.003;
}

${VERGE.edge}
`,
};
