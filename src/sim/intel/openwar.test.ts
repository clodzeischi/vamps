// Open war (docs/design/geoscape.md): with the Masquerade broken the houses
// stop hiding. They feed far more often, and every operation is on the news
// (a feeding as its alarm): no finding, only whether a team can get there.
import { describe, expect, it } from "vitest";
import { BLOODLINES } from "../../data/bloodlines";
import { newCampaign } from "../campaign/campaign";
import { hourlyOperations, isAlarm } from "./operations";
import { HOUR } from "../core/time";
import type { GameState } from "../core/state";

const war = (open: boolean) => {
  const s = newCampaign("inquisitor", 3);
  s.story.fallAt = 8.64e15;
  s.events = [];
  s.openWar = open;
  return s;
};

/** Runs the houses' operations for some days; returns the feedings launched. */
function run(s: GameState, days: number) {
  const seen = new Set<string>();
  for (let h = 0; h < days * 24; h++) {
    s.time += HOUR;
    hourlyOperations(s);
    for (const o of s.operations) if (o.kind === "feeding") seen.add(o.id);
  }
  return seen.size;
}

describe("open war", () => {
  it("puts every operation on the news, as a lead nobody had to find: no sources, no traps", () => {
    const s = war(true);
    run(s, 30);
    const news = s.leads.filter((l) => l.via === "news");
    expect(news.length).toBeGreaterThan(0);
    for (const l of news) expect(["source", "double"]).not.toContain(l.kind);
    const posted = s.events.filter((e) => e.heading === "On the news");
    expect(posted.length).toBeGreaterThanOrEqual(news.length); // some have gone cold since
    expect(posted.every((e) => e.scene === "newscast")).toBe(true);
    // A feeding is on the news when it comes (its alarm), not the day it is planned.
    for (const o of s.operations) if (!isAlarm(o)) expect(o.leadId).not.toBeNull();
    const alarms = s.leads.filter((l) => l.kind === "feeding");
    expect(alarms.length).toBeGreaterThan(0);
    expect(alarms.every((l) => l.via === "news")).toBe(true);
  });

  it("brings far more feedings", () => {
    const quiet = war(false);
    const loud = war(true);
    for (const s of [quiet, loud])
      s.nextOperation = Object.fromEntries(BLOODLINES.map((b) => [b.id, s.time + HOUR]));
    const before = run(quiet, 60);
    const after = run(loud, 60);
    expect(after).toBeGreaterThan(before * 2);
  });
});
