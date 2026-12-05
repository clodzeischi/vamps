// The cover markers at a move's end (Overlays.setPath): a shield standing on each side that gives
// cover. Full cover is a solid shield; half cover a shorter one with only its lower half filled
// and an empty rim above. Extruded outlines, so both read from any angle.
import * as THREE from "three";

/** Shield sizes (m): full cover stands taller than half, as the cover itself does. */
export const SHIELD = {
  full: { w: 0.62, h: 0.92 },
  half: { w: 0.5, h: 0.66 },
  /** The face's thickness; the rim stands a little proud of it. */
  depth: 0.05,
  /** The rim's width. */
  rim: 0.045,
  /** Above the floor, so the point doesn't touch it. */
  lift: 0.12,
} as const;

export type ShieldKind = "half" | "full";
export interface ShieldGeo {
  fill: THREE.BufferGeometry;
  rim: THREE.BufferGeometry;
}

/**
 * A heater shield's outline, `w` wide and `h` tall with its point `y0` up: a flat top, straight
 * sides to the waist, curving to the point. `cut` stops it at that height (the half shield's fill).
 */
function outline(path: THREE.Path, w: number, h: number, y0 = 0, cut = h) {
  const x = w / 2;
  const waist = h * 0.5;
  const top = Math.min(h, cut);
  path.moveTo(-x, y0 + top);
  path.lineTo(x, y0 + top);
  if (top > waist) path.lineTo(x, y0 + waist);
  path.quadraticCurveTo(x, y0 + h * 0.12, 0, y0);
  path.quadraticCurveTo(-x, y0 + h * 0.12, -x, y0 + Math.min(top, waist));
  path.closePath();
  return path;
}

/** The inner outline: the rim's hole, or what fills it (as wide a rim at the point as at the sides). */
const inner = (path: THREE.Path, w: number, h: number, cut?: number) => {
  const r = SHIELD.rim;
  const ih = h - 2.6 * r;
  return outline(path, w - 2 * r, ih, 1.6 * r, cut === undefined ? ih : cut);
};

function extrude(shape: THREE.Shape, depth: number) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 });
  g.translate(0, 0, -depth / 2);
  return g;
}

/** The rim: the outline with its middle cut out. */
function rim(w: number, h: number) {
  const s = outline(new THREE.Shape(), w, h) as THREE.Shape;
  s.holes.push(inner(new THREE.Path(), w, h));
  return extrude(s, SHIELD.depth * 1.6);
}

function shield(kind: ShieldKind): ShieldGeo {
  const { w, h } = SHIELD[kind];
  const ih = h - 2.6 * SHIELD.rim;
  // Full: filled to the top. Half: filled to its waist, empty above.
  const fill = inner(
    new THREE.Shape(),
    w,
    h,
    kind === "full" ? undefined : ih * 0.5,
  ) as THREE.Shape;
  return { fill: extrude(fill, SHIELD.depth), rim: rim(w, h) };
}

/** Both shields' geometry, made once and shared by every marker. */
export const shieldGeometry = (): Record<ShieldKind, ShieldGeo> => ({
  half: shield("half"),
  full: shield("full"),
});
