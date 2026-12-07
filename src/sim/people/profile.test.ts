import { expect, it } from "vitest";
import { profileOf } from "../../data/equipment";
import { newCampaign } from "../campaign/campaign";
import { teamPosture } from "../missions/dispatch";
import { openCase } from "../intel/intel";
import { dressFor } from "../testing";
import { profileSight } from "../../tactical/battle";
import { DAY } from "../core/time";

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

it("what the team carries sets its posture", () => {
  const s = withLead();
  const team = s.agents.slice(0, 2).map((a) => a.id);
  dressFor(s, team, "civilian");
  expect(teamPosture(s, team)).toBe("civilian");
  dressFor(s, team, "plainclothes");
  expect(teamPosture(s, team)).toBe("plainclothes");
  dressFor(s, team, "tactical");
  expect(teamPosture(s, team)).toBe("tactical");
});
