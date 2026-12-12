// A defence on the battlescape (docs/design/levels.md, Defence): our base,
// its staff running for the roof, the purge fires lit, a captive that stays.
import { describe, expect, it } from "vitest";
import { agents, DEFAULT_OPTIONS, enemies, type Battle } from "./battle";
import { newSkirmish } from "./setup";
import { generateMap } from "./map/mapgen";
import { checkEnd, endTurn } from "./turns";
import { carriedOut, staffOut } from "./defence";
import { PERFECTI_SAMPLE } from "../data/equipment";
import { idx } from "./map/map";

const ROOMS = [
  { kind: "storage", floor: -1, slot: 0 },
  { kind: "fusion", floor: -1, slot: 1 },
  { kind: "containment", floor: -1, slot: 4 },
  { kind: "sigint", floor: 1, slot: 3 },
  { kind: "quarters", floor: 0, slot: 3 },
  { kind: "lab", floor: 0, slot: 5 },
  { kind: "workshop", floor: 1, slot: 5 },
];

function base(waves?: number, sample = false): Battle {
  const map = generateMap({
    setting: "urban",
    size: "den",
    seed: 3,
    thralls: 0,
    vampires: 0,
    base: { rooms: ROOMS },
  });
  return newSkirmish(map, 3, {
    ...DEFAULT_OPTIONS,
    arrival: "jet",
    night: true,
    defence: {
      staff: [
        { name: "Dr Rossi", role: "scientist" },
        { name: "Ing. Bassi", role: "engineer" },
        { name: "Sr. Paola", role: "analyst" },
      ],
      captive: true,
      ...(waves ? { waves } : {}),
      ...(sample ? { sample: true } : {}),
    },
  });
}

describe("a defence", () => {
  it("the fall: the Perfecti Sample lies in the laboratory, and is out only in the hands of an operator who got out", () => {
    const b = base(undefined, true);
    const lab = b.map.baseRooms!.find((r) => r.kind === "lab")!;
    const f = b.floor.find((x) => x.item === PERFECTI_SAMPLE)!;
    expect(f.z).toBe(lab.z);
    expect(f.x >= lab.x0 && f.x <= lab.x1 && f.y >= lab.y0 && f.y <= lab.y1).toBe(true);
    expect(carriedOut(b, PERFECTI_SAMPLE)).toBe(false);
    const a = agents(b)[0]!;
    b.floor = b.floor.filter((x) => x !== f);
    a.gear.stowed.push({ item: PERFECTI_SAMPLE, in: "pack", x: 0, y: 0 });
    expect(carriedOut(b, PERFECTI_SAMPLE)).toBe(false); // still inside
    a.evacuated = true;
    expect(carriedOut(b, PERFECTI_SAMPLE)).toBe(true);
    a.alive = false;
    expect(carriedOut(b, PERFECTI_SAMPLE)).toBe(false);
    expect(base(3).floor.some((x) => x.item === PERFECTI_SAMPLE)).toBe(false); // an assault: none
  });

  it("the team in the core and lobby; the staff in their rooms; a captive in containment; the purge alight", () => {
    const b = base(3);
    const lab = b.map.baseRooms!.find((r) => r.kind === "lab")!;
    const sci = b.units.find((u) => u.name === "Dr Rossi")!;
    expect(sci).toMatchObject({ kind: "staff", side: "neutral", prey: true, z: lab.z });
    expect(sci.x >= lab.x0 && sci.x <= lab.x1 && sci.y >= lab.y0 && sci.y <= lab.y1).toBe(true);
    const cap = b.units.find((u) => u.held)!;
    expect(cap).toMatchObject({ kind: "vampire", side: "neutral" });
    expect(enemies(b)).not.toContain(cap);
    for (const kind of ["fusion", "sigint"]) {
      const r = b.map.baseRooms!.find((x) => x.kind === kind)!;
      let burning = 0;
      for (let y = r.y0; y <= r.y1; y++)
        for (let x = r.x0; x <= r.x1; x++) if (b.fire[idx(b.map, x, y, r.z)]) burning++;
      expect(burning, kind).toBeGreaterThan(0);
    }
    expect(agents(b).every((a) => !a.concealed)).toBe(true);
    expect(b.map.lz.every((p) => p.z > b.map.ground)).toBe(true); // the helipad, on the roof
  });

  it("the staff run for the roof and get out by the helipad", () => {
    const b = base(30);
    // Nobody comes for them in this test.
    b.waves!.entries = [];
    for (let t = 0; t < 16 && staffOut(b).out < staffOut(b).of; t++) {
      endTurn(b);
      for (const a of agents(b)) a.hp = a.maxHp; // the fires
    }
    expect(staffOut(b)).toMatchObject({ out: 3, of: 3 });
  });

  it("the staff move every turn, an operator in their way or not (the way round, or as near as they can)", () => {
    const b = base(30);
    b.waves!.entries = [];
    const staff = b.units.filter((u) => u.kind === "staff");
    // An operator on the stairs, as when they hold them: on the scientist's way up, a few tiles along.
    const sci = staff[0]!;
    const before = { x: sci.x, y: sci.y, z: sci.z };
    const probe = structuredClone(b);
    endTurn(probe);
    const way = probe.units.find((u) => u.id === sci.id)!;
    const op = agents(b)[0]!;
    Object.assign(op, { x: way.x, y: way.y, z: way.z });
    for (let t = 0; t < 16 && staffOut(b).out < staffOut(b).of; t++) {
      const at = staff.map((u) => `${u.x},${u.y},${u.z}`);
      endTurn(b);
      for (const a of agents(b)) a.hp = a.maxHp; // the fires
      staff.forEach((u, i) => {
        if (!u.evacuated) expect(`${u.x},${u.y},${u.z}`, `${u.name}, turn ${t}`).not.toBe(at[i]);
      });
    }
    expect(before).not.toEqual({ x: sci.x, y: sci.y, z: sci.z });
    expect(staffOut(b)).toMatchObject({ out: 3, of: 3 });
  });

  it("held when the last wave is beaten; doomed, only the roof ends it", () => {
    const b = base(2);
    b.waves!.sent = 2;
    for (const e of enemies(b)) e.alive = false;
    checkEnd(b);
    expect(b.result).toBe("won");
    const doomed = base();
    expect(doomed.defence!.doomed).toBe(true);
    doomed.waves!.sent = 50;
    checkEnd(doomed);
    expect(doomed.result).toBeNull();
    for (const a of agents(doomed)) a.evacuated = true;
    checkEnd(doomed);
    expect(doomed.result).toBe("aborted");
  });
});
