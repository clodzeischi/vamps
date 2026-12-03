// A dud (docs/design/levels.md, Gameplays): the site moved on while the team
// was on its way. The team lands to an empty hideout: search it, or leave.
import { afterEach, describe, expect, it } from "vitest";
import { newCampaign } from "../campaign/campaign";
import { advance, dismissEvent } from "../core/clock";
import { autoResolveBattle, finishBattle } from "./battles";
import { decide } from "./arrival";
import { dispatch } from "./dispatch";
import { tactical } from "./plays";
import type { GameState } from "../core/state";
import { DAY } from "../core/time";
import { moveSite, revealSite } from "../intel/networks";
import { battleForMission, battleOutcome } from "../../tactical/campaign";
import { agents, enemies } from "../../tactical/battle";
import { checkEnd } from "../../tactical/turns";

const quiet = (seed = 1) => {
  const s = newCampaign("inquisitor", seed);
  s.nextOperation = Object.fromEntries(
    ["ashgrove", "huaca", "carcassonne", "sahel", "jade", "nullarbor"].map((b) => [b, 1e15]),
  );
  s.coverUps = [];
  s.story.fallAt = 8.64e15;
  s.events = [];
  return s;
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

/** A nest of the house on the map, a team flying to it, and the nest moving on before it lands. */
function strikeOnMovedNest(seed = 2) {
  const s = quiet(seed);
  const ns = s.networks.carcassonne!.sites.find((x) => x.kind === "nest" && !x.known)!;
  // Within the helicopter's reach of Padova.
  Object.assign(ns, { regionId: "italy", city: "Verona", pos: { lat: 45.44, lon: 10.99 } });
  const site = revealSite(s, ns, "carcassonne");
  const heli = s.aircraft.find((a) => a.kind === "jet")!;
  expect(
    dispatch(s, {
      target: { kind: "site", id: site.id },
      baseId: "ob-padova",
      aircraftId: heli.id,
      agentIds: s.agents.slice(0, 4).map((a) => a.id),
    }),
  ).toBeNull();
  const city = ns.city;
  moveSite(s, ns, "carcassonne");
  // Moved on, but kept for the team on its way.
  expect(s.sites.find((x) => x.id === site.id)?.moved).toBe(true);
  return { s, site, ns, from: city };
}

afterEach(() => {
  tactical.on = false;
});

describe("a dud", () => {
  it("the team lands to an empty place: search it or leave", () => {
    const { s } = strikeOnMovedNest();
    const e = until(s, "arrival")!;
    expect(e).toBeTruthy();
    const m = s.missions[0]!;
    expect(m.dud).toBe(true);
    expect(m.decision!.situation).toMatch(/moved on/);
    expect(m.decision!.options.map((o) => o.id)).toEqual(["search", "leave"]);
  });

  it("leaving takes the stale site off the map and sends the team home", () => {
    const { s, site } = strikeOnMovedNest();
    until(s, "arrival");
    decide(s, s.missions[0]!.id, "leave");
    expect(s.sites.some((x) => x.id === site.id)).toBe(false);
    expect(s.missions[0]?.phase ?? "returning").toBe("returning");
  });

  it("a search on the battlescape: nobody hostile, the evidence in the hideout, done when the team leaves", () => {
    tactical.on = true;
    const { s } = strikeOnMovedNest();
    until(s, "arrival");
    const m = s.missions[0]!;
    decide(s, m.id, "search");
    const e = until(s, "battle", 1)!;
    expect(e.body).toMatch(/stands empty/);
    expect(m.battle!.dud).toBe(true);
    const { battle: b } = battleForMission(s, m);
    expect(b.dud).toBe(true);
    expect(enemies(b)).toHaveLength(0);
    expect(b.loot).toHaveLength(0);
    expect(b.evidence!.length).toBeGreaterThanOrEqual(2);
    expect(b.units.some((u) => u.kind === "civilian")).toBe(true);
    // Nobody to kill doesn't end it: leaving does.
    expect(checkEnd(b)).toEqual([]);
    for (const a of agents(b)) a.evacuated = true;
    checkEnd(b);
    expect(b.result).toBe("won");
  });

  it("finding most of what they left says where they went: the nest back on the map", () => {
    tactical.on = true;
    const { s, ns } = strikeOnMovedNest();
    until(s, "arrival");
    const m = s.missions[0]!;
    decide(s, m.id, "search");
    until(s, "battle", 1);
    const { battle: b } = battleForMission(s, m);
    for (const ev of b.evidence!) ev.found = true;
    b.witnesses = ["c0"];
    b.witnessProfile = { c0: 2 }; // a pistol and a soft vest
    for (const a of agents(b)) a.evacuated = true;
    checkEnd(b);
    const secrecy = s.secrecy;
    expect(finishBattle(s, m.id, battleOutcome(b))).toBeNull();
    const debrief = until(s, "debrief", 1)!;
    expect(debrief.title).toMatch(/^Success/);
    expect(debrief.body).toMatch(new RegExp(`address in ${ns.city}`));
    expect(ns.known).toBe(true);
    expect(s.sites.some((x) => x.netId === ns.id && !x.moved)).toBe(true);
    // A neighbour saw them.
    expect(s.secrecy).toBeLessThan(secrecy);
  });

  it("left to the team, the search is a check", () => {
    tactical.on = true;
    const { s } = strikeOnMovedNest();
    until(s, "arrival");
    const m = s.missions[0]!;
    decide(s, m.id, "search");
    until(s, "battle", 1);
    expect(autoResolveBattle(s, m.id)).toBeNull();
    expect(until(s, "debrief", 1)!.title).toMatch(/^(Success|Partial success|Failure):/);
  });
});
