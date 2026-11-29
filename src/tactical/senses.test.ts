import { describe, expect, it } from "vitest";
import { E, emptyMap, setEdge, setTile, T, type BattleMap, type Pt3 } from "./map/map";
import {
  agents,
  DEFAULT_OPTIONS,
  enemies,
  sees,
  seenTiles,
  type Battle,
  type SkirmishOptions,
} from "./battle";
import { commandFace } from "./commands";
import { endTurn } from "./turns";
import { newSkirmish } from "./setup";
import { face, noise, walk } from "./movement";

const P = (x: number, y: number, z = 0): Pt3 => ({ x, y, z });

/** An open floor, `w` wide (with an empty level above). */
function field(w = 20): BattleMap {
  const m = emptyMap(w, 20, 2, 0, "urban", 1);
  for (let y = 0; y < 20; y++) for (let x = 0; x < w; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
  return m;
}

function setup(
  m: BattleMap,
  agentAt: Pt3,
  foes: { p: Pt3; side: "thrall" | "vampire" }[],
  opts: Partial<SkirmishOptions> = {},
): Battle {
  m.spawns = foes.map((f) => ({ ...f.p, side: f.side }));
  m.lz = Array.from({ length: 9 }, () => agentAt);
  const b = newSkirmish(m, 5, { ...DEFAULT_OPTIONS, night: false, ...opts });
  b.units = b.units.filter((u) => u.side !== "agent" || u.id === "a0");
  Object.assign(b.units[0]!, agentAt);
  return b;
}

describe("sight: a cone ahead, a ring close by", () => {
  it("a thrall sees 45° ahead, as far as the difficulty says, and all round within 2", () => {
    const m = field(40);
    const at = (difficulty: "novice" | "inquisitor") => {
      const b = setup(m, P(14, 10), [{ p: P(1, 10), side: "thrall" }], { difficulty });
      const t = enemies(b)[0]!;
      t.facing = 0; // toward +x
      return { b, t };
    };
    const { b, t } = at("inquisitor");
    expect(sees(b, t, P(14, 10))).toBe(true); // 13 tiles ahead
    expect(sees(b, t, P(11, 15))).toBe(false); // 27° off: outside the 22.5° half-cone
    expect(sees(b, t, P(2, 11))).toBe(true); // close by, to the side
    expect(sees(b, t, P(0, 10))).toBe(true); // close by, behind
    t.x = 5;
    expect(sees(b, t, P(2, 10))).toBe(false); // behind, 3 off
    const n = at("novice");
    expect(sees(n.b, n.t, P(14, 10))).toBe(false); // novice thralls see 12
    expect(sees(n.b, n.t, P(12, 10))).toBe(true);
  });

  it("an agent sees 90° ahead; turning (free) sees elsewhere", () => {
    const b = setup(field(), P(5, 10), [{ p: P(10, 14), side: "thrall" }]);
    const a = agents(b)[0]!;
    a.facing = 0;
    expect(sees(b, a, P(10, 14))).toBe(true); // 39° off
    expect(sees(b, a, P(10, 16))).toBe(false); // 50° off
    expect(sees(b, a, P(1, 10))).toBe(false); // behind
    const tu = a.tu;
    expect(Array.isArray(commandFace(b, a, P(1, 10)))).toBe(true);
    expect(sees(b, a, P(1, 10))).toBe(true);
    expect(a.tu).toBe(tu);
  });

  it("the tiles a unit sees are its cone and the ring, short of walls", () => {
    const m = field();
    setEdge(m, 12, 10, 0, 1, 0, E.WALL);
    const b = setup(m, P(2, 2), [{ p: P(8, 10), side: "thrall" }]);
    const t = enemies(b)[0]!;
    t.facing = 0;
    const tiles = seenTiles(b, t);
    const has = (x: number, y: number) => tiles.some((p) => p.x === x && p.y === y);
    expect(has(12, 10)).toBe(true);
    expect(has(13, 10)).toBe(false); // behind the wall
    expect(has(7, 10)).toBe(true); // the ring
    expect(has(4, 10)).toBe(false); // behind
  });

  it("a blinded human sees only next to it, until its side's turn ends", () => {
    const b = setup(field(), P(5, 10), [{ p: P(10, 10), side: "thrall" }]);
    const t = enemies(b)[0]!;
    face(t, P(5, 10));
    expect(sees(b, t, P(5, 10))).toBe(true);
    t.blind = 1;
    expect(sees(b, t, P(5, 10))).toBe(false);
    expect(sees(b, t, P(9, 10))).toBe(true);
    agents(b)[0]!.ammo = 0; // no reaction fire to end it first
    endTurn(b);
    expect(t.blind).toBeUndefined();
  });
});

describe("hearing", () => {
  it("the team is shown where it heard someone it doesn't see, not who", () => {
    const b = setup(field(), P(5, 10), [{ p: P(8, 4), side: "thrall" }]);
    const a = agents(b)[0]!;
    const t = enemies(b)[0]!;
    a.facing = Math.PI / 2; // looking down +y, away from the thrall
    const ev = walk(b, t, [P(8, 4), P(8, 8)]);
    expect(ev).toContainEqual({ kind: "heard", at: P(8, 8) });
    expect(b.heard?.[t.id]).toEqual(P(8, 8));
    t.post = P(8, 8); // it stays put (and quiet) through the enemy's turn
    a.ammo = 0;
    endTurn(b);
    expect(b.heard?.[t.id]).toBeUndefined();
  });

  it("an enemy remembers where it heard the team; a sneaking agent is heard only next to it", () => {
    const b = setup(field(), P(2, 10), [{ p: P(10, 10), side: "thrall" }]);
    const a = agents(b)[0]!;
    const t = enemies(b)[0]!;
    t.facing = 0; // its back to the agent
    a.sneak = true;
    walk(b, a, [P(2, 10), P(7, 10)]);
    expect(t.heard).toBeUndefined();
    a.sneak = false;
    walk(b, a, [P(7, 10), P(8, 10)]);
    expect(t.heard).toMatchObject(P(8, 10));
  });

  it("gunfire wakes every pod that hears it: 20 tiles at novice, 25 at inquisitor", () => {
    for (const [difficulty, woken] of [
      ["novice", false],
      ["inquisitor", true],
    ] as const) {
      const b = setup(field(40), P(1, 10), [{ p: P(23, 10), side: "thrall" }], { difficulty });
      noise(b, P(1, 10), agents(b)[0]);
      expect(enemies(b)[0]!.alerted).toBe(woken);
    }
  });
});
