import { dressFor } from "../testing";
import { describe, expect, it } from "vitest";
import { deserialize, serialize } from "../../save/format";
import { BLOODLINES } from "../../data/bloodlines";
import { REGIONS } from "../../data/regions";
import { aliveBloodlines, boldness, destroyBloodline, isDestroyed, ownerOf } from "./bloodlines";
import { newCampaign } from "./campaign";
import { advance, dismissEvent } from "../core/clock";
import { decide } from "../missions/arrival";
import { sendTeam, type TeamPlan } from "../testing";
import type { GameState } from "../core/state";
import { DAY } from "../core/time";

const quiet = (seed = 1) => {
  const s = newCampaign("inquisitor", seed);
  s.nextOperation = Object.fromEntries(
    ["ashgrove", "huaca", "carcassonne", "sahel", "jade", "nullarbor"].map((b) => [b, 1e15]),
  );
  s.coverUps = [];
  s.story.fallAt = 8.64e15; // Padova stands (sim/campaign/story.ts has its own tests)
  return s;
};

/** Two of a house's dens burned, and what came out of them exploited: what finds its lair. */
const burnDens = (s: GameState, id: string) => {
  for (const d of s.networks[id]!.sites.filter((x) => x.kind === "den").slice(0, 2)) {
    d.raided = true;
    if (!s.networks[id]!.lairIntel.includes(d.id)) s.networks[id]!.lairIntel.push(d.id);
  }
};

function until(s: GameState, kind: string, days = 5) {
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

describe("bloodlines", () => {
  it("two dens' intel finds the lair; her castle for the Perfecti, but only in Act 3", () => {
    const s = quiet();
    const first = s.networks.carcassonne!.sites.find((x) => x.kind === "den")!;
    first.raided = true;
    s.networks.carcassonne!.lairIntel.push(first.id);
    s.story.act = 3;
    until(s, "none", 2);
    expect(s.bloodlines.carcassonne!.lairId).toBeNull(); // one den isn't enough
    s.story.act = 1;
    burnDens(s, "carcassonne");
    until(s, "none", 2);
    expect(s.bloodlines.carcassonne!.lairId).toBeNull(); // Agnes is out of reach until the return
    s.story.act = 3;
    const e = until(s, "site", 2)!;
    const lair = s.sites.find((x) => x.id === s.bloodlines.carcassonne!.lairId)!;
    expect(e.title).toContain(lair.city);
    expect(lair.kind).toBe("lair");
    expect(deserialize(serialize(s)).bloodlines.carcassonne!.lairId).toBe(lair.id);
  });

  it("a won assault on the lair destroys the bloodline; a failed one leaves it standing", () => {
    for (const [label, strong] of [
      ["strong", true],
      ["weak", false],
    ] as const) {
      const s = quiet(3);
      burnDens(s, "jade");
      until(s, "site", 2);
      const lair = s.sites.find((x) => x.kind === "lair")!;
      // Fly in from Padova by jet: everyone, veterans or not.
      lair.pos = { lat: 45.5, lon: 12.0 }; // next door, for the test
      s.regions[lair.regionId]!.support = 1; // and open to our jets
      for (const a of s.agents)
        if (strong)
          (Object.assign(a.aptitudes, { combat: 90, faith: 90, vitality: 90 }), (a.hp = 90));
      s.agents.push(
        ...(strong
          ? ["b", "c"].flatMap((t) =>
              s.agents.map((a) => ({ ...a, id: a.id + t, stats: { ...a.aptitudes } })),
            )
          : []),
      );
      const jet = s.aircraft.find((a) => a.kind === "jet")!;
      const p: TeamPlan = {
        target: { kind: "site", id: lair.id },
        aircraftId: jet.id,
        agentIds: s.agents.slice(0, strong ? 12 : 2).map((a) => a.id),
      };
      dressFor(s, p.agentIds, strong ? "tactical" : "civilian");
      expect(sendTeam(s, p), label).toBeNull();
      until(s, "arrival");
      decide(s, s.missions[0]!.id, "strike");
      const debrief = until(s, "debrief", 3)!;
      if (strong) {
        expect(debrief.title).toMatch(/Success/);
        dismissEvent(s);
        expect(s.events[0]?.kind).toBe("sigil");
        expect(isDestroyed(s, "jade")).toBe(true);
        expect(s.sites.some((x) => x.kind === "lair")).toBe(false);
        expect(aliveBloodlines(s).map((b) => b.id)).not.toContain("jade");
        expect(boldness(s)).toBeGreaterThan(1);
        // Its elder's blood is aboard, biopsy kit or none: the Root Strain needs it.
        expect(s.aircraft.some((a) => (a.cargo?.items?.["sample-elder-jade"] ?? 0) > 0)).toBe(true);
      } else {
        expect(debrief.title).toMatch(/Failure/);
        expect(isDestroyed(s, "jade")).toBe(false);
        expect(s.sites.find((x) => x.id === lair.id)?.missionId).toBeNull(); // still there, open to another try
      }
    }
  });

  it("a destroyed bloodline launches nothing more and its homelands recover a little", () => {
    const s = newCampaign("inquisitor", 5);
    const before = s.regions.brazil!.support;
    destroyBloodline(s, "huaca");
    expect(s.regions.brazil!.support).toBeGreaterThan(before);
    until(s, "none", 30);
    expect(s.operations.some((o) => o.bloodline === "huaca")).toBe(false);
  });

  it("are territorial: every region is one line's, and a line operates only in its own", () => {
    for (const r of REGIONS)
      expect(BLOODLINES.filter((b) => b.homeRegions.includes(r.id))).toHaveLength(1);
    const s = newCampaign("inquisitor", 7);
    s.story.fallAt = 8.64e15;
    const seen = new Set<string>();
    const end = s.time + 120 * DAY;
    while (s.time < end) {
      for (const o of s.operations) {
        seen.add(o.id);
        expect(ownerOf(o.regionId)).toBe(o.bloodline);
      }
      if (s.events.length) {
        dismissEvent(s);
        continue;
      }
      advance(s, Math.min(DAY, end - s.time));
    }
    expect(seen.size).toBeGreaterThan(20);
  });
});
