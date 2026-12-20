import { describe, expect, it } from "vitest";
import { newCampaign } from "./campaign";
import { destroyBloodline } from "./bloodlines";
import {
  dailyFronts,
  doublesFactor,
  EUROPE_HELD_SUPPORT,
  exposeBase,
  frontPressure,
  INFLUENCE_PER_DAY,
  priorFactor,
  standingLieutenant,
  TRACED_REFUEL_SECRECY,
} from "./fronts";
import { theFall } from "./story";
import { accessBlocker, recruitAsset } from "../intel/humint";
import {
  basesUnderThreat,
  dailyNetworks,
  lairFromLieutenant,
  learnOfLair,
  networkOf,
} from "../intel/networks";
import { localRefuelSecrecy, refuelLocally } from "../missions/flight";
import { anchorOf, neutralAnchor, runningCost, settleSupport } from "../economy/economy";
import { PERFECTI_SAMPLE } from "../../data/equipment";
import { stockAt } from "../people/equipment";
import { addAircraft } from "../testing";
import type { GameState } from "../core/state";

const quiet = (seed = 1) => {
  const s = newCampaign("inquisitor", seed);
  s.nextOperation = Object.fromEntries(
    ["ashgrove", "huaca", "carcassonne", "sahel", "jade", "nullarbor"].map((b) => [b, 1e15]),
  );
  s.coverUps = [];
  return s;
};
const fallen = (seed = 1) => {
  const s = quiet(seed);
  theFall(s);
  s.events = [];
  return s;
};
const MILAN = { lat: 45.46, lon: 9.19 };
const cellOf = (s: GameState) => s.installations.find((i) => i.kind === "base")!;

describe("the fronts", () => {
  it("no jet lands below 0 support without a facilitator", () => {
    const s = quiet();
    s.regions.brazil!.support = 0.4;
    expect(accessBlocker(s, "brazil")).toBeNull();
    s.regions.brazil!.support = -1;
    expect(accessBlocker(s, "brazil")).toMatch(/turned against the Church/);
    recruitAsset(s, "facilitator", "customs officer", "brazil", "Santos", {
      lat: -23.9,
      lon: -46.3,
    });
    expect(accessBlocker(s, "brazil")).toBeNull();
  });

  it("the fall: Europe held below 0, every European source dead, the Perfecti Sample out, standing orders", () => {
    const s = quiet();
    recruitAsset(s, "informant", "barman", "italy", "Milan", MILAN);
    const padova = cellOf(s);
    padova.armoury = { ...padova.armoury, "sample-vampire-carcassonne": 1 };
    // Nobody at home to hold the stairs: the staff carry it out.
    for (const a of s.agents) a.baseId = "elsewhere";
    s.agents[0]!.baseId = padova.id;
    s.agents[0]!.hp = 1;
    theFall(s);
    for (const id of ["italy", "france_benelux", "nordic"])
      expect(s.regions[id]!.support).toBeLessThanOrEqual(EUROPE_HELD_SUPPORT);
    expect(accessBlocker(s, "italy")).toMatch(/Europe is closed/);
    expect(s.assets.some((a) => a.regionId === "italy")).toBe(false);
    const fell = s.events.find((e) => /has fallen/.test(e.title))!;
    expect(fell.body).toMatch(/every source we had in Europe was found dead/);
    expect(fell.body).toMatch(/The Perfecti Sample got out/);
    const held =
      s.aircraft.some((a) => (a.cargo?.items?.[PERFECTI_SAMPLE] ?? 0) > 0) ||
      s.installations.some((i) => stockAt(i, PERFECTI_SAMPLE) > 0);
    expect(held).toBe(true);
    const orders = s.events.find((e) => e.title === "Standing orders")!;
    expect(orders.body).toMatch(/We lost Europe\. For now\./);
    expect(orders.body).toMatch(/influence operations/);
  });

  it("each front stands until its head falls, and bites harder for every house fallen (but CI)", () => {
    const s = quiet();
    expect(frontPressure(s, "ci")).toBe(0); // Act I: none yet
    theFall(s);
    expect(frontPressure(s, "ci")).toBe(1);
    expect(doublesFactor(s)).toBe(2);
    expect(priorFactor(s)).toBeCloseTo(0.75);
    destroyBloodline(s, "huaca"); // a lieutenant counts
    expect(frontPressure(s, "influence")).toBeCloseTo(1.25);
    // Counterintelligence doesn't harden: the Jade are as hard at the end as at the fall (user).
    expect(frontPressure(s, "ci")).toBe(1);
    expect(priorFactor(s)).toBeCloseTo(0.75);
    destroyBloodline(s, "jade");
    expect(frontPressure(s, "ci")).toBe(0);
    expect(doublesFactor(s)).toBe(1);
    expect(priorFactor(s)).toBe(1);
    expect(frontPressure(s, "logistics")).toBeCloseTo(1.5);
  });

  it("influence: support worn down outside Europe; Europe held below 0 until Ashgrove falls", () => {
    const s = fallen();
    const before = s.regions.brazil!.support;
    s.assets = [];
    dailyFronts(s);
    expect(s.regions.brazil!.support).toBeCloseTo(before - INFLUENCE_PER_DAY);
    expect(anchorOf(s, "italy")).toBe(EUROPE_HELD_SUPPORT);
    destroyBloodline(s, "ashgrove");
    const now = s.regions.brazil!.support;
    dailyFronts(s);
    expect(s.regions.brazil!.support).toBe(now);
    // The rest of the world settles back; Europe stays where it is until a media campaign moves it.
    expect(anchorOf(s, "brazil")).toBe(neutralAnchor("brazil"));
    expect(anchorOf(s, "italy")).toBeNull();
    const italy = s.regions.italy!.support;
    settleSupport(s);
    expect(s.regions.italy!.support).toBe(italy);
  });

  it("no doubles in Act I: candidates, source leads and agents turned", () => {
    const s = quiet();
    expect(doublesFactor(s)).toBe(0);
    theFall(s);
    expect(doublesFactor(s)).toBeGreaterThan(1);
  });

  it("Act III: Agnes, her lair found, reaches any base of ours", () => {
    const s = fallen();
    const cell = cellOf(s);
    const lair = networkOf(s, "carcassonne").sites.find((x) => x.kind === "lair")!;
    lair.pos = { lat: 60, lon: 25 }; // far from Douala
    expect(basesUnderThreat(s, "carcassonne")).toEqual([]);
    s.story.act = 3;
    expect(basesUnderThreat(s, "carcassonne").map((b) => b.id)).toEqual([cell.id]);
  });

  it("logistics: a local refuel costs secrecy and is traced home; broken, it costs none and our airfields come cheaper", () => {
    const s = fallen();
    const cell = cellOf(s);
    const jet = addAircraft(s, cell.id);
    jet.at = { kind: "field", city: "Lagos", regionId: "west_africa" };
    jet.fuelNm = 100;
    s.funds = 10_000_000;
    expect(localRefuelSecrecy(s)).toBe(TRACED_REFUEL_SECRECY);
    const secrecy = s.secrecy;
    expect(refuelLocally(s, jet.id)).toBeNull();
    expect(secrecy - s.secrecy).toBeCloseTo(TRACED_REFUEL_SECRECY);
    expect(s.exposures?.some((e) => e.baseId === cell.id)).toBe(true);
    const station = {
      ...cell,
      id: "fuel-x",
      kind: "fuel" as const,
      cell: undefined,
      readyAt: 0,
    };
    s.installations.push(station);
    const dear = runningCost(s, station);
    destroyBloodline(s, "nullarbor");
    expect(localRefuelSecrecy(s)).toBe(0);
    expect(runningCost(s, station)).toBeLessThan(dear);
  });

  it("counterintelligence: our sources are found and killed now and then", () => {
    const s = fallen();
    for (let i = 0; i < 40; i++)
      recruitAsset(s, "informant", "barman", "brazil", "Recife", { lat: -8, lon: -35 });
    for (let d = 0; d < 60; d++) dailyFronts(s);
    expect(s.assets.length).toBeLessThan(40);
    expect(s.events.some((e) => /is lost$/.test(e.title))).toBe(true);
  });

  it("a head's lair: its own den and its lieutenant's lair, in either order, pinpoint it", () => {
    // Its den first: the region; the lieutenant's lair: the rest.
    const s = fallen();
    expect(standingLieutenant(s, "ashgrove")).toBe("huaca");
    expect(standingLieutenant(s, "jade")).toBeNull();
    const dens = networkOf(s, "ashgrove").sites.filter((x) => x.kind === "den");
    expect(learnOfLair(s, "ashgrove", dens[0]!.id, "domex")).toBe("narrowed");
    expect(learnOfLair(s, "ashgrove", dens[1]!.id, "domex")).toBeNull(); // a second den knows no more
    expect(s.bloodlines.ashgrove!.lairId).toBeNull();
    destroyBloodline(s, "huaca");
    expect(lairFromLieutenant(s, "huaca")).toHaveLength(1);
    expect(s.bloodlines.ashgrove!.lairId).toBeTruthy();
    expect(s.sites.some((x) => x.kind === "lair" && x.bloodline === "ashgrove")).toBe(true);

    // The lieutenant's lair first: the region; then its own den: the place.
    const t = fallen();
    destroyBloodline(t, "sahel");
    expect(lairFromLieutenant(t, "sahel")).toHaveLength(1);
    expect(t.bloodlines.nullarbor!.lairId).toBeNull();
    const den = networkOf(t, "nullarbor").sites.find((x) => x.kind === "den")!;
    expect(learnOfLair(t, "nullarbor", den.id, "interrogation")).toBe("pinpointed");
    expect(t.bloodlines.nullarbor!.lairId).toBeTruthy();

    // Shen, with no lieutenant: one den is enough.
    const jadeDen = networkOf(s, "jade").sites.find((x) => x.kind === "den")!;
    expect(learnOfLair(s, "jade", jadeDen.id, "domex")).toBe("pinpointed");
  });

  it("a base a house knows of (a flight traced, one of ours taken) may be raided, lair found or not", () => {
    const s = fallen();
    const cell = cellOf(s);
    exposeBase(s, "sahel", cell.id, 200);
    let d = 0;
    for (; d < 200 && s.exposures?.length; d++) {
      dailyNetworks(s);
      s.time += 86_400_000;
    }
    expect(d).toBeLessThan(200);
    expect(s.events.some((e) => e.title.startsWith(cell.name))).toBe(true);
    expect(s.exposures?.some((e) => e.baseId === cell.id)).toBe(false);
  });
});
