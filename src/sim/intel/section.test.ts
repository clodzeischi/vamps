import { describe, expect, it } from "vitest";
import { BLOODLINES } from "../../data/bloodlines";
import { newCampaign } from "../campaign/campaign";
import type { GameState } from "../core/state";
import { DAY } from "../core/time";
import { staffAtWork } from "../people/personnel";
import { sectionPace } from "./intel";
import { surfaceLead } from "./operations";
import {
  activeTask,
  addInvestigation,
  addSource,
  addTarget,
  dailySection,
  idleWhy,
  placeTask,
  removeTask,
} from "./section";

const quiet = () => {
  const s = newCampaign("inquisitor", 1);
  s.nextOperation = Object.fromEntries(BLOODLINES.map((b) => [b.id, 1e15]));
  s.coverUps = [];
  s.story.fallAt = 8.64e15;
  s.events = [];
  s.section.tasks = [];
  return s;
};
const op = (s: GameState, i: number, regionId = "italy", bloodline = "carcassonne") => {
  const o = {
    id: `op-q${i}`,
    bloodline,
    kind: "feeding" as const,
    regionId,
    pos: { lat: 45.46, lon: 9.19 },
    city: "Milan",
    startedAt: s.time,
    endsAt: s.time + 9 * DAY,
    leadId: null,
  };
  s.operations.push(o);
  return o;
};

describe("the section's queue", () => {
  it("puts finite tasks above open-ended targeting, and can be reordered", () => {
    const s = quiet();
    addTarget(s, { kind: "house", id: "huaca" });
    addSource(s, "informant", "brazil");
    const lead = surfaceLead(s, op(s, 1), "osint");
    addInvestigation(s, lead.id);
    expect(s.section.tasks.map((t) => t.kind)).toEqual(["source", "lead", "target"]);
    expect(addSource(s, "informant", "brazil")).toMatch(/Already/);
    const target = s.section.tasks[2]!;
    expect(placeTask(s, target.id, 0)).toBeNull();
    expect(s.section.tasks[0]).toBe(target);
    expect(removeTask(s, target.id)).toBeNull();
    expect(s.section.tasks).toHaveLength(2);
  });

  it("works only the top task it can; a task with nothing to work on passes the effort down", () => {
    const s = quiet();
    addTarget(s, { kind: "region", id: "brazil" }); // nothing going on there
    addTarget(s, { kind: "region", id: "italy" });
    for (let i = 0; i < 40; i++) op(s, i);
    const [brazil, italy] = s.section.tasks;
    expect(idleWhy(s, brazil!)).toMatch(/No sign/);
    expect(activeTask(s)).toBe(italy);
    for (let d = 0; d < 10; d++) dailySection(s);
    expect(s.leads.length).toBeGreaterThan(0);
    // With work at the top, the task below gets nothing.
    const t = quiet();
    for (let i = 0; i < 40; i++) op(t, i);
    addTarget(t, { kind: "region", id: "italy" });
    addSource(t, "facilitator", "south_china"); // goes above targeting
    dailySection(t);
    expect(t.section.tasks.find((x) => x.kind === "target")!.points).toBe(0);
    expect(t.leads.filter((l) => l.regionId === "italy")).toHaveLength(0);
  });

  it("targeting a house looks only for that house's activity", () => {
    const s = quiet();
    for (let i = 0; i < 30; i++) op(s, i, "italy", "ashgrove");
    addTarget(s, { kind: "house", id: "carcassonne" });
    expect(idleWhy(s, s.section.tasks[0]!)).toMatch(/No sign/);
  });

  it("each kind of task leans on its own aptitudes", () => {
    const s = quiet();
    for (const p of staffAtWork(s, "analyst"))
      Object.assign(p.aptitudes, { osint: 40, humint: 95, sigint: 40, ci: 60 });
    expect(sectionPace(s, "source").rate).toBeGreaterThan(sectionPace(s, "target").rate);
  });

  it("a CI specialist speeds an investigation, however weak their other aptitudes", () => {
    const s = quiet();
    const [a] = staffAtWork(s, "analyst");
    const before = sectionPace(s, "lead").rate;
    Object.assign(a!.aptitudes, { osint: 30, humint: 30, sigint: 30, ci: 95 });
    expect(sectionPace(s, "lead").rate).toBeGreaterThan(before);
  });
});
