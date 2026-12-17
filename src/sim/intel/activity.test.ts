import { describe, expect, it } from "vitest";
import { newCampaign } from "../campaign/campaign";
import {
  activityHouses,
  activityShade,
  ACTIVITY_HALF_LIFE_DAYS,
  dailyActivity,
  noteActivity,
} from "./activity";
import { hourlyOperations } from "./operations";

describe("assessed activity", () => {
  it("adds up where things are seen and halves in a month", () => {
    const s = newCampaign("inquisitor", 1);
    noteActivity(s, "italy", 2);
    expect(activityShade(s, "italy")).toBeCloseTo(0.5);
    for (let d = 0; d < ACTIVITY_HALF_LIFE_DAYS; d++) dailyActivity(s);
    expect(s.regions.italy!.activity).toBeCloseTo(1, 5);
    for (let d = 0; d < 400; d++) dailyActivity(s);
    expect(s.regions.italy!.activity).toBeUndefined();
  });

  it("an operation we missed shows where it cost support, put to its house; a lead to nobody", () => {
    const s = newCampaign("inquisitor", 1);
    const house = Object.keys(s.bloodlines)[0]!;
    s.operations.push({
      id: "op-x",
      bloodline: house,
      siteId: "",
      kind: "feeding",
      regionId: "north_china",
      city: "Beijing",
      pos: { lat: 39.9, lon: 116.4 },
      startedAt: s.time,
      endsAt: s.time,
      leadId: null,
    });
    for (const id of Object.keys(s.regions)) delete s.regions[id]!.activity;
    hourlyOperations(s);
    expect(activityShade(s, "north_china")).toBeGreaterThan(0);
    expect(activityHouses(s, "north_china")[0]).toEqual({ house, share: 1 });
    noteActivity(s, "north_china"); // a lead: whose, we can't say
    expect(activityHouses(s, "north_china")[0]!.share).toBeLessThan(1);
  });
});
