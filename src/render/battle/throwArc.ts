// A grenade's throw, before it's thrown (docs/design/tactical.md, "Throwing"):
// the flight it will take, drawn as a thin glowing tube with pulses running
// along it toward where it comes to rest (faintly through walls, so a throw
// round a corner or down a stairwell still reads), and over that spot a
// holographic bubble the size of what it reaches: a rim lit where it turns
// away from the eye, scan lines drifting up it, a ring where it meets the floor.
import * as THREE from "three";

export interface ThrowPreviewSpec {
  /** The flight, metres (tactical/throwing.ts). */
  path: { x: number; y: number; z: number }[];
  /** Where it goes off, and how far it reaches (metres). */
  at: { x: number; y: number; z: number };
  radius: number;
  colour: number;
}

const TUBE_VS = /* glsl */ `
varying float vAlong;
varying float vRim;
uniform float len;
void main() {
  vAlong = uv.x * len;
  vec3 n = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vRim = 1.0 - abs(dot(n, normalize(-mv.xyz)));
  gl_Position = projectionMatrix * mv;
}`;
const TUBE_FS = /* glsl */ `
uniform vec3 colour;
uniform float time;
uniform float strength;
uniform float len;
varying float vAlong;
varying float vRim;
void main() {
  // Dashes running toward the landing, brighter toward its end.
  float dash = smoothstep(0.35, 0.65, fract(vAlong * 1.6 - time * 2.2));
  float toward = 0.55 + 0.45 * (vAlong / max(len, 0.001));
  float core = 1.0 - vRim * 0.6;
  float a = (0.35 + 0.65 * dash) * toward * core * strength;
  gl_FragColor = vec4(colour * a + vec3(0.25 * dash * strength), a);
}`;

const BUBBLE_VS = /* glsl */ `
varying vec3 vN;
varying vec3 vView;
varying float vY;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vY = wp.y;
  vN = normalize(mat3(modelMatrix) * normal);
  vView = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const BUBBLE_FS = /* glsl */ `
uniform vec3 colour;
uniform float time;
uniform float base;
uniform float strength;
varying vec3 vN;
varying vec3 vView;
varying float vY;
void main() {
  if (vY < base) discard;
  float facing = abs(dot(normalize(vN), normalize(vView)));
  float rim = pow(1.0 - facing, 2.2);
  float scan = smoothstep(0.82, 1.0, fract((vY - base) * 3.2 - time * 0.55));
  float lines = 0.5 + 0.5 * sin(vY * 70.0);
  float flicker = 0.92 + 0.08 * sin(time * 23.0) * sin(time * 7.3);
  float a = (rim * 0.6 + scan * 0.14 + lines * 0.02 + 0.02) * flicker * strength;
  gl_FragColor = vec4(colour * a + vec3(rim * rim * 0.25 * strength), a);
}`;

const RING_FS = /* glsl */ `
uniform vec3 colour;
uniform float time;
varying vec2 vUv;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float edge = smoothstep(0.9, 0.97, r) * (1.0 - smoothstep(0.97, 1.0, r));
  float sweep = smoothstep(0.0, 1.0, fract(r - time * 0.6)) * step(r, 1.0) * 0.12;
  float a = edge * 0.55 + sweep;
  gl_FragColor = vec4(colour * a, a);
}`;
const RING_VS = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const additive = (
  vs: string,
  fs: string,
  uniforms: Record<string, THREE.IUniform>,
  seeThrough = false,
) =>
  new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vs,
    fragmentShader: fs,
    transparent: true,
    depthWrite: false,
    depthTest: !seeThrough,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

export class ThrowPreview {
  readonly group = new THREE.Group();
  private readonly tubeMat: THREE.ShaderMaterial;
  private readonly ghostMat: THREE.ShaderMaterial;
  private readonly bubbleMat: THREE.ShaderMaterial;
  private readonly ringMat: THREE.ShaderMaterial;
  private readonly sphere = new THREE.SphereGeometry(1, 48, 24);
  private readonly disc = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  private shown: THREE.Mesh[] = [];

  constructor() {
    const colour = () => ({ value: new THREE.Color(0xff6a30) });
    this.tubeMat = additive(TUBE_VS, TUBE_FS, {
      colour: colour(),
      time: { value: 0 },
      strength: { value: 1 },
      len: { value: 1 },
    });
    // Behind walls: the same, faint.
    this.ghostMat = additive(
      TUBE_VS,
      TUBE_FS,
      { colour: colour(), time: { value: 0 }, strength: { value: 0.28 }, len: { value: 1 } },
      true,
    );
    this.bubbleMat = additive(BUBBLE_VS, BUBBLE_FS, {
      colour: colour(),
      time: { value: 0 },
      base: { value: 0 },
      strength: { value: 1 },
    });
    this.ringMat = additive(RING_VS, RING_FS, { colour: colour(), time: { value: 0 } });
    this.group.renderOrder = 6;
  }

  /** Shows a throw (null: none). */
  set(spec: ThrowPreviewSpec | null) {
    for (const m of this.shown) {
      this.group.remove(m);
      if (m.geometry !== this.sphere && m.geometry !== this.disc) m.geometry.dispose();
    }
    this.shown = [];
    if (!spec || spec.path.length < 2) return;
    for (const m of [this.tubeMat, this.ghostMat, this.bubbleMat, this.ringMat])
      (m.uniforms.colour!.value as THREE.Color).setHex(spec.colour);
    const pts = spec.path.map((p) => new THREE.Vector3(p.x, p.y, p.z));
    const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
    const len = curve.getLength();
    const tube = new THREE.TubeGeometry(curve, Math.max(16, Math.round(len * 10)), 0.035, 6);
    for (const m of [this.tubeMat, this.ghostMat]) m.uniforms.len!.value = len;
    const ghost = new THREE.Mesh(tube, this.ghostMat);
    ghost.renderOrder = 5;
    const line = new THREE.Mesh(tube, this.tubeMat);
    line.renderOrder = 6;
    // The bubble: a dome over the floor where it lies.
    const bubble = new THREE.Mesh(this.sphere, this.bubbleMat);
    bubble.position.set(spec.at.x, spec.at.y, spec.at.z);
    bubble.scale.setScalar(spec.radius);
    bubble.renderOrder = 7;
    this.bubbleMat.uniforms.base!.value = spec.at.y - 0.02;
    const ring = new THREE.Mesh(this.disc, this.ringMat);
    ring.position.set(spec.at.x, spec.at.y + 0.03, spec.at.z);
    ring.scale.setScalar(spec.radius);
    ring.renderOrder = 7;
    this.shown = [ghost, line, bubble, ring];
    this.group.add(...this.shown);
  }

  update(now: number) {
    const t = now / 1000;
    for (const m of [this.tubeMat, this.ghostMat, this.bubbleMat, this.ringMat])
      m.uniforms.time!.value = t;
  }

  dispose() {
    this.set(null);
    this.sphere.dispose();
    this.disc.dispose();
    for (const m of [this.tubeMat, this.ghostMat, this.bubbleMat, this.ringMat]) m.dispose();
  }
}
