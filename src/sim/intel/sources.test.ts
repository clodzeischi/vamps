import { describe, expect, it } from "vitest";
import { deserialize, serialize } from "../../save/format";
import { newCampaign } from "../campaign/campaign";
import { hourlyCoverUps, startCoverUp } from "../campaign/coverups";
import type { CoverUp, GameState, LeadKind } from "../core/state";
import { DAY } from "../core/time";
import { monthlyIncome } from "../economy/economy";
import { ASSET_KINDS, assetFee, type AssetKind } from "./humint";
import { openCase } from "./intel";
import { networkOf, revealSite } from "./networks";
import {
  arrangeMeeting,
  dailySources,
  isCaught,
  lookForSource,
  meetingBlocker,
  openFile,
  springTrap,
  type Purpose,
} from "./sources";

const MILAN = { lat: 45.46, lon: 9.19 };
const QUIET = Object.fromEntries(
  ["ashgrove", "huaca", "carcassonne", "sahel", "jade", "nullarbor"].map((b) => [b, 1e15]),
);

/** A quiet campaign with one source lead in Milan, tied to an operation run from a Perfecti nest. */
function withLead(
  kind: LeadKind = "source",
  asset: AssetKind = "informant",
  seed = 1,
  who = ASSET_KINDS[asset].roles[0],
) {
  const s = newCampaign("inquisitor", seed);
  s.nextOperation = { ...QUIET };
  s.story.fallAt = 8.64e15;
  s.coverUps = [];
  const nest = networkOf(s, "carcassonne").sites.find((x) => x.kind === "nest")!;
  s.operations.push({
    id: "op-t",
    bloodline: "carcassonne",
    kind: "recruitment",
    regionId: "italy",
    pos: MILAN,
    city: "Milan",
    startedAt: s.time,
    endsAt: s.time + 9 * DAY,
    leadId: "lead-t",
    siteId: nest.id,
  });
  s.leads.push({
    id: "lead-t",
    opId: "op-t",
    kind,
    regionId: "italy",
    pos: MILAN,
    city: "Milan",
    appearedAt: s.time,
    expiresAt: s.time + 4 * DAY,
    intel: 0.7,
    title: "Test, Milan",
    text: "",
    missionId: null,
    via: "humint",
    caseId: openCase(s, true, 0.6).id,
    who,
    asset,
  });
  return { s, nest };
}

/** Runs a covert job to its end with the first free operative. */
function run(s: GameState, c: CoverUp | string, agentId = s.agents[0]!.id) {
  if (typeof c === "string") throw new Error(c);
  expect(startCoverUp(s, c.id, [agentId])).toBeNull();
  s.time = c.doneAt;
  hourlyCoverUps(s);
  s.events = [];
}
const meet = (s: GameState, id: string, p: Purpose) => run(s, arrangeMeeting(s, id, p));

describe("sources", () => {
  it("a lead opens a file; meetings fill it in; from the third, the pitch; then a fee", () => {
    let recruited = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { s } = withLead("source", "facilitator", seed);
      for (const a of s.agents)
        for (const k of ["insight", "tradecraft", "faith", "combat"] as const) a.aptitudes[k] = 90;
      const a = openFile(s, "lead-t");
      if (typeof a === "string") throw new Error(a);
      expect(s.leads).toHaveLength(0);
      expect(a.stage).toBe("contact");
      expect(a.known).toEqual({});
      expect(monthlyIncome(s).humint).toBe(0); // a contact costs nothing
      expect(meetingBlocker(s, a.id, "pitch")).toMatch(/Too soon/);
      meet(s, a.id, "intro");
      if (!s.assets.includes(a)) continue;
      expect(Object.keys(a.known).length + Object.keys(a.read).length).toBeGreaterThan(0);
      meet(s, a.id, "develop");
      if (!s.assets.includes(a)) continue;
      expect(meetingBlocker(s, a.id, "pitch")).toBeNull();
      meet(s, a.id, "pitch");
      if (a.stage !== "agent") continue;
      recruited++;
      expect(a.monthly).toBe(assetFee(s, "facilitator", "italy", a.motive));
      expect(monthlyIncome(s).humint).toBe(a.monthly);
      expect(meetingBlocker(s, a.id, "debrief")).toBeNull();
      expect(deserialize(serialize(s)).assets[0]!.stage).toBe("agent");
    }
    expect(recruited).toBeGreaterThan(6);
  });

  it("a double's trap springs at a meeting after the first: the handler is taken", () => {
    let taken = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { s } = withLead("double", "informant", seed);
      for (const a of s.agents) a.aptitudes.insight = 5; // nobody reads them
      const a = openFile(s, "lead-t");
      if (typeof a === "string") throw new Error(a);
      expect(a.vamps).toBe("theirs");
      const n = s.agents.length;
      meet(s, a.id, "intro");
      expect(s.agents).toHaveLength(n); // never at the first
      for (let i = 0; i < 4 && s.assets.includes(a); i++)
        meet(s, a.id, a.stage === "agent" ? "debrief" : a.meetings >= 2 ? "pitch" : "develop");
      if (s.agents.length === n - 1) taken++;
    }
    expect(taken).toBeGreaterThan(8);
  });

  it("a good read catches a double, and its trap can be turned on it", () => {
    let caught = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const { s } = withLead("double", "informant", seed);
      for (const a of s.agents)
        for (const k of ["insight", "tradecraft", "faith", "combat"] as const) a.aptitudes[k] = 95;
      const a = openFile(s, "lead-t");
      if (typeof a === "string") throw new Error(a);
      meet(s, a.id, "intro");
      for (let i = 0; i < 3 && s.assets.includes(a) && !isCaught(a); i++) meet(s, a.id, "develop");
      if (!isCaught(a)) continue;
      caught++;
      expect(meetingBlocker(s, a.id, "develop")).toMatch(/whose they are/);
      expect(springTrap(s, a.id)).toBeNull();
      expect(s.leads[0]!.trap).toBe(true);
      expect(s.assets).toHaveLength(0);
    }
    expect(caught).toBeGreaterThan(3);
  });

  it("a high-tier informant near a den tree gives up its nests, a debrief at a time", () => {
    const { s, nest } = withLead("source", "informant", 2, "police detective");
    const a = openFile(s, "lead-t");
    if (typeof a === "string") throw new Error(a);
    expect(a.access?.denId).toBe(nest.parentId);
    a.stage = "agent";
    a.vamps = "uneasy";
    a.us = "committed";
    for (const x of s.agents)
      for (const k of ["insight", "tradecraft", "faith", "combat"] as const) x.aptitudes[k] = 95;
    const before = s.sites.length;
    meet(s, a.id, "debrief");
    expect(s.sites.length).toBe(before + 1);
    // Too soon: nothing new.
    meet(s, a.id, "debrief");
    expect(s.sites.length).toBe(before + 1);
    s.time += 11 * DAY;
    meet(s, a.id, "debrief");
    expect(s.sites.length).toBeGreaterThanOrEqual(before + 1);
  });

  it("a low-tier informant tells their one nest at the first good meeting, and nothing after", () => {
    const { s, nest } = withLead("source", "informant", 2, "night porter");
    const a = openFile(s, "lead-t");
    if (typeof a === "string") throw new Error(a);
    expect(a.access).toBeNull();
    expect(a.target?.siteId).toBe(nest.id);
    a.vamps = "uneasy";
    a.us = "committed";
    for (const x of s.agents)
      for (const k of ["insight", "tradecraft", "faith", "combat"] as const) x.aptitudes[k] = 95;
    meet(s, a.id, "intro");
    expect(s.sites.some((x) => x.netId === nest.id)).toBe(true);
    // Recruited, they have nothing more: no debrief finds anything, and they hear nothing.
    a.stage = "agent";
    const before = s.sites.length;
    s.time += 11 * DAY;
    meet(s, a.id, "debrief");
    expect(s.sites.length).toBe(before);
  });

  it("a high-tier informant finds another den when theirs falls, and reports operations unasked", () => {
    const { s } = withLead("source", "informant", 2, "police detective");
    const a = openFile(s, "lead-t");
    if (typeof a === "string") throw new Error(a);
    a.stage = "agent";
    a.vamps = "uneasy";
    a.us = "committed";
    for (const x of s.agents)
      for (const k of ["insight", "tradecraft", "faith", "combat"] as const) x.aptitudes[k] = 95;
    const net = networkOf(s, "carcassonne");
    const old = net.sites.find((x) => x.id === a.access!.denId)!;
    const other = net.sites.find((x) => x.kind === "den" && x !== old)!;
    Object.assign(other, { regionId: "italy", city: "Milan", pos: { ...MILAN } });
    old.raided = true;
    meet(s, a.id, "debrief");
    expect(a.access?.denId).toBe(other.id);

    s.operations.push({
      id: "op-u",
      bloodline: "carcassonne",
      kind: "feeding",
      regionId: "italy",
      pos: MILAN,
      city: "Milan",
      startedAt: s.time,
      endsAt: s.time + 400 * DAY,
      leadId: null,
    });
    for (let d = 0; d < 120 && !s.leads.some((l) => l.opId === "op-u"); d++) {
      s.time += DAY;
      dailySources(s);
      s.events = [];
    }
    expect(s.leads.find((l) => l.opId === "op-u")?.via).toBe("humint");
  });

  it("contacts left alone go cold; agents left alone drift away", () => {
    const { s } = withLead();
    const a = openFile(s, "lead-t");
    if (typeof a === "string") throw new Error(a);
    s.time += 31 * DAY;
    dailySources(s);
    expect(s.assets).toHaveLength(0);

    const t = withLead("source", "informant", 3).s;
    const b = openFile(t, "lead-t");
    if (typeof b === "string") throw new Error(b);
    b.stage = "agent";
    b.us = "wary";
    for (let d = 0; d < 400 && t.assets.length; d++) {
      t.time += DAY;
      dailySources(t);
      t.events = [];
    }
    expect(t.assets).toHaveLength(0);
  });

  it("looking around a known nest finds someone with a view of its den", () => {
    let found = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const { s, nest } = withLead("source", "informant", seed);
      s.leads = [];
      const site = revealSite(s, nest, "carcassonne");
      for (const a of s.agents) a.aptitudes.tradecraft = 95;
      run(s, lookForSource(s, site.id));
      const a = s.assets[0];
      if (!a) continue;
      found++;
      expect(a.stage).toBe("contact");
      expect(a.access?.denId).toBe(nest.parentId);
      expect(a.known.access).toBe(true);
      expect(lookForSource(s, site.id)).toMatch(/already have someone/);
    }
    expect(found).toBeGreaterThan(6);
  });
});
