import { describe, expect, it } from "vitest";
import { newCampaign } from "../campaign/campaign";
import { loadAircraft } from "../base/transfers";
import type { CoverUp } from "../core/state";
import { flyTo, send } from "./flight";
import { openCase } from "../intel/intel";
import { DAY } from "../core/time";

// A jet's roster is an assignment: whoever is free when it goes, goes (user, after Phoenix Point).
describe("a jet leaving with someone on its roster busy elsewhere", () => {
  const setup = () => {
    const s = newCampaign("inquisitor", 7);
    const c = s.aircraft[0]!;
    const crew = s.agents.filter((a) => a.baseId === c.baseId).slice(0, 2);
    expect(
      loadAircraft(
        s,
        c.id,
        crew.map((a) => a.id),
        { captives: [] },
      ),
    ).toBeNull();
    // The first is off meeting a source.
    s.coverUps.push({ id: "covert-x", agentIds: [crew[0]!.id] } as unknown as CoverUp);
    return { s, c, busy: crew[0]!.id, free: crew[1]!.id };
  };
  const lead = (s: ReturnType<typeof newCampaign>) => {
    s.leads.push({
      id: "lead-t",
      opId: "op-gone",
      kind: "recovery",
      regionId: "germany_alps",
      pos: { lat: 48.1, lon: 11.6 },
      city: "Munich",
      appearedAt: s.time,
      expiresAt: s.time + 4 * DAY,
      intel: 0.7,
      title: "Test, Munich",
      text: "",
      missionId: null,
      caseId: openCase(s, true, 0.75).id,
      via: "sigint",
    });
    return { kind: "lead", id: "lead-t" } as const;
  };

  it("goes without them, and they step off its roster", () => {
    const { s, c, busy, free } = setup();
    expect(flyTo(s, c.id, lead(s))).toBeNull();
    expect(c.aboard).toEqual([free]);
    expect(s.agents.find((a) => a.id === busy)?.baseId).toBe(c.baseId);
  });

  it("a crew chosen with them in it leaves them too", () => {
    const { s, c, busy, free } = setup();
    expect(send(s, c.id, lead(s), [busy, free])).toBeNull();
    expect(c.aboard).toEqual([free]);
  });
});
