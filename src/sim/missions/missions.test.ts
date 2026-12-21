import type { KitId } from "../../data/kit";
import { dressFor } from "../testing";
import { revealSite } from "../intel/networks";
import { openCase } from "../intel/intel";
import { setRooms } from "../base/building";
import { isCraftDeployed, isDeployed } from "../core/state";
import { describe, expect, it } from "vitest";
import { deserialize, serialize } from "../../save/format";
import { newCampaign } from "../campaign/campaign";
import { advance, dismissEvent } from "../core/clock";
import { fight, winChance } from "./combat";
import { decide, decisionOptions, holdMission, startMission } from "./arrival";
import { tactical } from "./plays";
import { finishBattle } from "./battles";
import { battleForMission, battleOutcome } from "../../tactical/campaign";
import { agents, enemies } from "../../tactical/battle";
import { checkEnd } from "../../tactical/turns";
import { sendTeam, teamBlocker, type TeamPlan } from "../testing";
import { craftRings, flyHome, flyTo, LOCAL_REFUEL, refuelLocally, SEDATION_HOURS } from "./flight";
import { rng } from "../core/rng";
import type { GameState, LeadKind } from "../core/state";
import { DAY, HOUR, isNight, localClock } from "../core/time";

const MILAN = { lat: 45.46, lon: 9.19 };

/** A quiet campaign (no bloodline operations) with one lead near Padova. */
function withLead(kind: LeadKind, seed = 1, pos = MILAN) {
  const s = newCampaign("inquisitor", seed);
  s.nextOperation = Object.fromEntries(
    ["ashgrove", "huaca", "carcassonne", "sahel", "jade", "nullarbor"].map((b) => [b, 1e15]),
  );
  s.operations.push({
    id: "op-t",
    bloodline: "carcassonne",
    kind: "feeding",
    regionId: "italy",
    pos,
    city: "Milan",
    startedAt: s.time,
    endsAt: s.time + 9 * DAY,
    leadId: "lead-t",
  });
  s.leads.push({
    id: "lead-t",
    opId: "op-t",
    kind,
    regionId: "italy",
    pos,
    city: "Milan",
    appearedAt: s.time,
    expiresAt: s.time + 4 * DAY,
    intel: 0.7,
    title: "Test, Milan",
    text: "",
    missionId: null,
    caseId: openCase(s, true, 0.75).id,
    via: "sigint",
  });
  return s;
}

const jet = (s: GameState) => s.aircraft.find((a) => a.kind === "jet")!.id;

/** A plan for the first `n` operatives, dressed for a posture (what they carry decides it now). */
function plan(s: GameState, n: number, kit: KitId = "plainclothes", aircraftId = jet(s)): TeamPlan {
  const agentIds = s.agents.slice(0, n).map((a) => a.id);
  dressFor(s, agentIds, kit);
  return { target: { kind: "lead", id: "lead-t" }, aircraftId, agentIds };
}

/** Every aircraft idle away from home flies back, and the clock runs until they're down. */
function homeAll(s: GameState) {
  while (s.events.length) dismissEvent(s);
  for (const a of s.aircraft)
    if (!a.flight && isCraftDeployed(s, a) && !s.missions.some((m) => m.craftIds.includes(a.id)))
      expect(flyHome(s, a.id)).toBeNull();
  until(s, "never", 3);
}

/** Runs the clock until an event of `kind` is at the front (dismissing others). */
function until(s: GameState, kind: string, days = 10) {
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

/** Holds a team on the ground until it is dark there, and asks for its orders again. */
function afterDark(s: GameState, missionId: string) {
  const m = s.missions.find((x) => x.id === missionId)!;
  if (isNight(s.time, m.pos.lon)) return;
  expect(holdMission(s, m.id)).toBeNull();
  while (!isNight(s.time, m.pos.lon)) advance(s, HOUR);
  expect(startMission(s, m.id)).toBeNull();
}

describe("flying a team out", () => {
  it("costs no secrecy to send, even a tactical squad by jet: only being seen there does", () => {
    const s = withLead("capture");
    s.agents.push(...["x", "y"].flatMap((t) => s.agents.map((a) => ({ ...a, id: a.id + t }))));
    const before = s.secrecy;
    expect(sendTeam(s, plan(s, 8, "tactical", jet(s)))).toBeNull();
    expect(s.secrecy).toBe(before);
  });

  it("pays by the nautical mile as it takes off", () => {
    const s = withLead("capture");
    const funds = s.funds;
    expect(sendTeam(s, plan(s, 2))).toBeNull();
    const a = s.aircraft.find((x) => x.id === jet(s))!;
    expect(funds - s.funds).toBe(a.flight!.cost);
    expect(a.flight!.cost).toBeGreaterThan(0);
    expect(a.flight!.cost).toBeLessThan(10_000); // Padova to Milan: about 130 nm at $20
  });

  it("checks the team, the aircraft and the reach", () => {
    const s = withLead("capture");
    // The wounded may go (with the HP they have left); someone already out may not.
    s.agents[0]!.woundedUntil = s.time + DAY;
    s.agents[0]!.hp = Math.round(s.agents[0]!.vitality / 2);
    expect(teamBlocker(s, plan(s, 2))).toBeNull();
    s.agents[0]!.woundedUntil = 0;
    s.agents[0]!.hp = s.agents[0]!.vitality;
    s.agents[0]!.arriveAt = 9e15; // away (in transit)
    expect(teamBlocker(s, plan(s, 2))).toMatch(/busy or not here/);
    delete s.agents[0]!.arriveAt;
    const far = withLead("capture", 1, { lat: -33.9, lon: 151.2 });
    expect(teamBlocker(far, plan(far, 2, "plainclothes", jet(far)))).toMatch(/out of reach/);
    expect(sendTeam(s, plan(s, 2))).toBeNull();
    // In the air it may be told again, but nobody else can board.
    expect(teamBlocker(s, plan(s, 3))).toMatch(/at its base/);
  });

  it("waits on the ground after the mission, for orders: home, or on to the next", () => {
    const s = withLead("capture");
    const p = plan(s, 3);
    expect(sendTeam(s, p)).toBeNull();
    until(s, "arrival");
    const m = s.missions[0]!;
    decide(s, m.id, "street");
    expect(s.missions).toHaveLength(0);
    const a = s.aircraft.find((x) => x.id === p.aircraftId)!;
    expect(a.at).toMatchObject({ kind: "field", city: "Milan" });
    expect(isCraftDeployed(s, a)).toBe(true);
    expect(a.aboard.filter((id) => s.agents.some((x) => x.id === id)).length).toBeGreaterThan(0);
    until(s, "never", 2);
    expect(isCraftDeployed(s, a)).toBe(true); // it doesn't go home by itself
    homeAll(s);
    expect(isCraftDeployed(s, a)).toBe(false);
    expect(s.agents.every((x) => !isDeployed(s, x))).toBe(true);
  });

  it("burns fuel as it flies; past the inner ring it must refuel locally to fly on", () => {
    const s = withLead("capture", 1, { lat: 30.0, lon: 31.2 }); // Cairo: about 1,300 nm
    s.leads[0]!.expiresAt = s.time + 6 * DAY;
    // No refuelling stations: Padova is the only fuel, and Cairo is past the half-way ring.
    const p = plan(s, 2);
    const a = s.aircraft.find((x) => x.id === p.aircraftId)!;
    const r = craftRings(s, a, s.time);
    expect(r.fuel).toBe(2600);
    const back = Math.max(...r.back.map((q) => Math.abs(q.lat - a.pos.lat)));
    expect(back).toBeGreaterThan(15); // about 1,300 nm north and south
    expect(back).toBeLessThan(25);
    expect(sendTeam(s, p)).toBeNull();
    until(s, "arrival");
    expect(a.fuelNm).toBeLessThan(1400);
    expect(flyHome(s, a.id)).toBeNull(); // still within what's left: home is ~1,300 nm
    const s2 = withLead("capture", 1, { lat: 30.0, lon: 31.2 });
    s2.leads[0]!.expiresAt = s2.time + 6 * DAY;
    const b = s2.aircraft.find((x) => x.id === jet(s2))!;
    expect(sendTeam(s2, plan(s2, 2))).toBeNull();
    until(s2, "arrival");
    b.fuelNm = 400; // as if it had come the long way round
    expect(flyHome(s2, b.id)).toMatch(/out of reach/);
    const funds = s2.funds,
      secrecy = s2.secrecy;
    expect(refuelLocally(s2, b.id)).toBeNull();
    expect(s2.funds).toBe(funds - LOCAL_REFUEL.money);
    expect(s2.secrecy).toBeLessThan(secrecy);
    expect(b.fuelNm).toBe(2600);
    expect(flyHome(s2, b.id)).toBeNull();
  });

  it("a vampire sedated in the hold dies after a day outside containment", () => {
    const s = withLead("capture");
    const a = s.aircraft.find((x) => x.id === jet(s))!;
    a.at = { kind: "field", city: "Milan", regionId: "italy" };
    a.cargo = {
      captives: [
        { id: "cap-v", kind: "vampire", bloodline: "carcassonne", takenAt: s.time, city: "Milan" },
        { id: "cap-t", kind: "thrall", bloodline: "carcassonne", takenAt: s.time, city: "Milan" },
      ],
    };
    const run = (hours: number) => {
      const end = s.time + hours * HOUR;
      while (s.time < end) {
        while (s.events.length) dismissEvent(s);
        advance(s, end - s.time);
      }
    };
    run(SEDATION_HOURS - 1);
    expect(a.cargo.captives).toHaveLength(2);
    run(2);
    expect(a.cargo.captives.map((c) => c.id)).toEqual(["cap-t"]); // a thrall keeps
  });

  it("chains missions: from one target straight on to the next", () => {
    const s = withLead("recovery");
    const p = plan(s, 2, "civilian");
    expect(sendTeam(s, p)).toBeNull();
    until(s, "arrival");
    decide(s, s.missions[0]!.id, s.missions[0]!.decision!.options[0]!.id);
    while (s.events.length) dismissEvent(s);
    s.leads.push({
      id: "lead-2",
      opId: "op-gone",
      kind: "recovery",
      regionId: "germany_alps",
      pos: { lat: 48.1, lon: 11.6 },
      city: "Munich",
      appearedAt: s.time,
      expiresAt: s.time + 4 * DAY,
      intel: 0.7,
      title: "Test, Munich",
      text: "",
      missionId: null,
      caseId: openCase(s, true, 0.75).id,
      via: "sigint",
    });
    expect(flyTo(s, p.aircraftId, { kind: "lead", id: "lead-2" })).toBeNull();
    const e = until(s, "arrival");
    expect(e?.title).toMatch(/Munich/);
  });
});

describe("a mission, end to end", () => {
  it("flies out, asks for orders, resolves, and flies home when told", () => {
    const s = withLead("capture");
    const p = plan(s, 3);
    const funds = s.funds;
    expect(sendTeam(s, p)).toBeNull();
    expect(s.funds).toBeLessThan(funds); // fuel and crew
    expect(s.agents.slice(0, 3).every((a) => isDeployed(s, a))).toBe(true);

    const arrival = until(s, "arrival");
    expect(arrival).toBeDefined();
    const m = s.missions[0]!;
    expect(m.decision!.options.map((o) => o.id)).toEqual(["street", "follow", "abort"]);
    expect(advance(s, HOUR)).toBe(0); // the clock waits for orders

    expect(decide(s, m.id, "street")).toBeNull();
    expect(s.events[0]?.kind).toBe("debrief");
    expect(s.leads.find((l) => l.id === "lead-t")).toBeUndefined();
    expect(s.missions).toHaveLength(0);

    dismissEvent(s);
    homeAll(s);
    expect(s.agents.every((a) => !isDeployed(s, a))).toBe(true);
    expect(s.aircraft.every((a) => !isCraftDeployed(s, a))).toBe(true);
  });

  it("keeps the lead open when the team aborts", () => {
    const s = withLead("recovery");
    sendTeam(s, plan(s, 1, "civilian"));
    until(s, "arrival");
    expect(decide(s, s.missions[0]!.id, "abort")).toBeNull();
    const lead = s.leads.find((l) => l.id === "lead-t")!;
    expect(lead).toBeDefined();
    expect(lead.missionId).toBeNull();
  });

  it("holds the lead while a stakeout runs, then resolves", () => {
    const s = withLead("surveillance");
    sendTeam(s, plan(s, 2, "civilian"));
    until(s, "arrival");
    const m = s.missions[0]!;
    decide(s, m.id, "stakeout");
    expect(m.option).toBe("stakeout");
    const debrief = until(s, "debrief", 5);
    expect(debrief).toBeDefined();
    expect(s.time - m.arrivedAt).toBeGreaterThanOrEqual(72 * HOUR);
  });

  it("sends no team to a source: a handler meets them; only a caught double's trap takes a team", () => {
    const s = withLead("source");
    expect(teamBlocker(s, plan(s, 2))).toMatch(/handler/);
    const d = withLead("double");
    expect(teamBlocker(d, plan(d, 2))).toMatch(/handler/);
    d.leads[0]!.trap = true;
    expect(teamBlocker(d, plan(d, 2))).toBeNull();
  });

  it("an armed team in a double agent's trap fights its way out: an escape on the battlescape", () => {
    tactical.on = true;
    try {
      let escapes = 0;
      for (let seed = 1; seed <= 10; seed++) {
        const s = withLead("double", seed);
        s.leads[0]!.trap = true;
        sendTeam(s, plan(s, 2, "plainclothes"));
        until(s, "arrival");
        decide(s, s.missions[0]!.id, "meet");
        // On to whichever comes first: a fight held for the player, or the debrief.
        let e = s.events[0];
        for (let i = 0; i < 200 && e?.kind !== "battle" && e?.kind !== "debrief"; i++) {
          if (e) dismissEvent(s);
          else advance(s, HOUR);
          e = s.events[0];
        }
        const m = s.missions[0]!;
        if (e?.kind !== "battle") continue;
        expect(m.battle!.escape).toBe(true);
        expect(e.body).toMatch(/setup/);
        const { battle: b } = battleForMission(s, m);
        expect(b.escape).toBe(true);
        expect(enemies(b)).toHaveLength(0); // they all come from the edges
        expect(b.waves!.next).toBe(1);
        // Burned, but out the back unseen: concealed.
        expect(agents(b).every((a) => a.concealed)).toBe(true);
        // Out through the far end.
        for (const a of agents(b)) a.evacuated = true;
        checkEnd(b);
        expect(finishBattle(s, m.id, battleOutcome(b))).toBeNull();
        const d = until(s, "debrief", 1)!;
        expect(d.body).toMatch(/got out/);
        escapes++;
      }
      expect(escapes).toBeGreaterThan(0);
    } finally {
      tactical.on = false;
    }
  }, 30_000); // a whole battle on a generated map: slow on the CI runner

  it("a feeding: the team holds the town at night, a horde on the battlescape; the people kept alive count", () => {
    tactical.on = true;
    try {
      const s = withLead("feeding");
      sendTeam(s, plan(s, 4, "tactical"));
      until(s, "arrival");
      const m = s.missions[0]!;
      expect(m.decision!.options.map((o) => o.id)).toEqual(["hold", "abort"]);
      afterDark(s, m.id);
      expect(decide(s, m.id, "hold")).toBeNull();
      let e = s.events[0];
      for (let i = 0; i < 100 && e?.kind !== "battle"; i++) {
        if (e) dismissEvent(s);
        else advance(s, HOUR);
        e = s.events[0];
      }
      expect(e?.kind).toBe("battle");
      expect(m.battle!.horde).toBe(true);
      const { battle: b, night } = battleForMission(s, m);
      expect(night).toBe(true);
      expect(b.horde).toBe(true);
      expect(enemies(b)).toHaveLength(0);
      const people = b.units.filter((u) => u.kind === "civilian");
      expect(people.length).toBeGreaterThan(2);
      expect(people.every((u) => u.prey)).toBe(true);
      // Held, one of the people lost.
      b.waves!.sent = b.waves!.total!;
      people[0]!.alive = false;
      checkEnd(b);
      expect(b.result).toBe("won");
      const support = s.regions.italy!.support;
      const around = s.regions.balkans!.support;
      expect(finishBattle(s, m.id, battleOutcome(b))).toBeNull();
      const d = until(s, "debrief", 1)!;
      expect(d.title).toMatch(/^Success/);
      expect(d.body).toMatch(new RegExp(`${people.length - 1} of the ${people.length} people`));
      expect(s.operations.some((o) => o.id === "op-t")).toBe(false); // foiled
      expect(s.regions.italy!.support).toBeGreaterThan(support);
      expect(s.regions.balkans!.support).toBeGreaterThan(around); // word gets around
    } finally {
      tactical.on = false;
    }
  });

  it("a rescue fought by hand: a vampire the team took alive comes aboard, as from a raid", () => {
    tactical.on = true;
    try {
      const s = withLead("rescue");
      setRooms(
        s.installations.find((i) => i.kind === "base")!,
        "containment",
        1,
      );
      sendTeam(s, plan(s, 4, "tactical"));
      until(s, "arrival");
      const m = s.missions[0]!;
      expect(decide(s, m.id, "now")).toBeNull();
      expect(until(s, "battle", 1)?.kind).toBe("battle");
      expect(
        finishBattle(s, m.id, {
          won: true,
          turns: 8,
          dead: [],
          health: {},
          thrallsKilled: 3,
          vampiresKilled: 0,
          captured: 1,
          lootShare: 1,
          hostage: "saved",
        }),
      ).toBeNull();
      expect(until(s, "debrief", 1)!.body).toMatch(/taken alive/);
      const aboard = s.aircraft.flatMap((a) => a.cargo?.captives ?? []);
      expect(aboard.map((c) => c.kind)).toEqual(["vampire"]);
    } finally {
      tactical.on = false;
    }
  });

  it("a break-in waits for dark: shown but closed by day, open once the team has held till night", () => {
    const s = withLead("recovery");
    sendTeam(s, plan(s, 2));
    until(s, "arrival");
    const m = s.missions[0]!;
    // Make it day there (13:00 local), whenever the team landed.
    while (isNight(s.time, m.pos.lon) || localClock(s.time, m.pos.lon) < "13:00") {
      holdMission(s, m.id);
      advance(s, HOUR);
    }
    const byDay = decisionOptions(s, m, null);
    expect(byDay.find((o) => o.id === "breakin")?.closed).toMatch(/After dark/);
    expect(byDay.find((o) => o.id === "talk")?.closed).toBeUndefined();
    expect(decide(s, m.id, "breakin")).toMatch(/after dark/);
    afterDark(s, m.id);
    expect(m.decision!.options.find((o) => o.id === "breakin")?.closed).toBeUndefined();
    expect(decide(s, m.id, "breakin")).toBeNull();
  });

  it("survives a save and load while waiting for orders", () => {
    const s = withLead("rescue");
    sendTeam(s, plan(s, 4, "tactical"));
    until(s, "arrival");
    const back = deserialize(serialize(s));
    expect(back).toEqual(s);
    expect(decide(back, back.missions[0]!.id, "now")).toBeNull();
  });
});

describe("sites and strikes", () => {
  it("a strike on a site destroys it or drives the team out", () => {
    const s = withLead("capture");
    s.sites.push({
      id: "site-t",
      bloodline: "carcassonne",
      kind: "nest",
      regionId: "italy",
      city: "Milan",
      pos: MILAN,
      revealedAt: s.time,
      expiresAt: s.time + 12 * DAY,
      thralls: 3,
      vampires: 1,
      missionId: null,
      netId: "net-t",
    });
    const p: TeamPlan = { ...plan(s, 6, "tactical"), target: { kind: "site", id: "site-t" } };
    expect(sendTeam(s, p)).toBeNull();
    until(s, "arrival");
    const m = s.missions[0]!;
    expect(m.decision!.options.map((o) => o.id)).toEqual(["strike", "abort"]);
    decide(s, m.id, "strike");
    const debrief = until(s, "debrief", 2)!;
    expect(debrief.title).toMatch(/Success|Failure/);
    expect(s.sites).toHaveLength(0);
  });

  it("brings back captives on our own jet when there's a cell", () => {
    const got = { jet: { captives: 0 } };
    for (let seed = 1; seed <= 25; seed++) {
      for (const [name, craft] of [["jet", jet]] as const) {
        const s = withLead("capture", seed);
        const base = s.installations.find((i) => i.kind === "base")!;
        setRooms(base, "containment", 2);
        s.agents.push(...s.agents.map((a) => ({ ...a, id: a.id + "x" })));
        s.sites.push({
          id: "site-t",
          bloodline: "carcassonne",
          kind: "nest",
          regionId: "italy",
          city: "Milan",
          pos: MILAN,
          revealedAt: s.time,
          expiresAt: s.time + 12 * DAY,
          thralls: 2,
          vampires: 1,
          missionId: null,
          netId: "net-t",
        });
        // Four aboard: room for a captive on the jet (capacity 12).
        const p: TeamPlan = {
          ...plan(s, 4, "tactical", craft(s)),
          target: { kind: "site", id: "site-t" },
        };
        expect(sendTeam(s, p)).toBeNull();
        until(s, "arrival");
        decide(s, s.missions[0]!.id, "strike");
        until(s, "debrief", 2);
        // The haul is aboard until the aircraft lands.
        const aboard = s.aircraft.find((a) => a.id === p.aircraftId)?.cargo;
        got[name].captives += (base.captives?.length ?? 0) + (aboard?.captives.length ?? 0);
      }
    }
    expect(got.jet.captives).toBeGreaterThan(0);
  });

  it("a second aircraft at the target: more seats, more room for the haul", () => {
    let one = 0,
      two = 0;
    for (let seed = 1; seed <= 20; seed++) {
      for (const escorted of [false, true]) {
        const s = withLead("capture", seed);
        s.funds = 1e8;
        setRooms(
          s.installations.find((i) => i.kind === "base")!,
          "containment",
          2,
        );
        s.agents.push(
          ...["x", "y", "z"].flatMap((t) => s.agents.map((a) => ({ ...a, id: a.id + t }))),
        );
        s.sites.push({
          id: "site-t",
          bloodline: "sahel", // not hers: one of her dens would bring the fall
          kind: "den",
          regionId: "italy",
          city: "Milan",
          pos: MILAN,
          revealedAt: s.time,
          expiresAt: s.time + 12 * DAY,
          thralls: 3,
          vampires: 2,
          missionId: null,
          netId: "net-t",
        });
        const [h1, h2] = s.aircraft.filter((a) => a.kind === "jet");
        const p: TeamPlan = {
          ...plan(s, 12, "tactical", h1!.id),
          target: { kind: "site", id: "site-t" },
        };
        if (!escorted)
          expect(teamBlocker(s, { ...p, agentIds: [...p.agentIds, s.agents[12]!.id] })).toMatch(
            /Not enough seats/,
          );
        expect(sendTeam(s, p)).toBeNull();
        if (escorted) {
          expect(sendTeam(s, { ...p, aircraftId: h2!.id, agentIds: [] })).toBeNull();
          expect(isCraftDeployed(s, h2!)).toBe(true);
        }
        until(s, "arrival");
        if (escorted) expect(s.missions[0]!.craftIds).toHaveLength(2);
        decide(s, s.missions[0]!.id, "strike");
        until(s, "debrief", 2);
        const aboard = s.aircraft.reduce((t, a) => t + (a.cargo?.captives.length ?? 0), 0);
        if (escorted) two += aboard;
        else one += aboard;
        homeAll(s); // everything lands and unloads
        expect(s.aircraft.every((a) => !isCraftDeployed(s, a) && !a.cargo)).toBe(true);
      }
    }
    // Twelve aboard one jet leaves no room; a second one carries the haul.
    expect(one).toBe(0);
    expect(two).toBeGreaterThan(2);
  });
});

describe("a den's phones and laptops", () => {
  it("always come home with the team from a den burned in the auto-combat", () => {
    let brought = 0;
    for (let seed = 1; seed <= 16; seed++) {
      const s = withLead("capture", seed);
      s.funds = 1e8;
      s.agents.push(...["x"].flatMap((t) => s.agents.map((a) => ({ ...a, id: a.id + t }))));
      const den = s.networks.ashgrove!.sites.find((x) => x.kind === "den")!;
      const site = revealSite(s, den, "ashgrove");
      Object.assign(site, {
        thralls: 2,
        vampires: 1,
        regionId: "italy",
        city: "Milan",
        pos: MILAN,
      });
      s.events = [];
      expect(
        sendTeam(s, { ...plan(s, 8, "tactical"), target: { kind: "site", id: site.id } }),
      ).toBeNull();
      until(s, "arrival");
      decide(s, s.missions[0]!.id, "strike");
      const debrief = until(s, "debrief", 2);
      if (!debrief || !/^Success/.test(debrief.title)) continue;
      homeAll(s);
      const home = s.installations.flatMap((i) => i.devices ?? []);
      expect(home[0]?.siteId).toBe(den.id);
      brought++;
    }
    expect(brought).toBeGreaterThan(3);
  });

  it("one of her dens burned brings the Sigil to Padova ten hours on; another house's doesn't", () => {
    let burned = 0;
    for (let seed = 1; seed <= 16; seed++) {
      for (const house of ["carcassonne", "ashgrove"]) {
        const s = withLead("capture", seed);
        s.agents.push(...s.agents.map((a) => ({ ...a, id: a.id + "x" })));
        const site = revealSite(
          s,
          s.networks[house]!.sites.find((x) => x.kind === "den")!,
          house,
        );
        Object.assign(site, {
          thralls: 2,
          vampires: 1,
          regionId: "italy",
          city: "Milan",
          pos: MILAN,
        });
        const day = s.story.fallAt;
        s.events = [];
        expect(
          sendTeam(s, { ...plan(s, 8, "tactical"), target: { kind: "site", id: site.id } }),
        ).toBeNull();
        until(s, "arrival");
        decide(s, s.missions[0]!.id, "strike");
        const debrief = until(s, "debrief", 2)!;
        if (house === "carcassonne" && /^Success/.test(debrief.title)) {
          expect(s.story.fallAt).toBe(s.time + 10 * HOUR);
          burned++;
        } else expect(s.story.fallAt).toBe(day);
      }
    }
    expect(burned).toBeGreaterThan(3);
  });
});

describe("combat", () => {
  it("a strong tactical team usually beats a nest; one civilian rarely beats a haven", () => {
    const s = newCampaign("inquisitor", 3);
    expect(winChance(s.agents, { thralls: 3, vampires: 1 }, 0)).toBeGreaterThan(0.75);
    expect(winChance(s.agents.slice(0, 1), { thralls: 5, vampires: 3 }, 0)).toBeLessThan(0.1);
  });

  it("can kill agents, and never leaves a survivor below 1 hp", () => {
    const s = newCampaign("inquisitor", 3);
    const r = rng({ rng: 5 });
    let deaths = 0;
    for (let i = 0; i < 50; i++) {
      const team = s.agents.slice(0, 2).map((a) => ({ ...a, stats: { ...a.aptitudes } }));
      const res = fight(r, team, { thralls: 4, vampires: 2 }, 0);
      deaths += res.dead.length;
      for (const a of team) if (!res.dead.includes(a.id)) expect(a.hp).toBeGreaterThanOrEqual(1);
    }
    expect(deaths).toBeGreaterThan(0);
  });
});

describe("local time", () => {
  it("reads the hour and the dark at the target's longitude", () => {
    const midnightUtc = Date.UTC(2027, 0, 1, 0, 0);
    expect(localClock(midnightUtc, 0)).toBe("00:00");
    expect(localClock(midnightUtc, 45)).toBe("03:00");
    expect(localClock(midnightUtc, -90)).toBe("18:00");
    expect(isNight(midnightUtc, -90)).toBe(false);
    expect(isNight(midnightUtc, -75)).toBe(true); // 19:00
  });
});
