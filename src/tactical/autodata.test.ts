// The auto-combat's data (docs/design/tactical.md, Auto-combat): the tactician plays battles
// across teams, kit, sites, houses, threat levels, gameplays, night and day, and each battle is
// written as a line of JSON: what went in (the strength of each side: tactical/strength.ts), what
// came out (the result, each operative's health, what the team used). Run with
//   AUTODATA=out.jsonl AUTODATA_GAMES=400 [AUTODATA_FROM=0] npx vitest run src/tactical/autodata.test.ts
// (scripts/autodata.mjs runs it in parallel shards), then fit with scripts/fit-autocombat.py.
import { describe, expect, it } from "vitest";
import { enemies, type Battle } from "./battle";
import { playTactician } from "./tactician";
import { battleOutcome } from "./campaign";
import { battleFor, condition } from "./autoscenes";
import { kitOf, foesToFace } from "./autokit";
import { strengthOf, clutter } from "./strength";

declare const process: { env: Record<string, string | undefined> };
const OUT = process.env.AUTODATA;
const GAMES = Number(process.env.AUTODATA_GAMES ?? 200);
const FROM = Number(process.env.AUTODATA_FROM ?? 0);

/** Plays one set-up and returns its line. */
export function record(i: number) {
  const c = condition(i);
  const b = battleFor(c);
  const foes = foesToFace(b);
  const st = strengthOf(b, foes);
  const before = kitOf(b);
  const start0: Battle = structuredClone(b);
  const start = Object.fromEntries(
    b.units.filter((u) => u.kind === "agent").map((u) => [u.id, u.hp / u.maxHp]),
  );
  const res = playTactician(b, c.site === "lair" ? 50 : 35);
  const out = battleOutcome(b);
  // What the survivors used (the dead's kit is lost with them, not used).
  const alive = Object.keys(out.health);
  const had = kitOf(start0, alive);
  const after = kitOf(b, alive);
  const used: Record<string, number> = {};
  for (const [item, n] of Object.entries(had.items)) {
    const left = after.items[item] ?? 0;
    if (n - left > 0) used[item] = n - left;
  }
  return {
    i,
    ...c,
    st,
    clutter: Math.round(clutter(b) * 100) / 100,
    before,
    result: res ?? "timeout",
    turns: b.turn,
    start,
    health: out.health,
    dead: out.dead.length,
    used,
    rounds: { before: had.rounds, after: after.rounds },
    killed: {
      thralls: out.thrallsKilled,
      vampires: out.vampiresKilled + out.captured,
      of: enemies(b).length + out.thrallsKilled + out.vampiresKilled + out.captured,
    },
    hostage: out.hostage,
  };
}

describe.skipIf(!OUT)("auto-combat data", () => {
  it("plays and writes the battles", async () => {
    const { appendFileSync, writeFileSync } = (await import(
      /* @vite-ignore */ "node:fs" as string
    )) as {
      appendFileSync: (p: string, s: string) => void;
      writeFileSync: (p: string, s: string) => void;
    };
    if (FROM === 0 || process.env.AUTODATA_FRESH) writeFileSync(OUT!, "");
    for (let i = FROM; i < FROM + GAMES; i++)
      appendFileSync(OUT!, JSON.stringify(record(i)) + "\n");
    expect(GAMES).toBeGreaterThan(0);
  }, 3_600_000);
});
