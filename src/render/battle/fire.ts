// Fire (docs/design/tactical.md, "Effects"): soft glowing particles that rise,
// drift in towards the middle, shrink and cool from white-yellow through
// orange to red. Nothing moves them on the CPU: each particle's place, size
// and heat come from the clock and its own random numbers in the vertex
// shader, so every fire on the map is one instanced draw and costs the CPU
// one uniform a frame. The cost is in the pixels (the particles overlap
// deep in a fire's core), so the count scales with a fire's size.
import * as THREE from "three";
import { GLSL_LIB } from "../shaders/noise";

/** A fire: where its base sits, and its size (1 = a burning tile; a torch ~0.25). */
export type FireAnchor = { at: THREE.Vector3; size: number };

/** An incendiary's flame (tactical/battle.ts Flame): one big fire, not a burning tile. */
export const FLAME_SIZE = 1.8;

/** Particles a burning tile has; smaller fires have fewer (but never too few to read as fire), and
 *  an incendiary's big flame more. */
const PER_TILE = 160;
const fireCount = (size: number) =>
  Math.round(Math.min(PER_TILE * 1.8, Math.max(24, PER_TILE * size)));

const VS = /* glsl */ `
uniform float uTime;
attribute vec3 iPos;
attribute vec4 iSeed;
attribute float iScale;
varying vec2 vUv;
varying float vHeat;
varying float vSeed;
void main() {
  vUv = uv;
  vSeed = iSeed.x;
  float s = iScale;
  // Small fires live shorter lives: they flicker faster.
  float life = (0.55 + iSeed.y * 0.5) * sqrt(s);
  float age = fract(uTime / life + iSeed.x);
  vec2 disk = iSeed.zw * 2.0 - 1.0;
  float edge = length(disk);
  vec3 p = iPos;
  // Drawn in towards the middle as it rises, licked about by the draught.
  p.xz += disk * 0.42 * s * (1.0 - age * 0.75);
  p.x += sin(uTime * 2.7 + iSeed.y * 20.0 + age * 3.0) * 0.1 * s * age;
  p.z += cos(uTime * 2.3 + iSeed.z * 20.0 + age * 3.0) * 0.1 * s * age;
  // Rising faster as it goes; those from the rim don't climb as high.
  p.y += (age * 0.9 + age * age * 1.0) * s * (1.1 - edge * 0.4);
  float size = mix(0.5, 0.1, age) * s * (1.0 - edge * 0.3);
  vHeat = pow(1.0 - age, 1.3) * (1.0 - edge * 0.45) * smoothstep(0.0, 0.08, age);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  mv.xy += position.xy * size;
  gl_Position = projectionMatrix * mv;
}`;

const FS = /* glsl */ `
varying vec2 vUv;
varying float vHeat;
varying float vSeed;
${GLSL_LIB}
// Blackbody-ish: nothing, deep red, orange, yellow, white.
vec3 fireRamp(float h) {
  vec3 c = mix(vec3(0.0), vec3(0.55, 0.04, 0.0), smoothstep(0.0, 0.22, h));
  c = mix(c, vec3(1.0, 0.28, 0.02), smoothstep(0.18, 0.45, h));
  c = mix(c, vec3(1.0, 0.62, 0.14), smoothstep(0.42, 0.7, h));
  c = mix(c, vec3(1.0, 0.92, 0.7), smoothstep(0.7, 1.0, h));
  return c;
}
void main() {
  float d = length(vUv - 0.5) * 2.0;
  if (d > 1.0) discard;
  // A soft blob, broken up a little so the overlaps don't read as discs.
  float soft = pow(1.0 - d, 1.6);
  soft *= 0.55 + 0.9 * sNoise(vUv * 5.0 + vSeed * 40.0);
  float heat = clamp(vHeat * (0.6 + soft * 0.7), 0.0, 1.0);
  gl_FragColor = vec4(fireRamp(heat) * soft * smoothstep(0.1, 0.4, heat) * 0.4, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class FireLayer {
  readonly group = new THREE.Group();
  private readonly mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: VS,
    fragmentShader: FS,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  private readonly quad = new THREE.PlaneGeometry(1, 1);

  /** The fires to draw now (all of them: those on levels cut away are left out by the caller). */
  set(fires: FireAnchor[]) {
    for (const c of [...this.group.children]) {
      this.group.remove(c);
      (c as THREE.Mesh).geometry.dispose();
    }
    if (!fires.length) return;
    const pos: number[] = [],
      seed: number[] = [],
      scale: number[] = [];
    for (const { at, size } of fires)
      for (let i = fireCount(size); i > 0; i--) {
        pos.push(at.x, at.y, at.z);
        seed.push(Math.random(), Math.random(), Math.random(), Math.random());
        scale.push(size * 1.15);
      }
    const g = new THREE.InstancedBufferGeometry();
    g.index = this.quad.index;
    g.attributes.position = this.quad.attributes.position!;
    g.attributes.uv = this.quad.attributes.uv!;
    g.setAttribute("iPos", new THREE.InstancedBufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("iSeed", new THREE.InstancedBufferAttribute(new Float32Array(seed), 4));
    g.setAttribute("iScale", new THREE.InstancedBufferAttribute(new Float32Array(scale), 1));
    g.instanceCount = scale.length;
    const mesh = new THREE.Mesh(g, this.mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    this.group.add(mesh);
  }

  /** Seconds, for the particles' clock. */
  update(time: number) {
    this.mat.uniforms.uTime!.value = time;
  }

  dispose() {
    this.set([]);
    this.mat.dispose();
    this.quad.dispose();
  }
}
