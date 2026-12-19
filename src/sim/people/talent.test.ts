import { describe, expect, it } from "vitest";
import { BLOODLINES } from "../../data/bloodlines";
import { deserialize, serialize } from "../../save/format";
import { newCampaign } from "../campaign/campaign";
import { DAY } from "../core/time";
import { addSource, addTalent, dailySection } from "../intel/section";
import { candidatesOf, refreshCandidates } from "./personnel";
import { TALENT_LEADS, TALENT_ROLL, TALENT_STAY_DAYS } from "./talent";

const quiet = () => {
  const s = newCampaign("inquisitor", 1);
  s.nextOperation = Object.fromEntries(BLOODLINES.map((b) => [b.id, 1e15]));
  s.coverUps = [];
  s.story.fallAt = 8.64e15;
  s.events = [];
  s.section.tasks = [];
  return s;
};
const days = (s: ReturnType<typeof quiet>, n: number) => {
  for (let i = 0; i < n; i++) {
    s.time += DAY;
    dailySection(s);
  }
};
const found = (s: ReturnType<typeof quiet>) => s.candidates.filter((c) => c.spotted);

describe("the section's specialist search", () => {
  it("puts forward two people strong in what was asked, then leaves the queue", () => {
    const s = quiet();
    expect(addTalent(s, "scientist", "biology")).toBeNull();
    expect(addTalent(s, "scientist", "biology")).toMatch(/Already/);
    expect(addTalent(s, "scientist", "ballistics")).not.toBeNull();
    days(s, 60);
    expect(s.section.tasks).toHaveLength(0);
    const people = found(s);
    expect(people).toHaveLength(TALENT_LEADS);
    for (const p of people) {
      expect(p.role).toBe("scientist");
      expect(p.aptitudes.biology).toBeGreaterThanOrEqual(TALENT_ROLL[0]);
      expect(candidatesOf(s, "scientist")).toContain(p);
    }
    expect(s.events.filter((e) => e.title.startsWith("Scientist found"))).toHaveLength(2);
  });

  it("takes longer to find an operative than a lay specialist", () => {
    const a = quiet();
    const b = quiet();
    addTalent(a, "operator", "combat");
    addTalent(b, "engineer", "avionics");
    let da = 0,
      db = 0;
    while (!found(a).length && da < 200) (days(a, 1), da++);
    while (!found(b).length && db < 200) (days(b, 1), db++);
    expect(da).toBeGreaterThan(db);
    expect(found(a)[0]!.vitality).toBeDefined();
  });

  it("goes in above targeting like a source requirement", () => {
    const s = quiet();
    addSource(s, "informant", "brazil");
    addTalent(s, "analyst", "osint");
    expect(s.section.tasks.map((t) => t.kind)).toEqual(["source", "talent"]);
  });

  it("keeps who it found through the monthly turnover until their wait is over", () => {
    const s = quiet();
    addTalent(s, "engineer", "electronics");
    days(s, 60);
    const people = found(s);
    expect(people).toHaveLength(TALENT_LEADS);
    refreshCandidates(s);
    for (const p of people) expect(s.candidates).toContain(p);
    days(s, TALENT_STAY_DAYS);
    expect(found(s)).toHaveLength(0);
  });

  it("survives a save round trip mid-search and with someone found", () => {
    const s = quiet();
    addTalent(s, "operator", "faith");
    days(s, 60);
    addTalent(s, "scientist", "physics");
    days(s, 1);
    const t = deserialize(serialize(s));
    expect(t.section.tasks).toEqual(s.section.tasks);
    expect(found(t)).toEqual(found(s));
  });
});
