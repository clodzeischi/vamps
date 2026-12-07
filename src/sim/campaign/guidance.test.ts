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
import { FRANCE, noteVisit } from "./guidance";
import { advisorOf } from "../people/personnel";
import { openFile } from "../intel/sources";
import { revealSite } from "../intel/networks";

const BLOODLINES = ["ashgrove", "huaca", "carcassonne", "sahel", "jade", "nullarbor"];

/** A campaign with the houses and the cover-ups held off, so only the story and the guidance speak. */
const quiet = (guidance = true) => {
  const s = newCampaign("inquisitor", 1, guidance);
  s.nextOperation = Object.fromEntries(BLOODLINES.map((b) => [b, 1e15]));
  s.coverUps = [];
  s.story.fallAt = 8.64e15; // Padova stands
  return s;
};

/** Plays on to `day`, dismissing everything; who said what on the way ("science:The laboratory"). */
function playTo(s: GameState, day: number): string[] {
  const said: string[] = [];
  const end = s.startTime + day * DAY;
  while (s.time < end && !s.gameOver) {
    if (s.events.length) {
      const e = s.events[0]!;
      if (e.speaker) said.push(`${e.speaker}:${e.title}`);
      dismissEvent(s);
      continue;
    }
    advance(s, end - s.time);
  }
  return said;
}

const texts = (s: GameState) => objectives(s).map((o) => o.text);
const britain = regionById("british_isles")!;
const london = { lat: britain.cities[0]!.lat, lon: britain.cities[0]!.lon };

describe("the guidance", () => {
  it("the briefing sends us to Dr. Lehmann; with guidance, the archives are a secondary objective", () => {
    const on = quiet();
    expect(on.events[0]!.body).toMatch(/Dr\. Lehmann/);
    expect(texts(on)).toContain("Research the Vatican Digital Archives");
    const off = quiet(false);
    expect(off.events[0]!.body).not.toMatch(/Lehmann/);
    expect(objectives(off).filter((o) => o.optional)).toHaveLength(0);
  });

  it("Padova's advisors are on the roster: a German head of research and an Italian chief engineer, each a lead", () => {
    const s = quiet();
    const sci = advisorOf(s, "science")!;
    const eng = advisorOf(s, "engineering")!;
    expect([sci.role, sci.female, sci.culture]).toEqual(["scientist", true, "german"]);
    expect([eng.role, eng.female, eng.culture]).toEqual(["engineer", false, "italian"]);
    expect(s.leadScientist).toBe(sci.id);
    expect(s.installations[0]!.leadEngineer).toBe(eng.id);
  });

  it("opening the laboratory brings Dr. Lehmann, the workshops Conti, then the cardinal on intelligence", () => {
    const s = quiet();
    s.events = [];
    noteVisit(s, "research");
    expect(s.events[0]?.speaker).toBe("science");
    expect(s.events[0]!.body).toMatch(/Matteo Conti/);
    s.events = [];
    noteVisit(s, "workshops");
    expect(s.events[0]?.speaker).toBe("engineering");
    expect(texts(s)).toContain("Convert two H&K 416s to suppressed rifles");
    s.events = [];
    s.projects.push({
      id: "proj-sd",
      projectId: "make-rifle-sd",
      baseId: "ob-padova",
      progress: 0,
      startedAt: s.time,
    });
    expect(playTo(s, 1)).toContain("cardinal:Intelligence");
    expect(texts(s)).toContain("Task the section: an informant in France & Benelux");
    expect(texts(s)).toContain("Build a SIGINT station elsewhere in Europe");
    expect(build(s, "sigint", "british_isles", london)).toBeNull();
    expect(addSource(s, "informant", FRANCE)).toBeNull();
    playTo(s, 4);
    expect(texts(s)).not.toContain("Build a SIGINT station elsewhere in Europe");
  });

  it("a player who goes their own way still hears each step a few days on", () => {
    const s = quiet();
    const said = playTo(s, 12);
    expect(said).toEqual(
      expect.arrayContaining([
        "science:The laboratory",
        "engineering:The workshops",
        "cardinal:Intelligence",
      ]),
    );
    expect(said.indexOf("science:The laboratory")).toBeLessThan(
      said.indexOf("engineering:The workshops"),
    );
  });

  it("an advisor who has left says nothing; the chain goes on, and the cardinal speaks for the laboratory", () => {
    const s = quiet();
    s.staff = s.staff.filter((p) => p.advisor !== "science");
    s.events = [];
    noteVisit(s, "research");
    expect(s.events).toHaveLength(0);
    const said = playTo(s, 12);
    expect(said.some((x) => x.startsWith("science:"))).toBe(false);
    expect(said).toContain("engineering:The workshops");
    s.research.done.push("archives-1");
    expect(playTo(s, 14)).toContain("cardinal:Bring one back");
  });

  it("off, nobody coaches", () => {
    const s = quiet(false);
    const said = playTo(s, 20);
    expect(said.some((x) => x.startsWith("science:") || x.startsWith("engineering:"))).toBe(false);
    expect(said).not.toContain("cardinal:Intelligence");
  });

  it("the cardinal's contact tells of a nest; then he says to handle it quietly, by day or by night", () => {
    const s = quiet(false);
    s.story.guidance = true; // the contact on its own clock, then the coaching
    s.story.guided.start = s.time;
    s.story.guided.intel = s.time;
    playTo(s, 2);
    const lead = s.leads.find((l) => l.title.startsWith("The cardinal's contact"))!;
    expect(lead.via).toBe("volunteer");
    const a = openFile(s, lead.id);
    if (typeof a === "string") throw new Error(a);
    const nest = s.networks.carcassonne!.sites.find((x) => x.id === a.target?.siteId)!;
    expect(nest.kind).toBe("nest");
    revealSite(s, nest, "carcassonne");
    expect(playTo(s, 3)).toContain("cardinal:Handle it quietly");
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
    expect(said).toEqual(
      expect.arrayContaining(["cardinal:If she learns of it", "cardinal:Where would we go?"]),
    );
  });

  it("survives a save", () => {
    const s = quiet();
    playTo(s, 9);
    const back = deserialize(serialize(s));
    expect(back.story.guidance).toBe(true);
    expect(back.story.guided).toEqual(s.story.guided);
  });
});
