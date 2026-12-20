import { describe, expect, it } from "vitest";
import { E, emptyMap, setEdge, setTile, T, type BattleMap, type Pt3 } from "./map/map";
import { distance, type WeaponId } from "./rules";
import {
  agents,
  DEFAULT_OPTIONS,
  enemies,
  sees,
  seenTiles,
  type Battle,
  type SkirmishOptions,
  type Unit,
} from "./battle";
import { commandFace, commandMove, commandShoot } from "./commands";
import { endTurn } from "./turns";
import { newSkirmish } from "./setup";
import { face, LOUD, noise, rehide, reveal, walk } from "./movement";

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

  it("an enemy remembers where it heard the team; a crouched agent is heard only next to it", () => {
    const b = setup(field(), P(2, 10), [{ p: P(10, 10), side: "thrall" }]);
    const a = agents(b)[0]!;
    const t = enemies(b)[0]!;
    t.facing = 0; // its back to the agent
    a.crouched = true;
    walk(b, a, [P(2, 10), P(7, 10)]);
    expect(t.heard).toBeUndefined();
    a.crouched = false;
    walk(b, a, [P(7, 10), P(8, 10)]);
    expect(t.heard).toMatchObject(P(8, 10));
  });

  it("gunfire wakes every pod that hears it, further the harder the difficulty", () => {
    const at = 1 + Math.round((LOUD.novice + LOUD.inquisitor) / 2); // past novice's reach, within inquisitor's
    for (const [difficulty, woken] of [
      ["novice", false],
      ["inquisitor", true],
    ] as const) {
      const b = setup(field(40), P(1, 10), [{ p: P(at, 10), side: "thrall" }], { difficulty });
      noise(b, P(1, 10), agents(b)[0]);
      expect(enemies(b)[0]!.alerted).toBe(woken);
    }
  });
});

describe("each operative's concealment", () => {
  it("everyone goes in concealed, in tactical kit too", () => {
    const b = setup(field(), P(5, 10), [{ p: P(15, 10), side: "thrall" }], {
      kit: "tactical",
    });
    expect(agents(b).every((a) => a.concealed)).toBe(true);
  });

  it("a knife from concealment is a takedown: a thrall dies of it, silently", () => {
    const b = setup(field(), P(5, 10), [
      { p: P(6, 10), side: "thrall" },
      { p: P(8, 12), side: "thrall" },
    ]);
    const a = agents(b)[0]!;
    const [t, mate] = enemies(b) as [Unit, Unit];
    expect(t.pod).toBe(mate.pod);
    t.facing = 0; // its back to the agent
    mate.facing = 0;
    Object.assign(a, { weapon: "knife", tu: 80 });
    face(a, t);
    expect(Array.isArray(commandShoot(b, a, t))).toBe(true);
    expect(t.alive).toBe(false);
    expect(a.concealed).toBe(true);
    expect(mate.alerted).toBe(false);
  });

  it("a knife held for reactions takes the thrall that steps next to it", () => {
    const m = field();
    // The agent waits round a corner: a wall between it and the thrall's way until the last step.
    for (let y = 0; y < 10; y++) setEdge(m, 5, y, 0, 1, 0, E.WALL);
    const b = setup(m, P(5, 10), [{ p: P(6, 4), side: "thrall" }]);
    const a = agents(b)[0]!;
    const t = enemies(b)[0]!;
    Object.assign(a, { weapon: "knife", tu: 80, facing: Math.PI / 2 });
    a.overwatch = true;
    walk(b, t, [P(6, 4), P(6, 14)]);
    expect(t.alive).toBe(false);
    expect(t.y).toBeLessThanOrEqual(11);
    expect(a.concealed).toBe(true);
  });

  it("hidden again once the pod that found it is dead, or after two turns unseen", () => {
    const b = setup(field(), P(2, 10), [{ p: P(17, 10), side: "thrall" }]);
    const a = agents(b)[0]!;
    const t = enemies(b)[0]!;
    reveal(b, a, [t.pod]);
    expect(a.concealed).toBe(false);
    t.alive = false;
    expect(rehide(b)).toHaveLength(1);
    expect(a.concealed).toBe(true);

    const c = setup(field(), P(2, 10), [{ p: P(17, 10), side: "thrall" }]);
    const ca = agents(c)[0]!;
    const ct = enemies(c)[0]!;
    ct.post = P(17, 10); // it stays put, looking away
    ct.facing = 0;
    ca.ammo = 0;
    reveal(c, ca, [ct.pod]);
    endTurn(c); // turn 2
    endTurn(c); // turn 3
    expect(ca.concealed).toBe(false);
    endTurn(c); // turn 4: two whole turns unseen
    expect(ca.concealed).toBe(true);
  });
});

describe("behaviour", () => {
  it("a pod on guard that sees and hears nothing stands down after two turns", () => {
    // 28 tiles apart: out of its sight however it turns as it looks about.
    const b = setup(field(40), P(2, 10), [{ p: P(30, 10), side: "thrall" }]);
    const t = enemies(b)[0]!;
    const a = agents(b)[0]!;
    Object.assign(t, { alerted: true, alertTurn: 1 }); // on guard, knowing nothing
    t.post = P(30, 10); // it holds where it is, looking away
    t.facing = 0;
    a.ammo = 0;
    expect(t.alerted).toBe(true);
    endTurn(b); // its turn 1: on guard
    expect(t.alerted).toBe(true);
    endTurn(b); // its turn 2: nothing seen or heard for two turns, it stands down
    expect(t.alerted).toBe(false);
    expect(a.concealed).toBe(true);
  });

  it("a silent kill seen is no secret: the one who sees it is alerted and goes to look", () => {
    const b = setup(field(), P(5, 10), [
      { p: P(6, 10), side: "thrall" },
      { p: P(12, 10), side: "thrall" },
    ]);
    const a = agents(b)[0]!;
    const [t, mate] = enemies(b) as [Unit, Unit];
    t.facing = 0;
    mate.facing = Math.PI; // looking back at it
    a.facing = 0;
    Object.assign(a, { weapon: "knife", tu: 80 });
    commandShoot(b, a, t);
    expect(t.alive).toBe(false);
    expect(mate.alerted).toBe(true);
    expect(mate.suspect).toMatchObject({ x: 6, y: 10 });
  });

  it("gunfire wakes familiars, but only thralls go to look", () => {
    const b = setup(field(40), P(1, 10), [
      { p: P(15, 4), side: "thrall" },
      { p: P(15, 16), side: "thrall" },
    ]);
    const [f, t] = enemies(b) as [Unit, Unit];
    f.tier = "familiar";
    t.tier = "thrall";
    noise(b, P(1, 10), agents(b)[0]);
    expect(f.alerted && t.alerted).toBe(true);
    expect(f.suspect).toBeUndefined();
    expect(t.suspect).toMatchObject({ x: 1, y: 10 });
  });

  it("an unaware thrall goes to see what it heard, without waking anyone", () => {
    const b = setup(field(), P(2, 10), [{ p: P(12, 10), side: "thrall" }]);
    const a = agents(b)[0]!;
    const t = enemies(b)[0]!;
    t.facing = 0; // away
    a.ammo = 0;
    walk(b, a, [P(2, 10), P(9, 10)]); // heard from 3 tiles behind it
    expect(t.heard).toBeDefined();
    Object.assign(a, { x: 2, y: 2 }); // slips away, out of the way it will come
    const at = t.x;
    endTurn(b);
    expect(t.alerted).toBe(false);
    expect(t.x).toBeLessThan(at);
  });

  it("a feral hurt below 30% with an agent watching falls back out of sight", () => {
    const m = field();
    // A wall to hide behind, south of the feral.
    for (let x = 8; x < 14; x++) setEdge(m, x, 12, 0, 0, 1, E.WALL);
    const b = setup(m, P(4, 10), [{ p: P(10, 10), side: "vampire" }], { night: true });
    const a = agents(b)[0]!;
    const v = enemies(b)[0]!;
    Object.assign(v, { tier: "feral", feral: true, weapon: "claws", hp: 6, alerted: true });
    reveal(b, a, [v.pod]);
    a.ammo = 0;
    const ev = endTurn(b);
    expect(ev.some((e) => e.kind === "status" && e.text === "Falls back")).toBe(true);
    expect(distance(v, a)).toBeGreaterThan(6);
  });
});

describe("creeping up", () => {
  it("a crouched agent comes up behind a thrall unnoticed and takes it down", () => {
    const b = setup(field(), P(2, 10), [{ p: P(8, 10), side: "thrall" }]);
    const a = agents(b)[0]!;
    const t = enemies(b)[0]!;
    t.facing = 0; // away from the agent
    Object.assign(a, { weapon: "knife", tu: 80, crouched: true });
    commandMove(b, a, P(7, 10));
    expect(a.concealed).toBe(true);
    commandShoot(b, a, t);
    expect(t.alive).toBe(false);
    expect(a.concealed).toBe(true);
  });
});

describe("the right tool, and the wrong one", () => {
  const takedown = (weapon: WeaponId, side: "thrall" | "vampire") => {
    const b = setup(field(), P(5, 10), [{ p: P(6, 10), side }], { night: true });
    const a = agents(b)[0]!;
    const t = enemies(b)[0]!;
    t.facing = 0; // its back to the agent
    Object.assign(a, { weapon, tu: 80 });
    commandShoot(b, a, t);
    return t;
  };

  it("any blade from concealment kills a person", () => {
    expect(takedown("knife", "thrall").alive).toBe(false);
    expect(takedown("coated-knife", "thrall").alive).toBe(false);
  });

  it("a plain blade only wounds a vampire; a coated one drops it for good", () => {
    const plain = takedown("knife", "vampire");
    expect(plain.torpor).toBe(0);
    expect(plain.hp).toBeLessThan(plain.maxHp);
    const coated = takedown("coated-knife", "vampire");
    expect(coated.torpor).toBeGreaterThan(0);
    expect(coated.doomed).toBe(true);
  });
});
