import { openCase } from "../intel/intel";
import { describe, expect, it } from "vitest";
import { AIRCRAFT } from "../../data/aircraft";
import { newCampaign } from "../campaign/campaign";
import { distanceNm } from "../core/geo";
import { sendTeam, teamBlocker } from "../testing";
import { craftPos, flyHome, fuelNow } from "./flight";
import { basesInReach } from "../people/personnel";
import { planRoute, REFUEL_HOURS } from "./routes";
import { HOUR } from "../core/time";

const PADOVA = { lat: 45.41, lon: 11.88 };
// Nairobi, about 3,000 nm from Padova: out of a jet's 2,600 nm.
const LISBON = { lat: -1.29, lon: 36.82 };
// Cairo: on the way.
const BARCELONA = { lat: 30.04, lon: 31.24 };

function withStation() {
  const s = newCampaign("inquisitor", 1);
  s.installations.push({
    id: "fuel-t",
    kind: "fuel",
    name: "Airstrip Cairo",
    regionId: "nile",
    pos: BARCELONA,
    readyAt: 0,
    evictionWarned: false,
  });
  return s;
}

describe("refuelling stations", () => {
  it("let a jet reach past its range, with a stop on the way", () => {
    expect(distanceNm(PADOVA, LISBON)).toBeGreaterThan(AIRCRAFT.jet.reachNm);
    const bare = newCampaign("inquisitor", 1);
    expect(planRoute(bare, PADOVA, LISBON, "jet")).toBeNull();
    const s = withStation();
    const r = planRoute(s, PADOVA, LISBON, "jet")!;
    expect(r.stops.map((x) => x.id)).toEqual(["fuel-t"]);
    expect(r.hours).toBeCloseTo(r.distance / AIRCRAFT.jet.speedKn + REFUEL_HOURS, 5);
    // In reach direct: no stop.
    expect(planRoute(s, PADOVA, BARCELONA, "jet")!.stops).toHaveLength(0);
  });

  it("route a mission through the stop, out and home, and show it on the globe leg by leg", () => {
    const s = withStation();
    s.leads.push({
      id: "lead-t",
      opId: "op-t",
      kind: "surveillance",
      regionId: "east_africa",
      pos: LISBON,
      city: "Nairobi",
      appearedAt: s.time,
      expiresAt: s.time + 400 * HOUR,
      intel: 0.6,
      title: "Test",
      text: "",
      missionId: null,
      caseId: openCase(s, true, 0.75).id,
      via: "sigint",
    });
    s.operations.push({
      id: "op-t",
      bloodline: "carcassonne",
      kind: "feeding",
      regionId: "east_africa",
      pos: LISBON,
      city: "Nairobi",
      startedAt: s.time,
      endsAt: s.time + 400 * HOUR,
      leadId: "lead-t",
    });
    expect(basesInReach(s, LISBON).map((b) => b.base.id)).toContain("ob-padova");
    const craft = s.aircraft.find((a) => a.kind === "jet")!;
    const plan = {
      target: { kind: "lead" as const, id: "lead-t" },
      aircraftId: craft.id,
      agentIds: [s.agents[0]!.id],
    };
    expect(teamBlocker(s, plan)).toBeNull();
    expect(sendTeam(s, plan)).toBeNull();
    const f = craft.flight!;
    expect(f.legs).toHaveLength(2);
    expect(f.legs[1]!.start - f.legs[0]!.end).toBe(REFUEL_HOURS * HOUR);
    expect(f.legs[1]!.end).toBe(f.arriveAt);
    // Full tanks again after the stop; at the stop, it is there.
    expect(f.legs[1]!.fuel).toBe(AIRCRAFT.jet.reachNm);
    const stop = f.legs[0]!.end + HOUR;
    expect(craftPos(craft, stop)).toEqual(BARCELONA);
    expect(fuelNow(craft, stop)).toBe(AIRCRAFT.jet.reachNm);
    // Halfway along the first leg, half its distance is burned.
    const mid = (f.legs[0]!.start + f.legs[0]!.end) / 2;
    expect(fuelNow(craft, mid)).toBeCloseTo(
      AIRCRAFT.jet.reachNm - distanceNm(PADOVA, BARCELONA) / 2,
      -1,
    );
  });

  it("refuel at our bases too, and fly home through the stop", () => {
    const s = withStation();
    const craft = s.aircraft.find((a) => a.kind === "jet")!;
    craft.pos = LISBON;
    craft.at = { kind: "field", city: "Nairobi", regionId: "east_africa" };
    craft.fuelNm = 2000; // enough for Cairo (about 1,900 nm), not for Padova
    expect(flyHome(s, craft.id)).toBeNull();
    expect(craft.flight!.legs.map((l) => l.to)).toEqual([BARCELONA, PADOVA_BASE(s)]);
  });
});

const PADOVA_BASE = (s: ReturnType<typeof newCampaign>) =>
  s.installations.find((i) => i.id === "ob-padova")!.pos;
