// The squad controller and the difficulty's craft (docs/design/tactical.md, Two tiers; squad.ts).
import { describe, expect, it } from "vitest";
import { emptyMap, setTile, T, type BattleMap, type Pt3 } from "./map/map";
import { agents, DEFAULT_OPTIONS, enemies, type Battle, type BattleEvent } from "./battle";
import type { DifficultyId } from "../data/difficulty";
import { newSkirmish } from "./setup";
import { enemyTurn } from "./ai";
import { face, reveal } from "./movement";
import { WEAPONS } from "./rules";
import { ITEMS, type ItemId } from "../data/equipment";
import { attacksOn, jitter, newTurn, orderPod, ordersOf } from "./squad";

const P = (x: number, y: number, z = 0): Pt3 => ({ x, y, z });

function field(w = 44, h = 24): BattleMap {
  const m = emptyMap(w, h, 2, 0, "urban", 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
  return m;
}

/** `team` agents (out of ammunition: no reaction fire; tough: nobody falls), known to every pod;
 *  the enemy's turn, at `difficulty`. */
function setup(difficulty: DifficultyId, team: Pt3[], foes: Pt3[], m = field()): Battle {
  m.spawns = foes.map((p) => ({ ...p, side: "thrall" as const }));
  m.lz = Array.from({ length: 9 }, () => team[0]!);
  const b = newSkirmish(m, 5, {
    ...DEFAULT_OPTIONS,
    familiars: 0,
    feral: 0,
    night: false,
    bloodline: "huaca",
    difficulty,
  });
  const keep = team.map((_, k) => `a${k}`);
  b.units = b.units.filter((u) => u.side !== "agent" || keep.includes(u.id));
  team.forEach((p, k) => {
    const a = b.units.find((u) => u.id === `a${k}`)!;
    Object.assign(a, p, { concealed: false, ammo: 0, overwatch: false, hp: 999, maxHp: 999 });
  });
  for (const e of enemies(b)) e.alerted = true;
  for (const a of agents(b)) reveal(b, a, [...new Set(enemies(b).map((e) => e.pod))]);
  b.side = "enemy";
  return b;
}

function arm(b: Battle, weapon: keyof typeof WEAPONS) {
  const item = (Object.keys(ITEMS) as ItemId[]).find((x) => ITEMS[x].weapon === weapon)!;
  for (const e of enemies(b))
    Object.assign(e, { weapon, ammo: WEAPONS[weapon].clip, gear: { weapon: item, stowed: [] } });
}

/** A wall across the field at x = 14, so the pod hunts with nobody in sight. */
function walled(): BattleMap {
  const m = field();
  for (let y = 2; y < 22; y++) setTile(m, 14, y, 0, T.WALL, "brick");
  return m;
}

const status = (ev: BattleEvent[], text: string) =>
  ev.filter((e) => e.kind === "status" && e.text === text).length;

describe("squad controller", () => {
  it("at Inquisitor a pod of three sends one round the side, the rest cover; at Novice nobody goes", () => {
    const parts = (d: DifficultyId) => {
      const b = setup(d, [P(4, 12)], [P(30, 10), P(30, 12), P(31, 14)], walled());
      arm(b, "rifle");
      newTurn(b);
      orderPod(b, enemies(b), agents(b));
      return enemies(b).map((e) => ordersOf(b, e));
    };
    const inq = parts("inquisitor");
    expect(inq.filter((o) => o.part === "flank")).toHaveLength(1);
    expect(inq.filter((o) => o.part === "cover")).toHaveLength(2);
    // It heads for a point beside where the team was seen, not at it.
    const via = inq.find((o) => o.part === "flank")!.via!;
    expect(Math.abs(via.y - 12)).toBeGreaterThanOrEqual(4);
    expect(parts("novice").every((o) => o.part === "lead")).toBe(true);
    // Grand sends one from a pod of two.
    const b = setup("grand", [P(4, 12)], [P(30, 10), P(30, 14)], walled());
    arm(b, "rifle");
    newTurn(b);
    orderPod(b, enemies(b), agents(b));
    expect(enemies(b).filter((e) => ordersOf(b, e).part === "flank")).toHaveLength(1);
  });

  it("the flanker works out wider than the pod it leaves", () => {
    const b = setup("inquisitor", [P(4, 12)], [P(30, 10), P(30, 12), P(31, 14)], walled());
    arm(b, "rifle");
    enemyTurn(b);
    const es = enemies(b);
    const flanker = es.find((e) => ordersOf(b, e).part === "flank")!;
    const others = es.filter((e) => e !== flanker);
    const off = (e: { y: number }) => Math.abs(e.y - 12);
    expect(off(flanker)).toBeGreaterThan(Math.max(...others.map(off)));
  });

  it("at Novice the side spreads its fire: no more than two attacks on one operative a turn", () => {
    const b = setup("novice", [P(12, 11), P(12, 13)], [P(20, 9), P(20, 11), P(20, 13), P(20, 15)]);
    arm(b, "pistol");
    // Held at posts, so it's the choice of target alone.
    for (const e of enemies(b)) Object.assign(e, { post: { x: e.x, y: e.y, z: e.z } });
    for (const e of enemies(b)) face(e, agents(b)[0]!);
    enemyTurn(b);
    const [x, y] = agents(b);
    expect(attacksOn(b, x!)).toBeLessThanOrEqual(2);
    expect(attacksOn(b, y!)).toBeLessThanOrEqual(2);
    expect(attacksOn(b, x!) + attacksOn(b, y!)).toBeGreaterThan(0);
  });

  it("at Grand the guns pile on one operative", () => {
    const b = setup("grand", [P(12, 11), P(12, 13)], [P(20, 9), P(20, 11), P(20, 13), P(20, 15)]);
    arm(b, "pistol");
    // Held at posts, so it's the choice of target alone.
    for (const e of enemies(b)) Object.assign(e, { post: { x: e.x, y: e.y, z: e.z } });
    for (const e of enemies(b)) face(e, agents(b)[0]!);
    enemyTurn(b);
    const [x, y] = agents(b);
    expect(Math.max(attacksOn(b, x!), attacksOn(b, y!))).toBeGreaterThan(2);
  });

  it("telegraphs a flanker the team can see at Inquisitor, never at Grand", () => {
    const shown = (d: DifficultyId) => {
      const b = setup(d, [P(10, 12)], [P(22, 8), P(22, 12), P(23, 16)]);
      arm(b, "rifle");
      for (const e of enemies(b)) face(e, agents(b)[0]!);
      return status(enemyTurn(b), "Flanking");
    };
    expect(shown("inquisitor")).toBe(1);
    expect(shown("grand")).toBe(0);
  });

  it("misjudges steadily: the same question gets the same answer", () => {
    const b = setup("novice", [P(4, 12)], [P(30, 12)]);
    newTurn(b);
    expect(jitter(b, "x", 1)).toBe(jitter(b, "x", 1));
    expect(jitter(b, "x", 1)).not.toBe(jitter(b, "x", 2));
  });
});
