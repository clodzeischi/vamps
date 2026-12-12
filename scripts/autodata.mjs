// Plays the auto-combat's battles (src/tactical/autodata.test.ts) in parallel shards and joins
// them into one file, for scripts/fit-autocombat.py:
//   node scripts/autodata.mjs out.jsonl [battles=2100] [shards=14]
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, rmSync } from "node:fs";

const [out = "autodata.jsonl", total = "2100", shards = "14"] = process.argv.slice(2);
const n = Number(shards);
const per = Math.ceil(Number(total) / n);
const parts = Array.from({ length: n }, (_, k) => `${out}.${k}`);

const run = (k) =>
  new Promise((done, fail) => {
    const p = spawn("npx", ["vitest", "run", "src/tactical/autodata.test.ts"], {
      env: {
        ...process.env,
        AUTODATA: parts[k],
        AUTODATA_GAMES: String(per),
        AUTODATA_FROM: String(k * per),
        AUTODATA_FRESH: "1",
      },
      stdio: "ignore",
    });
    p.on("exit", (code) => (code === 0 ? done() : fail(new Error(`shard ${k} failed`))));
  });

await Promise.all(parts.map((_, k) => run(k)));
writeFileSync(out, parts.map((p) => readFileSync(p, "utf8")).join(""));
for (const p of parts) rmSync(p);
console.log(`${per * n} battles in ${out}`);
