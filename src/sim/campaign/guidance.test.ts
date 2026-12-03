import { describe, expect, it } from "vitest";
import { newCampaign } from "./campaign";
import { objectives } from "./objectives";
import { advance, dismissEvent } from "../core/clock";
import { build } from "../core/commands";
import { addSource } from "../intel/section";
import { regionById } from "../../data/regions";
import { DAY } from "../core/time";
import { deserialize, serialize } from "../../save/format";
import type { GameState } from "../core/state";
import { FRANCE } from "./guidance";

const BLOODLINES = ["ashgrove", "huaca", "carcassonne", "sahel", "jade", "nullarbor"];

/** A campaign with the houses and the cover-ups held off, so only the story and the guidance speak. */
const quiet = (guidance = true) => {
  const s = newCampaign("inquisitor", 1, guidance);
  s.nextOperation = Object.fromEntries(BLOODLINES.map((b) => [b, 1e15]));
  s.coverUps = [];
  s.story.fallAt = 8.64e15; // Padova stands
  return s;
};

/** Plays on to `day`, dismissing everything; the titles of what the cardinal said on the way. */
function playTo(s: GameState, day: number): string[] {
  const said: string[] = [];
  const end = s.startTime + day * DAY;
  while (s.time < end && !s.gameOver) {
    if (s.events.length) {
      if (s.events[0]!.speaker === "cardinal") said.push(s.events[0]!.title);
      dismissEvent(s);
      continue;
    }
    advance(s, end - s.time);
  }
  return said;
}

const texts = (s: GameState) => objectives(s).map((o) => o.text);
const france = regionById(FRANCE)!;
const paris = { lat: france.cities[0]!.lat, lon: france.cities[0]!.lon };

describe("the cardinal's guidance", () => {
  it("sends everyone to France; with guidance, the two tasks are secondary objectives", () => {
    const on = quiet();
    expect(on.events[0]!.body).toMatch(/France/);
    expect(on.events[0]!.body).toMatch(/lead analyst/);
    expect(texts(on)).toContain("Build a SIGINT station in France & Benelux");
    expect(texts(on)).toContain("Task the section: an informant in France & Benelux");
    const off = quiet(false);
    expect(off.events[0]!.body).toMatch(/France/);
    expect(off.events[0]!.body).not.toMatch(/lead analyst/);
    expect(objectives(off).filter((o) => o.optional)).toHaveLength(0);
  });

  it("both tasks begun: they tick, and the cardinal asks for suppressed rifles", () => {
    const s = quiet();
    s.events = [];
    expect(build(s, "sigint", FRANCE, paris)).toBeNull();
    expect(addSource(s, "informant", FRANCE)).toBeNull();
    const said = playTo(s, 1);
    expect(said).toContain("Working quietly");
    expect(texts(s)).toContain("Convert two H&K 416s to suppressed rifles");
    // The France tasks are done and the next step has come: they leave the list.
    expect(texts(s)).not.toContain("Build a SIGINT station in France & Benelux");
  });

  it("a player who goes their own way still hears the next step a few days on", () => {
    const s = quiet();
    const said = playTo(s, 7);
    expect(said).not.toContain("Working quietly");
    expect(playTo(s, 13)).toEqual(expect.arrayContaining(["Working quietly", "The laboratory"]));
    // Unmet goals stay on the list.
    expect(texts(s)).toContain("Build a SIGINT station in France & Benelux");
    expect(texts(s)).toContain("Research the Vatican Digital Archives");
  });

  it("off, the cardinal coaches nothing", () => {
    const s = quiet(false);
    const said = playTo(s, 20);
    expect(said).not.toContain("Working quietly");
    expect(said).not.toContain("The laboratory");
  });

  it("the station in France finds her: a Perfecti nest feeding in Lyon, for the section to find", () => {
    const s = quiet(false);
    expect(build(s, "sigint", FRANCE, paris)).toBeNull();
    playTo(s, 8);
    const op = s.operations.find((o) => o.bloodline === "carcassonne" && o.city === "Lyon");
    expect(op?.kind).toBe("feeding");
    const nest = s.networks.carcassonne!.sites.find((x) => x.id === op?.siteId);
    expect(nest?.kind).toBe("nest");
    expect(nest?.regionId).toBe(FRANCE);
  });

  it("the strain's work begun: she will come, and where would we go", () => {
    const s = quiet(false);
    s.projects.push({
      id: "proj-t",
      projectId: "perfecti-strain",
      baseId: "ob-padova",
      progress: 0,
      startedAt: s.time,
    });
    const said = playTo(s, 3);
    expect(said).toEqual(expect.arrayContaining(["If she learns of it", "Where would we go?"]));
  });

  it("survives a save", () => {
    const s = quiet();
    playTo(s, 9);
    const back = deserialize(serialize(s));
    expect(back.story.guidance).toBe(true);
    expect(back.story.guided).toEqual(s.story.guided);
  });
});
