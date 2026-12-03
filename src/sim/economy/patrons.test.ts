// Patrons (docs/design/geoscape.md, Open war): a region the houses have bled
// offers cooperation; results there count double, incidents let run are
// strikes, and three end it.
import { describe, expect, it } from "vitest";
import { BLOODLINES } from "../../data/bloodlines";
import { newCampaign } from "../campaign/campaign";
import { deserialize, serialize } from "../../save/format";
import { creditRegion, regionalContribution } from "./economy";
import {
  acceptPatron,
  monthlyPatrons,
  noteBleeding,
  PATRON,
  patronFailed,
  patronServed,
} from "./patrons";

const war = () => {
  const s = newCampaign("inquisitor", 2);
  s.nextOperation = Object.fromEntries(BLOODLINES.map((b) => [b.id, 1e15]));
  s.story.fallAt = 8.64e15;
  s.events = [];
  s.openWar = true;
  return s;
};

describe("patrons", () => {
  it("are offered only in open war, by the region bled worst", () => {
    const s = war();
    s.openWar = false;
    noteBleeding(s, "south_china", 1);
    monthlyPatrons(s);
    expect(s.events).toHaveLength(0); // nothing counted, nobody calls
    s.openWar = true;
    noteBleeding(s, "south_china", 1);
    noteBleeding(s, "brazil", PATRON.bled);
    monthlyPatrons(s);
    expect(s.events.map((e) => [e.kind, e.refId])).toEqual([["patron", "south_china"]]);
    expect(s.events[0]!.body).toMatch(/guaranteed response to every vampire incident/);
    monthlyPatrons(s);
    expect(s.events.filter((e) => e.refId === "south_china")).toHaveLength(1); // not again so soon
  });

  it("taken: twice the contribution, results counted double, and what their services know", () => {
    const s = war();
    const before = regionalContribution(s, "south_china");
    noteBleeding(s, "south_china", 1);
    monthlyPatrons(s);
    const known = s.sites.length;
    expect(acceptPatron(s, "south_china")).toBeNull();
    expect(acceptPatron(s, "south_china")).toMatch(/Already/);
    expect(regionalContribution(s, "south_china")).toBeCloseTo(before * PATRON.contribution, -3);
    creditRegion(s, "south_china", 0.1);
    expect(s.regions.south_china!.credit).toBeCloseTo(0.1 * PATRON.credit);
    creditRegion(s, "south_china", -0.05);
    expect(s.regions.south_china!.credit).toBeCloseTo(0.15); // losses count as usual
    const hasSites = Object.values(s.networks).some((n) =>
      n.sites.some((x) => x.regionId === "south_china" && (x.kind === "nest" || x.kind === "den")),
    );
    if (hasSites) expect(s.sites.length).toBe(known + 1);
    expect(deserialize(serialize(s)).regions.south_china).toEqual(s.regions.south_china);
  });

  it("ends after three incidents let run, net of results", () => {
    const s = war();
    noteBleeding(s, "south_china", 1);
    monthlyPatrons(s);
    acceptPatron(s, "south_china");
    patronFailed(s, "south_china");
    patronFailed(s, "south_china");
    patronServed(s, "south_china");
    patronFailed(s, "south_china");
    expect(s.regions.south_china!.patron?.strikes).toBe(2);
    patronFailed(s, "south_china");
    expect(s.regions.south_china!.patron).toBeUndefined();
    expect(s.events.at(-1)!.title).toMatch(/ends its cooperation/);
  });
});
