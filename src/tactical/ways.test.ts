// Each house's way of fighting (docs/design/tactical.md, House identities; ways.ts).
import { describe, expect, it } from "vitest";
import { emptyMap, setTile, T, type BattleMap, type Pt3 } from "./map/map";
import { agents, DEFAULT_OPTIONS, enemies, type Battle, type BattleEvent } from "./battle";
import { newSkirmish } from "./setup";
import { enemyTurn } from "./ai";
import { face, reveal } from "./movement";
import { distance, WEAPONS } from "./rules";
import { ITEMS, type ItemId } from "../data/equipment";

const P = (x: number, y: number, z = 0): Pt3 => ({ x, y, z });

function field(w = 44, h = 20): BattleMap {
  const m = emptyMap(w, h, 2, 0, "urban", 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
  return m;
}

/** One agent, known to every pod, out of ammunition (no reaction fire); the enemy's turn. */
function setup(
  bloodline: string,
  agentAt: Pt3,
  foes: Pt3[],
  side: "thrall" | "vampire" = "thrall",
  night = true,
): Battle {
  const m = field();
  m.spawns = foes.map((p) => ({ ...p, side }));
  m.lz = Array.from({ length: 9 }, () => agentAt);
  const b = newSkirmish(m, 5, {
    ...DEFAULT_OPTIONS,
    familiars: 0,
    feral: 0,
    night,
    bloodline,
  });
  b.units = b.units.filter((u) => u.side !== "agent" || u.id === "a0");
  const a = b.units[0]!;
  Object.assign(a, agentAt, { concealed: false, ammo: 0, overwatch: false });
  for (const e of enemies(b)) e.alerted = true;
  reveal(b, a, [...new Set(enemies(b).map((e) => e.pod))]);
  b.side = "enemy";
  return b;
}

const moved = (ev: BattleEvent[], id: string) => ev.some((e) => e.kind === "move" && e.unit === id);
const meanDistance = (b: Battle) => {
  const a = agents(b)[0]!;
  const es = enemies(b);
  return es.reduce((s, e) => s + distance(e, a), 0) / es.length;
};

function arm(b: Battle, weapon: keyof typeof WEAPONS) {
  const item = (Object.keys(ITEMS) as ItemId[]).find((x) => ITEMS[x].weapon === weapon)!;
  for (const e of enemies(b))
    Object.assign(e, { weapon, ammo: WEAPONS[weapon].clip, gear: { weapon: item, stowed: [] } });
}

describe("house ways", () => {
  it("the Jade Court lies in wait while the team is far; another house comes on", () => {
    const foes = [P(40, 9), P(40, 11)];
    const jade = setup("jade", P(2, 10), foes);
    const ev = enemyTurn(jade);
    for (const e of enemies(jade)) {
      expect(moved(ev, e.id)).toBe(false);
      expect(e.overwatch).toBe(true);
    }
    const ash = setup("ashgrove", P(2, 10), foes);
    const ev2 = enemyTurn(ash);
    expect(enemies(ash).every((e) => moved(ev2, e.id))).toBe(true);
  });

  it("the Jade Court comes on once the team is near", () => {
    const b = setup("jade", P(33, 10), [P(40, 9), P(40, 11)]);
    // Out of sight behind a wall, but within reach of the ambush.
    for (let y = 1; y < 20; y++) setTile(b.map, 36, y, 0, T.WALL, "brick");
    const ev = enemyTurn(b);
    expect(enemies(b).some((e) => moved(ev, e.id))).toBe(true);
  });

  it("the Sahel Brood's thralls close in further than a cautious house's", () => {
    const foes = [P(22, 6), P(22, 14), P(24, 10)];
    const sahel = setup("sahel", P(4, 10), foes);
    const other = setup("huaca", P(4, 10), foes); // no way of its own for thralls
    for (const b of [sahel, other]) {
      arm(b, "shotgun");
      for (const e of enemies(b)) face(e, agents(b)[0]!);
      // Crates to hide behind, a little way back from the agent.
      for (let y = 4; y < 17; y += 3) setTile(b.map, 16, y, 0, T.LOW, "crate");
    }
    enemyTurn(sahel);
    enemyTurn(other);
    expect(meanDistance(sahel)).toBeLessThan(meanDistance(other) - 3);
  });

  it("the Nullarbor Kin press on with no shot worth taking where another house waits", () => {
    const after = (house: string) => {
      // By day, in sight across open ground, too far for a pistol.
      const b = setup(house, P(4, 10), [P(22, 8), P(22, 12)], "thrall", false);
      arm(b, "pistol");
      for (const e of enemies(b)) face(e, agents(b)[0]!);
      enemyTurn(b);
      return meanDistance(b);
    };
    expect(after("nullarbor")).toBeLessThan(after("huaca") - 3);
  });

  it("a Huaca vampire pulls back hurt where another house's fights on", () => {
    for (const [house, falls] of [
      ["huaca", true],
      ["ashgrove", false],
    ] as const) {
      const b = setup(house, P(4, 10), [P(9, 10)], "vampire"); // near enough to be seen by night
      const v = enemies(b)[0]!;
      v.hp = Math.floor(v.maxHp * 0.45);
      const ev = enemyTurn(b);
      const fell = ev.some((e) => e.kind === "status" && e.text === "Falls back");
      expect(fell, house).toBe(falls);
    }
  });

  it("Carcassonne's thralls advance in bounds: half come on, half follow at half pace", () => {
    const b = setup("carcassonne", P(2, 10), [P(40, 9), P(40, 11)]);
    const start = enemies(b).map((e) => e.x);
    enemyTurn(b);
    const went = enemies(b)
      .map((e, k) => start[k]! - e.x)
      .sort((x, y) => x - y);
    expect(went[0]).toBeGreaterThan(0);
    expect(went[0]!).toBeLessThan(went[1]! * 0.75);
  });

  it("House Ashgrove spills round the sides, where another house bunches up", () => {
    const spread = (house: string) => {
      const b = setup(house, P(4, 10), [P(20, 9), P(20, 10), P(20, 11)], "thrall", false);
      arm(b, "rifle");
      // The house's way alone: at Novice a pod of three sends nobody round the side (squad.ts).
      b.difficulty = "novice";
      for (const e of enemies(b)) face(e, agents(b)[0]!);
      for (let y = 2; y < 19; y += 2) setTile(b.map, 12, y, 0, T.LOW, "crate");
      enemyTurn(b);
      const ys = enemies(b).map((e) => e.y);
      return Math.max(...ys) - Math.min(...ys);
    };
    expect(spread("ashgrove")).toBeGreaterThan(spread("huaca"));
  });
});
