import { describe, expect, it } from "vitest";
import { emptyMap, setTile, T, type BattleMap, type Pt3 } from "./map/map";
import { agents, DEFAULT_OPTIONS } from "./battle";
import { distance } from "./rules";
import { newSkirmish } from "./setup";
import { enemyTurn } from "./ai";
import { sendWave } from "./waves";

const P = (x: number, y: number, z = 0): Pt3 => ({ x, y, z });

/** A town square 40 wide: the team up the west side behind a wall, the town's people in the far
 *  corner, waves from the south-west: the team is nearer, but out of sight. */
function town(): BattleMap {
  const m = emptyMap(40, 40, 1, 0, "urban", 1);
  for (let y = 0; y < 40; y++)
    for (let x = 0; x < 40; x++) setTile(m, x, y, 0, T.FLOOR, "pavement");
  for (let x = 0; x < 12; x++) setTile(m, x, 22, 0, T.WALL, "brick");
  m.lz = [P(2, 14), P(3, 14), P(2, 15), P(3, 15)];
  m.spawns = [P(36, 36), P(37, 36), P(36, 37)].map((p) => ({ ...p, side: "civilian" as const }));
  return m;
}

describe("a feeding party (the horde's waves)", () => {
  it("goes through the town after its people, familiars too, rather than waiting where it came in", () => {
    const m = town();
    const b = newSkirmish(m, 1, { ...DEFAULT_OPTIONS, arrival: "jet", horde: true, night: true });
    b.waves!.entries = [P(2, 30)];
    b.waves!.next = b.turn;
    for (const a of agents(b)) a.concealed = false; // the house knows where the team is
    sendWave(b);
    const wave = b.units.filter((u) => u.wave);
    expect(wave.some((u) => u.tier === "familiar")).toBe(true);
    const people = b.units.filter((u) => u.prey);
    const toPeople = () => wave.map((u) => Math.min(...people.map((c) => distance(u, c))));
    const before = toPeople();
    for (let turn = 0; turn < 3; turn++) {
      for (const u of wave) u.tu = u.maxTu;
      enemyTurn(b);
    }
    const after = toPeople();
    // Every one of them closed on the town's people, not on the team behind the wall.
    after.forEach((d, i) => expect(d).toBeLessThan(before[i]! - 8));
    const team = agents(b);
    for (const u of wave)
      expect(Math.min(...team.map((a) => distance(u, a)))).toBeGreaterThan(
        Math.min(...people.map((c) => distance(u, c))),
      );
  });

  it("one that sees the town's people goes for them, rather than standing on watch", () => {
    const m = town();
    const b = newSkirmish(m, 2, { ...DEFAULT_OPTIONS, arrival: "jet", horde: true, night: true });
    const victim = b.units.find((u) => u.prey)!;
    b.waves!.entries = [P(victim.x - 5, victim.y)];
    b.waves!.next = b.turn;
    sendWave(b);
    const hp = victim.hp;
    const ev = enemyTurn(b);
    const atVictim = ev.filter(
      (e) =>
        e.kind === "shot" && e.target !== undefined && b.units.find((u) => u.id === e.target)?.prey,
    );
    expect(atVictim.length).toBeGreaterThan(0);
    expect(victim.hp < hp || !victim.alive).toBe(true);
  });
});
