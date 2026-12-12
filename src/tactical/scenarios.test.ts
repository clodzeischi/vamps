// Behaviour scenarios (docs/design/tactical.md, Bots): a stealth bot and a
// loud bot through the same battles, with what happened counted. Run with
//   SCENARIOS=1 npx vitest run src/tactical/scenarios.test.ts (HOUSE=sahel: another house;
//   DIFFICULTY=novice or grand: another difficulty)
// (SCENARIO_SEEDS=n for more battles each.) It prints a table; it asserts
// only that battles were played.
import { describe, expect, it } from "vitest";
import {
  agentAim,
  agentTu,
  type BattleEvent,
  type SkirmishOptions,
  type SquadMember,
} from "./battle";
import { newSkirmish, kitArmour, kitGear, loadout } from "./setup";
import { playOut } from "./bot";
import { playTactician } from "./tactician";
import { generateMap, type SiteSize } from "./map/mapgen";
import type { Setting } from "./map/map";
import type { WeaponId } from "./rules";
import type { DifficultyId } from "../data/difficulty";

declare const process: { env: Record<string, string | undefined> };
const RUN = !!process.env.SCENARIOS;
const SEEDS = Number(process.env.SCENARIO_SEEDS ?? 6);

interface Scenario {
  label: string;
  setting: Setting;
  size: SiteSize;
  thralls: number;
  vampires: number;
  night: boolean;
  opts?: Partial<SkirmishOptions>;
}

const SCENARIOS: Scenario[] = [
  { label: "town den, night", setting: "urban", size: "den", thralls: 6, vampires: 2, night: true },
  { label: "farm den, day", setting: "rural", size: "den", thralls: 6, vampires: 2, night: false },
  {
    label: "industrial nest, night",
    setting: "industrial",
    size: "nest",
    thralls: 8,
    vampires: 1,
    night: true,
  },
  {
    label: "apartments den, ferals",
    setting: "apartments",
    size: "den",
    thralls: 4,
    vampires: 3,
    night: true,
    opts: { feral: 1 },
  },
  {
    label: "town den, elite guards",
    setting: "urban",
    size: "den",
    thralls: 5,
    vampires: 3,
    night: true,
    opts: { guards: 0.67 },
  },
];

/** A recruit-grade squad carrying these weapons. */
function squad(weapons: WeaponId[], kit: "plainclothes" | "tactical"): SquadMember[] {
  return weapons.map((w, i) => {
    const gear = kitGear(kit, w);
    return {
      id: `a${i}`,
      name: `A${i}`,
      aim: agentAim(45),
      hp: 40,
      maxHp: 40,
      faith: 55,
      tradecraft: 50,
      insight: 40,
      gear,
      armour: kitArmour(gear),
      tu: agentTu(45),
    };
  });
}

const STYLES = {
  // Quiet guns, a crossbow and a knife.
  stealth: {
    kit: "plainclothes" as const,
    squad: squad(["rifle-sd", "rifle-sd", "crossbow", "knife"], "plainclothes"),
  },
  // The tactical kit.
  loud: {
    kit: "tactical" as const,
    squad: squad(loadout("tactical", 4), "tactical"),
  },
  // The heavy tactical loadout (skirmish), played by the loud bot and by the tactician.
  heavy: { kit: "tactical" as const, loadout: "heavy" as const },
  tactician: { kit: "tactical" as const, loadout: "heavy" as const },
};
type Style = keyof typeof STYLES;
/** STYLES=loud,tactician: which to run (default: stealth and loud). */
const RUN_STYLES = (process.env.STYLES ?? "stealth,loud").split(",") as Style[];

interface Tally {
  battles: number;
  won: number;
  lost: number;
  turns: number;
  agentsLost: number;
  enemiesKilled: number;
  enemies: number;
  firstFound: number[];
  /** Won battles: the turns between the team's second-last kill and its last (the hunt for the last one). */
  tail: number[];
  counts: Record<string, number>;
}

const COUNTED = ["Spotted!", "Hidden again", "Alerted", "Stands down", "Falls back", "Dominated!"];

function run(s: Scenario, style: Style): Tally {
  const t: Tally = {
    battles: 0,
    won: 0,
    lost: 0,
    turns: 0,
    agentsLost: 0,
    enemiesKilled: 0,
    enemies: 0,
    firstFound: [],
    tail: [],
    counts: Object.fromEntries(COUNTED.map((k) => [k, 0])),
  };
  for (let seed = 1; seed <= SEEDS; seed++) {
    const map = generateMap({
      setting: s.setting,
      size: s.size,
      seed,
      thralls: s.thralls,
      vampires: s.vampires,
      civilians: 0,
    });
    const b = newSkirmish(map, seed, {
      bloodline: process.env.HOUSE ?? "carcassonne", // HOUSE=sahel: a house's way against the bots
      difficulty: (process.env.DIFFICULTY ?? "inquisitor") as DifficultyId,
      night: s.night,
      ...STYLES[style],
      ...s.opts,
    });
    let found = 0;
    // The turn of each kill (an enemy dead or taken), to see how long the last one took.
    const standing = () =>
      b.units.filter((u) => u.side === "enemy" && u.alive && !u.captured).length;
    let left = standing();
    const kills: number[] = [];
    const log = (ev: BattleEvent[]) => {
      for (let n = standing(); left > n; left--) kills.push(b.turn);
      for (const e of ev)
        if (e.kind === "status" && e.text in t.counts) {
          t.counts[e.text]!++;
          if (e.text === "Spotted!" && !found) found = b.turn;
        }
    };
    const res =
      style === "tactician"
        ? playTactician(b, 30, log)
        : playOut(b, style === "stealth" ? 40 : 30, style === "stealth" ? "stealth" : "loud", log);
    t.battles++;
    if (res === "won") t.won++;
    if (res === "lost") t.lost++;
    t.turns += b.turn;
    t.agentsLost += b.units.filter(
      (u) => u.side === "agent" && u.kind === "agent" && !u.alive,
    ).length;
    const foes = b.units.filter((u) => u.side === "enemy");
    t.enemies += foes.length;
    t.enemiesKilled += foes.filter((u) => !u.alive || u.captured).length;
    if (found) t.firstFound.push(found);
    if (res === "won" && kills.length >= 2) t.tail.push(kills.at(-1)! - kills.at(-2)!);
  }
  return t;
}

const pct = (n: number, d: number) => `${Math.round((100 * n) / Math.max(1, d))}%`;
const avg = (n: number, d: number) => (n / Math.max(1, d)).toFixed(1);

describe("behaviour scenarios", () => {
  it.skipIf(!RUN)(
    "stealth and loud bots through every scenario",
    () => {
      const rows: string[] = [];
      for (const s of SCENARIOS)
        for (const style of RUN_STYLES) {
          const t = run(s, style);
          const c = t.counts;
          rows.push(
            [
              s.label.padEnd(24),
              style.padEnd(10),
              `won ${pct(t.won, t.battles)}`.padEnd(9),
              `lost ${pct(t.lost, t.battles)}`.padEnd(10),
              `turns ${avg(t.turns, t.battles)}`.padEnd(11),
              `KIA ${avg(t.agentsLost, t.battles)}`.padEnd(8),
              `killed ${pct(t.enemiesKilled, t.enemies)}`.padEnd(12),
              `found T${
                t.firstFound.length
                  ? avg(
                      t.firstFound.reduce((x, y) => x + y, 0),
                      t.firstFound.length,
                    )
                  : "-"
              } (${t.firstFound.length}/${t.battles})`.padEnd(16),
              `tail ${
                t.tail.length
                  ? avg(
                      t.tail.reduce((x, y) => x + y, 0),
                      t.tail.length,
                    )
                  : "-"
              } (≤2: ${t.tail.filter((x) => x <= 2).length}/${t.tail.length})`.padEnd(18),
              `spotted ${avg(c["Spotted!"]!, t.battles)}`,
              `rehid ${avg(c["Hidden again"]!, t.battles)}`,
              `alerted ${avg(c["Alerted"]!, t.battles)}`,
              `stand-down ${avg(c["Stands down"]!, t.battles)}`,
              `fall-back ${avg(c["Falls back"]!, t.battles)}`,
              `dominated ${avg(c["Dominated!"]!, t.battles)}`,
            ].join(" "),
          );
          expect(t.battles).toBe(SEEDS);
        }
      console.log(`\n${rows.join("\n")}\n`);
    },
    1_800_000,
  );
});
