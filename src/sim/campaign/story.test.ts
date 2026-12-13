import { openCase } from "../intel/intel";
import { describe, expect, it } from "vitest";
import { deserialize, serialize } from "../../save/format";
import { buildBlocker } from "../core/commands";
import { accessBlocker } from "../intel/humint";
import { destroyBloodline } from "./bloodlines";
import { newCampaign } from "./campaign";
import { advance, dismissEvent } from "../core/clock";
import { decide } from "../missions/arrival";
import { flyHome, flyTo, refuelLocally } from "../missions/flight";
import { sendTeam } from "../testing";
import { monthlyIncome } from "../economy/economy";
import { changeSecrecy } from "./secrecy";
import { surfaceLead, WALK_IN_OPENERS } from "../intel/operations";
import {
  CELL_AGENTS,
  DISPATCHES,
  FALL_DAYS,
  fallDay,
  HOSTAGE_STIPEND,
  isEurope,
  RETURN_STIPEND,
  stipendShare,
  hourlyStory,
  theFall,
  padovaReady,
  tissueHome,
  TISSUE_FALL_DAYS,
  fallSeats,
} from "./story";
import { PERFECTI_SAMPLE } from "../../data/equipment";
import { addStock } from "../people/equipment";
import { projectById } from "../../data/research";
import { DAY } from "../core/time";
import { occupantsAt, quartersOf, staffAtWork } from "../people/personnel";
import {
  craftById,
  isCraftDeployed,
  isDeployed,
  type GameState,
  type Installation,
} from "../core/state";
import { furnish } from "../base/building";

const quiet = (seed = 1) => {
  const s = newCampaign("inquisitor", seed);
  s.nextOperation = Object.fromEntries(
    ["ashgrove", "huaca", "carcassonne", "sahel", "jade", "nullarbor"].map((b) => [b, 1e15]),
  );
  s.coverUps = [];
  return s;
};

/** Plays on, dismissing everything, until `day` or an event of `kind`. */
function playTo(s: GameState, day: number, kind?: string) {
  const end = s.startTime + day * DAY;
  while (s.time < end && !s.gameOver) {
    if (kind && s.events[0]?.kind === kind) return s.events[0];
    if (s.events.length) {
      dismissEvent(s);
      continue;
    }
    advance(s, end - s.time);
  }
  return kind && s.events[0]?.kind === kind ? s.events[0] : undefined;
}

describe("the story", () => {
  it("her tissue home brings the fall in 3 to 7 days, struck while the team is home; the Douala cell takes the jet's twelve, the Perfecti Sample and the work", () => {
    const s = quiet();
    s.story.beats = ["briefing", "sao-paulo", "boston-volunteer", "boston-nest", "agnes"]; // tested below
    // Six at Padova, so four stay home while two are out.
    s.agents.push(
      ...s.agents.slice(0, 2).map((a, i) => ({ ...a, id: `agent-x${i}`, name: `Extra ${i}` })),
    );
    s.events = []; // the opening briefing
    playTo(s, 10);
    expect(s.story.act).toBe(1);
    const pos = { lat: 60.18, lon: 24.93 };
    s.operations.push({
      id: "op-t",
      bloodline: "carcassonne",
      kind: "feeding",
      regionId: "nordic",
      pos,
      city: "Helsinki",
      startedAt: s.time,
      endsAt: s.time + 9 * DAY,
      leadId: "lead-t",
    });
    s.leads.push({
      id: "lead-t",
      opId: "op-t",
      kind: "surveillance",
      regionId: "nordic",
      pos,
      city: "Helsinki",
      appearedAt: s.time,
      expiresAt: s.time + 4 * DAY,
      intel: 0.7,
      title: "Test, Helsinki",
      text: "",
      missionId: null,
      caseId: openCase(s, true, 0.75).id,
      via: "sigint",
    });
    const heli = s.aircraft.find((a) => a.kind === "jet")!;
    const team = s.agents.slice(0, 2).map((a) => a.id);
    expect(
      sendTeam(s, {
        target: { kind: "lead", id: "lead-t" },
        aircraftId: heli.id,
        agentIds: team,
      }),
    ).toBeNull();
    const agents = s.agents.length;
    const padova = s.installations.find((i) => i.id === "ob-padova")!;
    addStock(padova, "sample-vampire-carcassonne", 1);
    s.projects.push({
      id: "proj-t",
      projectId: "perfecti-strain",
      baseId: "ob-padova",
      progress: projectById("perfecti-strain")!.points * 0.5,
      startedAt: s.time,
    });
    hourlyStory(s);
    expect(s.story.fallAt).toBeGreaterThanOrEqual(s.startTime + FALL_DAYS[0] * DAY); // the work alone: not yet
    tissueHome(s, "sahel"); // another house's: nothing
    expect(s.story.tissueAt).toBeNull();
    tissueHome(s, "carcassonne");
    expect(s.story.tissueAt).toBe(s.time);
    expect(s.story.fallAt).toBeGreaterThanOrEqual(s.time + TISSUE_FALL_DAYS[0] * DAY);
    expect(s.story.fallAt).toBeLessThanOrEqual(s.time + TISSUE_FALL_DAYS[1] * DAY);
    expect(s.events.at(-1)!.title).toBe("No small matter");
    expect(s.events.at(-1)!.body).not.toMatch(/days|jet|seats|Padova/); // a worry, not a forecast
    s.events = [];
    s.story.fallAt = s.time; // struck now, with the team still in Helsinki
    const fall = playTo(s, 20, "story")!;
    expect(fall.body).toMatch(/Perfecti Sample got out/);
    expect(fall.title).toMatch(/fallen/);
    expect(fall.body).toMatch(/Helsinki/);
    expect(fall.body).toMatch(/by the roof/);
    expect(s.story.act).toBe(2);
    expect(s.installations.filter((i) => isEurope(i.regionId))).toHaveLength(0);
    const cell = s.installations.find((i) => i.kind === "base")!;
    expect(cell.name).toBe("Cell Douala");
    expect(cell.regionId).toBe("central_africa");
    // The jet off the roof waits at an airfield by Padova for orders, the Perfecti Sample in its hold.
    const roofJet = s.aircraft.find((a) => a !== heli)!;
    expect(roofJet.flight).toBeUndefined();
    expect(roofJet.at).toMatchObject({ kind: "field", city: "Padova", regionId: "italy" });
    expect(roofJet.cargo?.items?.[PERFECTI_SAMPLE]).toBe(1); // her samples are the one Perfecti Sample
    expect(fall.body).toMatch(/waits at an airfield near Padova/);
    expect(s.events.some((e) => e.title === "A safe house in Cameroon")).toBe(true);
    expect(cell.armoury?.["sample-vampire-carcassonne"]).toBeUndefined();
    expect(s.projects.find((p) => p.id === "proj-t")!.baseId).toBe(cell.id);
    expect(s.installations.some((i) => i.kind === "sigint")).toBe(false); // no SIGINT
    expect(s.aircraft).toHaveLength(2); // the one in Helsinki, and the one off the roof
    expect(s.aircraft.every((a) => a.baseId === cell.id)).toBe(true);
    // Those at Padova held the stairs (the horde, auto-resolved): the fallen are remembered, the rest got out.
    expect(s.fallen.length).toBeGreaterThan(0);
    expect(s.fallen.every((f) => f.where === "Base Padova")).toBe(true);
    expect(fall.casualties!.dead).toHaveLength(s.fallen.length);
    expect(s.agents).toHaveLength(Math.max(CELL_AGENTS, agents - s.fallen.length));
    expect(s.agents.every((a) => a.baseId === cell.id)).toBe(true);
    expect(s.gameOver).toBeNull();
    // Hostage rules: a trickle of a stipend, Europe closed.
    expect(stipendShare(s)).toBe(HOSTAGE_STIPEND[0]);
    expect(buildBlocker(s, "sigint", "iberia")).toMatch(/Europe is closed/);
    expect(deserialize(serialize(s)).story.act).toBe(2);
    // No base abroad: the cardinal tells of the safe house in Cameroon; then the reserve channel.
    dismissEvent(s);
    expect(s.events[0]!.title).toBe("A safe house in Cameroon");
    expect(s.events[0]!.body).toMatch(/never meant to be a headquarters/);
    dismissEvent(s);
    expect(s.events[0]!.title).toBe("The reserve channel");
    expect(s.events[0]!.speaker).toBe("cardinal");
    expect(s.events[0]!.body).toMatch(/the war continues/);
    // The jet in Helsinki must get out of Europe on its own: it waits there for orders, its hangar Douala's.
    dismissEvent(s);
    const jet = heli;
    expect(jet.baseId).toBe(cell.id);
    for (let i = 0; i < 40 && (jet.flight || !jet.at || jet.at.kind === "lead"); i++) {
      const e = s.events[0];
      if (e?.kind === "arrival") decide(s, e.refId!, s.missions[0]!.decision!.options[0]!.id);
      else if (e) dismissEvent(s);
      else advance(s, 6 * 3_600_000);
    }
    s.events = [];
    // Douala is beyond a tank from Helsinki, with no stations: down to an airfield in North Africa,
    // fuel bought there, and on.
    expect(refuelLocally(s, jet.id)).toBeNull();
    expect(flyHome(s, jet.id)).toMatch(/out of reach/);
    const tripoli = { kind: "point" as const, pos: { lat: 32.9, lon: 13.2 }, regionId: "maghreb" };
    const later = (days: number) => playTo(s, (s.time - s.startTime) / DAY + days);
    expect(flyTo(s, jet.id, tripoli)).toBeNull();
    later(1);
    expect(jet.at).toMatchObject({ kind: "field", regionId: "maghreb" });
    expect(refuelLocally(s, jet.id)).toBeNull();
    expect(flyHome(s, jet.id)).toBeNull();
    later(1);
    expect(isCraftDeployed(s, jet)).toBe(false);
    expect(s.agents.filter((a) => team.includes(a.id)).every((a) => a.baseId === cell.id)).toBe(
      true,
    );
    // The jet off the roof, flown to Douala: the cell's one hangar is the Helsinki jet's now, so it
    // waits at the airfield by it; the sample and the people aboard go in.
    expect(flyTo(s, roofJet.id, { kind: "base", id: cell.id })).toBeNull();
    later(1);
    expect(roofJet.at).toMatchObject({ kind: "field", by: cell.id });
    expect(roofJet.aboard).toEqual([]);
    expect(cell.armoury?.[PERFECTI_SAMPLE]).toBe(1);
    expect(s.agents.some((a) => a.unhoused)).toBe(false);
  });

  it("with the work on her strain never far enough, Agnes comes on a random day 60 to 75, set by the seed", () => {
    const days = [1, 2, 3, 4, 5, 6, 7, 8].map(fallDay);
    for (const d of days) expect(d >= FALL_DAYS[0] && d <= FALL_DAYS[1]).toBe(true);
    expect(new Set(days.map(Math.floor)).size).toBeGreaterThan(2);
    const s = quiet();
    expect(s.story.fallAt).toBe(s.startTime + fallDay(1) * DAY);
    playTo(s, (s.story.fallAt - s.startTime) / DAY - 1);
    expect(s.story.act).toBe(1);
    playTo(s, FALL_DAYS[1] + 1);
    expect(s.story.act).toBe(2);
    expect(s.story.fellAt! - s.story.fallAt).toBeLessThanOrEqual(3_600_000); // the team was home
    expect(s.agents).toHaveLength(Math.max(CELL_AGENTS, 4 - s.fallen.length)); // the living out by the roof, rookies to make up four
  });

  it("the defence of Padova is a horde: each wave held gets a share of the staff out, in the jet's seats", () => {
    let heldAny = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const s = quiet(seed);
      s.events = [];
      const staff = s.staff.length;
      theFall(s);
      const fall = s.events.find((e) => /fallen/.test(e.title))!;
      const out = s.staff.filter((p) => s.installations.some((i) => i.id === p.baseId)).length;
      const cell = s.installations.find((i) => i.kind === "base")!;
      expect(out).toBeLessThanOrEqual(staff);
      expect(occupantsAt(s, cell.id)).toBeLessThanOrEqual(quartersOf(cell));
      expect(out).toBeLessThanOrEqual(fallSeats(s));
      if (/held the stairs against/.test(fall.body)) heldAny++;
      else expect(out).toBe(0);
      expect(fall.body).not.toMatch(/every wave/);
    }
    // Hopeless, not hopeless at once: a wave is usually held, never all three.
    expect(heldAny).toBeGreaterThan(10);
  });

  it("waits for a jet on the roof and an operator at Padova, and strikes the hour both are", () => {
    // Every operator away: however long, no attack.
    const s = quiet();
    s.installations = s.installations.filter((i) => i.kind !== "sigint");
    for (const a of s.agents) a.arriveAt = 9e15;
    playTo(s, FALL_DAYS[1] + 30);
    expect(s.story.act).toBe(1);
    delete s.agents[0]!.arriveAt; // one home
    playTo(s, (s.time + 3_600_000 - s.startTime) / DAY); // an hour, events dismissed
    expect(s.story.act).toBe(2);
    // No jet at Padova: no attack, until one lands.
    const t = quiet(2);
    t.installations = t.installations.filter((i) => i.kind !== "sigint");
    const jets = t.aircraft.filter((a) => a.kind === "jet");
    const homeId = jets[0]!.baseId;
    for (const a of jets) a.baseId = "elsewhere";
    expect(padovaReady(t)).toBe(false);
    playTo(t, FALL_DAYS[1] + 5);
    expect(t.story.act).toBe(1);
    jets[0]!.baseId = homeId;
    expect(padovaReady(t)).toBe(true);
    playTo(t, (t.time + 3_600_000 - t.startTime) / DAY);
    expect(t.story.act).toBe(2);
  });

  it("keeps a base outside Europe and the team in the field; the jets wait by Padova, the base abroad their home", () => {
    const s = quiet(2);
    s.installations.push({
      id: "ob-x",
      kind: "base",
      name: "Base Cairo",
      regionId: "nile",
      pos: { lat: 30, lon: 31 },
      readyAt: s.time,
      evictionWarned: false,
    });
    const out = s.agents[0]!;
    out.arriveAt = 9e15; // away
    s.events = [];
    theFall(s);
    const bases = s.installations.filter((i) => i.kind === "base");
    expect(bases.map((i) => i.name)).toEqual(["Base Cairo"]); // no cell: the Order regroups at Cairo
    expect(s.agents.find((a) => a.id === out.id)?.baseId).toBe("ob-x");
    const jets = s.aircraft.filter((a) => a.kind === "jet");
    expect(jets).toHaveLength(2); // both of Padova's got out
    for (const jet of jets) {
      expect(jet.flight).toBeUndefined();
      expect(jet.at).toMatchObject({ kind: "field", city: "Padova", regionId: "italy" });
      expect(jet.baseId).toBe("ob-x");
    }
    expect(s.events.find((e) => /fallen/.test(e.title))!.body).toMatch(
      /wait at an airfield near Padova for orders/,
    );
    // With a base of our own abroad, the cell never comes up.
    expect(s.events.map((e) => `${e.title} ${e.body}`).join(" ")).not.toMatch(/Douala|Cameroon/);
  });

  it("a base with no beds free: the jet waits by it, its people aboard, until there are", () => {
    const s = quiet(2);
    s.installations.push({
      id: "ob-x",
      kind: "base",
      name: "Base Cairo",
      regionId: "nile",
      pos: { lat: 30, lon: 31 },
      readyAt: s.time,
      evictionWarned: false,
    });
    s.events = [];
    theFall(s);
    const cairo = s.installations.find((i) => i.id === "ob-x")!;
    const jet = s.aircraft.find((a) => a.aboard.length)!;
    const aboard = [...jet.aboard];
    expect(flyTo(s, jet.id, { kind: "base", id: cairo.id })).toBeNull(); // no beds is no bar
    const later = (days: number) => playTo(s, (s.time - s.startTime) / DAY + days);
    later(1);
    expect(jet.at).toMatchObject({ kind: "field", by: cairo.id });
    expect(jet.aboard).toEqual(aboard); // nobody can go in
    expect(s.agents.filter((a) => aboard.includes(a.id)).every((a) => isDeployed(s, a))).toBe(true);
    // Quarters built: they go in, and the jet takes its hangar.
    furnish(cairo, { quarters: 8 });
    later(1);
    expect(jet.at).toEqual({ kind: "base", id: cairo.id });
    expect(s.agents.filter((a) => aboard.includes(a.id)).some((a) => isDeployed(s, a))).toBe(false);
  });

  it("another base in Europe: its jet takes its people and stores to an airfield nearby, and waits for orders", () => {
    const s = quiet(3);
    const padova = s.installations.find((i) => i.id === "ob-padova")!;
    const lyon: Installation = {
      ...structuredClone(padova),
      id: "ob-lyon",
      name: "Base Lyon",
      regionId: "france_benelux",
      pos: { lat: 45.76, lon: 4.84 },
      armoury: { "rifle-sd": 6, "sample-vampire-sahel": 1 },
    };
    s.installations.push(lyon);
    const jet = { ...structuredClone(s.aircraft[0]!), id: "craft-lyon", name: "TEST-2" };
    Object.assign(jet, { baseId: lyon.id, at: { kind: "base", id: lyon.id }, pos: lyon.pos });
    delete jet.flight;
    delete jet.cargo;
    jet.aboard = [];
    s.aircraft.push(jet);
    const op = {
      ...structuredClone(s.agents[0]!),
      id: "agent-lyon",
      name: "Lyon",
      baseId: lyon.id,
    };
    s.agents.push(op);
    const sci = { ...structuredClone(s.staff[0]!), id: "staff-lyon", baseId: lyon.id };
    delete sci.advisor;
    s.staff.push(sci);
    s.events = [];
    theFall(s);
    const cell = s.installations.find((i) => i.kind === "base")!;
    expect(cell.name).toBe("Cell Douala");
    expect(jet.at).toMatchObject({ kind: "field", city: "Lyon", regionId: "france_benelux" });
    expect(jet.flight).toBeUndefined();
    expect(jet.baseId).toBe(cell.id);
    expect(jet.aboard).toEqual([op.id, sci.id]); // operators first, then staff
    expect(s.aircraft.find((a) => a.id === jet.id)!.cargo?.items?.["rifle-sd"]).toBe(6); // the stores, in the hold
    expect(cell.armoury?.["sample-vampire-sahel"]).toBe(1); // samples go with the work
    // The Lyon operator never fought at Padova, and took no seat there.
    expect(s.fallen.every((f) => f.where === "Base Padova")).toBe(true);
    expect(s.events.find((e) => /fallen/.test(e.title))!.body).toMatch(
      /At Base Lyon, TEST-2 got out with 2 aboard \(1 of 1 staff\)/,
    );
    // The scientist aboard is the Order's, at no work, until the jet lands at a base.
    expect(s.staff.find((p) => p.id === sci.id)?.baseId).toBe(cell.id);
    expect(staffAtWork(s, sci.role).some((p) => p.id === sci.id)).toBe(false);
    playTo(s, (s.time - s.startTime) / DAY + 2);
    expect(s.staff.some((p) => p.id === sci.id)).toBe(true); // not lost with the base
    expect(flyTo(s, jet.id, { kind: "base", id: cell.id })).toBeNull();
    playTo(s, (s.time - s.startTime) / DAY + 1);
    expect(isCraftDeployed(s, jet)).toBe(false);
    expect(craftById(s, jet.id)?.cargo?.items?.["rifle-sd"]).toBe(6); // the stores stay in the hold, for the next mission
    // Home, but the cell has no laboratory: no research until there is one.
    expect(s.staff.find((p) => p.id === sci.id)?.arriveAt).toBeUndefined();
    expect(staffAtWork(s, sci.role).some((p) => p.id === sci.id)).toBe(false);
  });

  it("secrecy 0 while hostage: Agnes exposes the Order and the stipend stops", () => {
    const s = quiet();
    theFall(s);
    s.events = [];
    changeSecrecy(s, -200, "test");
    expect(s.openWar).toBe(true);
    expect(s.story.exposed).toBe(true);
    expect(s.events[0]!.title).toMatch(/Agnes exposes/);
    expect(monthlyIncome(s).stipend).toBe(0);
  });

  it("her strain done: the cardinal sends us after the three heads' elders", () => {
    const s = quiet();
    theFall(s);
    s.events = [];
    s.research.done.push("perfecti-strain");
    hourlyStory(s);
    const e = s.events.find((x) => x.title === "The blood of other elders")!;
    expect(e.body).toMatch(/three other elders: Josiah Ashgrove, Cornelis Vos and Shen Wuyou/);
    hourlyStory(s);
    expect(s.events.filter((x) => x.title === "The blood of other elders")).toHaveLength(1);
  });

  it("the silencer opens Act III, Europe still closed to our jets; Agnes's death wins", () => {
    const s = quiet();
    theFall(s);
    s.events = [];
    destroyBloodline(s, "jade");
    expect(stipendShare(s)).toBe(HOSTAGE_STIPEND[1]);
    destroyBloodline(s, "sahel");
    s.events = [];
    advance(s, DAY);
    expect(s.story.act).toBe(2); // sigils alone don't do it
    s.research.done.push("root-strain");
    s.events = [];
    advance(s, DAY);
    expect(s.story.act).toBe(3);
    expect(s.events.some((x) => x.title === "The return")).toBe(true);
    expect(stipendShare(s)).toBe(RETURN_STIPEND);
    expect(accessBlocker(s, "italy")).toMatch(/turned against the Church/);
    s.events = [];
    destroyBloodline(s, "carcassonne");
    s.events = [];
    advance(s, DAY);
    expect(s.story.won).toBe(true);
    expect(s.gameOver).toMatch(/Montségur/);
  });

  it("Act I: the briefing, the cardinal's contact near one of her nests, Agnes out of reach, and nothing that tells of the fall", () => {
    const s = quiet();
    s.story.fallAt = 8.64e15;
    const seen: string[] = [];
    let nestId: string | undefined;
    const end = s.startTime + 40 * DAY;
    while (s.time < end) {
      const e = s.events[0];
      if (e) {
        seen.push(`${e.kind}:${e.title}`);
        if (e.title.startsWith("New lead: The cardinal's contact")) {
          const lead = s.leads.find((l) => l.id === e.refId)!;
          expect(lead.kind).toBe("source");
          nestId = s.operations.find((o) => o.id === lead.opId)?.siteId;
        }
        dismissEvent(s);
      } else advance(s, end - s.time);
    }
    const order = ["OPV's Standing Orders", "The cardinal's contact", "Out of reach"];
    let at = -1;
    for (const o of order) {
      const i = seen.findIndex((x, k) => k > at && x.includes(o));
      expect(i, o).toBeGreaterThan(at);
      at = i;
    }
    // Nothing says where we'd go if Padova fell, or that it might.
    expect(seen.join(" ")).not.toMatch(/Where would we go|Douala|Cameroon/);
    // The contact is a person to meet, placed near one of her nests (anywhere in Europe).
    const nest = s.networks.carcassonne!.sites.find((x) => x.id === nestId);
    expect(nest?.kind).toBe("nest");
    // Nothing scripted outside Europe any more.
    expect(s.operations.some((o) => o.bloodline === "ashgrove" || o.bloodline === "huaca")).toBe(
      false,
    );
  });
});

describe("the cardinal and the elders", () => {
  it("sends every lead with a word of his own, and dispatches from Europe through Act II", () => {
    const s = quiet();
    s.story.beats = ["briefing", "sao-paulo", "boston-volunteer", "boston-nest", "agnes"];
    const op = {
      id: "op-x",
      bloodline: "ashgrove",
      kind: "recruitment" as const,
      regionId: "us_northeast",
      pos: { lat: 42.36, lon: -71.06 },
      city: "Boston",
      startedAt: s.time,
      endsAt: s.time + 5 * DAY,
      leadId: null,
    };
    s.operations.push(op);
    s.events = [];
    surfaceLead(s, op, "sigint");
    // Our own collection's leads are the product alone; only the Church's walk-ins come from him.
    expect(s.events[0]!.speaker).toBeUndefined();
    expect(s.events[0]!.heading).toBe("SIGINT");
    s.events = [];
    surfaceLead(s, op, "volunteer");
    expect(s.events[0]!.speaker).toBe("cardinal");
    expect(WALK_IN_OPENERS.open.some((o) => s.events[0]!.body.startsWith(o))).toBe(true);
    theFall(s);
    s.events = [];
    s.nextOperation = Object.fromEntries(Object.keys(s.nextOperation).map((b) => [b, 1e15]));
    const seen: string[] = [];
    const end = s.time + 120 * DAY;
    while (s.time < end && !s.gameOver) {
      const e = s.events[0];
      if (e) {
        if (e.kind === "story" && e.speaker === "cardinal") seen.push(e.title);
        dismissEvent(s);
      } else advance(s, end - s.time);
    }
    expect(seen.length).toBeGreaterThanOrEqual(5);
    expect(seen[0]).toBe(DISPATCHES[0]!.title);
    expect(deserialize(serialize(s)).story.dispatches).toBe(s.story.dispatches);
  });

  it("lets each elder speak when their lair is found and when they die", () => {
    const s = quiet();
    for (const d of s.networks.huaca!.sites.filter((x) => x.kind === "den").slice(0, 2)) {
      d.raided = true; // two dens burned, and what came out of them exploited
      s.networks.huaca!.lairIntel.push(d.id);
    }
    s.events = [];
    advance(s, DAY);
    const found = s.events.find((e) => e.kind === "site")!;
    expect(found.speaker).toBe("huaca");
    expect(found.body).toMatch(/Inés Quispe Sisa/);
    s.events = [];
    destroyBloodline(s, "huaca");
    expect(s.events[0]!.speaker).toBe("huaca");
    expect(s.events[0]!.body).toMatch(/is ash/);
  });
});
