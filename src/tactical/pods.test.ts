// The enemy acting as a house: pods that move as one, and the roll call
// (docs/design/tactical.md, Pods move as one; Roll call).
import { describe, expect, it } from "vitest";
import { emptyMap, setTile, T, type BattleMap, type Pt3 } from "./map/map";
import {
  agents,
  DEFAULT_OPTIONS,
  enemies,
  type Battle,
  type BattleEvent,
  type SkirmishOptions,
} from "./battle";
import { newSkirmish } from "./setup";
import { enemyTurn, LAST_STAND, ROLL_CALL_TURN, rollCall } from "./ai";
import { moveTogether } from "./movement";

const P = (x: number, y: number, z = 0): Pt3 => ({ x, y, z });

function field(w = 40, h = 20): BattleMap {
  const m = emptyMap(w, h, 2, 0, "urban", 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
  return m;
}

function setup(
  m: BattleMap,
  agentAt: Pt3,
  foes: Pt3[],
  opts: Partial<SkirmishOptions> = {},
): Battle {
  m.spawns = foes.map((p) => ({ ...p, side: "thrall" as const }));
  m.lz = Array.from({ length: 9 }, () => agentAt);
  const b = newSkirmish(m, 5, { ...DEFAULT_OPTIONS, familiars: 0, ...opts });
  b.units = b.units.filter((u) => u.side !== "agent" || u.id === "a0");
  Object.assign(b.units[0]!, agentAt);
  b.side = "enemy";
  return b;
}

const movers = (ev: BattleEvent[]) =>
  ev.filter((e): e is Extract<BattleEvent, { kind: "move" }> => e.kind === "move");

describe("pods move as one", () => {
  it("an alerted pod moves together, a tile each in turn, before anyone shoots", () => {
    const b = setup(field(), P(2, 10), [P(30, 9), P(30, 11), P(31, 10)]);
    const a = agents(b)[0]!;
    a.concealed = false; // they know where it is
    a.ammo = 0;
    a.overwatch = false;
    for (const e of enemies(b)) e.alerted = true;
    const ev = enemyTurn(b);
    const moves = movers(ev);
    const grouped = moves.filter((m) => m.group !== undefined);
    expect(new Set(grouped.map((m) => m.unit)).size).toBeGreaterThanOrEqual(2);
    // Interleaved: someone else moves between one unit's first and last steps.
    const first = grouped[0]!.unit;
    const idx = grouped.map((m, i) => (m.unit === first ? i : -1)).filter((i) => i >= 0);
    expect(grouped.slice(idx[0]!, idx.at(-1)!).some((m) => m.unit !== first)).toBe(true);
    // Every grouped step comes before the first shot.
    const firstShot = ev.findIndex((e) => e.kind === "shot");
    const lastGrouped = ev.lastIndexOf(grouped.at(-1)!);
    if (firstShot >= 0) expect(lastGrouped).toBeLessThan(firstShot);
    // Nobody ends on the same tile.
    const tiles = enemies(b).map((e) => `${e.x},${e.y},${e.z}`);
    expect(new Set(tiles).size).toBe(tiles.length);
  });

  it("one hit by reaction fire stops there and keeps its time; the rest go on", () => {
    const b = setup(field(), P(2, 10), [P(12, 6), P(12, 14)]);
    const a = agents(b)[0]!;
    const [hit, other] = enemies(b);
    Object.assign(a, { overwatch: true, tu: 200, aim: 200, concealed: false });
    a.facing = 0;
    hit!.hp = hit!.maxHp = 500; // it takes the shot and keeps walking if it could
    const before = { hit: hit!.tu, other: other!.tu };
    const ev = moveTogether(
      b,
      [
        { u: hit!, path: [P(5, 6)], cost: 28 },
        { u: other!, path: [P(12, 19)], cost: 20 },
      ],
      1,
    );
    expect(ev.some((e) => e.kind === "shot" && e.unit === a.id)).toBe(true);
    expect(hit!.hp).toBeLessThan(500);
    expect(hit!.x).toBeGreaterThan(5); // stopped short
    expect(hit!.tu).toBeGreaterThan(before.hit - 28); // got the rest back
    expect(other!.y).toBe(19); // went all the way
    expect(other!.tu).toBe(before.other - 20);
  });
});

describe("roll call", () => {
  it("from turn 6 each quiet pod sends half its people to the hideout", () => {
    const b = setup(field(), P(2, 2), [P(30, 2), P(31, 2), P(30, 17), P(31, 17)]);
    b.muster = P(20, 10);
    b.turn = ROLL_CALL_TURN - 1;
    rollCall(b);
    expect(enemies(b).some((e) => e.rally)).toBe(false);
    b.turn = ROLL_CALL_TURN;
    rollCall(b);
    const called = enemies(b).filter((e) => e.rally);
    expect(called.length).toBe(2); // one of each pod of two
    expect(new Set(called.map((e) => e.pod)).size).toBe(2);
    for (const e of called) expect(e.suspect).toMatchObject({ x: 20, y: 10 });
  });

  it("a pod wiped out: the nearest quiet pod goes to look, and finding the bodies is alerted", () => {
    const b = setup(field(), P(2, 2), [P(10, 10), P(30, 3), P(34, 17)]);
    b.muster = P(38, 18);
    const [gone, near, far] = enemies(b);
    gone!.alive = false;
    rollCall(b);
    expect(near!.rally).toMatchObject({ x: 10, y: 10 });
    expect(far!.rally).toEqual(b.muster); // the rest are called in to the hideout
    Object.assign(near!, P(12, 10));
    rollCall(b);
    expect(near!.alerted).toBe(true);
  });

  it(`down to ${LAST_STAND * 100}% of its people, everyone left goes to the hideout`, () => {
    const spots = [
      P(5, 5),
      P(10, 5),
      P(15, 5),
      P(20, 5),
      P(25, 15),
      P(30, 15),
      P(35, 15),
      P(5, 15),
    ];
    const b = setup(field(), P(2, 18), spots);
    b.muster = P(20, 10);
    const es = enemies(b);
    es.slice(0, 6).forEach((e) => (e.alive = false));
    rollCall(b);
    for (const e of es.slice(6)) expect(e.rally).toEqual(b.muster);
  });
});

describe("crouching", () => {
  it("a thrall facing the team over low cover ends its turn crouched behind it", () => {
    const m = field();
    setTile(m, 11, 10, 0, T.LOW, "crate");
    const b = setup(m, P(2, 10), [P(12, 10)], { night: false });
    const a = agents(b)[0]!;
    Object.assign(a, { concealed: false, ammo: 0, overwatch: false });
    const t = enemies(b)[0]!;
    Object.assign(t, { alerted: true, post: P(12, 10) }); // it holds there
    enemyTurn(b);
    expect(t).toMatchObject(P(12, 10));
    expect(t.crouched).toBe(true);
  });

  it("crouched with nobody in sight, a thrall stands to move", () => {
    const b = setup(field(), P(2, 10), [P(30, 10)]);
    const t = enemies(b)[0]!;
    t.crouched = true;
    enemyTurn(b);
    expect(t.crouched).toBe(false);
  });
});
