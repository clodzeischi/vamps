// npx vite-node scripts/americas.ts 42 [save.vamps.json]
// A range such as 1-20 prints one summary per run. Only the reporter sees hidden operations.
import { newCampaign } from "../src/sim/campaign/campaign";
import { hunt } from "../src/sim/bots/americas";
import { decideArrivals, type BotStats } from "../src/sim/bots/bot";
import { advance, dismissEvent } from "../src/sim/core/clock";
import { HOUR, formatDate, formatClock } from "../src/sim/core/time";
import { acceptPatron } from "../src/sim/economy/patrons";
import { monthlyIncome } from "../src/sim/economy/economy";
import { serialize, deserialize } from "../src/save/format";
import { BLOODLINES } from "../src/data/bloodlines";
import type { Operation, LogEntry } from "../src/sim/core/state";
import { writeFileSync } from "node:fs";

function run(seed: number, save?: string) {
  const s = newCampaign("novice", seed);
  const stats: BotStats = {};
  const ops = new Map<string, Operation>();
  const entries = new Set<LogEntry>();
  const events: { at: string; title: string; detail?: string }[] = [];
  const snapshot = () => ({
    at: formatDate(s.time),
    cash: s.funds,
    secrecy: +s.secrecy.toFixed(1),
    agents: s.agents.length,
    fallen: s.fallen.length,
    aircraft: s.aircraft.length,
    act: s.story.act,
    forecast: monthlyIncome(s),
    settled: s.lastReport,
  });
  const books = [snapshot()];
  let low = s.funds;
  while (s.monthIndex < 2 && !s.gameOver) {
    while (s.events.length) {
      const e = s.events[0]!;
      events.push({
        at: formatDate(s.time) + " " + formatClock(s.time),
        title: e.title,
        detail: e.kind === "debrief" ? e.body : undefined,
      });
      if (e.kind === "patron" && e.refId) acceptPatron(s, e.refId);
      if (e.kind === "arrival") decideArrivals(s, stats, true);
      if (s.events[0] === e) dismissEvent(s);
    }
    hunt(s, stats);
    low = Math.min(low, s.funds);
    const m = s.monthIndex;
    advance(s, HOUR);
    for (const o of s.operations) ops.set(o.id, o);
    for (const l of s.log) entries.add(l);
    if (m !== s.monthIndex) books.push(snapshot());
  }

  const houses = BLOODLINES.map(({ id, short }) => {
    const a = [...ops.values()].filter((o) => o.bloodline === id);
    const at = s.bloodlines[id]?.destroyedAt;
    // Count actual support-loss messages. Operations cancelled by a lair raid are not misses.
    const misses = [...entries].filter(
      (l) =>
        l.text.includes(short + " ") && l.text.endsWith(" down.") && l.text.includes("Support in "),
    );
    return {
      house: short,
      destroyed: at ? formatDate(at) : null,
      operations: a.length,
      feeding: a.filter((o) => o.kind === "feeding").length,
      recruitment: a.filter((o) => o.kind === "recruitment").length,
      infiltration: a.filter((o) => o.kind === "infiltration").length,
      linkedToLead: a.filter((o) => o.leadId).length,
      ranCourse: misses.length,
      cold: misses.filter((l) => l.text.startsWith("The lead went cold")).length,
      active: s.operations.filter((o) => o.bloodline === id).length,
    };
  });
  if (save) {
    const file = serialize(s);
    deserialize(file);
    writeFileSync(save, file, { flag: "wx" });
  }
  return { seed, gameOver: s.gameOver, low, houses, books, events, stats, log: [...entries] };
}
const match = /^(\d+)(?:-(\d+))?$/.exec(process.argv[2] ?? "42");
if (!match || Number(match[2]) < Number(match[1])) throw Error("Expected seed or ascending range");
if (!match[2]) console.log(JSON.stringify(run(Number(match[1]), process.argv[3]), null, 2));
else
  for (let seed = Number(match[1]); seed <= Number(match[2]); seed++) {
    const r = run(seed);
    console.log(
      JSON.stringify({
        seed,
        fallen: r.books.at(-1)?.fallen,
        gameOver: r.gameOver,
        low: r.low,
        cash: r.books.at(-1)?.cash,
        secrecy: r.books.at(-1)?.secrecy,
        defeated: r.houses.filter((h) => h.destroyed).map((h) => [h.house, h.destroyed]),
      }),
    );
  }
