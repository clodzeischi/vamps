// Feedings come as alarms (sim/intel/operations.ts, raiseAlarm): always heard
// of before they start, sooner the better our collection there; an alarm stops
// the clock only where an aircraft of ours can get a team there in time.
import { describe, expect, it } from "vitest";
import { BLOODLINES } from "../../data/bloodlines";
import { newCampaign } from "../campaign/campaign";
import { FEEDING_LATE, hourlyOperations, isAlarm } from "./operations";
import { alarmHours } from "./intel";
import { DAY, HOUR } from "../core/time";
import type { GameState, Operation } from "../core/state";

const quiet = () => {
  const s = newCampaign("inquisitor", 5);
  s.story.fallAt = 8.64e15;
  s.events = [];
  s.nextOperation = Object.fromEntries(BLOODLINES.map((b) => [b.id, 1e15]));
  return s;
};

/** A feeding planned for two days from now in a region. */
function feeding(s: GameState, regionId: string, pos: { lat: number; lon: number }, city: string) {
  const strikesAt = s.time + 2 * DAY;
  const op: Operation = {
    id: `op-f${s.nextId++}`,
    bloodline: "nullarbor",
    kind: "feeding",
    regionId,
    pos,
    city,
    startedAt: s.time,
    endsAt: strikesAt + FEEDING_LATE * HOUR,
    leadId: null,
    strikesAt,
  };
  s.operations.push(op);
  return op;
}

function hours(s: GameState, n: number) {
  for (let h = 0; h < n; h++) {
    s.time += HOUR;
    hourlyOperations(s);
  }
}

const MILAN = { lat: 45.46, lon: 9.19 };
const PERTH = { lat: -31.95, lon: 115.86 };

describe("feeding alarms", () => {
  it("are heard of sooner where we have a SIGINT station than where we have nothing", () => {
    const s = quiet();
    expect(alarmHours(s, "italy")).toBeGreaterThan(alarmHours(s, "australia_west"));
    expect(alarmHours(s, "australia_west")).toBeGreaterThanOrEqual(2);
  });

  it("near a base: an alarm before it starts, which stops the clock and goes cold soon after it begins", () => {
    const s = quiet();
    const op = feeding(s, "italy", MILAN, "Milan");
    hours(s, 47);
    const lead = s.leads.find((l) => l.opId === op.id);
    expect(lead?.kind).toBe("feeding");
    expect(lead!.appearedAt).toBeLessThan(op.strikesAt!);
    expect(lead!.expiresAt).toBe(op.endsAt);
    expect(s.events.some((e) => e.refId === lead!.id)).toBe(true);
  });

  it("beyond reach: on the map and in the log, no alarm; it costs its region and nowhere else, and isn't held against us", () => {
    const s = quiet();
    const op = feeding(s, "australia_west", PERTH, "Perth");
    const before = { ...s.regions.australia_west! };
    const next = s.regions.australia_east!.support;
    hours(s, 47);
    const lead = s.leads.find((l) => l.opId === op.id);
    expect(lead?.kind).toBe("feeding");
    expect(s.events.some((e) => e.refId === lead!.id)).toBe(false);
    expect(s.log.some((l) => /Perth tonight/.test(l.text))).toBe(true);
    hours(s, 12);
    expect(s.operations).not.toContain(op);
    expect(s.regions.australia_west!.support).toBeLessThan(before.support);
    expect(s.regions.australia_east!.support).toBe(next);
    expect(s.regions.australia_west!.credit ?? 0).toBe(before.credit ?? 0);
  });

  it("every feeding the houses run is heard of before it starts", () => {
    const s = quiet();
    s.nextOperation = Object.fromEntries(BLOODLINES.map((b) => [b.id, s.time + HOUR]));
    const seen = new Map<string, Operation>();
    for (let d = 0; d < 120; d++) {
      hours(s, 24);
      s.events = [];
      for (const o of s.operations) if (o.kind === "feeding") seen.set(o.id, o);
    }
    const started = [...seen.values()].filter((o) => o.strikesAt! <= s.time);
    expect(started.length).toBeGreaterThan(5);
    for (const o of started) {
      expect(isAlarm(o)).toBe(true);
      expect(o.leadId).not.toBeNull();
    }
  });
});
