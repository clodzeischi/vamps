import { describe, expect, it } from "vitest";
import { setRooms } from "../base/building";
import { holdCaptive } from "../base/research";
import { newCampaign } from "../campaign/campaign";
import { advance, dismissEvent } from "../core/clock";
import { isDeployed, type GameState } from "../core/state";
import { HOUR } from "../core/time";
import {
  interrogationBlocker,
  interrogators,
  releaseToHouse,
  SESSION_HOURS,
  sessionHours,
  stageOf,
  startInterrogation,
} from "./interrogation";

function held(kind: "thrall" | "vampire", site: "nest" | "den", seed = 1) {
  const s = newCampaign("inquisitor", seed);
  s.events = [];
  const base = s.installations.find((i) => i.kind === "base")!;
  setRooms(base, "containment", 1);
  const ns = s.networks.carcassonne!.sites.find((x) => x.kind === site)!;
  holdCaptive(s, base, kind, "carcassonne", ns.city, ns.regionId, ns.id);
  return { s, base, c: base.captives![0]!, ns };
}

const skill = (s: GameState, tradecraft: number, insight: number) => {
  for (const a of s.agents) Object.assign(a.aptitudes, { tradecraft, insight });
};

/** Runs sessions until the detainee reaches the stage (or gives up). */
function sit(s: GameState, id: string, team: string[], until: string) {
  for (let i = 0; i < 40; i++) {
    const c = s.installations.flatMap((b) => b.captives ?? []).find((x) => x.id === id);
    if (!c || stageOf(c) === until) return c;
    expect(startInterrogation(s, id, team)).toBeNull();
    advance(s, 30 * HOUR);
    while (s.events.length) dismissEvent(s);
  }
  return s.installations.flatMap((b) => b.captives ?? []).find((x) => x.id === id);
}

describe("detainees", () => {
  it("a session takes its set hours at middling skill, less for a strong interrogator or a pair", () => {
    const { s, c } = held("thrall", "nest");
    skill(s, 50, 50);
    const [a, b] = interrogators(s, c.id);
    expect(sessionHours([a!])).toBe(SESSION_HOURS);
    expect(sessionHours([a!, b!])).toBeLessThan(SESSION_HOURS);
    skill(s, 90, 90);
    expect(sessionHours([a!])).toBeLessThan(SESSION_HOURS * 0.7);
  });

  it("a thrall is broken, gives a den clue, and the interrogators are busy meanwhile", () => {
    const { s, c } = held("thrall", "nest");
    skill(s, 70, 70);
    const team = interrogators(s, c.id)
      .slice(0, 2)
      .map((a) => a.id);
    const clues = s.networks.carcassonne!.clues;
    expect(startInterrogation(s, c.id, team)).toBeNull();
    expect(
      isDeployed(
        s,
        s.agents.find((a) => a.id === team[0])!,
      ),
    ).toBe(true);
    s.interrogations = [];
    expect(stageOf(sit(s, c.id, team, "broken")!)).toBe("broken");
    expect(s.networks.carcassonne!.clues).toBe(clues + 1);
  });

  it("flipping takes an interrogator above 150; sent back, a nest's thrall shows us its den", () => {
    const { s, c, ns } = held("thrall", "nest");
    skill(s, 70, 70);
    const team = [interrogators(s, c.id)[0]!.id];
    sit(s, c.id, team, "broken");
    expect(interrogationBlocker(s, c.id, team)).toMatch(/above 150/);
    skill(s, 85, 85);
    expect(stageOf(sit(s, c.id, team, "flipped")!)).toBe("flipped");
    const den = s.networks.carcassonne!.sites.find((x) => x.id === ns.parentId)!;
    expect(den.known).toBeFalsy();
    expect(releaseToHouse(s, c.id)).toBeNull();
    expect(den.known).toBe(true);
    expect(s.assets.at(-1)?.kind).toBe("informant");
    expect(s.installations.flatMap((b) => b.captives ?? [])).toHaveLength(0);
  });

  it("a den's vampire, broken, tells of the lair; it is never turned", () => {
    const { s, c } = held("vampire", "den");
    skill(s, 95, 95);
    const team = interrogators(s, c.id)
      .slice(0, 2)
      .map((a) => a.id);
    sit(s, c.id, team, "broken");
    expect(s.networks.carcassonne!.lairIntel).toHaveLength(1);
    expect(interrogationBlocker(s, c.id, team)).toMatch(/never turned/);
  });
});
