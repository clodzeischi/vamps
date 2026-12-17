// Checks and counts the gallery shows beside each map.
import {
  canStep,
  E,
  edgeAt,
  idx,
  isDoor,
  skinAt,
  T,
  tileAt,
  walkable,
  type BattleMap,
} from "../tactical/map/map";

export interface Issue {
  x: number;
  y: number;
  z: number;
  text: string;
}

const D4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
const D8 = [...D4, [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/**
 * Rooms that furniture cuts in two: within the walls and doors of a room (a yard
 * closed in by fences counts), a tile that can't be walked to from the rest of the
 * room without going out and round. On screen the room looks whole; a team that
 * breaches by one door can't cross to the other. Open ground running off the map
 * and roofs are left alone. One issue per room, on a tile of its smaller part.
 */
export function splitRooms(m: BattleMap): Issue[] {
  const out: Issue[] = [];
  const shell = (x: number, y: number, z: number) => {
    const t = tileAt(m, x, y, z);
    return t === T.VOID || t === T.WALL || t === T.WINDOW;
  };
  for (let z = 0; z < m.levels; z++) {
    const room = new Int32Array(m.w * m.h).fill(-1);
    let n = 0;
    for (let y0 = 0; y0 < m.h; y0++)
      for (let x0 = 0; x0 < m.w; x0++) {
        if (room[y0 * m.w + x0]! >= 0 || shell(x0, y0, z)) continue;
        // The room: tiles joined by no wall, door, window or fence, whatever stands on them.
        const id = n++;
        const tiles: [number, number][] = [];
        let open = false;
        const stack: [number, number][] = [[x0, y0]];
        room[y0 * m.w + x0] = id;
        while (stack.length) {
          const [x, y] = stack.pop()!;
          tiles.push([x, y]);
          for (const [dx, dy] of D4) {
            const nx = x + dx,
              ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= m.w || ny >= m.h) {
              open = true;
              continue;
            }
            if (edgeAt(m, x, y, z, dx, dy) !== E.NONE) continue;
            if (shell(nx, ny, z) || room[ny * m.w + nx]! >= 0) continue;
            room[ny * m.w + nx] = id;
            stack.push([nx, ny]);
          }
        }
        if (open || tiles.some(([x, y]) => skinAt(m, x, y, z) === "roof")) continue;
        // Its walkable tiles, in parts joined by steps that stay inside it.
        const part = new Map<number, number>();
        const sizes: number[] = [];
        for (const [sx, sy] of tiles) {
          if (!walkable(m, sx, sy, z) || part.has(sy * m.w + sx)) continue;
          const k = sizes.length;
          let size = 0;
          const q: [number, number][] = [[sx, sy]];
          part.set(sy * m.w + sx, k);
          while (q.length) {
            const [x, y] = q.pop()!;
            size++;
            for (const [dx, dy] of D8) {
              const nx = x + dx,
                ny = y + dy;
              if (nx < 0 || ny < 0 || nx >= m.w || ny >= m.h) continue;
              const j = ny * m.w + nx;
              if (room[j] !== id || part.has(j) || !canStep(m, x, y, z, dx, dy)) continue;
              part.set(j, k);
              q.push([nx, ny]);
            }
          }
          sizes.push(size);
        }
        if (sizes.length < 2) continue;
        const small = sizes.indexOf(Math.min(...sizes));
        const at = [...part].find(([, k]) => k === small)![0];
        out.push({ x: at % m.w, y: Math.floor(at / m.w), z, text: "room cut in two by props" });
      }
  }
  return out;
}

/** A doorway with a prop or a lamp on the tile either side of it. */
export function blockedDoorways(m: BattleMap): Issue[] {
  // Lamps standing on a doorway's tile (a porch lamp on the wall over the door blocks nothing).
  const lit = new Set(m.lights.filter((l) => !l.wall).map((l) => idx(m, l.x, l.y, l.z)));
  const out: Issue[] = [];
  const seen = new Set<number>();
  for (let z = 0; z < m.levels; z++)
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++)
        for (const [dx, dy] of [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ] as const) {
          // Each edge once (east and south), plus the map's west and north border.
          if ((dx < 0 && x > 0) || (dy < 0 && y > 0)) continue;
          if (!isDoor(edgeAt(m, x, y, z, dx, dy))) continue;
          for (const p of [
            { x, y },
            { x: x + dx, y: y + dy },
          ]) {
            const t = tileAt(m, p.x, p.y, z);
            if (t === T.VOID) continue;
            const i = idx(m, p.x, p.y, z);
            if (seen.has(i)) continue;
            if (t === T.LOW || t === T.HIGH)
              (out.push({ ...p, z, text: "prop in a doorway" }), seen.add(i));
            else if (lit.has(i)) (out.push({ ...p, z, text: "lamp in a doorway" }), seen.add(i));
          }
        }
  return out;
}

interface Stats {
  walkable: number;
  props: number;
  doors: number;
  windows: number;
  walls: number;
  lights: number;
  spawns: number;
}

export function statsOf(m: BattleMap): Stats {
  let walk = 0,
    props = 0;
  for (let z = 0; z < m.levels; z++)
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++) {
        if (walkable(m, x, y, z)) walk++;
        const t = tileAt(m, x, y, z);
        if (t === T.LOW || t === T.HIGH) props++;
      }
  let doors = 0,
    windows = 0,
    walls = 0;
  for (const a of [m.ew, m.ns])
    for (const e of a) {
      if (e === E.DOOR || e === E.SHUT) doors++;
      else if (e === E.WINDOW || e === E.SILL) windows++;
      else if (e === E.WALL) walls++;
    }
  return {
    walkable: walk,
    props,
    doors,
    windows,
    walls,
    lights: m.lights.length,
    spawns: m.spawns.length,
  };
}
