// Common-sense audit of the block bank, beyond the editor's checks
// (docs/design/block-design.md): posts (lamps, hydrants, signs) in walls,
// against trees or cars, on a garage's drive; fences across a drive; trees on
// paving; one-off floor tiles in open ground; rooms with two of what a room
// has one of (two tables, two baths). Hints to look at, not errors: a street
// tree in a paved square, a mailbox by the gate's hedge, are meant.
// A street lamp's post is placed as in a map, the road south of the block.
// Run: npx vite-node scripts/blocks/audit.ts [ids…]
import { BLOCKS } from "../../src/data/blockBank";
import { compile } from "../../src/tactical/map/blocks";
import {
  E,
  edgeAt,
  furnitureAnchor,
  cornerOf,
  indoors,
  isFenceEdge,
  skinAt,
  T,
  tileAt,
  underAt,
  type BattleMap,
  type EdgeKind,
} from "../../src/tactical/map/map";

declare const process: { argv: string[] };
const only = process.argv.slice(2);
const ORTHO = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
] as const;

/** Posts on grid corners, the way map.ts finds them, with the road assumed south of the block. */
function posts(m: BattleMap) {
  const out: { x: number; y: number; z: number; what: string }[] = [];
  for (const d of m.decor ?? [])
    if (d.kind === "stop_sign" || d.kind === "bollard")
      out.push({ x: d.x, y: d.y, z: d.z, what: d.kind });
  for (const f of m.furniture)
    if (furnitureAnchor(f.kind) === "corner")
      out.push({ ...cornerOf(f.x, f.y, f.dx, f.dy), z: f.z, what: f.kind });
  for (const l of m.lights) {
    if (l.ceiling || l.wall || l.fire || l.z < m.ground) continue;
    let d: readonly [number, number];
    if (l.dir) d = l.dir;
    else {
      const open = (dx: number, dy: number) =>
        l.y + dy === m.h || tileAt(m, l.x + dx, l.y + dy, l.z) === T.FLOOR;
      const roadish = (dx: number, dy: number) =>
        l.y + dy === m.h || ["road", "tarmac"].includes(skinAt(m, l.x + dx, l.y + dy, l.z));
      d =
        ORTHO.find(([dx, dy]) => open(dx, dy) && roadish(dx, dy)) ??
        ORTHO.find(([dx, dy]) => open(dx, dy)) ??
        ORTHO[0];
    }
    out.push({ ...cornerOf(l.x, l.y, d[0], d[1]), z: l.z, what: `lamp@${l.x},${l.y}` });
  }
  return out;
}

const wallish = (e: number) =>
  e === E.WALL || e === E.WINDOW || e === E.DOOR || e === E.SHUT || e === E.GLASS;

for (const [, b] of BLOCKS) {
  if (only.length && !only.includes(b.id)) continue;
  const m = compile(b, 0, true);
  const g = m.ground;
  const issues: string[] = [];
  const P = posts(m);
  // The four tiles round a corner, and its four edges.
  const cornerEdges = (cx: number, cy: number, z: number) => {
    const es: EdgeKind[] = [];
    // Edges meeting at (cx, cy): the vertical ones (between x-1 and x) at rows cy-1 and cy, the horizontal at cols cx-1, cx.
    for (const yy of [cy - 1, cy])
      if (yy >= 0 && yy < m.h && cx > 0 && cx <= m.w) es.push(edgeAt(m, cx - 1, yy, z, 1, 0));
      else if (yy >= 0 && yy < m.h && cx === 0) es.push(edgeAt(m, 0, yy, z, -1, 0));
    for (const xx of [cx - 1, cx])
      if (xx >= 0 && xx < m.w && cy > 0 && cy <= m.h) es.push(edgeAt(m, xx, cy - 1, z, 0, 1));
      else if (xx >= 0 && xx < m.w && cy === 0) es.push(edgeAt(m, xx, 0, z, 0, -1));
    return es;
  };
  const vehicleAt = (x: number, y: number, z: number) =>
    m.vehicles.find((v) => v.z === z && x >= v.x && x < v.x + v.w && y >= v.y && y < v.y + v.h);
  for (const p of P) {
    const es = cornerEdges(p.x, p.y, p.z);
    if (es.some(wallish))
      issues.push(`post in/against a wall: ${p.what} at corner ${p.x},${p.y} z${p.z}`);
    else if (es.some((e) => isFenceEdge(e)))
      issues.push(`post on a fence line: ${p.what} at corner ${p.x},${p.y}`);
    const round = [
      [p.x - 1, p.y - 1],
      [p.x, p.y - 1],
      [p.x - 1, p.y],
      [p.x, p.y],
    ].map(([x, y]) => vehicleAt(x!, y!, p.z));
    const trees = [
      [p.x - 1, p.y - 1],
      [p.x, p.y - 1],
      [p.x - 1, p.y],
      [p.x, p.y],
    ].filter(
      ([x, y]) =>
        tileAt(m, x!, y!, p.z) === T.HIGH && ["tree", "hedge"].includes(skinAt(m, x!, y!, p.z)),
    );
    if (trees.length)
      issues.push(
        `post against a ${skinAt(m, trees[0]![0]!, trees[0]![1]!, p.z)}: ${p.what} at corner ${p.x},${p.y}`,
      );
    const touching = round.filter(Boolean);
    if (touching.length && !(round[0] && round.every((v) => v === round[0])))
      issues.push(`post touching a ${touching[0]!.kind}: ${p.what} at corner ${p.x},${p.y}`);
    if (round[0] && round.every((v) => v === round[0]))
      issues.push(`post under a vehicle: ${p.what} at ${p.x},${p.y}`);
    const inBlock = p.x > 0 && p.y > 0 && p.x < m.w && p.y < m.h;
    if (inBlock) {
      const sk = round.map((_, i) => {
        const [x, y] = [
          [p.x - 1, p.y - 1],
          [p.x, p.y - 1],
          [p.x - 1, p.y],
          [p.x, p.y],
        ][i]!;
        return skinAt(m, x!, y!, p.z);
      });
      if (sk.every((s) => s === "road"))
        issues.push(`post in the road: ${p.what} at ${p.x},${p.y}`);
    }
  }
  for (const l of m.lights)
    if (!l.ceiling && !l.wall && !l.fire && l.z >= g && indoors(m, l))
      issues.push(`street lamp indoors at ${l.x},${l.y} z${l.z}`);
  // Roller doors: the drive straight out to the block's edge; posts between the two lanes, fences across, things on it.
  for (const d of m.doorStyles ?? []) {
    if (d.style !== "garage") continue;
    // The door's two tiles along the wall.
    const ax = d.dx ? 0 : 1,
      ay = d.dx ? 1 : 0;
    const roofed = (x: number, y: number) =>
      d.z + 1 < m.levels && tileAt(m, x, y, d.z + 1) !== T.VOID;
    const a = { x: d.x, y: d.y },
      bb = { x: d.x + d.dx, y: d.y + d.dy };
    const [out, nx, ny] = roofed(a.x, a.y) ? [bb, d.dx, d.dy] : [a, -d.dx, -d.dy];
    // Is the second lane +along or -along? The neighbour with the same door edge.
    const pair = [1, -1].find((s) => {
      const k = edgeAt(m, d.x + ax * s, d.y + ay * s, d.z, d.dx, d.dy);
      return k === E.DOOR || k === E.SHUT;
    });
    if (!pair) continue;
    if (
      pair === -1 &&
      (m.doorStyles ?? []).some(
        (o) =>
          o !== d && o.style === "garage" && o.x === d.x - ax && o.y === d.y - ay && o.z === d.z,
      )
    )
      continue; // counted from the other tile
    for (let k = 0, x = out.x, y = out.y; k < 4; k++, x += nx, y += ny) {
      if (x < 0 || y < 0 || x >= m.w || y >= m.h) break;
      const x2 = x + ax * pair,
        y2 = y + ay * pair;
      // Corners on the centre line of the drive: between the lanes, at each tile boundary.
      const mids = ax
        ? [
            { x: Math.max(x, x2), y },
            { x: Math.max(x, x2), y: y + 1 },
          ]
        : [
            { x, y: Math.max(y, y2) },
            { x: x + 1, y: Math.max(y, y2) },
          ];
      for (const c of mids) {
        const hit = P.find((p) => p.x === c.x && p.y === c.y && p.z === d.z);
        if (hit) issues.push(`post on a garage drive: ${hit.what} at corner ${c.x},${c.y}`);
      }
      for (const [tx, ty] of [
        [x, y],
        [x2, y2],
      ] as const) {
        const t = tileAt(m, tx, ty, d.z);
        if ((t === T.LOW || t === T.HIGH) && !vehicleAt(tx, ty, d.z) && k < 12)
          issues.push(`something on a garage drive at ${tx},${ty} (${skinAt(m, tx, ty, d.z)})`);
        const e = edgeAt(m, tx, ty, d.z, nx, ny);
        if (
          e !== E.NONE &&
          ((tx + nx >= 0 && ty + ny >= 0 && tx + nx < m.w && ty + ny < m.h) || ty + ny === m.h)
        )
          issues.push(`edge across a garage drive at ${tx},${ty} → ${nx},${ny}: ${e}`);
      }
    }
  }
  // Vehicles outdoors: an edge (fence) under them, a post under them.
  for (const v of m.vehicles) {
    for (let y = v.y; y < v.y + v.h; y++)
      for (let x = v.x; x < v.x + v.w; x++)
        for (const [dx, dy] of [
          [1, 0],
          [0, 1],
        ] as const) {
          if (x + dx >= v.x + v.w || y + dy >= v.y + v.h) continue;
          const e = edgeAt(m, x, y, v.z, dx, dy);
          if (e !== E.NONE) issues.push(`edge ${e} through a ${v.kind} at ${x},${y}`);
        }
  }
  // Floors: a one-off tile outdoors at street level, its skin unlike all four neighbours.
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++) {
      if (indoors(m, { x, y, z: g }) || tileAt(m, x, y, g) === T.VOID) continue;
      const s = underAt(m, x, y, g) ?? skinAt(m, x, y, g);
      const ns = ORTHO.map(([dx, dy]) => {
        const nx = x + dx,
          ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= m.w || ny >= m.h) return null;
        if (indoors(m, { x: nx, y: ny, z: g })) return null;
        return underAt(m, nx, ny, g) ?? skinAt(m, nx, ny, g);
      }).filter((v) => v !== null);
      if (ns.length >= 2 && ns.every((n) => n !== s))
        issues.push(
          `one-off ${s} tile at ${x},${y} among ${[...new Set(ns)].join("/")} (on it: ${tileAt(m, x, y, g) === T.FLOOR ? "nothing" : skinAt(m, x, y, g)})`,
        );
    }
  // Trees on hard ground outdoors (a tree in the middle of a path; hedges on paving are planters).
  const HARD = new Set([
    "pavement",
    "tarmac",
    "concrete",
    "road",
    "cobble",
    "cobbles",
    "paving",
    "flagstone",
    "gravel",
  ]);
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++) {
      if (indoors(m, { x, y, z: g })) continue;
      const k = skinAt(m, x, y, g);
      const u = underAt(m, x, y, g);
      if (k === "tree" && u && HARD.has(u)) issues.push(`${k} on ${u} at ${x},${y}`);
    }
  // Rooms: flood fill indoors through open edges; count what a room has one of.
  const ONE = new Set([
    "kitchen_fridge",
    "kitchen_stove",
    "kitchen_sink",
    "bath",
    "toilet_clean",
    "toilet_grimy",
    "washing_machine",
    "tv",
    "fireplace_grand",
    "grand_piano",
    "billiard_table",
  ]);
  for (let z = 0; z < m.levels; z++) {
    const room = new Int32Array(m.w * m.h).fill(-1);
    let n = 0;
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++) {
        if (room[y * m.w + x]! >= 0 || tileAt(m, x, y, z) === T.VOID || !indoors(m, { x, y, z }))
          continue;
        const stack = [[x, y]];
        room[y * m.w + x] = n;
        while (stack.length) {
          const [cx, cy] = stack.pop()!;
          for (const [dx, dy] of ORTHO) {
            const nx = cx! + dx,
              ny = cy! + dy;
            if (nx < 0 || ny < 0 || nx >= m.w || ny >= m.h || room[ny * m.w + nx]! >= 0) continue;
            if (tileAt(m, nx, ny, z) === T.VOID || !indoors(m, { x: nx, y: ny, z })) continue;
            if (edgeAt(m, cx!, cy!, z, dx, dy) !== E.NONE) continue;
            room[ny * m.w + nx] = n;
            stack.push([nx, ny]);
          }
        }
        n++;
      }
    const counts = new Map<string, number>();
    const add = (r: number, k: string) =>
      counts.set(`${r}|${k}`, (counts.get(`${r}|${k}`) ?? 0) + 1);
    for (const f of m.furniture)
      if (f.z === z && ONE.has(f.kind)) add(room[f.y * m.w + f.x]!, f.kind);
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++)
        if (
          room[y * m.w + x]! >= 0 &&
          tileAt(m, x, y, z) === T.LOW &&
          skinAt(m, x, y, z) === "table" &&
          !m.furniture.some(
            (f) => f.z === z && x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h,
          )
        )
          add(room[y * m.w + x]!, `table(${underAt(m, x, y, z)})`);
    for (const [k, c] of counts)
      if (c > 1) {
        const [r, kind] = k.split("|");
        let at = "";
        for (let i = 0; i < room.length && !at; i++)
          if (room[i] === +r!) at = `${i % m.w},${Math.floor(i / m.w)}`;
        issues.push(`room at ${at} z${z} has ${c}× ${kind}`);
      }
  }
  if (issues.length)
    console.log(
      `\n## ${b.id} (${b.name}, ${b.w}×${b.h})\n` + issues.map((s) => "  - " + s).join("\n"),
    );
}
