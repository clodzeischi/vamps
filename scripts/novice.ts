// The novice bot against milestone 1 (src/sim/bots/novice.ts): Huaca and Ashgrove destroyed, the
// fall behind us, secrecy above 50.
//
//   npx vite-node scripts/novice.ts 1-50        one line per seed, then the tally
//   npx vite-node scripts/novice.ts 7 -v        one seed: the secrecy ledger and the story
import { newCampaign } from "../src/sim/campaign/campaign";
import { playNovice, milestone, arrivals, QUARRY } from "../src/sim/bots/novice";
import type { BotStats } from "../src/sim/bots/bot";
import { advance, dismissEvent } from "../src/sim/core/clock";
import { HOUR, DAY, formatDate } from "../src/sim/core/time";
import { acceptPatron } from "../src/sim/economy/patrons";
import { hostileRegions } from "../src/sim/economy/economy";

const MONTHS = Number(process.env.MONTHS ?? 12);

export function run(seed: number, verbose = false) {
  const s = newCampaign("novice", seed);
  const st: BotStats = {};
  const story: string[] = [];
  const secrecy: Record<string, number> = {};
  let minSecrecy = s.secrecy;
  const seen = new WeakSet<object>();
  while (s.monthIndex < MONTHS && !s.gameOver && !milestone(s)) {
    while (s.events.length) {
      const e = s.events[0]!;
      if (verbose && ["story", "game-over", "open-war", "debrief", "defence"].includes(e.kind))
        story.push(`${formatDate(s.time)} [${e.kind}] ${e.title}`);
      if (e.kind === "patron" && e.refId) acceptPatron(s, e.refId);
      if (e.kind === "arrival") arrivals(s, st);
      if (s.events[0] === e) dismissEvent(s);
    }
    if (s.gameOver) break;
    playNovice(s, st);
    advance(s, HOUR);
    minSecrecy = Math.min(minSecrecy, s.secrecy);
    for (let i = s.log.length - 1; i >= 0 && !seen.has(s.log[i]!); i--) {
      seen.add(s.log[i]!);
      const m = /^Secrecy ([+-][\d.]+): (.*)$/.exec(s.log[i]!.text);
      if (!m) continue;
      const k = m[2]!
        .replace(/ in [A-Z][^:]*$/, "")
        .replace(/^SERAPH-\d+ /, "")
        .replace(/ at [A-Z].*$/, " at X")
        .replace(/: .*$/, "");
      secrecy[k] = Math.round(((secrecy[k] ?? 0) + Number(m[1])) * 10) / 10;
    }
  }
  const at = (id: string) => {
    const t = s.bloodlines[id]?.destroyedAt;
    return t ? Math.round((t - s.startTime) / DAY) : null;
  };
  return {
    seed,
    ok: milestone(s),
    day: Math.round((s.time - s.startTime) / DAY),
    secrecy: Math.round(s.secrecy * 10) / 10,
    min: Math.round(minSecrecy * 10) / 10,
    act: s.story.act,
    fell: s.story.fellAt ? Math.round((s.story.fellAt - s.startTime) / DAY) : null,
    huaca: at(QUARRY[0]),
    ashgrove: at(QUARRY[1]),
    funds: Math.round(s.funds / 1000),
    agents: s.agents.length,
    fallen: s.fallen.length,
    hostile: hostileRegions(s),
    gameOver: s.gameOver,
    secrecyBy: secrecy,
    story: verbose ? story : undefined,
    stats: verbose ? st : undefined,
  };
}

const [range, flag] = process.argv.slice(2);
const m = /^(\d+)(?:-(\d+))?$/.exec(range ?? "1");
if (!m) throw Error("Expected a seed or a range: 1-50");
const lo = Number(m[1]),
  hi = Number(m[2] ?? m[1]);
let ok = 0;
for (let seed = lo; seed <= hi; seed++) {
  const r = run(seed, flag === "-v");
  if (r.ok) ok++;
  if (flag === "-v") console.log(JSON.stringify(r, null, 1));
  else {
    const { secrecyBy, story: _s, stats: _t, ...line } = r;
    const worst = Object.entries(secrecyBy)
      .filter(([, v]) => v < 0)
      .sort((a, b) => a[1] - b[1])
      .slice(0, 3)
      .map(([k, v]) => `${k} ${v}`)
      .join(", ");
    console.log(JSON.stringify(line), worst);
  }
}
console.log(`milestone: ${ok}/${hi - lo + 1}`);
