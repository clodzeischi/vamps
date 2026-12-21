import { describe, expect, it } from "vitest";
import { STATE_VERSION } from "./state";
import { FACILITIES, STAFF_KINDS } from "../../data/installations";
import { neighboursOf, REGIONS, regionById } from "../../data/regions";
import defs from "../../data/regions.json";
import { BLOODLINES } from "../../data/bloodlines";
import {
  deserialize,
  FIRST_RELEASED,
  migrate,
  MIGRATIONS,
  serialize,
  SaveError,
} from "../../save/format";
import { newCampaign } from "../campaign/campaign";
import { advance, dismissEvent } from "./clock";
import {
  build,
  buildBlocker,
  coveredRegions,
  detectionChance,
  nameBlocker,
  sigintRates,
  nearestPlace,
  renameInstallation,
  sellInstallation,
  sellInstallationBlocker,
  suggestName,
} from "./commands";
import { INSTALLATIONS } from "../../data/installations";
import { installationById } from "./state";
import { monthlyIncome } from "../economy/economy";
import { monthEnd, runningCostMultiplier } from "../economy/economy";
import { hourlyOperations, surfaceLead } from "../intel/operations";
import { orderBlocker, placeOrder, TUMBLER_FEE } from "../economy/market";
import {
  generateCandidate,
  acquireBlocker,
  acquireAircraft,
  monthlyPersonnelCost,
  hire,
  hireBlocker,
  candidatesOf,
  upgradeBase,
} from "../people/personnel";
import { STARTING_AGENTS } from "../../data/agents";
import { AIRCRAFT } from "../../data/aircraft";
import { sellAircraft } from "../economy/market";
import { improvementLine, shownLeadKind, train } from "./state";
import { APTITUDE_CAP } from "../../data/aptitudes";
import type { GameState, Installation } from "./state";
import { DAY } from "./time";

/** Runs the clock for `days`, dismissing every event like a player clicking OK. */
function play(s: GameState, days: number) {
  const end = s.time + days * DAY;
  let guard = 0;
  while (s.time < end && !s.gameOver && guard++ < 100_000) {
    advance(s, end - s.time);
    while (s.events.length) dismissEvent(s);
  }
}

describe("data", () => {
  it("every region has cities and every bloodline home region exists", () => {
    const ids = new Set(REGIONS.map((r) => r.id));
    for (const r of REGIONS) expect(r.cities.length, r.id).toBeGreaterThan(0);
    for (const b of BLOODLINES)
      for (const h of b.homeRegions) expect(ids.has(h), `${b.id}: ${h}`).toBe(true);
  });
});

describe("geography", () => {
  it("puts Crimea in Ukraine's region", () => {
    const states = (id: string) =>
      (defs.regions.find((r) => r.id === id) as { states?: Record<string, string[]> }).states ?? {};
    expect(states("eastern_europe").RUS).toEqual(expect.arrayContaining(["Crimea", "Sevastopol"]));
    expect(states("russia_volga").RUS).not.toContain("Crimea");
  });

  it("uses current city names", () => {
    const names = REGIONS.flatMap((r) => r.cities.map((c) => c.name));
    expect(names).toContain("Kyiv");
    for (const old of ["Kiev", "Odessa", "Lvov", "Kobenhavn", "Rangoon", "Shenyeng"])
      expect(names).not.toContain(old);
  });
});

describe("new campaign", () => {
  it("starts with Padova alone, its SIGINT centre listening to Italy", () => {
    for (let seed = 1; seed < 5; seed++) {
      const s = newCampaign("inquisitor", seed);
      expect(s.installations.map((i) => i.kind)).toEqual(["base"]);
      expect(coveredRegions(s)).toEqual(new Set(["italy"]));
    }
  });
});

describe("clock", () => {
  it("runs a year without breaking invariants", () => {
    const s = newCampaign("inquisitor", 7);
    play(s, 365);
    expect(s.monthIndex).toBe(12);
    expect(Number.isFinite(s.funds)).toBe(true);
    for (const r of Object.values(s.regions)) {
      expect(r.support).toBeGreaterThanOrEqual(-5);
      expect(r.support).toBeLessThanOrEqual(5);
    }
    expect(s.lastReport).not.toBeNull();
  });

  it("stops when an event is posted and resumes after it is dismissed", () => {
    const s = newCampaign("inquisitor", 3);
    const advanced = advance(s, 60 * DAY);
    expect(s.events.length).toBe(1); // stopped on the first event
    expect(advanced).toBeLessThanOrEqual(60 * DAY);
    expect(advance(s, DAY)).toBe(0); // paused while the event is pending
    dismissEvent(s);
    expect(advance(s, 1000)).toBeGreaterThan(0);
  });

  it("is deterministic for a given seed", () => {
    const a = newCampaign("grand", 99),
      b = newCampaign("grand", 99);
    play(a, 200);
    play(b, 200);
    expect(a).toEqual(b);
  });

  it("erodes support slowly enough to fight back (balance guard)", () => {
    const s = newCampaign("inquisitor", 13);
    const before = Object.values(s.regions).reduce((a, r) => a + r.support, 0) / REGIONS.length;
    play(s, 182);
    const after = Object.values(s.regions).reduce((a, r) => a + r.support, 0) / REGIONS.length;
    expect(before - after).toBeGreaterThan(0.6);
    expect(before - after).toBeLessThan(2.0);
  });
});

describe("support", () => {
  it("scales running costs and evicts after a warning", () => {
    expect(runningCostMultiplier(5)).toBe(0);
    expect(runningCostMultiplier(3.6)).toBe(0.5);
    expect(runningCostMultiplier(1)).toBe(1);
    expect(runningCostMultiplier(0.2)).toBe(1.5);
    expect(runningCostMultiplier(-2)).toBe(2);

    const s = newCampaign("inquisitor", 5);
    const sigint: Installation = {
      id: "sigint-x",
      kind: "sigint",
      name: "Station Lyon",
      regionId: "france_benelux",
      pos: { lat: 45.76, lon: 4.84 },
      readyAt: s.time,
      evictionWarned: false,
    };
    s.installations.push(sigint);
    s.story.fallAt = 8.64e15; // Europe stands
    s.regions[sigint.regionId]!.support = -4.4;
    play(s, 31); // first month end: warning
    expect(s.installations.some((i) => i.id === sigint.id)).toBe(true);
    s.regions[sigint.regionId]!.support = -4.4;
    play(s, 31); // second: evicted
    expect(s.installations.some((i) => i.id === sigint.id)).toBe(false);
  });

  it("evicting a base sends its agents and teams to the nearest other base, for good", () => {
    const s = newCampaign("inquisitor", 5);
    s.story.fallAt = 8.64e15;
    s.installations.push({
      id: "ob-x",
      kind: "base",
      name: "Base Boston",
      regionId: "us_northeast",
      pos: { lat: 42.36, lon: -71.06 },
      readyAt: s.time,
      evictionWarned: false,
      rooms: [],
    });
    const padova = s.installations.find((i) => i.id === "ob-padova")!;
    padova.evictionWarned = true;
    s.regions[padova.regionId]!.support = -4.4;
    const ids = s.agents.map((a) => a.id);
    monthEnd(s);
    expect(s.installations).not.toContain(padova);
    expect(s.agents.every((a) => a.baseId === "ob-x")).toBe(true);
    expect(s.aircraft.some((a) => a.baseId === padova.id)).toBe(false);
    expect(s.projects.some((p) => p.baseId === padova.id)).toBe(false);
    expect(deserialize(serialize(s)).agents.map((a) => a.id)).toEqual(ids);
  });

  it("debt drives out staff of every kind, analysts included", () => {
    const s = newCampaign("inquisitor", 5);
    const n = (role: string) => s.staff.filter((p) => p.role === role).length;
    const before = STAFF_KINDS.map(n);
    s.funds = -1e9;
    monthEnd(s);
    STAFF_KINDS.forEach((k, i) => expect(n(k)).toBeLessThan(before[i]!));
  });

  it("losing the last Operational Base ends the game", () => {
    const s = newCampaign("inquisitor", 5);
    s.story.fallAt = 8.64e15; // no fall, so no church cell to fall back on
    for (let m = 0; m < 3 && !s.gameOver; m++) {
      s.regions.italy!.support = -5;
      play(s, 31);
    }
    expect(s.gameOver).toBeTruthy();
  });
});

describe("building", () => {
  it("needs support, money and a free slot", () => {
    const s = newCampaign("inquisitor", 11);
    expect(buildBlocker(s, "base", "italy")).toMatch(/already/);
    s.regions.iberia!.support = 0;
    expect(buildBlocker(s, "sigint", "iberia")).toMatch(/support/);
    s.regions.iberia!.support = 2;
    s.funds = 100;
    expect(buildBlocker(s, "sigint", "iberia")).toMatch(/funds/);
    s.funds = 10_000_000;
    s.installations = s.installations.filter((i) => i.regionId !== "iberia");
    expect(build(s, "sigint", "iberia", { lat: 40.4, lon: -3.7 })).toBeNull();
    expect(s.installations.at(-1)!.name).toBe("Station Madrid");
    expect(coveredRegions(s).has("iberia")).toBe(false); // under construction
    play(s, 15);
    expect(coveredRegions(s).has("iberia")).toBe(true);
    expect(buildBlocker(s, "sigint", "iberia")).toMatch(/already/);
    // Airstrips aren't capped: a second one in a region is another place to land.
    expect(build(s, "fuel", "iberia", { lat: 40.4, lon: -3.7 })).toBeNull();
    expect(buildBlocker(s, "fuel", "iberia")).toBeNull();
    expect(build(s, "fuel", "iberia", { lat: 37.4, lon: -6.0 })).toBeNull();
    expect(
      s.installations.filter((i) => i.regionId === "iberia" && i.kind === "fuel"),
    ).toHaveLength(2);
  });

  it("suggests a name from the nearest city, and takes the player's own", () => {
    const s = newCampaign("novice", 1);
    s.regions.north_siberia!.support = 2;
    s.regions.central_europe!.support = 3;
    s.installations = s.installations.filter((i) => i.regionId !== "central_europe");
    expect(suggestName(s, "sigint", "central_europe", { lat: 47.5, lon: 19.1 })).toBe(
      "Station Budapest",
    );
    expect(suggestName(s, "base", "nile", { lat: 30.0, lon: 31.3 })).toBe("Base Cairo");
    // Smaller towns too, not just the region's big cities.
    expect(nearestPlace("central_europe", { lat: 46.25, lon: 20.15 })).toBe("Szeged");
    expect(nearestPlace("italy", { lat: 45.44, lon: 12.3 })).toBe("Venice");
    // The fixed Siberian station sites count as places.
    expect(suggestName(s, "sigint", "north_siberia", { lat: 69.3, lon: 88.1 })).toBe(
      "Station Norilsk",
    );
    expect(
      build(s, "sigint", "central_europe", { lat: 47.5, lon: 19.1 }, "  Station Danube "),
    ).toBeNull();
    expect(s.installations.at(-1)!.name).toBe("Station Danube");
    expect(s.installations.at(-1)!.pos).toEqual({ lat: 47.5, lon: 19.1 });
    expect(nameBlocker(s, "station danube")).toMatch(/already/);
    expect(nameBlocker(s, "   ")).toMatch(/name/);
    expect(nameBlocker(s, "x".repeat(40))).toMatch(/32/);
    const id = s.installations.at(-1)!.id;
    expect(renameInstallation(s, id, "Station Budapest")).toBeNull();
    expect(s.installations.at(-1)!.name).toBe("Station Budapest");
    // Taken names get a numeral.
    expect(suggestName(s, "sigint", "central_europe", { lat: 47.5, lon: 19.1 })).toBe(
      "Station Budapest II",
    );
  });

  it("sells stations for half their build cost, never bases, never under a jet", () => {
    const s = newCampaign("novice", 3);
    s.regions.iberia!.support = 2;
    s.installations = s.installations.filter((i) => i.regionId !== "iberia");
    const base = s.installations.find((i) => i.kind === "base")!;
    expect(sellInstallationBlocker(s, base.id)).toMatch(/Bases/);
    expect(build(s, "fuel", "iberia", { lat: 40.4, lon: -3.7 })).toBeNull();
    const strip = s.installations.at(-1)!;
    play(s, 6); // built, so it has running costs
    const jet = s.aircraft[0]!;
    jet.at = { kind: "fuel", id: strip.id };
    expect(sellInstallationBlocker(s, strip.id)).toMatch(/on the ground/);
    jet.at = { kind: "base", id: base.id };
    const before = s.funds;
    const running = monthlyIncome(s).running;
    expect(sellInstallation(s, strip.id)).toBeNull();
    expect(s.funds - before).toBe(INSTALLATIONS.fuel.buildCost / 2);
    expect(installationById(s, strip.id)).toBeUndefined();
    expect(monthlyIncome(s).running).toBeLessThan(running);
  });
});

describe("saves", () => {
  it("round-trips a campaign", () => {
    const s = newCampaign("inquisitor", 21);
    play(s, 90);
    const back = deserialize(serialize(s));
    expect(back).toEqual(s);
  });

  it("rejects garbage and damaged saves with a clear error", () => {
    expect(() => deserialize("not json")).toThrow(SaveError);
    expect(() => deserialize('{"format":"other"}')).toThrow(/not a Vamps save/);
    const s = newCampaign("inquisitor", 2);
    const bad = JSON.parse(serialize(s));
    bad.state.installations[0].kind = "death_star";
    expect(() => deserialize(JSON.stringify(bad))).toThrow(/unknown installation/);
    bad.version = 999;
    expect(() => deserialize(JSON.stringify(bad))).toThrow(/newer version/);
  });

  it("rejects a save with a part missing or out of shape, and drops what refers to things that are gone", () => {
    const damaged: ((s: GameState) => void)[] = [
      (s) => delete s.regions.pacific,
      (s) => delete (s as Partial<GameState>).market,
      (s) => delete (s as Partial<GameState>).cases,
      (s) => (s.agents[0]!.aptitudes.combat = 900),
      (s) => (s.staff[0]!.name = 3 as never),
      (s) => (s.networks.huaca!.clues = -1),
      (s) => (s.installations.find((i) => i.kind === "base")!.rooms = undefined),
      (s) => (s.heat = NaN),
      (s) =>
        (s.section.tasks = [
          { id: "t", kind: "target", scope: { kind: "house", id: "nobody" }, points: 0 },
        ]),
    ];
    for (const harm of damaged) {
      const s = newCampaign("inquisitor", 2);
      harm(s);
      expect(() => deserialize(serialize(s)), String(harm)).toThrow(/damaged/);
    }
    const s = newCampaign("inquisitor", 2);
    s.section.tasks.unshift({ id: "t", kind: "lead", leadId: "gone", points: 0 });
    (s.shipments ??= []).push({ id: "x", toBaseId: "gone", arriveAt: s.time, items: {} });
    const back = deserialize(serialize(s));
    expect([back.section.tasks.length, back.shipments]).toEqual([1, []]);
  });
});

describe("personnel", () => {
  it("founds the Order with a team, two aircraft and candidates", () => {
    const s = newCampaign("inquisitor", 4);
    expect(s.agents).toHaveLength(STARTING_AGENTS);
    expect(s.agents.every((a) => a.baseId === "ob-padova")).toBe(true);
    expect(s.aircraft.map((a) => a.name).sort()).toEqual(["SERAPH-1", "SERAPH-2"]);
    expect(candidatesOf(s, "operator")).toHaveLength(6);
    expect(new Set([...s.agents, ...s.staff, ...s.candidates].map((a) => a.name)).size).toBe(
      s.agents.length + s.staff.length + s.candidates.length,
    );
  });

  it("recruits up to the quarters limit", () => {
    const s = newCampaign("novice", 4);
    s.funds = 1e9;
    for (let i = 0; i < 12; i++) {
      if (!candidatesOf(s, "operator").length) s.candidates.push(generateCandidate(s, "operator"));
      hire(s, "ob-padova", "operator");
    }
    // Beds are shared with the 8 founding scientists and engineers.
    expect(s.agents).toHaveLength(FACILITIES.quarters.start - s.staff.length);
    expect(hireBlocker(s, "ob-padova", "operator")).toMatch(/no free beds/);
  });

  it("needs a free hangar to buy, and a base has two at most", () => {
    const s = newCampaign("inquisitor", 4);
    s.funds = 1e9;
    expect(acquireBlocker(s, "ob-padova", "jet")).toMatch(/hangar/);
    expect(upgradeBase(s, "ob-padova", "hangar")).toMatch(/no room for more hangars/i);
    expect(sellAircraft(s, s.aircraft[1]!.id)).toBeNull();
    const funds = s.funds;
    expect(acquireAircraft(s, "ob-padova", "jet")).toBeNull();
    expect(s.aircraft.at(-1)!.name).toBe("SERAPH-2");
    expect(s.funds).toBe(funds - AIRCRAFT.jet.price); // bought outright
  });

  it("owns its two jets, sold on the dark web at list price while demand is full, less for the next", () => {
    const s = newCampaign("inquisitor", 4);
    const [first, second] = s.aircraft;
    expect(monthlyPersonnelCost(s).aircraft).toBe(2 * AIRCRAFT.jet.monthly);
    let funds = s.funds;
    expect(sellAircraft(s, first!.id)).toBeNull();
    expect(s.funds).toBe(funds + AIRCRAFT.jet.price);
    funds = s.funds;
    expect(sellAircraft(s, second!.id)).toBeNull();
    expect(s.funds - funds).toBeLessThan(AIRCRAFT.jet.price); // the market has one already
    expect(s.aircraft).toHaveLength(0);
  });

  it("buys aircraft on the dark web: a free hangar kept for each, flown in 40 hours later", () => {
    const s = newCampaign("inquisitor", 4);
    s.funds = 1e9;
    const order = { items: {}, info: [], aircraft: { jet: 1 }, baseId: "ob-padova" };
    expect(orderBlocker(s, order)).toMatch(/no free hangar/);
    expect(sellAircraft(s, s.aircraft[1]!.id)).toBeNull();
    expect(orderBlocker(s, { ...order, aircraft: { jet: 2 } })).toMatch(/room for 1/);
    const funds = s.funds;
    expect(placeOrder(s, order)).toBeNull();
    expect(s.funds).toBe(funds - AIRCRAFT.jet.price * (1 + TUMBLER_FEE));
    expect(orderBlocker(s, { ...order, aircraft: { jet: 1 } })).toMatch(/no free hangar/);
    const before = s.aircraft.length;
    play(s, 2);
    expect(s.aircraft).toHaveLength(before + 1);
    expect(s.aircraft.at(-1)).toMatchObject({ kind: "jet", baseId: "ob-padova" });
  });

  it("draws recruits from where support and presence are", () => {
    const s = newCampaign("inquisitor", 8);
    for (const id of Object.keys(s.regions))
      s.regions[id]!.support = id === "maritime_asia" ? 5 : -1;
    s.installations.push({
      id: "sigint-x",
      kind: "sigint",
      name: "Station Manila",
      regionId: "maritime_asia",
      pos: { lat: 14.6, lon: 121 },
      readyAt: s.time,
      evictionWarned: false,
    });
    const cultures = new Set(
      Array.from({ length: 30 }, () => generateCandidate(s, "operator").culture),
    );
    expect([...cultures].every((c) => c === "filipino" || c === "indonesian")).toBe(true);
  });
});

describe("operations and leads", () => {
  it("only surface as leads where SIGINT can hear them, or through a volunteer", () => {
    const s = newCampaign("inquisitor", 6);
    play(s, 120);
    const heard = sigintRates(s);
    expect(s.leads.every((l) => (heard.get(l.regionId) ?? 0) > 0 || l.via === "volunteer")).toBe(
      true,
    );
    expect(s.operations.length).toBeGreaterThan(5);
  });

  it("hears its own region well, neighbours a third as well, and stations add up", () => {
    const s = newCampaign("inquisitor", 6);
    s.installations = s.installations.filter((i) => i.kind !== "sigint");
    const station = (regionId: string, n: number) =>
      ({
        id: `t-${regionId}-${n}`,
        kind: "sigint",
        name: "T",
        regionId,
        pos: regionById(regionId)!.label,
        readyAt: 0,
        evictionWarned: false,
      }) as Installation;
    s.installations.push(station("central_europe", 1));
    let r = sigintRates(s);
    const own = r.get("central_europe")!;
    const near = r.get("eastern_europe")!;
    expect(detectionChance(own)).toBeGreaterThan(0.35);
    expect(near).toBeGreaterThan(0);
    expect(near).toBeCloseTo(own / 3);
    expect(r.has("iberia")).toBe(false); // not a neighbour
    expect(neighboursOf("france_benelux")).not.toContain("brazil"); // French Guiana doesn't count
    // Two in the region double it; one next door adds to it.
    s.installations.push(station("central_europe", 2));
    r = sigintRates(s);
    expect(r.get("central_europe")).toBeCloseTo(2 * own);
    s.installations.push(station("eastern_europe", 1));
    r = sigintRates(s);
    expect(r.get("central_europe")).toBeCloseTo(2 * own + near);
    expect(neighboursOf("eastern_europe")).toContain("central_europe");
  });

  it("disguises double agents as volunteer sources (none in Act I)", () => {
    const s = newCampaign("inquisitor", 6);
    s.story.act = 3; // doubles are an Act II and III mechanic: at the ordinary rate here
    const sigint = s.installations.find((i) => i.kind === "base")!;
    let doubles = 0;
    for (let i = 0; i < 400; i++) {
      s.operations.push({
        id: `op-t${i}`,
        bloodline: "carcassonne",
        kind: "recruitment",
        regionId: sigint.regionId,
        pos: sigint.pos,
        city: "X",
        startedAt: s.time,
        endsAt: s.time + 9 * DAY,
        leadId: null,
      });
    }
    s.events = [];
    for (const op of s.operations.filter((o) => o.id.startsWith("op-t")))
      surfaceLead(s, op, "sigint");
    let sources = 0;
    for (const l of s.leads) {
      if (l.kind === "double" || l.kind === "source") sources++;
      if (l.kind === "double") {
        doubles++;
        expect(shownLeadKind(l)).toBe("source");
      }
    }
    // SIGINT's sources are rarely doubles (volunteers' more often; sim/intel/humint.ts).
    expect(doubles).toBeGreaterThan(0);
    expect(doubles / sources).toBeLessThan(0.2);
    // Act I: weak leads, never doubles.
    s.story.act = 1;
    s.leads = [];
    for (const op of s.operations) op.leadId = null;
    for (const op of s.operations.filter((o) => o.id.startsWith("op-t")))
      surfaceLead(s, op, "sigint");
    expect(s.leads.length).toBeGreaterThan(100);
    expect(s.leads.some((l) => l.kind === "double")).toBe(false);
  });

  it("costs more support when a known lead is ignored", () => {
    const run = (withLead: boolean) => {
      const s = newCampaign("inquisitor", 6);
      s.nextOperation = Object.fromEntries(
        ["ashgrove", "huaca", "carcassonne", "sahel", "jade", "nullarbor"].map((b) => [b, 1e15]),
      );
      s.operations = [
        {
          id: "op-z",
          bloodline: "carcassonne",
          kind: "feeding",
          regionId: "iberia",
          pos: { lat: 40, lon: -3 },
          city: "Madrid",
          startedAt: s.time,
          endsAt: s.time + DAY,
          leadId: withLead ? "lead-gone" : null,
        },
      ];
      const before = s.regions.iberia!.support;
      s.time += 2 * DAY;
      hourlyOperations(s);
      return before - s.regions.iberia!.support;
    };
    expect(run(true)).toBeGreaterThan(run(false) * 2);
  });
});

describe("older saves", () => {
  it("from before 1.0 are refused", () => {
    const old = JSON.parse(serialize(newCampaign("inquisitor", 30)));
    old.version = FIRST_RELEASED - 1;
    expect(() => deserialize(JSON.stringify(old))).toThrow(/before 1\.0/);
  });

  it("from 16 lose the Lantern suit and the made-to-sell goods", () => {
    const old = JSON.parse(serialize(newCampaign("inquisitor", 30)));
    old.version = 16;
    const b = old.state.installations.find((i: { kind: string }) => i.kind === "base");
    b.armoury["lantern-suit"] = 2;
    old.state.agents[0].gear = { armour: "lantern-suit", stowed: [{ item: "lantern-suit" }] };
    old.state.market.stock.plasma = 3;
    old.state.market.demand.inserts = 0.4;
    old.state.research.done.push("lantern-suit");
    old.state.projects.push({ id: "p1", projectId: "make-plasma", baseId: b.id, progress: 0 });
    const s = deserialize(JSON.stringify(old));
    const base = s.installations.find((i) => i.kind === "base")!;
    expect(Object.keys(base.armoury ?? {})).not.toContain("lantern-suit");
    expect(s.agents[0]!.gear!.armour).toBeUndefined();
    expect(s.agents[0]!.gear!.stowed).toEqual([]);
    expect(s.market.stock).toEqual({});
    expect(s.market.demand).toEqual({});
    expect(s.research.done).not.toContain("lantern-suit");
    expect(s.projects).toEqual([]);
  });

  it("from 17 start an empty Adversary", () => {
    const old = JSON.parse(serialize(newCampaign("inquisitor", 30)));
    old.version = 17;
    delete old.state.adversary;
    expect(deserialize(JSON.stringify(old)).adversary).toEqual({});
  });

  it("from 18 lose the helmet: its slot is the head's, and helmets go wherever they are", () => {
    const old = JSON.parse(serialize(newCampaign("inquisitor", 30)));
    old.version = 18;
    const b = old.state.installations.find((i: { kind: string }) => i.kind === "base");
    b.armoury.helmet = 8;
    old.state.agents[0].gear = {
      armour: "tactical-vest",
      helmet: "helmet",
      stowed: [{ item: "helmet", in: "pack", x: 0, y: 0 }],
    };
    old.state.agents[1].gear = { helmet: "night-optics", stowed: [] };
    old.state.market.demand["item:helmet"] = 0.2;
    const s = deserialize(JSON.stringify(old));
    const base = s.installations.find((i) => i.kind === "base")!;
    expect(Object.keys(base.armoury ?? {})).not.toContain("helmet");
    expect(s.agents[0]!.gear).toEqual({ armour: "tactical-vest", stowed: [] });
    expect(s.agents[1]!.gear).toEqual({ head: "night-optics", stowed: [] });
    expect(s.market.demand).not.toHaveProperty("item:helmet");
  });

  it("from 1.0 on are upgraded step by step, and every released version has a step", () => {
    for (let v = FIRST_RELEASED; v < STATE_VERSION; v++) expect(MIGRATIONS[v]).toBeDefined();
    // A step runs on the state it's given, in order.
    const v = STATE_VERSION - 1;
    const had = MIGRATIONS[v];
    MIGRATIONS[v] = (st) => void (st.upgraded = true);
    try {
      expect(migrate({}, v)).toEqual({ upgraded: true });
    } finally {
      if (had) MIGRATIONS[v] = had;
      else delete MIGRATIONS[v];
    }
  });

  it("brings a save from before the research rework over: Strains become Analyses, the old topics go", () => {
    const st = {
      research: {
        done: [
          "archives-1",
          "vampire-physiology",
          "perfecti-strain",
          "strain-jade",
          "lineage-jade",
        ],
      },
      engineering: { done: ["make-isr-drone", "station-retrofit"] },
      projects: [
        { projectId: "perfecti-strain" },
        { projectId: "family-tree" },
        { projectId: "provirus" },
      ],
      market: { sold: { "forensic-pathology": {}, "signal-analysis": {} } },
    } as Record<string, unknown>;
    MIGRATIONS[20]!(st);
    const done = (st.research as { done: string[] }).done;
    // The old Perfecti strain was her house analysed: it doesn't open Act III.
    expect(done).toEqual(
      expect.arrayContaining(["archives-1", "analysis-carcassonne", "analysis-jade"]),
    );
    expect(done).not.toContain("perfecti-strain");
    expect(done).not.toContain("lineage-jade");
    expect((st.engineering as { done: string[] }).done).toEqual(["station-retrofit"]);
    expect(st.projects).toEqual([{ projectId: "provirus" }]);
    expect(Object.keys((st.market as { sold: object }).sold)).toEqual(["signal-analysis"]);
  });

  it("turns a UHMWPE vest into a soft vest wherever it is, and a stored one joins the soft vests", () => {
    const st = {
      installations: [{ armoury: { "uhmwpe-vest": 2, "soft-vest": 1, rifle: 3 } }],
      agents: [{ gear: { armour: "uhmwpe-vest", stowed: [{ item: "uhmwpe-vest", x: 0 }] } }],
      aircraft: [{ cargo: { items: { "uhmwpe-vest": 1 } } }],
      market: { demand: { "item:uhmwpe-vest": 0.5 } },
      missions: [
        { battle: { live: { battle: { units: [{ gear: { armour: "uhmwpe-vest" } }] } } } },
      ],
    } as Record<string, unknown>;
    MIGRATIONS[22]!(st);
    expect(JSON.stringify(st)).not.toMatch(/uhmwpe/);
    expect(st).toMatchObject({
      installations: [{ armoury: { "soft-vest": 3, rifle: 3 } }],
      agents: [{ gear: { armour: "soft-vest", stowed: [{ item: "soft-vest", x: 0 }] } }],
      aircraft: [{ cargo: { items: { "soft-vest": 1 } } }],
      market: { demand: { "item:soft-vest": 0.5 } },
    });
  });

  it("takes the UV flares and strobes, and their workshop jobs, out of a save wherever they are", () => {
    const st = {
      installations: [{ armoury: { "uv-flare": 2, strobe: 1, rifle: 3 } }],
      agents: [
        {
          gear: {
            stowed: [
              { item: "strobe", x: 0 },
              { item: "medkit", x: 1 },
            ],
          },
        },
      ],
      aircraft: [{ cargo: { items: { "uv-flare": 1 }, laid: [{ item: "uv-flare" }] } }],
      market: { demand: { "item:strobe": 0.5, "item:frag": 0.2 } },
      engineering: { done: ["make-uv-flare", "make-flashbang"] },
      projects: [{ projectId: "make-strobe" }, { projectId: "make-flashbang" }],
      missions: [
        {
          battle: {
            live: { battle: { uv: { 4: 1 }, floor: [{ item: "strobe" }], units: [] } },
          },
        },
      ],
    } as Record<string, unknown>;
    MIGRATIONS[23]!(st);
    expect(JSON.stringify(st)).not.toMatch(/uv|strobe/);
    expect(st).toMatchObject({
      installations: [{ armoury: { rifle: 3 } }],
      agents: [{ gear: { stowed: [{ item: "medkit", x: 1 }] } }],
      market: { demand: { "item:frag": 0.2 } },
      engineering: { done: ["make-flashbang"] },
      projects: [{ projectId: "make-flashbang" }],
    });
  });
});

describe("experience", () => {
  it("raises stats up to the cap and says so", () => {
    const s = newCampaign("inquisitor", 3);
    const a = s.agents[0]!;
    a.aptitudes.tradecraft = APTITUDE_CAP - 1;
    expect(train(a, "tradecraft", 3)).toBe(1);
    expect(a.aptitudes.tradecraft).toBe(APTITUDE_CAP);
    expect(train(a, "tradecraft", 2)).toBe(0);
    const before = a.aptitudes.insight;
    const line = improvementLine(a, { insight: train(a, "insight", 2), tradecraft: 0 });
    expect(a.aptitudes.insight).toBe(before + 2);
    expect(line).toBe(`${a.female ? "Sr." : "Br."} ${a.name}: Insight +2`);
    expect(improvementLine(a, { combat: 0 })).toBeNull();
  });
});
