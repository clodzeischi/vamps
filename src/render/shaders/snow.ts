// Snow, for winter maps: laid over every scenery material, on faces that
// look up at the open sky.
//
// Where the sky is open comes from snowMap(): one texel per ground tile. Red
// is the level of the topmost thing over the tile (its roof, or the ground
// itself). Green is how much snow its ground holds: lawns full, pavements
// cleared a little, roads slushy. Blue stores surface wear, alpha the bank
// and tree flags. A face gets snow when it faces up and lies
// at or above that top level, so floors indoors, basements and the walls
// under a roof stay clear; roofs, parapets, car roofs and tree crowns are
// covered.
//
// Powder softens the surface relief. Wet tracks are smoother and darker.
import * as THREE from "three";
import { E, edgeAt, T, tileAt, skinAt, type BattleMap, type Skin } from "../../tactical/map/map";
import type { Feature } from "./patch";

/** How much of a tile's ground keeps its snow (0–1), by what it's paved with. */
const COVER: Partial<Record<Skin, number>> = {
  grass: 0.83,
  dirt: 0.575,
  hedge: 0.84,
  tree: 0.82,
  fence: 1,
  hay: 1,
  grave: 1,
  rock: 0.9,
  rubble: 0.9,
  pavement: 0.63,
  stone: 0.6,
  roof: 0.95,
  parapet: 0.95,
  tarmac: 0.45,
  road: 0.445,
  car: 0.85,
  truck: 0.85,
  bench: 0.9,
  bin: 0.9,
  crate: 0.9,
  wood: 0.8,
  planks: 0.8,
};

// Packed in alpha, in the same order as the four edge distances in the shader.
const sides = [
  [-1, 0],
  [0, -1],
  [1, 0],
  [0, 1],
] as const;
function banks(m: BattleMap, x: number, y: number, skin: Skin) {
  let flags = skin === "tree" ? 16 : 0;
  for (const [i, [dx, dy]] of sides.entries()) {
    const edge = edgeAt(m, x, y, m.ground, dx, dy);
    const adjacent = skinAt(m, x + dx, y + dy, m.ground);
    if (
      edge === E.WALL ||
      edge === E.WINDOW ||
      edge === E.FENCE ||
      edge === E.BOARDS ||
      (adjacent === "hedge" && skin !== "hedge") ||
      ((skin === "road" || skin === "tarmac") && adjacent === "pavement")
    )
      flags |= 1 << i;
  }
  return flags;
}

const WEAR: Partial<Record<Skin, number>> = {
  road: 1,
  tarmac: 0.82,
  dirt: 0.51,
  pavement: 0.24,
  stone: 0.15,
};

/** One winter mask per battle. Under vehicles use the original ground surface. */
export function snowMap(
  m: BattleMap,
  under: (x: number, y: number) => Skin | null,
): THREE.DataTexture {
  const data = new Uint8Array(m.w * m.h * 4);
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++) {
      let top = m.ground;
      for (let z = m.levels - 1; z >= 0; z--)
        if (tileAt(m, x, y, z) !== T.VOID) {
          top = z;
          break;
        }
      const skin = top === m.ground ? (under(x, y) ?? skinAt(m, x, y, top)) : skinAt(m, x, y, top);
      const i = (y * m.w + x) * 4;
      data[i] = top;
      data[i + 1] = Math.round((COVER[skin] ?? 0.8) * 255);
      data[i + 2] = Math.round((WEAR[skin] ?? 0) * 255);
      data[i + 3] = top === m.ground ? banks(m, x, y, skin) : 0;
    }
  const tex = new THREE.DataTexture(data, m.w, m.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const empty = new THREE.DataTexture(new Uint8Array(4), 1, 1);
empty.needsUpdate = true;
const uniforms = { snMap: { value: empty as THREE.Texture }, snOn: { value: 0 } };

/** Hands the shader the current map's snow map (null: no snow). */
export function setSnowMap(tex: THREE.Texture | null) {
  uniforms.snMap.value = tex ?? empty;
  uniforms.snOn.value = tex ? 1 : 0;
}

export const SNOW: Feature = {
  name: "snow",
  uniforms,
  decl: /* glsl */ `
uniform sampler2D snMap;
uniform float snOn;
`,
  color: /* glsl */ `
float snCover = 0.0;
float snWet = 0.0;
if (snOn > 0.5 && vWN.y > 0.32) {
  vec2 p = vWPos.xz;
  vec2 tile = p / S_TILE;
  ivec2 size = textureSize(snMap, 0);
  ivec2 tc = clamp(ivec2(floor(tile)), ivec2(0), size - 1);
  vec4 info = texelFetch(snMap, tc, 0);
  float top = floor(info.r * 255.0 + 0.5) * S_LEVEL;
  // Test the exact roof level first. Only the ground retention and wear
  // channels interpolate, so snow cannot bleed under a roof.
  float height = vWPos.y - top;
  if (height >= -0.3) {
    bool floorFace = height < 0.34;
    vec2 surface = floorFace ? texture(snMap, tile / vec2(size)).gb : vec2(0.9, 0.0);
    vec2 wind = vec2(dot(p, vec2(0.8,0.6)), dot(p, vec2(-0.6,0.8)));
    float drift = sNoise(wind * vec2(0.29,0.67) + 5.1);
    float ripple = sNoise(wind * vec2(1.2,3.2) + 2.0 * drift);
    float grain = sNoise(p * 13.0) - 0.5;
    float bank = 0.0;
    float hollow = 0.0;
    if (floorFace) {
      int flags = int(info.a * 255.0 + 0.5);
      vec2 f = fract(tile);
      vec4 dist = vec4(f, 1.0 - f) * S_TILE;
      if ((flags & 1) == 0) dist.x = S_TILE;
      if ((flags & 2) == 0) dist.y = S_TILE;
      if ((flags & 4) == 0) dist.z = S_TILE;
      if ((flags & 8) == 0) dist.w = S_TILE;
      float edge = min(min(dist.x,dist.y),min(dist.z,dist.w));
      bank = 1.0 - smoothstep(0.0, 0.32 + 0.48 * drift, edge);
      if ((flags & 16) != 0)
        hollow = 1.0 - smoothstep(0.24, 0.70, length(f - 0.5) * S_TILE + 0.07 * grain);
    }
    float wear = surface.y;
    // Fresh powder partly fills older ruts. Break up the edges without
    // shifting the path relative to the underlying road.
    float wheel = floorFace ? smoothstep(0.0, 1.0, sTrack * (1.0 + grain*0.26)) : 0.0;
    wheel *= 1.0 - 0.58*smoothstep(0.48,0.84,drift + 0.19*(ripple-0.5));
    float depth = surface.x + 0.36*(drift-0.5) + 0.19*(ripple-0.5) + 0.13*grain
                  + 0.26*bank - 0.38*hollow - 0.21*wheel;
    // Occasional exposed tufts in wind-scoured dips, away from the banks.
    float scoured = (1.0 - smoothstep(0.0, 0.26, wear)) * (1.0 - smoothstep(0.84, 0.9, surface.x));
    depth -= 0.15 * scoured * (1.0 - smoothstep(0.08, 0.31, drift)) * (1.0-bank);
    float up = smoothstep(0.32, 0.87, vWN.y + 0.18*(ripple-0.5) + 0.12*grain);
    snCover = up * smoothstep(0.28, 0.73, depth);
    snWet = clamp(wear * (1.06 - 0.61*bank) + wheel * 0.55 + hollow * 0.62, 0.0, 1.0);
    // Cool hollows, brighter windward crests and dirty, compacted slush.
    vec3 powder = mix(vec3(0.44,0.53,0.66), vec3(0.83,0.82,0.79), drift*0.74 + ripple*0.26);
    vec3 slush = mix(vec3(0.40,0.35,0.31), vec3(0.29,0.32,0.35), smoothstep(0.55,0.94,wear));
    vec3 snow = mix(powder, slush, snWet) * (1.0 + grain * 0.09 + 0.10*bank);
    vec3 wetBase = mix(diffuseColor.rgb, slush, 0.19*wheel*(1.0 - smoothstep(0.55,0.96,wear))) * (1.0 - snWet*0.14);
    diffuseColor.rgb = mix(wetBase, snow, snCover);
    float relief = drift*0.086 + ripple*0.014 + grain*0.0015 + bank*0.10 - hollow*0.055;
    sH = mix(sH, relief*(1.0-0.63*snWet), snCover);
  }
}
`,
  normal: /* glsl */ `
roughnessFactor = mix( roughnessFactor, 0.87 - 0.32 * snWet, snCover );
metalnessFactor = mix( metalnessFactor, 0.0, snCover );
`,
};
