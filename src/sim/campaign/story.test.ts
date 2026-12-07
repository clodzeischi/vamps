import { openCase } from "../intel/intel";
import { describe, expect, it } from "vitest";
import { deserialize, serialize } from "../../save/format";
import { buildBlocker } from "../core/commands";
import { destroyBloodline } from "./bloodlines";
import { newCampaign } from "./campaign";
import { advance, dismissEvent } from "../core/clock";
import { decide } from "../missions/arrival";
import { dispatch } from "../missions/dispatch";
import { monthlyIncome } from "../economy/economy";
import { changeSecrecy } from "./secrecy";
import { surfaceLead, WALK_IN_OPENERS } from "../intel/operations";
import {
  CELL_AGENTS,
  DISPATCHES,
  FALL_DAYS,
  FALL_DEADLINE_DAYS,
  fallDay,
  HOSTAGE_STIPEND,
  isEurope,
  RETURN_STIPEND,
  stipendShare,
  STRAIN_FALL,
  hourlyStory,
  theFall,
} from "./story";
import { addStock } from "../people/equipment";
import { projectById } from "../../data/research";
import { DAY } from "../core/time";
import { occupantsAt, quartersOf } from "../people/personnel";
import type { GameState } from "../core/state";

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
  it("the work on her strain, 70% done, brings the fall, struck while the team is home; a bare church cell takes everyone, the sample and the work", () => {
    const s = quiet();
    s.story.beats = [
      "briefing",
      "sao-paulo",
      "boston-volunteer",
      "boston-nest",
      "agnes",
      "where-would-we-go",
    ]; // tested below
    // Six at Padova, so four stay home while two are out.
    s.agents.push(
      ...s.agents.slice(0, 2).map((a, i) => ({ ...a, id: `agent-x${i}`, name: `Extra ${i}` })),
    );
    s.events = []; // the opening briefing
    playTo(s, 10);
    expect(s.story.act).toBe(1);
    const pos = { lat: 45.46, lon: 9.19 };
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
      kind: "surveillance",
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
    const heli = s.aircraft.find((a) => a.kind === "jet")!;
    const team = s.agents.slice(0, 2).map((a) => a.id);
    expect(
      dispatch(s, {
        target: { kind: "lead", id: "lead-t" },
        baseId: "ob-padova",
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
    s.story.beats.push("strain-warning", "where-would-we-go"); // the warnings, already heard
    hourlyStory(s);
    expect(s.story.fallAt).toBeGreaterThan(s.startTime + 30 * DAY); // half done: not yet
    s.projects.find((p) => p.id === "proj-t")!.progress =
      projectById("perfecti-strain")!.points * STRAIN_FALL;
    hourlyStory(s);
    expect(s.story.fallAt).toBe(s.time);
    const fall = playTo(s, 12, "story")!;
    expect(fall.body).toMatch(/Perfecti tissue sample/);
    expect(fall.title).toMatch(/fallen/);
    expect(fall.body).toMatch(/Milan/);
    expect(fall.body).toMatch(/by the roof/);
    expect(s.story.act).toBe(2);
    expect(s.installations.filter((i) => isEurope(i.regionId))).toHaveLength(0);
    const cell = s.installations.find((i) => i.kind === "base")!;
    expect(cell.name).toMatch(/^Cell /);
    expect(cell.armoury?.["sample-vampire-carcassonne"]).toBe(1);
    expect(s.projects.find((p) => p.id === "proj-t")!.baseId).toBe(cell.id);
    expect(s.installations.some((i) => i.kind === "sigint")).toBe(false); // no SIGINT
    expect(s.aircraft.map((a) => a.id)).toEqual([heli.id]); // only the one in the air
    // Those at Padova held the stairs (the horde, auto-resolved): the fallen are remembered, the rest got out.
    expect(s.fallen.length).toBeGreaterThan(0);
    expect(s.fallen.every((f) => f.where === "Base Padova")).toBe(true);
    expect(fall.casualties!.dead).toHaveLength(s.fallen.length);
    expect(s.agents.filter((a) => !team.includes(a.id))).toHaveLength(
      agents - 2 - s.fallen.length + CELL_AGENTS,
    );
    expect(s.agents.every((a) => a.baseId === cell.id)).toBe(true);
    expect(s.gameOver).toBeNull();
    // Hostage rules: a trickle of a stipend, Europe closed.
    expect(stipendShare(s)).toBe(HOSTAGE_STIPEND[0]);
    expect(buildBlocker(s, "sigint", "iberia")).toMatch(/Europe is closed/);
    expect(deserialize(serialize(s)).story.act).toBe(2);
    // The cardinal, on the reserve channel.
    dismissEvent(s);
    expect(s.events[0]!.title).toBe("The reserve channel");
    expect(s.events[0]!.speaker).toBe("cardinal");
    expect(s.events[0]!.body).toMatch(/the war continues/);
    // The team in Milan must get out of Europe: the helicopter can't reach the cell, so overland.
    dismissEvent(s);
    const m = s.missions[0]!;
    expect(m.stranded).toBe(true);
    let out;
    for (let i = 0; i < 40 && !out; i++) {
      const e = s.events[0];
      if (e?.kind === "arrival") decide(s, m.id, m.decision!.options[0]!.id);
      else if (e?.kind === "story" && e.title.startsWith("Out of Europe")) out = e;
      else if (e) dismissEvent(s);
      else advance(s, 6 * 3_600_000);
    }
    expect(out!.title).toMatch(/Out of Europe/);
    expect(m.overland).toBe(true);
    s.events = [];
    playTo(s, 60);
    expect(s.missions).toHaveLength(0);
    expect(s.aircraft).toHaveLength(0); // left behind
    expect(s.agents.filter((a) => team.includes(a.id)).every((a) => a.baseId === cell.id)).toBe(
      true,
    );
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
    expect(s.agents).toHaveLength(4 - s.fallen.length + CELL_AGENTS); // the living out by the roof, and the cell's rookies
  });

  it("the defence of Padova is a horde: each wave held gets a share of the staff out, as the refuge has beds", () => {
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
      if (/held the stairs against/.test(fall.body)) heldAny++;
      else expect(out).toBe(0);
      expect(fall.body).not.toMatch(/every wave/);
    }
    // Hopeless, not hopeless at once: a wave is usually held, never all three.
    expect(heldAny).toBeGreaterThan(10);
  });

  it("waits while fewer than three operators are home, and strikes the hour they are", () => {
    const s = quiet();
    s.installations = s.installations.filter((i) => i.kind !== "sigint");
    s.agents[0]!.arriveAt = s.agents[1]!.arriveAt = 9e15; // two of the four out
    playTo(s, FALL_DAYS[1] + 3);
    expect(s.story.act).toBe(1);
    delete s.agents[0]!.arriveAt;
    playTo(s, (s.time + 3_600_000 - s.startTime) / DAY); // an hour, events dismissed
    expect(s.story.act).toBe(2);
    // And after the deadline it strikes whoever is there.
    const t = quiet(2);
    t.installations = t.installations.filter((i) => i.kind !== "sigint");
    for (const a of t.agents) a.arriveAt = 9e15;
    playTo(t, FALL_DAYS[1] + FALL_DEADLINE_DAYS + 1);
    expect(t.story.act).toBe(2);
  });

  it("keeps a base outside Europe and the team in the field", () => {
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
    theFall(s);
    expect(s.installations.filter((i) => i.kind === "base").map((i) => i.id)).toEqual(["ob-x"]);
    expect(s.agents.find((a) => a.id === out.id)?.baseId).toBe("ob-x");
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

  it("her strain done: the cardinal sends us after the other elders, two of them (three on Grand), and Grand reopens Europe only at three", () => {
    for (const [diff, n] of [
      ["inquisitor", "two"],
      ["grand", "three"],
    ] as const) {
      const s = quiet();
      s.difficulty = diff;
      theFall(s);
      s.events = [];
      s.research.done.push("perfecti-strain");
      hourlyStory(s);
      const e = s.events.find((x) => x.title === "The blood of other elders")!;
      expect(e.body).toMatch(new RegExp(`at least ${n} other elders`));
      hourlyStory(s);
      expect(s.events.filter((x) => x.title === "The blood of other elders")).toHaveLength(1);
      s.events = [];
      destroyBloodline(s, "jade");
      destroyBloodline(s, "sahel");
      s.events = [];
      advance(s, DAY);
      expect(s.story.act).toBe(diff === "grand" ? 2 : 3);
    }
  });

  it("two lesser sigils reopen Europe; Agnes's death wins", () => {
    const s = quiet();
    theFall(s);
    s.events = [];
    destroyBloodline(s, "jade");
    expect(stipendShare(s)).toBe(HOSTAGE_STIPEND[1]);
    s.events = [];
    advance(s, DAY);
    expect(s.story.act).toBe(2);
    destroyBloodline(s, "sahel");
    s.events = [];
    advance(s, DAY);
    expect(s.story.act).toBe(3);
    expect(s.events[0]!.title).toBe("Europe reopens");
    expect(stipendShare(s)).toBe(RETURN_STIPEND);
    expect(buildBlocker(s, "sigint", "iberia") ?? "").not.toMatch(/Europe is closed/);
    s.events = [];
    destroyBloodline(s, "carcassonne");
    s.events = [];
    advance(s, DAY);
    expect(s.story.won).toBe(true);
    expect(s.gameOver).toMatch(/Montségur/);
  });

  it("Act I: the briefing, the cardinal's contact near one of her nests, Agnes out of reach, and the Prefect's question", () => {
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
    const order = [
      "OPV's Standing Orders",
      "The cardinal's contact",
      "The name Agnes",
      "Where would we go?",
    ];
    let at = -1;
    for (const o of order) {
      const i = seen.findIndex((x, k) => k > at && x.includes(o));
      expect(i, o).toBeGreaterThan(at);
      at = i;
    }
    // The contact is a person to meet, placed near one of her nests (anywhere in Europe).
    const nest = s.networks.carcassonne!.sites.find((x) => x.id === nestId);
    expect(nest?.kind).toBe("nest");
    // Nothing scripted outside Europe any more.
    expect(s.operations.some((o) => o.bloodline === "ashgrove" || o.bloodline === "huaca")).toBe(
      false,
    );
  });

  it("the Prefect doesn't ask where we'd go when we already have a base abroad", () => {
    const s = quiet();
    s.story.fallAt = 8.64e15;
    s.installations.push({
      id: "ob-x",
      kind: "base",
      name: "Base Boston",
      regionId: "us_northeast",
      pos: { lat: 42.36, lon: -71.06 },
      readyAt: s.time,
      evictionWarned: false,
    });
    const seen: string[] = [];
    const end = s.startTime + 40 * DAY;
    while (s.time < end) {
      const e = s.events[0];
      if (e) {
        seen.push(e.title);
        dismissEvent(s);
      } else advance(s, end - s.time);
    }
    expect(seen).not.toContain("Where would we go?");
  });
});

describe("the cardinal and the elders", () => {
  it("sends every lead with a word of his own, and dispatches from Europe through Act II", () => {
    const s = quiet();
    s.story.beats = [
      "briefing",
      "sao-paulo",
      "boston-volunteer",
      "boston-nest",
      "agnes",
      "where-would-we-go",
    ];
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
