import { describe, expect, it } from "vitest";
import { E, emptyMap, idx, setEdge, setTile, T, type BattleMap, type Pt3 } from "./map/map";
import { agents, DEFAULT_OPTIONS, DRONE, enemies, sees, type Battle, type Unit } from "./battle";
import { newSkirmish } from "./setup";
import { commandMove, commandShoot } from "./commands";
import { endTurn } from "./turns";
import { fromIdx, reach } from "./movement";
import { generateMap } from "./map/mapgen";
import { commandLaunch, DRONE_ONLY, launchBlocker, launchTiles } from "./drones";
import { battleOutcome } from "./campaign";
import { stowAnywhere } from "../sim/people/inventory";

const P = (x: number, y: number, z = 0): Pt3 => ({ x, y, z });

/** A yard 20 × 20 under the open sky (a level of air over it), a wall across it at x = 10 with no
 *  gap, and a closed room in the corner (a roof over it, a shut door). */
function yard(): BattleMap {
  const m = emptyMap(20, 20, 2, 0, "urban", 1);
  for (let y = 0; y < 20; y++)
    for (let x = 0; x < 20; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
  for (let y = 0; y < 20; y++) setEdge(m, 9, y, 0, 1, 0, E.WALL, "brick");
  // The room: x 0–3, y 16–19, walls round it, a shut door north, a roof.
  for (let x = 0; x <= 3; x++) setEdge(m, x, 16, 0, 0, -1, x === 1 ? E.SHUT : E.WALL, "brick");
  for (let y = 16; y <= 19; y++) setEdge(m, 3, y, 0, 1, 0, E.WALL, "brick");
  for (let y = 16; y <= 19; y++)
    for (let x = 0; x <= 3; x++) setTile(m, x, y, 1, T.FLOOR, "concrete");
  m.lz = Array.from({ length: 9 }, () => P(2, 2));
  return m;
}

/** One operative at (5, 5) with UAS goggles on and a recon and an FPV drone in the pockets, a
 *  thrall at `foe`. */
function setup(foe: Pt3 = P(15, 5), night = false): { b: Battle; op: Unit; foe: Unit } {
  const m = yard();
  m.spawns = [{ ...foe, side: "thrall" as const }];
  const b = newSkirmish(m, 5, { ...DEFAULT_OPTIONS, night, moon: 0 });
  b.units = b.units.filter((u, i) => u.side !== "agent" || i === 0);
  const op = agents(b)[0]!;
  Object.assign(op, P(5, 5), { tu: 80, maxTu: 80 });
  op.gear.stowed = [];
  op.gear.head = "uas-goggles";
  stowAnywhere(op.gear, "recon-drone");
  stowAnywhere(op.gear, "fpv-drone");
  const e = enemies(b)[0]!;
  Object.assign(e, { hp: 200, maxHp: 200, facing: Math.PI });
  return { b, op, foe: e };
}

const drones = (b: Battle) => b.units.filter((u) => u.kind === "drone");

describe("drones", () => {
  it("launch onto a free tile beside the operative, as a unit of ours with its own TU", () => {
    const { b, op } = setup();
    // Flown through UAS goggles: without them, no launch.
    delete op.gear.head;
    expect(launchBlocker(b, op, P(6, 5), "recon-drone")).toBe("Needs DJI FPV Goggles");
    op.gear.head = "uas-goggles";
    expect(launchBlocker(b, op, P(8, 5), "recon-drone")).toMatch(/beside/);
    const tu = op.tu;
    const res = commandLaunch(b, op, P(6, 5), "recon-drone");
    expect(res).not.toBeTypeOf("string");
    const [d] = drones(b);
    expect(d).toMatchObject({ side: "agent", drone: "recon", x: 6, y: 5, z: 0, tu: DRONE.tu });
    expect(op.tu).toBeLessThanOrEqual(tu - DRONE.launch);
    expect(op.gear.stowed.some((x) => x.item === "recon-drone")).toBe(false);
    expect(agents(b)).toContain(d);
  });

  it("climb over what they can't fly through, for TU; never through a closed door or a roof", () => {
    // The thrall far off, out of its camera's reach (a drone that spots one stops, as anyone does).
    const { b, op } = setup(P(19, 19));
    commandLaunch(b, op, P(6, 5), "recon-drone");
    const d = drones(b)[0]!;
    d.tu = 200;
    const r = reach(b, d);
    const at = (p: Pt3) => r.cost.get(idx(b.map, p.x, p.y, p.z));
    // Past the wall only by going up a level and down again.
    expect(at(P(11, 5))).toBeGreaterThanOrEqual(2 * DRONE.climb);
    expect(at(P(6, 5, 1))).toBe(DRONE.climb);
    // Walking, nobody gets past it.
    expect(reach(b, { ...op, tu: 200 }).cost.has(idx(b.map, 11, 5, 0))).toBe(false);
    // The closed room: a shut door and a roof keep it out.
    expect(at(P(1, 17))).toBeUndefined();
    // It flies there and back down.
    expect(commandMove(b, d, P(11, 5))).not.toBeTypeOf("string");
    expect(d).toMatchObject({ x: 11, y: 5, z: 0 });
  });

  it("see in the dark with the thermal camera; never attack", () => {
    const { b, op, foe } = setup(P(13, 12), true);
    commandLaunch(b, op, P(6, 5), "recon-drone");
    const d = drones(b)[0]!;
    Object.assign(d, P(13, 2, 1));
    Object.assign(op, P(13, 1, 0));
    // Ten tiles off on a moonless night: the operative sees nothing, the drone sees the thrall.
    expect(sees(b, op, foe, foe)).toBe(false);
    expect(sees(b, d, foe, foe)).toBe(true);
    expect(commandShoot(b, d, foe)).toBe(DRONE_ONLY);
  });

  it("an FPV goes off on touching an enemy, like a Carl Gustav round", () => {
    const { b, op, foe } = setup(P(8, 8));
    commandLaunch(b, op, P(6, 6), "fpv-drone");
    const d = drones(b)[0]!;
    const hp = foe.hp;
    const res = commandMove(b, d, P(7, 7));
    expect(res).not.toBeTypeOf("string");
    expect(d.alive).toBe(false);
    expect((res as { kind: string }[]).some((e) => e.kind === "blast")).toBe(true);
    expect(foe.hp).toBeLessThan(hp);
    // Not recovered: it's gone.
    expect(battleOutcome({ ...b, result: "won" }).recovered).not.toContain("fpv-drone");
  });

  it("an FPV goes off at the end of its second turn wherever it is", () => {
    const { b, op } = setup(P(18, 18));
    commandLaunch(b, op, P(6, 5), "fpv-drone");
    const d = drones(b)[0]!;
    endTurn(b);
    expect(d.alive).toBe(true);
    const events = endTurn(b);
    expect(d.alive).toBe(false);
    expect(events.some((e) => e.kind === "blast")).toBe(true);
  });

  it("a recon drone flies to the end and is recovered, unless the fight is lost", () => {
    const { b, op } = setup();
    commandLaunch(b, op, P(6, 5), "recon-drone");
    expect(battleOutcome({ ...b, result: "aborted" }).recovered).toEqual(["recon-drone"]);
    expect(battleOutcome({ ...b, result: "won" }).recovered).toContain("recon-drone");
    expect(battleOutcome({ ...b, result: "lost" }).recovered).toEqual([]);
  });

  it("the enemy hunts and shoots a drone it has found, on a real map, without trouble", () => {
    for (const seed of [3, 11, 29]) {
      const m = generateMap({ setting: "urban", size: "den", seed, thralls: 4, vampires: 2 });
      const b = newSkirmish(m, seed, { ...DEFAULT_OPTIONS, night: true });
      const op = agents(b)[0]!;
      op.gear.stowed = [];
      op.gear.head = "uas-goggles";
      stowAnywhere(op.gear, "recon-drone");
      const p = launchTiles(b, op)[0]!;
      expect(commandLaunch(b, op, p, "recon-drone")).not.toBeTypeOf("string");
      const d = drones(b)[0]!;
      // Up a level if it can, and known to every pod.
      const up = reach(b, d);
      const air = [...up.cost.keys()].map((i) => fromIdx(b.map, i)).find((q) => q.z > d.z);
      if (air) commandMove(b, d, air);
      d.concealed = false;
      d.knownBy = [...new Set(enemies(b).map((e) => e.pod))];
      d.seenAt = { x: d.x, y: d.y, z: d.z };
      for (let t = 0; t < 6 && !b.result; t++) endTurn(b);
      expect(b.turn).toBeGreaterThan(1);
    }
  });
});
