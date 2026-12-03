import { expect, it } from "vitest";
import { newCampaign } from "../campaign/campaign";
import { advance, dismissEvent } from "../core/clock";
import { DAY } from "../core/time";
import { deserialize, serialize } from "../../save/format";
import { REQUIREMENT_LEADS, vetting } from "./requirements";
import { addSource } from "./section";
import { openFile } from "./sources";
import { staffAtWork } from "../people/personnel";

it("finds candidates of the kind asked for, in the region asked for, then the task is done", () => {
  const s = newCampaign("inquisitor", 3);
  s.story.fallAt = 8.64e15;
  s.coverUps = [];
  s.section.tasks = [];
  expect(addSource(s, "facilitator", "south_china")).toBeNull();
  expect(deserialize(serialize(s)).section.tasks[0]).toMatchObject({
    kind: "source",
    asset: "facilitator",
  });
  const end = s.time + 14 * DAY;
  while (s.time < end && s.section.tasks.length) {
    if (s.events.length) dismissEvent(s);
    else advance(s, DAY);
  }
  expect(s.section.tasks).toHaveLength(0); // met within two weeks
  const found = s.leads.filter((l) => l.asset === "facilitator" && l.regionId === "south_china");
  expect(found).toHaveLength(REQUIREMENT_LEADS);
  for (const l of found) expect(["source", "double"]).toContain(l.kind);
  const a = openFile(s, found[0]!.id);
  expect(typeof a).toBe("object");
  if (typeof a === "object") expect(a.kind).toBe("facilitator");
});

it("the section's CI vets candidates: fewer doubles with a sharp CI, more with a poor one", () => {
  const s = newCampaign("inquisitor", 3);
  const set = (ci: number) => {
    for (const p of staffAtWork(s, "analyst")) p.aptitudes.ci = ci;
  };
  set(50);
  expect(vetting(s)).toBeCloseTo(1);
  set(100);
  expect(vetting(s)).toBeLessThan(0.6);
  set(10);
  expect(vetting(s)).toBeGreaterThan(1.3);
});
