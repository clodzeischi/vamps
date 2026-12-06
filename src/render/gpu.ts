// What both 3D views share to stay inside the GPU's means: a cap on drawing-buffer pixels,
// render targets resized only once a resize settles, and a lost context reported to the UI.
import type * as THREE from "three";

/**
 * The pixel ratio for a canvas of w×h CSS pixels: the screen's, but at most 2 and never more
 * than `budget` drawing-buffer pixels. A fullscreen window on a Retina or 5K screen would
 * otherwise ask for 8 to 15 million pixels per buffer; Safari stalls or drops the context.
 */
export function pixelRatioFor(w: number, h: number, budget: number) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  return Math.max(1, Math.min(dpr, Math.sqrt(budget / Math.max(1, w * h))));
}

/**
 * Calls `apply` once a run of resizes has been quiet for `ms`. The canvas is sized by CSS, so
 * between calls it only stretches; buffers aren't reallocated on every step of a window's
 * fullscreen animation.
 */
export function settledResize(apply: () => void, ms = 150) {
  let timer = 0;
  return {
    schedule() {
      clearTimeout(timer);
      timer = window.setTimeout(apply, ms);
    },
    cancel() {
      clearTimeout(timer);
    },
  };
}

type Listener = (lost: boolean) => void;
const listeners = new Set<Listener>();
let lostCount = 0;

/** Whether any 3D view's context is lost now; the UI covers the screen while it is. */
export function onContextChange(fn: Listener) {
  listeners.add(fn);
  fn(lostCount > 0);
  return () => void listeners.delete(fn);
}

/**
 * Reports the renderer's context losses (three already asks for it back and rebuilds
 * everything on restore; that rebuild is what freezes the page for a moment).
 * Returns a function that stops watching.
 */
export function watchContext(renderer: THREE.WebGLRenderer, name: string, restored?: () => void) {
  const el = renderer.domElement;
  let lost = false;
  const set = (v: boolean) => {
    if (v === lost) return;
    lost = v;
    lostCount += v ? 1 : -1;
    for (const fn of listeners) fn(lostCount > 0);
  };
  const onLost = () => {
    console.warn(`[${name}] WebGL context lost`);
    set(true);
  };
  const onRestored = () => {
    console.warn(`[${name}] WebGL context restored`);
    restored?.();
    // The first frame after a restore re-uploads and recompiles everything: lift the cover after it.
    requestAnimationFrame(() => requestAnimationFrame(() => set(false)));
  };
  el.addEventListener("webglcontextlost", onLost);
  el.addEventListener("webglcontextrestored", onRestored);
  return () => {
    el.removeEventListener("webglcontextlost", onLost);
    el.removeEventListener("webglcontextrestored", onRestored);
    set(false);
  };
}
