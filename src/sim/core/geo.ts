import type { LatLon } from "./time";

const toRad = Math.PI / 180;
const EARTH_RADIUS_NM = 3440.065;

/** Great-circle angle between two points, in radians. */
export function angularDistance(a: LatLon, b: LatLon): number {
  const d =
    Math.sin(a.lat * toRad) * Math.sin(b.lat * toRad) +
    Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.cos((a.lon - b.lon) * toRad);
  return Math.acos(Math.max(-1, Math.min(1, d)));
}

export const distanceNm = (a: LatLon, b: LatLon) => angularDistance(a, b) * EARTH_RADIUS_NM;

/** The point `nm` from `from` along a great circle leaving it on `bearing` (degrees from north). */
export function destination(from: LatLon, bearing: number, nm: number): LatLon {
  const d = nm / EARTH_RADIUS_NM;
  const b = bearing * toRad;
  const lat1 = from.lat * toRad;
  const lon1 = from.lon * toRad;
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b));
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(b) * Math.sin(d) * Math.cos(lat1),
      Math.cos(d) - Math.sin(lat1) * Math.sin(lat2),
    );
  return { lat: lat2 / toRad, lon: ((((lon2 / toRad + 540) % 360) + 360) % 360) - 180 };
}

/** The point a fraction `k` of the way from `a` to `b` along the great circle. */
export function interpolate(a: LatLon, b: LatLon, k: number): LatLon {
  const d = angularDistance(a, b);
  if (d < 1e-9) return { ...a };
  const sa = Math.sin((1 - k) * d) / Math.sin(d);
  const sb = Math.sin(k * d) / Math.sin(d);
  const [la, oa, lb, ob] = [a.lat * toRad, a.lon * toRad, b.lat * toRad, b.lon * toRad];
  const x = sa * Math.cos(la) * Math.cos(oa) + sb * Math.cos(lb) * Math.cos(ob);
  const y = sa * Math.cos(la) * Math.sin(oa) + sb * Math.cos(lb) * Math.sin(ob);
  const z = sa * Math.sin(la) + sb * Math.sin(lb);
  return { lat: Math.atan2(z, Math.hypot(x, y)) / toRad, lon: Math.atan2(y, x) / toRad };
}
