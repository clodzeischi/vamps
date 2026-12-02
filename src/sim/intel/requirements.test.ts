import { expect, it } from "vitest";
import { newCampaign } from "../campaign/campaign";
import { advance, dismissEvent } from "../core/clock";
import { DAY } from "../core/time";
import { deserialize, serialize } from "../../save/format";
import { REQUIREMENT_LEADS, setRequirement } from "./requirements";
import { openFile } from "./sources";

it("finds candidates of the kind asked for, in the region asked for, then the requirement is met", () => {
  const s = newCampaign("inquisitor", 3);
  s.story.fallAt = 8.64e15;
  s.coverUps = [];
  s.section.find = null;
  expect(setRequirement(s, { asset: "facilitator", regionId: "south_china" })).toBeNull();
  expect(deserialize(serialize(s)).section.requirement).toMatchObject({ asset: "facilitator" });
  const end = s.time + 14 * DAY;
  while (s.time < end && s.section.requirement) {
    if (s.events.length) dismissEvent(s);
    else advance(s, DAY);
  }
  expect(s.section.requirement).toBeNull(); // met within two weeks
  const found = s.leads.filter((l) => l.asset === "facilitator" && l.regionId === "south_china");
  expect(found).toHaveLength(REQUIREMENT_LEADS);
  for (const l of found) expect(["source", "double"]).toContain(l.kind);
  const a = openFile(s, found[0]!.id);
  expect(typeof a).toBe("object");
  if (typeof a === "object") expect(a.kind).toBe("facilitator");
});
