import { describe, expect, it } from "vitest";
import { emptyMap, setTile, T, type BattleMap, type Pt3 } from "./map/map";
import { agents, DEFAULT_OPTIONS, enemies, type SkirmishOptions } from "./battle";
import { checkEnd, endTurn } from "./turns";
import { HORDE_WAVES, WAVE_SIZE } from "./waves";
import { commandEvacuate, commandFree, commandMove, prisonerInReach } from "./commands";
import { newSkirmish } from "./setup";
import { battleOutcome, lootShare } from "./campaign";

const P = (x: number, y: number, z = 0): Pt3 => ({ x, y, z });

function field(): BattleMap {
  const m = emptyMap(20, 20, 2, 0, "urban", 1);
  for (let y = 0; y < 20; y++)
    for (let x = 0; x < 20; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
  m.lz = [];
  for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) m.lz.push(P(x, y));
  m.spawns = [
    { ...P(15, 15), side: "vampire" },
    { ...P(16, 16), side: "thrall" },
  ];
  return m;
}

const make = (o: Partial<SkirmishOptions>) =>
  newSkirmish(field(), 4, { ...DEFAULT_OPTIONS, arrival: "jet", night: false, ...o });

describe("objectives", () => {
  it("a helicopter drops the team and leaves: nothing of it on the map", () => {
    const b = make({ arrival: "helicopter" });
    expect(b.units.filter((u) => u.side === "agent").every((u) => u.kind === "agent")).toBe(true);
  });

  it("loot: picked up by walking over it; a win brings the lot, a withdrawal only what's carried out", () => {
    const b = make({ arrival: "jet", loot: 2 });
    expect(b.loot).toHaveLength(2);
    const a = agents(b)[0]!;
    const crate = b.loot[0]!;
    a.x = crate.x - 1;
    a.y = crate.y;
    a.z = crate.z;
    a.tu = 200;
    // Make room: walk onto the crate.
    expect(commandMove(b, a, P(crate.x, crate.y, crate.z))).not.toBeTypeOf("string");
    expect(a.carrying).toBe(true);
    expect(crate.by).toBe(a.id);
    b.result = "aborted";
    expect(lootShare(b)).toBe(0);
    a.evacuated = true;
    expect(lootShare(b)).toBe(0.5);
    // Won by getting out (a rescue) with the enemy still about: only what was carried out.
    b.result = "won";
    expect(lootShare(b)).toBe(0.5);
    // The field held (no enemy left standing): all of it.
    for (const e of b.units.filter((u) => u.side === "enemy")) e.alive = false;
    expect(lootShare(b)).toBe(1);
    for (const e of b.units.filter((u) => u.side === "enemy")) e.alive = true;
    // A carrier who dies drops it.
    a.alive = false;
    expect(lootShare(b)).toBe(0);
  });

  it("a rescue: free the prisoner, who then moves with the team and must get out", () => {
    const b = make({ arrival: "jet", hostage: true });
    const h = b.units.find((u) => u.kind === "hostage")!;
    expect(h.side).toBe("neutral");
    const a = agents(b)[0]!;
    Object.assign(a, { x: h.x - 1, y: h.y, z: h.z });
    if (prisonerInReach(b, a) !== h) Object.assign(a, { x: h.x, y: h.y - 1 });
    expect(prisonerInReach(b, a)).toBe(h);
    expect(commandFree(b, a, h)).not.toBeTypeOf("string");
    expect(h.side).toBe("agent");
    expect(agents(b)).toContain(h);
    expect(battleOutcome(b).hostage).toBe("lost"); // not out yet
    Object.assign(h, b.map.lz[0], { tu: 20 });
    commandEvacuate(b, h);
    expect(battleOutcome(b).hostage).toBe("saved");
  });

  it("a rescue: a guard never leaves the prisoner; killing everyone doesn't end it: getting them out does", () => {
    const b = make({ arrival: "jet", hostage: true, night: true });
    const h = b.units.find((u) => u.kind === "hostage")!;
    const guard = b.units.find((u) => u.post)!;
    expect(guard).toBeDefined();
    expect(Math.max(Math.abs(guard.x - h.x), Math.abs(guard.y - h.y))).toBeLessThanOrEqual(6);
    // Alerted, with the team far off, for several turns: it holds its post.
    const at = { x: guard.x, y: guard.y };
    guard.alerted = true;
    for (let t = 0; t < 4; t++) endTurn(b);
    expect(h.alive).toBe(true); // it won't shoot through its own prisoner
    expect(Math.max(Math.abs(guard.x - at.x), Math.abs(guard.y - at.y))).toBeLessThanOrEqual(1);
    // Every enemy dead, the prisoner still bound: not over, and not saved.
    for (const e of enemies(b)) e.alive = false;
    checkEnd(b);
    expect(b.result).toBeNull();
    // The team leaves without them: they're lost, and it's a withdrawal.
    for (const a of agents(b)) a.evacuated = true;
    checkEnd(b);
    expect(b.result).toBe("aborted");
    expect(battleOutcome(b).hostage).toBe("lost");
  });

  it("a rescue's waves: from the edges once a prisoner is cut loose, every other turn, hunting the team", () => {
    const b = make({ arrival: "jet", hostage: true, hostages: 2, night: true });
    expect(b.units.filter((u) => u.kind === "hostage")).toHaveLength(2);
    expect(b.waves!.entries.length).toBeGreaterThan(0);
    for (const e of b.waves!.entries)
      expect(e.x === 0 || e.y === 0 || e.x === 19 || e.y === 19).toBe(true);
    // Nothing comes before.
    const before = b.units.length;
    endTurn(b);
    expect(b.units.length).toBe(before);
    const h = b.units.find((u) => u.kind === "hostage")!;
    const a = agents(b)[0]!;
    Object.assign(a, { x: h.x - 1, y: h.y, z: h.z, tu: 100 });
    if (prisonerInReach(b, a) !== h) Object.assign(a, { x: h.x, y: h.y - 1 });
    commandFree(b, a, h);
    const ev = endTurn(b);
    expect(ev.some((e) => e.kind === "status" && e.text === "Reinforcements")).toBe(true);
    const wave = b.units.filter((u) => u.wave);
    expect(wave.length).toBe(WAVE_SIZE.inquisitor);
    expect(wave.every((u) => u.alerted)).toBe(true);
    // The next comes two turns after.
    const n = b.units.length;
    endTurn(b);
    expect(b.units.length).toBe(n);
    endTurn(b);
    expect(b.units.filter((u) => u.wave).length).toBeGreaterThan(wave.length);
  });

  it("an escape: the team starts concealed in the alley; the waves sweep the way out; out is a win", () => {
    const m = field();
    m.spawns = [];
    m.start = [P(16, 16), P(16, 15)];
    const b = newSkirmish(m, 4, {
      ...DEFAULT_OPTIONS,
      kit: "plainclothes",
      arrival: "jet",
      escape: true,
    });
    const team = agents(b);
    expect(team[0]).toMatchObject({ x: 16, y: 16, concealed: true });
    expect(b.escape).toBe(true);
    const ev = endTurn(b);
    expect(ev.some((e) => e.kind === "status" && e.text === "Reinforcements")).toBe(true);
    // They don't know where the team is: none makes straight for it (unless one walked into sight
    // of it, and the team is no longer hidden).
    for (const w of b.units.filter((u) => u.wave))
      if (w.suspect && team.every((a) => a.concealed))
        expect(team.some((a) => a.x === w.suspect!.x && a.y === w.suspect!.y)).toBe(false);
    expect(b.result).toBeNull();
    for (const a of agents(b)) a.evacuated = true;
    checkEnd(b);
    expect(b.result).toBe("won");
  });

  it("a horde: a set number of growing waves, the town's people their prey; held when the last is beaten", () => {
    const m = field();
    m.spawns = [{ ...P(10, 10), side: "civilian" }];
    const b = newSkirmish(m, 4, {
      ...DEFAULT_OPTIONS,
      arrival: "jet",
      horde: true,
      night: true,
      difficulty: "novice",
    });
    expect(b.horde).toBe(true);
    const civ = b.units.find((u) => u.kind === "civilian")!;
    expect(civ.prey).toBe(true);
    expect(b.waves!.total).toBe(HORDE_WAVES.novice);
    const sizes: number[] = [];
    for (let t = 0; t < 12 && !b.result; t++) {
      const before = b.units.filter((u) => u.wave).length;
      endTurn(b);
      const now = b.units.filter((u) => u.wave).length;
      if (now > before) sizes.push(now - before);
      // Our side holds: whatever came in falls at once (the test isn't about the fight).
      for (const e of enemies(b)) e.alive = false;
      for (const a of agents(b)) Object.assign(a, { hp: a.maxHp });
      checkEnd(b);
    }
    expect(sizes).toHaveLength(HORDE_WAVES.novice);
    expect(sizes.at(-1)!).toBeGreaterThan(sizes[0]!);
    expect(b.result).toBe("won");
  });
});
