import { describe, expect, it } from "vitest";
import {
  doorBroken,
  E,
  emptyMap,
  flightAt,
  flightEnds,
  neighbours,
  setEdge,
  setTile,
  T,
  walkable,
  type BattleMap,
  type Pt3,
} from "./map/map";
import { generateMap } from "./map/mapgen";
import { coverAgainst, leans, lineOfSight, sightPoint } from "./rules";
import {
  agents,
  aimFrom,
  attackCost,
  weaponTu,
  leanFor,
  TU_COST,
  TU_PER_TILE,
  DEFAULT_OPTIONS,
  enemies,
  visibleFoes,
  sightBlocker,
  coneOf,
  BLIND_SHOT_CONE,
  isDown,
  type Battle,
  type Unit,
} from "./battle";
import {
  commandFinish,
  commandIncendiary,
  commandMove,
  holdForReactions,
  commandShoot,
  commandShootAt,
  forceIsBlind,
  shotCost,
} from "./commands";
import { commandOpenDoor, doorsInReach } from "./doors";
import { endTurn } from "./turns";
import { newSkirmish } from "./setup";
import { face, pathTo, reach, tuTo } from "./movement";
import { chaikin } from "./map/path";
import { TILE } from "./map/geometry";
import { coverAround } from "./rules";
import { edgeAt, idx } from "./map/map";
import { botTurn } from "./bot";

/** An open 16 × 16 floor, one level (two with `upper`). */
function field(upper = false): BattleMap {
  const m = emptyMap(16, 16, upper ? 2 : 1, 0, "urban", 1);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
  m.lz = [{ x: 0, y: 0, z: 0 }];
  return m;
}

const P = (x: number, y: number, z = 0): Pt3 => ({ x, y, z });

describe("tactical rules", () => {
  it("sight: walls block it, windows and low cover don't, floors do", () => {
    const m = field(true);
    expect(lineOfSight(m, P(1, 5), P(10, 5))).toBe(true);
    setTile(m, 5, 5, 0, T.WALL, "brick");
    expect(lineOfSight(m, P(1, 5), P(10, 5))).toBe(false);
    setTile(m, 5, 5, 0, T.WINDOW, "none");
    expect(lineOfSight(m, P(1, 5), P(10, 5))).toBe(true);
    setTile(m, 5, 5, 0, T.LOW, "crate");
    expect(lineOfSight(m, P(1, 5), P(10, 5))).toBe(true);
    // A roof over the target: someone up there can't see through it, someone at the edge can see down.
    for (let y = 8; y < 16; y++) for (let x = 8; x < 16; x++) setTile(m, x, y, 1, T.FLOOR, "roof");
    expect(lineOfSight(m, P(12, 12, 1), P(12, 14, 0))).toBe(false);
    expect(lineOfSight(m, P(8, 8, 1), P(2, 2, 0))).toBe(true);
  });

  it("cover only counts on the side facing the shooter", () => {
    const m = field();
    setTile(m, 6, 5, 0, T.LOW, "crate"); // east of the target at (5, 5)
    expect(coverAgainst(m, P(5, 5), P(12, 5))).toEqual({ cover: 1, flanked: false });
    expect(coverAgainst(m, P(5, 5), P(12, 8))).toEqual({ cover: 1, flanked: false });
    expect(coverAgainst(m, P(5, 5), P(0, 5))).toEqual({ cover: 0, flanked: true });
    expect(coverAgainst(m, P(5, 5), P(5, 12))).toEqual({ cover: 0, flanked: true });
    setTile(m, 6, 5, 0, T.WALL, "brick");
    expect(coverAgainst(m, P(5, 5), P(12, 5)).cover).toBe(2);
  });

  it("thin walls on the edges: walls block sight and give full cover; windows let sight through, half cover; doorways are open", () => {
    const m = field();
    // A wall along the edge between x = 5 and x = 6, rows 2 to 8, with a window at row 4 and a doorway at row 6.
    for (let y = 2; y <= 8; y++)
      setEdge(m, 5, y, 0, 1, 0, y === 4 ? E.WINDOW : y === 6 ? E.DOOR : E.WALL);
    expect(lineOfSight(m, P(2, 3), P(10, 3))).toBe(false);
    expect(lineOfSight(m, P(2, 4), P(10, 4))).toBe(true);
    expect(lineOfSight(m, P(2, 6), P(10, 6))).toBe(true);
    // The tiles either side keep their floor: the wall takes no room.
    expect(coverAround(m, P(5, 3))[0]).toBe(2);
    expect(coverAround(m, P(6, 3))[1]).toBe(2);
    expect(coverAround(m, P(5, 4))[0]).toBe(1);
    expect(coverAround(m, P(5, 6))[0]).toBe(0);
    expect(coverAgainst(m, P(6, 3), P(1, 1)).cover).toBe(2);
  });
});

/** A battle on a hand-made map: agents and enemies where we put them. */
function duel(m: BattleMap, agentsAt: Pt3[], enemiesAt: Pt3[]): Battle {
  m.spawns = enemiesAt.map((p) => ({ ...p, side: "thrall" as const }));
  m.lz = Array.from({ length: 9 }, (_, i) => agentsAt[i % agentsAt.length]!);
  const b = newSkirmish(m, 3, { ...DEFAULT_OPTIONS, night: false });
  // newSkirmish places four agents on the landing zone; keep one per spot asked for.
  b.units = b.units.filter((u, i) => u.side !== "agent" || i < agentsAt.length);
  agentsAt.forEach((p, i) => Object.assign(b.units[i]!, p));
  for (const e of enemies(b)) Object.assign(e, { weapon: "rifle", ammo: 4, hp: 30, maxHp: 30 });
  return b;
}

describe("battle", () => {
  it("moves cost TU by the distance walked, and walls (on the edges) are walked round", () => {
    const m = field();
    for (let y = 0; y < 15; y++) setEdge(m, 6, y, 0, 1, 0, E.WALL);
    const b = duel(m, [P(4, 4)], [P(14, 14)]);
    const a = agents(b)[0]!;
    a.maxTu = a.tu = 60;
    const r = reach(b, a);
    expect(r.cost.has(idx(m, 8, 4, 0))).toBe(false); // round the wall is more than 15 tiles
    expect(r.cost.has(idx(m, 6, 4, 0))).toBe(true); // the tile against the wall is still floor
    expect(tuTo(b, r, P(4, 10))).toBe(24);
    expect(commandMove(b, a, P(4, 10))).not.toBeTypeOf("string");
    expect(a.tu).toBe(36);
    expect(commandMove(b, a, P(4, 13))).not.toBeTypeOf("string");
    expect(a.tu).toBe(24);
    expect(commandMove(b, a, P(14, 13))).toBe("Out of reach");
  });

  it("any-angle paths: straight where nothing's in the way, round corners where something is", () => {
    const m = field();
    const b = duel(m, [P(2, 2)], [P(15, 15)]);
    const a = agents(b)[0]!;
    a.maxTu = a.tu = 80;
    let r = reach(b, a);
    // A knight's-move line costs its length, not a zigzag.
    expect(tuTo(b, r, P(6, 4))).toBe(Math.ceil(Math.hypot(4, 2) * 4));
    expect(pathTo(b, r, P(6, 4))).toEqual([P(6, 4)]);
    // A wall in the way: the path bends round its end.
    for (let y = 0; y <= 5; y++) setEdge(m, 4, y, 0, 1, 0, E.WALL);
    r = reach(b, a);
    const path = pathTo(b, r, P(8, 2))!;
    expect(path.length).toBeGreaterThan(1);
    expect(path.at(-1)).toEqual(P(8, 2));
    expect(path.some((p) => p.y >= 6)).toBe(true);
    // Chaikin rounds the corners and keeps the ends.
    const pts = [P(0, 0), P(4, 0), P(4, 4)];
    const smooth = chaikin(pts);
    expect(smooth[0]).toEqual(P(0, 0));
    expect(smooth.at(-1)).toEqual(P(4, 4));
    expect(smooth.length).toBeGreaterThan(pts.length);
    expect(smooth.some((p) => p.x === 4 && p.y === 0)).toBe(false);
  });

  it("an agent left with TU and rounds at the end of the turn reacts to a unit moving in sight", () => {
    const m = field();
    const b = duel(m, [P(2, 8)], [P(14, 8)]);
    const [a] = agents(b);
    const e = enemies(b)[0]!;
    holdForReactions(b);
    expect(a!.overwatch).toBe(true);
    const before = a!.tu;
    e.alerted = true;
    e.tu = e.maxTu;
    // Move the enemy itself: the agent's overwatch takes its shot.
    const ev = commandMove(b, e, P(12, 8));
    expect(Array.isArray(ev)).toBe(true);
    const shots = (ev as { kind: string; reaction?: boolean }[]).filter((x) => x.kind === "shot");
    expect(shots).toHaveLength(1);
    expect(shots[0]!.reaction).toBe(true);
    // The shot came out of the TU held back.
    expect(a!.tu).toBe(before - attackCost(a!));
  });

  it("reaction fire comes in the mode last chosen, at its cost: an aimed shot, a machine gun's whole burst", () => {
    const shotsAt = (weapon: "smg" | "m249", mode: "aimed" | "burst") => {
      const b = duel(field(), [P(2, 8)], [P(14, 8)]);
      const a = agents(b)[0]!;
      const e = enemies(b)[0]!;
      Object.assign(a, { weapon, mode, ammo: 50, tu: 60, maxTu: 60 });
      holdForReactions(b);
      expect(a.overwatch).toBe(true);
      e.alerted = true;
      e.tu = e.maxTu;
      const ev = commandMove(b, e, P(12, 8)) as { kind: string; reaction?: boolean }[];
      const shots = ev.filter((x) => x.kind === "shot");
      expect(shots.every((x) => x.reaction)).toBe(true);
      expect(a.tu).toBe(60 - weaponTu(a, mode));
      return shots.length;
    };
    expect(shotsAt("smg", "aimed")).toBe(1);
    expect(shotsAt("m249", "burst")).toBe(6);
    // Too few TU for the chosen mode: no reaction held.
    const b = duel(field(), [P(2, 8)], [P(14, 8)]);
    const a = agents(b)[0]!;
    Object.assign(a, { weapon: "smg", mode: "aimed", ammo: 30 });
    a.tu = weaponTu(a, "aimed") - 1;
    holdForReactions(b);
    expect(a.overwatch).toBe(false);
  });

  it("a snap shot costs its weapon's fee, an aimed one more; both need sight", () => {
    const m = field();
    setTile(m, 8, 8, 0, T.WALL, "brick");
    const b = duel(m, [P(2, 8)], [P(12, 8)]);
    const a = agents(b)[0]!;
    const e = enemies(b)[0]!;
    expect(commandShoot(b, a, e)).toBe("No line of fire");
    a.y = 10;
    expect(visibleFoes(b, a)).toContain(e);
    const tu = a.tu;
    expect(Array.isArray(commandShoot(b, a, e))).toBe(true);
    expect(a.tu).toBe(tu - shotCost(a));
    expect(shotCost(a, "aimed")).toBeGreaterThan(shotCost(a));
  });

  it("in the dark a shot reaches as far as the shooter sees: a spotter's sight isn't enough, and says why", () => {
    const b = duel(field(), [P(1, 8), P(11, 8)], [P(14, 8)]);
    b.night = true;
    b.moon = 0.5; // half moon: 9 tiles
    const [far, near] = agents(b);
    const e = enemies(b)[0]!;
    face(near!, e);
    expect(visibleFoes(b, near!)).toContain(e);
    expect(visibleFoes(b, far!)).not.toContain(e);
    expect(commandShoot(b, far!, e)).toBe("Too dark: sees 9 tiles");
    expect(sightBlocker(b, near!, e)).toBeNull();
  });

  it("force fire into the dark is a blind shot: at the spot, the cone twice as wide", () => {
    const b = duel(field(), [P(1, 8), P(11, 8)], [P(14, 8)]);
    b.night = true;
    b.moon = 0.5;
    const [far, near] = agents(b);
    const e = enemies(b)[0]!;
    expect(forceIsBlind(b, far!, e)).toBe(true);
    expect(forceIsBlind(b, near!, e)).toBe(false);
    expect(coneOf(b, far!, "snap", false, 13, true)).toBeCloseTo(
      coneOf(b, far!, "snap", false, 13) * BLIND_SHOT_CONE,
    );
    expect(Array.isArray(commandShootAt(b, far!, P(14, 8)))).toBe(true);
  });

  it("a shooter turns to fire: facing away from a foe the team sees, in the open, it can still shoot", () => {
    const b = duel(field(), [P(2, 8), P(11, 8)], [P(12, 8)]);
    const [a, buddy] = agents(b);
    const e = enemies(b)[0]!;
    face(buddy!, e);
    a!.facing = Math.PI; // its back to the enemy, ten tiles off
    expect(visibleFoes(b, a!)).toContain(e);
    expect(Array.isArray(commandShoot(b, a!, e))).toBe(true);
  });

  it("leaning: behind full cover at its end, a unit looks, shoots and throws round it; not along a wall that goes on", () => {
    const m = field();
    setTile(m, 5, 5, 0, T.HIGH, "tree"); // a tree east of the agent at (4, 5)
    expect(leans(m, P(4, 5)).map((l) => l.at)).toEqual([P(4, 4), P(4, 6)]);
    // Straight behind the tree: blocked direct, seen leaning out (one side only, though both would do).
    expect(lineOfSight(m, P(4, 5), P(10, 5))).toBe(false);
    expect(sightPoint(m, P(4, 5), P(10, 5))).toEqual(P(4, 4));
    // Off to one side: from the side that sees it.
    expect(sightPoint(m, P(4, 5), P(10, 9))).toEqual(P(4, 6));
    // Nothing leans round cover that isn't between: behind the agent is seen directly.
    expect(sightPoint(m, P(4, 5), P(0, 5))).toEqual(P(4, 5));
    const b = duel(m, [P(4, 5)], [P(10, 5)]);
    const a = agents(b)[0]!;
    const e = enemies(b)[0]!;
    expect(visibleFoes(b, a)).toContain(e);
    expect(leanFor(b, a, e)).toEqual(P(4, 4));
    const ev = commandShoot(b, a, e);
    expect(Array.isArray(ev) && ev.find((x) => x.kind === "shot")).toMatchObject({ lean: P(4, 4) });
    // A throw leans out too.
    a.tu = a.maxTu;
    a.gear.stowed.push({ item: "incendiary", in: "pocket0", x: 0, y: 0 });
    const thrown = commandIncendiary(b, a, P(10, 5));
    expect(Array.isArray(thrown) && thrown[0]).toMatchObject({ kind: "throw", lean: P(4, 4) });
    // Blows don't lean.
    a.weapon = "knife";
    expect(aimFrom(b, a, e)).toEqual(P(4, 5));
    // A wall that runs on (edges x = 4|5, the whole column): nothing to lean round.
    const w = field();
    for (let y = 0; y < 16; y++) setEdge(w, 4, y, 0, 1, 0, E.WALL);
    expect(leans(w, P(4, 5))).toEqual([]);
    expect(sightPoint(w, P(4, 5), P(10, 5))).toBeNull();
    // Its end: the agent at the last tile of a wall (rows 0–5) leans out past it.
    const end = field();
    for (let y = 0; y <= 5; y++) setEdge(end, 4, y, 0, 1, 0, E.WALL);
    expect(leans(end, P(4, 5)).map((l) => l.at)).toEqual([P(4, 6)]);
    expect(sightPoint(end, P(4, 5), P(10, 4))).toEqual(P(4, 6));
  });

  it("a roller door two tiles wide opens as one; the one beside it stays shut", () => {
    const m = field();
    for (let y = 0; y < 16; y++) setEdge(m, 5, y, 0, 1, 0, y >= 4 && y <= 7 ? E.SHUT : E.WALL);
    m.doorStyles = [4, 5, 6, 7].map((y) => ({
      x: 5,
      y,
      z: 0,
      dx: 1,
      dy: 0,
      style: "garage" as const,
    }));
    const b = duel(m, [P(5, 5)], [P(12, 12)]);
    const a = agents(b)[0]!;
    const ev = commandOpenDoor(b, a, { x: 5, y: 5, z: 0, dx: 1, dy: 0 });
    expect(Array.isArray(ev) && ev[0]).toMatchObject({
      kind: "door",
      at: { x: 5, y: 5, z: 0, dx: 1, dy: 0 },
      more: [{ x: 5, y: 4, z: 0, dx: 1, dy: 0 }],
    });
    expect([4, 5, 6, 7].map((y) => edgeAt(m, 5, y, 0, 1, 0))).toEqual([
      E.DOOR,
      E.DOOR,
      E.SHUT,
      E.SHUT,
    ]);
  });

  it("closed doors: block sight, cost TU to walk through (opening them for good), open from beside them", () => {
    const m = field();
    // A wall along x = 5|6 the whole height of the map, a closed door at row 5.
    for (let y = 0; y < 16; y++) setEdge(m, 5, y, 0, 1, 0, y === 5 ? E.SHUT : E.WALL);
    const b = duel(m, [P(5, 5)], [P(9, 5)]);
    const a = agents(b)[0]!;
    const e = enemies(b)[0]!;
    expect(visibleFoes(b, a)).not.toContain(e);
    // The walk through costs a step plus the door.
    const r = reach(b, a);
    expect(tuTo(b, r, P(6, 5))).toBe(TU_PER_TILE + TU_COST.door);
    // Posted up beside it (on the next tile along the wall), the door is in reach; two tiles off, it isn't.
    a.y = 4;
    expect(doorsInReach(b, a)).toEqual([{ x: 5, y: 5, z: 0, dx: 1, dy: 0 }]);
    a.y = 3;
    expect(doorsInReach(b, a)).toEqual([]);
    expect(commandOpenDoor(b, a, { x: 5, y: 5, z: 0, dx: 1, dy: 0 })).toBe(
      "No closed door within reach",
    );
    a.y = 4;
    const tu = a.tu;
    const ev = commandOpenDoor(b, a, { x: 6, y: 5, z: 0, dx: -1, dy: 0 });
    expect(Array.isArray(ev) && ev[0]).toMatchObject({
      kind: "door",
      at: { x: 5, y: 5, z: 0, dx: 1, dy: 0 },
    });
    expect(a.tu).toBe(tu - TU_COST.door);
    expect(edgeAt(m, 5, 5, 0, 1, 0)).toBe(E.DOOR);
    expect(doorsInReach(b, a)).toEqual([]);
    // Open: seen through from in front of it, and the walk through is a plain step.
    a.y = 5;
    face(a, e);
    expect(visibleFoes(b, a)).toContain(e);
    expect(tuTo(b, reach(b, a), P(6, 5))).toBe(TU_PER_TILE);
    // Walking through a closed door opens it on the way: up to it, open, on; the enemy behind it stops the walk (contact).
    setEdge(m, 5, 5, 0, 1, 0, E.SHUT);
    a.x = 3;
    a.tu = a.maxTu;
    const walked = commandMove(b, a, P(8, 5));
    if (!Array.isArray(walked)) throw new Error(walked);
    expect(walked.map((x) => x.kind).slice(0, 2)).toEqual(["move", "door"]);
    expect(walked[0]).toMatchObject({ path: [P(5, 5)] });
    expect(walked.at(-1)).toMatchObject({ kind: "status", text: "Contact" });
    expect(edgeAt(m, 5, 5, 0, 1, 0)).toBe(E.DOOR);
  });

  it("glass: seen and shot through, no cover, not walked through; a shot shatters it", () => {
    const m = field();
    for (let y = 0; y < 16; y++) setEdge(m, 5, y, 0, 1, 0, E.GLASS);
    const b = duel(m, [P(2, 5)], [P(9, 5)]);
    const a = agents(b)[0]!;
    const e = enemies(b)[0]!;
    expect(visibleFoes(b, a)).toContain(e);
    expect(coverAround(m, P(5, 5))[0]).toBe(0);
    expect(tuTo(b, reach(b, a), P(6, 5))).toBeUndefined(); // no way through
    const ev = commandShoot(b, a, e);
    expect(Array.isArray(ev) && ev.find((x) => x.kind === "break")).toMatchObject({
      edges: [{ x: 5, y: 5, z: 0, dx: 1, dy: 0 }],
    });
    expect(edgeAt(m, 5, 5, 0, 1, 0)).toBe(E.NONE);
    expect(edgeAt(m, 5, 4, 0, 1, 0)).toBe(E.GLASS);
  });

  it("a glass sliding door: seen through and no cover when shut, opened as a door; any round breaks it, all of it", () => {
    const m = field();
    for (let y = 0; y < 16; y++) setEdge(m, 5, y, 0, 1, 0, y === 4 || y === 5 ? E.SHUT : E.WALL);
    m.doorStyles = [4, 5].map((y) => ({ x: 5, y, z: 0, dx: 1, dy: 0, style: "slide" as const }));
    const b = duel(m, [P(2, 5)], [P(9, 5)]);
    const a = agents(b)[0]!;
    const e = enemies(b)[0]!;
    expect(visibleFoes(b, a)).toContain(e);
    expect(coverAround(m, P(5, 5))[0]).toBe(0);
    expect(tuTo(b, reach(b, a), P(6, 5))).toBe(4 * TU_PER_TILE + TU_COST.door);
    const ev = commandShoot(b, a, e);
    expect(Array.isArray(ev) && ev.find((x) => x.kind === "break")).toMatchObject({
      edges: expect.arrayContaining([
        { x: 5, y: 4, z: 0, dx: 1, dy: 0 },
        { x: 5, y: 5, z: 0, dx: 1, dy: 0 },
      ]),
    });
    for (const y of [4, 5]) {
      expect(edgeAt(m, 5, y, 0, 1, 0)).toBe(E.DOOR);
      expect(doorBroken(m, 5, y, 0, 1, 0)).toBe(true);
    }
  });

  it("a shotgun blows in the closed door its pellets strike; a rifle round doesn't", () => {
    const m = field();
    for (let y = 0; y < 16; y++) setEdge(m, 5, y, 0, 1, 0, y === 5 ? E.SHUT : E.WALL);
    const b = duel(m, [P(3, 5)], [P(12, 12)]);
    const a = agents(b)[0]!;
    Object.assign(a, { weapon: "rifle", ammo: 30, tu: 99 });
    commandShootAt(b, a, P(8, 5));
    expect(edgeAt(m, 5, 5, 0, 1, 0)).toBe(E.SHUT);
    Object.assign(a, { weapon: "shotgun", ammo: 8, tu: 99 });
    const ev = commandShootAt(b, a, P(8, 5));
    expect(Array.isArray(ev) && ev.find((x) => x.kind === "smash")).toMatchObject({
      doors: [{ x: 5, y: 5, z: 0, dx: 1, dy: 0 }],
    });
    expect(edgeAt(m, 5, 5, 0, 1, 0)).toBe(E.DOOR);
    expect(doorBroken(m, 5, 5, 0, 1, 0)).toBe(true);
  });

  it("a shotgun's slug is one round; its buckshot a spray of pellets", () => {
    const b = duel(field(), [P(3, 5)], [P(12, 12)]);
    const a = agents(b)[0]!;
    const rays = (loaded: "12g-slug" | "12g-buckshot") => {
      Object.assign(a, { weapon: "shotgun", loaded, ammo: 8, tu: 99 });
      const ev = commandShootAt(b, a, P(8, 5));
      const shot = Array.isArray(ev) ? ev.find((x) => x.kind === "shot") : undefined;
      return shot && "rays" in shot ? shot.rays.length : 0;
    };
    expect(rays("12g-slug")).toBe(1);
    expect(rays("12g-buckshot")).toBeGreaterThan(1);
  });

  it("leaning round a wall's end to shoot at 45°: the rounds clear the cover, even a poor shot's", () => {
    const m = field();
    for (let x = 0; x <= 8; x++) setEdge(m, x, 10, 0, 0, -1, E.WALL); // north of the shooter, ending at x 8
    let grazed = 0;
    for (let k = 0; k < 60; k++) {
      const b = duel(m, [P(8, 10)], [P(4, 5)]); // from the lean tile (9, 10): 5 west, 5 north
      const a = agents(b)[0]!;
      Object.assign(a, { weapon: "pistol", ammo: 15, tu: 99, aim: 20, insight: 10 });
      b.rng = k + 1;
      const ev = commandShoot(b, a, enemies(b)[0]!, "snap");
      const s = Array.isArray(ev) ? ev.find((x) => x.kind === "shot") : undefined;
      const r = s && "rays" in s ? s.rays[0]! : undefined;
      expect(r).toBeDefined();
      if (r!.x < 9 * TILE + 0.2 && Math.abs(r!.z - 10 * TILE) < 0.2) grazed++;
    }
    expect(grazed).toBe(0);
  });

  it("a blast breaks every door round it, open or shut, a roller door whole", () => {
    const m = field();
    for (let y = 0; y < 16; y++)
      setEdge(m, 8, y, 0, 1, 0, y === 5 || y === 6 ? E.SHUT : y === 8 ? E.DOOR : E.WALL);
    m.doorStyles = [5, 6].map((y) => ({ x: 8, y, z: 0, dx: 1, dy: 0, style: "garage" as const }));
    const b = duel(m, [P(2, 6)], [P(14, 14)]);
    const a = agents(b)[0]!;
    Object.assign(a, { weapon: "rpg", ammo: 1, tu: 99 });
    const ev = commandShootAt(b, a, P(8, 6));
    expect(Array.isArray(ev) && ev.some((x) => x.kind === "smash")).toBe(true);
    for (const y of [5, 6, 8]) expect(doorBroken(m, 8, y, 0, 1, 0), `row ${y}`).toBe(true);
  });

  it("windows: a shot through one breaks the glass and leaves the sill (still half cover); shards fly from the shooter", () => {
    const m = field();
    for (let y = 0; y < 16; y++) setEdge(m, 5, y, 0, 1, 0, y === 5 ? E.WINDOW : E.WALL, "brick");
    const b = duel(m, [P(2, 5)], [P(9, 5)]);
    const a = agents(b)[0]!;
    const e = enemies(b)[0]!;
    const ev = commandShoot(b, a, e);
    expect(Array.isArray(ev) && ev.find((x) => x.kind === "break")).toMatchObject({
      edges: [{ x: 5, y: 5, z: 0, dx: 1, dy: 0 }],
      from: P(2, 5),
    });
    expect(edgeAt(m, 5, 5, 0, 1, 0)).toBe(E.SILL);
    expect(coverAround(m, P(6, 5))[1]).toBe(1);
    expect(lineOfSight(m, P(2, 5), P(9, 5))).toBe(true);
    // A sill doesn't break again.
    a.tu = a.maxTu;
    const again = commandShoot(b, a, e);
    expect(Array.isArray(again) && again.some((x) => x.kind === "break")).toBe(false);
  });

  it("whole battles play out to an end, on generated maps", () => {
    const tally = { won: 0, lost: 0, aborted: 0, stuck: 0 };
    for (let seed = 1; seed <= 24; seed++) {
      const map = generateMap({
        setting: seed % 2 ? "urban" : "rural",
        size: "nest",
        seed,
        thralls: 3,
        vampires: 1,
        civilians: 1,
      });
      const b = newSkirmish(map, seed);
      for (let t = 0; t < 40 && !b.result; t++) {
        botTurn(b);
        if (!b.result) endTurn(b);
      }
      if (b.result) tally[b.result]++;
      else tally.stuck++;
      for (const u of b.units) expect(u.hp).toBeGreaterThanOrEqual(0);
    }
    console.log("bot battles", tally);
    expect(tally.won + tally.lost).toBeGreaterThan(18);
  }, 30_000); // 24 whole battles: ~1.6 s here, past the 5 s default on CI runners

  it("battles play out on the tall sites too: an apartment block and a works yard", () => {
    const tally = { won: 0, lost: 0, aborted: 0, stuck: 0 };
    for (let seed = 1; seed <= 8; seed++) {
      const map = generateMap({
        setting: seed % 2 ? "apartments" : "industrial",
        size: "nest",
        seed,
        thralls: 3,
        vampires: 1,
        civilians: 1,
      });
      const b = newSkirmish(map, seed, DEFAULT_OPTIONS);
      for (let t = 0; t < 40 && !b.result; t++) {
        botTurn(b);
        if (!b.result) endTurn(b);
      }
      if (b.result) tally[b.result]++;
      else tally.stuck++;
    }
    console.log("tall-site bot battles", tally);
    expect(tally.won + tally.lost).toBeGreaterThan(4);
  }, 30_000);

  // Each house's lair: its own map, its own way of fighting (Jade's unseen ambush, the Perfecti's
  // stay-back minds...). 20 turns of the bot squad must draw blood on one side or the other.
  it.each(["ashgrove", "huaca", "carcassonne", "sahel", "jade", "nullarbor"])(
    "the %s lair: its elder is there, and the battle gets going within 20 turns",
    (house) => {
      const map = generateMap({
        setting: "lair",
        size: "lair",
        seed: 1,
        thralls: 14,
        vampires: 6,
        bloodline: house,
      });
      const b = newSkirmish(map, 1, { ...DEFAULT_OPTIONS, bloodline: house });
      expect(b.units.some((u) => u.elder)).toBe(true);
      for (let t = 0; t < 20 && !b.result; t++) {
        botTurn(b);
        if (!b.result) endTurn(b);
      }
      const hurt = b.units.some((u) => !u.alive || u.torpor > 0 || isDown(u) || u.hp < u.maxHp);
      expect(!!b.result || hurt).toBe(true);
    },
    20_000, // 1–2 s here; CI runners are several times slower
  );
});

describe("flights of stairs", () => {
  /** Two floors, an indoor flight going up north from (5, 9) at its foot to (5, 6) on the floor above. */
  function stairwell(): BattleMap {
    const m = field(true);
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) setTile(m, x, y, 1, T.FLOOR, "indoor");
    const f = flightAt("indoor", 5, 7, 0, 0, -1);
    m.flights = [f];
    for (let y = f.y; y < f.y + f.h; y++)
      for (let x = f.x; x < f.x + f.w; x++)
        (setTile(m, x, y, 0, T.FLIGHT, "wood"), setTile(m, x, y, 1, T.VOID, "none"));
    return m;
  }

  it("is one step from foot to head, nobody stands on it, and it costs its length and one more", () => {
    const m = stairwell();
    expect(flightEnds(m.flights![0]!)).toEqual([{ foot: P(5, 9, 0), head: P(5, 6, 1) }]);
    expect(neighbours(m, P(5, 9, 0))).toContainEqual(P(5, 6, 1));
    expect(neighbours(m, P(5, 6, 1))).toContainEqual(P(5, 9, 0));
    expect(walkable(m, 5, 7, 0)).toBe(false);
    const b = duel(m, [P(5, 9)], [P(14, 14)]);
    const a = agents(b)[0]!;
    a.maxTu = a.tu = 60;
    const r = reach(b, a);
    expect(tuTo(b, r, P(5, 6, 1))).toBe(4 * TU_PER_TILE);
    expect(r.cost.has(idx(m, 5, 7, 0)) || r.cost.has(idx(m, 5, 8, 1))).toBe(false);
    // Not enough TU for the whole flight: it can't be started.
    a.tu = 4 * TU_PER_TILE - 1;
    expect(reach(b, a).cost.has(idx(m, 5, 6, 1))).toBe(false);
    a.tu = 60;
    expect(commandMove(b, a, P(5, 6, 1))).not.toBeTypeOf("string");
    expect([a.x, a.y, a.z]).toEqual([5, 6, 1]);
    expect(a.tu).toBe(60 - 4 * TU_PER_TILE);
  });

  it("a wall at the head or the foot closes it; a railing is half cover, seen over, not walked through", () => {
    const m = stairwell();
    setEdge(m, 5, 6, 1, 0, 1, E.WALL);
    expect(neighbours(m, P(5, 9, 0))).not.toContainEqual(P(5, 6, 1));
    const n = field();
    setEdge(n, 5, 5, 0, 1, 0, E.RAIL);
    expect(lineOfSight(n, P(2, 5), P(10, 5))).toBe(true);
    expect(coverAround(n, P(5, 5))[0]).toBe(1);
    expect(neighbours(n, P(5, 5))).not.toContainEqual(P(6, 5));
  });
});

/** Agnes alone at night on an open field, one agent 6 tiles off with a steady aim. */
function agnesAlone(): { b: Battle; a: Unit; v: Unit } {
  const m = field();
  m.spawns = [{ ...P(8, 2), side: "vampire", elder: true }];
  m.lz = Array.from({ length: 9 }, () => P(2, 2));
  const b = newSkirmish(m, 3, {
    ...DEFAULT_OPTIONS,
    night: true,
    bloodline: "carcassonne",
    agnes: true,
  });
  b.units = b.units.filter((u, i) => u.side !== "agent" || i === 0);
  const a = agents(b)[0]!;
  Object.assign(a, P(2, 2), { maxTu: 100, tu: 100, aim: 200 });
  return { b, a, v: enemies(b)[0]! };
}

/** Shoots until `done` (a fresh roll and full TU each try, a round always in the gun). */
function shootUntil(b: Battle, a: Unit, v: Unit, done: () => boolean) {
  for (let i = 1; !done() && i < 40; i++) {
    b.rng = i * 7919;
    a.tu = 100;
    a.ammo = Math.max(a.ammo, 1);
    commandShoot(b, a, v, "aimed");
  }
}

describe("Agnes and the Montségur silencer", () => {
  it("unsilenced, she won't stay down: shot into torpor, she rises next turn", () => {
    const { b, a, v } = agnesAlone();
    expect(v.agnes).toBe(true);
    shootUntil(b, a, v, () => v.torpor > 0);
    expect(v.torpor).toBeGreaterThan(0);
    expect(v.alive).toBe(true);
    expect(commandShoot(b, a, v)).toBe(
      "Only the Montségur silencer ends her: a bolt, or the knife",
    );
    endTurn(b);
    expect(v.alive).toBe(true);
    expect(v.torpor).toBe(0);
    expect(b.result).toBeNull();
  });

  it("a silencer bolt: she stays down for good, and the battle is won", () => {
    const { b, a, v } = agnesAlone();
    Object.assign(a, { weapon: "crossbow", loaded: "montsegur-silencer", ammo: 1 });
    shootUntil(b, a, v, () => !!v.silenced);
    expect(v.silenced).toBe(true);
    shootUntil(b, a, v, () => !v.alive || v.torpor > 0);
    for (let t = 0; t < 10 && v.alive; t++) endTurn(b);
    expect(v.alive).toBe(false);
    expect(b.result).toBe("won");
  });

  it("the Montségur knife ends her in torpor; an ordinary blade can't", () => {
    const { b, a, v } = agnesAlone();
    shootUntil(b, a, v, () => v.torpor > 0);
    Object.assign(a, P(v.x - 1, v.y), { tu: 100, weapon: "knife" });
    expect(commandFinish(b, a, v)).toBe(
      "Only the Montségur silencer ends her: a bolt, or the knife",
    );
    a.weapon = "montsegur-knife";
    commandFinish(b, a, v);
    expect(v.alive).toBe(false);
    expect(b.result).toBe("won");
  });
});
