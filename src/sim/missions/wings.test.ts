import type { KitId } from "../../data/kit";
import { dressFor, sendTeam, type TeamPlan } from "../testing";
import { describe, expect, it } from "vitest";
import { furnish, setRooms } from "../base/building";
import { isCraftDeployed, isDeployed } from "../core/state";
import { deserialize, serialize } from "../../save/format";
import { newCampaign } from "../campaign/campaign";
import { advance, dismissEvent } from "../core/clock";
import { decide, holdMission, startMission } from "./arrival";
import { aboardAt } from "./dispatch";
import { berthAt, flyHome, hourlyFlights } from "./flight";
import { dropHaul, finishHaul, haulSeats, moveHaul } from "./haul";
import { acquireAircraft, enlist } from "../people/personnel";
import type { GameState, Installation } from "../core/state";
import { DAY, HOUR } from "../core/time";

const MILAN = { lat: 45.46, lon: 9.19 };

function setup(seed = 1, lifeDays = 12) {
  const s = newCampaign("inquisitor", seed);
  s.nextOperation = Object.fromEntries(
    ["ashgrove", "huaca", "carcassonne", "sahel", "jade", "nullarbor"].map((b) => [b, 1e15]),
  );
  s.coverUps = [];
  s.story.fallAt = 8.64e15;
  s.funds = 1e8;
  const padova = s.installations.find((i) => i.kind === "base")!;
  const belgrade: Installation = {
    id: "ob-belgrade",
    kind: "base",
    name: "Base Belgrade",
    regionId: "balkans",
    pos: { lat: 44.8, lon: 20.46 },
    readyAt: s.time,
    evictionWarned: false,
    hangars: 2,
    captives: [],
    upgrades: [],
  };
  furnish(belgrade, { quarters: 16, containment: 1 });
  s.installations.push(belgrade);
  setRooms(padova, "containment", 1);
  expect(acquireAircraft(s, belgrade.id, "jet", true)).toBeNull();
  while (s.agents.length < 6) enlist(s, padova.id, "operator"); // three a side
  for (const a of s.agents.slice(3)) a.baseId = belgrade.id;
  s.sites.push({
    id: "site-t",
    bloodline: "sahel", // not hers: one of her dens would bring the fall
    kind: "den",
    regionId: "italy",
    city: "Milan",
    pos: MILAN,
    revealedAt: s.time,
    expiresAt: s.time + lifeDays * DAY,
    thralls: 3,
    vampires: 2,
    missionId: null,
    netId: "net-t",
  });
  const heliAt = (b: Installation) =>
    s.aircraft.find((a) => a.baseId === b.id && a.kind === "jet")!.id;
  const plan = (b: Installation, kit: KitId = "tactical"): TeamPlan => {
    const agentIds = s.agents.filter((a) => a.baseId === b.id).map((a) => a.id);
    dressFor(s, agentIds, kit);
    return {
      target: { kind: "site", id: "site-t" },
      aircraftId: heliAt(b),
      agentIds,
    };
  };
  return { s, padova, belgrade, plan };
}
/** Runs until an event of `kind` is first (dismissing others), or the days run out. */
function until(s: GameState, kind: string, days = 3) {
  const end = s.time + days * DAY;
  while (s.time < end) {
    if (s.events[0]?.kind === kind) return s.events[0];
    if (s.events.length) {
      dismissEvent(s);
      continue;
    }
    advance(s, end - s.time);
  }
  return s.events[0]?.kind === kind ? s.events[0] : undefined;
}
/** Runs the clock an hour at a time until `ok` holds (events left alone), or the days run out. */
function hoursUntil(s: GameState, ok: () => boolean, days = 3) {
  for (let h = 0; h < days * 24 && !ok(); h++) advance(s, HOUR);
  return ok();
}
/** Every idle aircraft away from home flies back, and the clock runs until they're down. */
function homeAll(s: GameState) {
  while (s.events.length) dismissEvent(s);
  for (const a of s.aircraft)
    if (!a.flight && isCraftDeployed(s, a) && !s.missions.some((m) => m.craftIds.includes(a.id)))
      expect(flyHome(s, a.id)).toBeNull();
  until(s, "never", 2);
}

describe("several aircraft at one target (Phoenix Point style)", () => {
  it("one lands and holds, the other joins, everyone goes in; each flies home to its own base", () => {
    const { s, padova, belgrade, plan } = setup();
    expect(sendTeam(s, plan(padova))).toBeNull();
    expect(sendTeam(s, plan(belgrade))).toBeNull();
    // Padova is closer: its jet lands first, and the team holds.
    expect(until(s, "arrival")).toBeDefined();
    const m = s.missions[0]!;
    expect(m.craftIds).toHaveLength(1);
    expect(holdMission(s, m.id)).toBeNull();
    expect(m.waiting).toBe(true);
    // A save while holding keeps everything.
    expect(deserialize(serialize(s)).missions[0]!.waiting).toBe(true);
    // The Belgrade jet lands: six on the ground, and the orders again on "begin".
    expect(hoursUntil(s, () => m.craftIds.length === 2)).toBe(true);
    expect(aboardAt(s, m)).toHaveLength(6);
    expect(startMission(s, m.id)).toBeNull();
    expect(decide(s, m.id, "strike")).toBeNull();
    expect(m.agentIds).toHaveLength(6);
    until(s, "debrief");
    homeAll(s);
    expect(s.missions).toHaveLength(0);
    for (const a of s.aircraft) expect(isCraftDeployed(s, a)).toBe(false);
    expect(s.agents.length + s.fallen.length).toBe(6); // everyone accounted for
    // Belgrade's team went home to Belgrade.
    expect(
      s.agents.filter((a) => a.baseId === belgrade.id).length + s.fallen.length,
    ).toBeGreaterThanOrEqual(3);
  });

  it("goes in with only some of those aboard; the others wait with the jet", () => {
    const { s, padova, plan } = setup(2);
    sendTeam(s, plan(padova));
    until(s, "arrival");
    const m = s.missions[0]!;
    const [first, ...rest] = aboardAt(s, m);
    expect(decide(s, m.id, "strike", ["agent-nobody"])).toMatch(/aboard/);
    expect(
      decide(
        s,
        m.id,
        "strike",
        rest.map((a) => a.id),
      ),
    ).toBeNull();
    expect(m.agentIds).not.toContain(first!.id);
    expect(isDeployed(s, first!)).toBe(true); // still aboard, away from home
  });

  it("a jet still on its way can turn back while the first team works", () => {
    const { s, padova, belgrade, plan } = setup(3);
    sendTeam(s, plan(padova));
    sendTeam(s, plan(belgrade));
    until(s, "arrival");
    const m = s.missions[0]!;
    const late = s.aircraft.find((a) => a.baseId === belgrade.id)!;
    expect(late.flight).toBeDefined();
    expect(decide(s, m.id, "strike")).toBeNull();
    expect(m.agentIds).toHaveLength(3);
    expect(flyHome(s, late.id)).toBeNull(); // changes course, refunded the rest
    homeAll(s);
    expect(s.agents.filter((a) => a.baseId === belgrade.id && !isDeployed(s, a))).toHaveLength(3);
  });

  it("holding on the ground doesn't keep the target: it can still go cold", () => {
    const { s, padova, plan } = setup(4, 0.2); // the den moves on in under five hours
    sendTeam(s, plan(padova));
    until(s, "arrival");
    const m = s.missions[0]!;
    expect(holdMission(s, m.id)).toBeNull();
    expect(startMission(s, "nope")).toMatch(/not waiting/);
    expect(until(s, "info", 1)?.title).toMatch(/Gone cold/);
    expect(s.missions).toHaveLength(0);
    const jet = s.aircraft.find((a) => a.baseId === padova.id)!;
    expect(jet.at?.kind).toBe("field"); // waits at the airfield for orders
  });

  it("after the fight, the haul can be moved between aircraft before take-off", () => {
    let checked = 0;
    for (let seed = 1; seed <= 12 && !checked; seed++) {
      const { s, padova, belgrade, plan } = setup(seed);
      sendTeam(s, plan(padova));
      sendTeam(s, plan(belgrade));
      until(s, "arrival");
      const m = s.missions[0]!;
      holdMission(s, m.id);
      hoursUntil(s, () => m.craftIds.length === 2);
      startMission(s, m.id);
      decide(s, m.id, "strike");
      if (!until(s, "haul", 1)) continue; // nothing to carry this time
      expect(m.haul).toBe(true);
      const seats = haulSeats(s, m);
      const withCaptive = seats.find((x) => (x.a.cargo?.captives.length ?? 0) > 0);
      const other = seats.find((x) => x !== withCaptive);
      if (withCaptive && other && other.room >= 2) {
        const x = withCaptive.a.cargo!.captives[0]!;
        expect(moveHaul(s, m.id, withCaptive.a.id, other.a.id, x.id)).toBeNull();
        expect(other.a.cargo!.captives).toContain(x);
      }
      expect(moveHaul(s, m.id, padova.id, belgrade.id, "none")).toMatch(/two aircraft/);
      expect(finishHaul(s, m.id)).toBeNull();
      expect(s.missions).toHaveLength(0);
      homeAll(s);
      expect(s.aircraft.every((a) => !isCraftDeployed(s, a) && !a.cargo)).toBe(true);
      checked++;
    }
    expect(checked).toBe(1);
  });

  it("lets a captive go, or destroys a vampire, to make room", () => {
    const { s, padova, plan } = setup(1);
    sendTeam(s, plan(padova));
    until(s, "arrival");
    const m = s.missions[0]!;
    m.haul = true;
    const jet = s.aircraft.find((a) => a.id === m.craftIds[0])!;
    jet.cargo = {
      captives: [
        { id: "c1", kind: "thrall", bloodline: "carcassonne", takenAt: s.time, city: "Milan" },
        { id: "c2", kind: "vampire", bloodline: "carcassonne", takenAt: s.time, city: "Milan" },
      ],
    };
    expect(dropHaul(s, m.id, jet.id, "c1")).toBeNull();
    expect(jet.cargo.captives).toHaveLength(1);
    expect(dropHaul(s, m.id, jet.id, "c2")).toBeNull();
    expect(jet.cargo).toBeUndefined();
  });
});

describe("waiting by a base", () => {
  it("a jet landed at a base with no hangar free is that base's, and takes a hangar once one is built", () => {
    const { s, padova, belgrade } = setup();
    belgrade.hangars = 1; // its own jet fills it
    const jet = s.aircraft.find((a) => a.baseId === padova.id)!;
    jet.aboard = [];
    berthAt(s, jet, belgrade, true);
    expect(jet.at).toMatchObject({ kind: "field", by: belgrade.id });
    expect(jet.baseId).toBe(belgrade.id);
    hourlyFlights(s);
    expect(jet.at?.kind).toBe("field");
    belgrade.hangars = 2;
    hourlyFlights(s);
    expect(jet.at).toEqual({ kind: "base", id: belgrade.id });
  });
});
