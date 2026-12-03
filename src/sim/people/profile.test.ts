import { expect, it } from "vitest";
import { profileOf } from "../../data/equipment";
import { newCampaign } from "../campaign/campaign";
import { COMMERCIAL } from "../../data/aircraft";
import {
  dispatchBlocker,
  dispatchCost,
  planPosture,
  type DispatchPlan,
} from "../missions/dispatch";
import { openCase } from "../intel/intel";
import { dressFor } from "../testing";
import { profileSight } from "../../tactical/battle";
import { DAY } from "../core/time";
import { FACILITATOR_FEE, recruitAsset } from "../intel/humint";

/** A quiet campaign with a surveillance lead near Padova. */
function withLead() {
  const s = newCampaign("inquisitor", 4);
  s.story.fallAt = 8.64e15;
  s.leads.push({
    id: "lead-t",
    opId: "",
    caseId: openCase(s, true, 0.6).id,
    kind: "surveillance",
    regionId: "italy",
    pos: { lat: 45.46, lon: 9.19 },
    city: "Milan",
    appearedAt: s.time,
    expiresAt: s.time + 4 * DAY,
    intel: 0.7,
    title: "Test, Milan",
    text: "",
    missionId: null,
    via: "sigint",
  });
  return s;
}
const plan = (s: ReturnType<typeof withLead>, n: number, aircraftId: string): DispatchPlan => ({
  target: { kind: "lead", id: "lead-t" },
  baseId: "ob-padova",
  aircraftId,
  agentIds: s.agents.slice(0, n).map((a) => a.id),
});

it("items carry a profile: what passes in street clothes nothing, a rifle and plate a lot", () => {
  expect(profileOf("knife")).toBe(0);
  expect(profileOf("sedative")).toBe(0);
  expect(profileOf("9mm-ball")).toBe(0);
  expect(profileOf("pistol")).toBe(1);
  expect(profileOf("rifle")).toBe(3);
  expect(profileOf("m249")).toBe(4);
  expect(profileSight(0)).toBeLessThan(1);
  expect(profileSight(3)).toBeCloseTo(1);
  expect(profileSight(12)).toBe(1.4);
});

it("what the team carries sets its posture, what a flight lets aboard, and the secrecy it costs", () => {
  const s = withLead();
  const heli = s.aircraft.find((a) => a.kind === "jet")!.id;
  const team = s.agents.slice(0, 2).map((a) => a.id);
  const cost = (k: "civilian" | "plainclothes" | "tactical", via = heli) => {
    dressFor(s, team, k);
    return dispatchCost(s, plan(s, 2, via))!.secrecy;
  };
  dressFor(s, team, "civilian");
  expect(planPosture(s, plan(s, 2, heli))).toBe("civilian");
  const quiet = cost("civilian");
  const armed = cost("plainclothes");
  const loud = cost("tactical");
  expect(quiet).toBe(0); // two in street clothes pass as passengers
  expect(armed).toBeGreaterThan(quiet);
  expect(loud).toBeGreaterThan(armed);
  // Airport security takes nothing that shows.
  dressFor(s, team.slice(0, 1), "plainclothes");
  expect(dispatchBlocker(s, plan(s, 1, COMMERCIAL.id))).toMatch(/Airport security/);
  dressFor(s, team.slice(0, 1), "civilian");
  expect(dispatchBlocker(s, plan(s, 1, COMMERCIAL.id))).toBeNull();
});

it("a facilitator at the other end has an airline team's kit waiting, for a fee", () => {
  const s = withLead();
  const team = s.agents.slice(0, 2).map((a) => a.id);
  dressFor(s, team, "plainclothes");
  expect(dispatchBlocker(s, plan(s, 2, COMMERCIAL.id))).toMatch(/Airport security/);
  const clean = dispatchCost(s, plan(s, 2, COMMERCIAL.id))!;
  expect(clean.armedThere).toBe(true);
  recruitAsset(s, "facilitator", "arms broker", "italy", "Milan", { lat: 45.46, lon: 9.19 });
  expect(dispatchBlocker(s, plan(s, 2, COMMERCIAL.id))).toBeNull();
  dressFor(s, team, "civilian");
  const unarmed = dispatchCost(s, plan(s, 2, COMMERCIAL.id))!;
  expect(unarmed.armedThere).toBe(false);
  expect(clean.money - unarmed.money).toBe(FACILITATOR_FEE);
});
