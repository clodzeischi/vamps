import { describe, expect, it } from "vitest";
import { setRooms } from "./building";
import { AIRCRAFT, reachOf } from "../../data/aircraft";
import { addStock, stockAt } from "../people/equipment";
import { FACILITIES, TRAINING } from "../../data/installations";
const CONTAINMENT_UPKEEP = FACILITIES.containment.upkeep!;
import { MATERIALS_SHARE, projectById, PROJECTS, RESEARCH_EFFECTS } from "../../data/research";
import { ITEM_IDS, ITEMS } from "../../data/equipment";
import { CALIBRES, isAmmo } from "../../data/ammo";
import { deserialize, serialize } from "../../save/format";
import { newCampaign } from "../campaign/campaign";
import { advance, dismissEvent } from "../core/clock";
import { sigintRates } from "../core/commands";
import { monthlyIncome } from "../economy/economy";
import {
  monthlyPay,
  dismiss,
  facilityCount,
  setStaff,
  staffAt,
  staffOf,
  candidatesOf,
  refreshCandidates,
  hireBlocker,
  hire,
  monthlyPersonnelCost,
  upgradeBase,
  upgradeBlocker,
  hourlyTraining,
} from "../people/personnel";
import { flipThreshold } from "../intel/interrogation";
import {
  dailyResearch,
  queueBlocker,
  queueJob,
  queueResearch,
  researchBlocker,
  setQuantity,
  executeBlocker,
  executeCaptive,
  releaseBlocker,
  releaseCaptive,
  holdCaptive,
  projectBlocker,
  runDays,
  stalled,
  startProject,
  visibleProjects,
  learnTopic,
  cancelProject,
} from "./research";
import { rng } from "../core/rng";
import type { GameState, Installation } from "../core/state";
import { engineeringQueue, placeProject, queueDays, teamOn, topOfQueue } from "./engineering";
import { flatAptitudes, rollAptitudes } from "../people/aptitudes";
import { researchBlocked, researchQueue, researchTeam, topOfResearch } from "./science";
import { APTITUDE_GROWTH, APTITUDE_ROLL, type Aptitudes } from "../../data/aptitudes";
import { PAY_AT_MIDDLE } from "../../data/agents";
import { DAY } from "../core/time";

const quiet = (seed = 1) => {
  const s = newCampaign("inquisitor", seed);
  s.nextOperation = Object.fromEntries(
    ["ashgrove", "huaca", "carcassonne", "sahel", "jade", "nullarbor"].map((b) => [b, 1e15]),
  );
  s.coverUps = [];
  s.story.fallAt = 8.64e15; // Padova stands
  return s;
};
const padova = (s: GameState) => s.installations.find((i) => i.kind === "base")!;
/** A base with `n` engineers, every aptitude at `v` (50: today's 1.5 points a day each). */
const engineers = (s: GameState, b: Installation, n: number, v = 50) => {
  setStaff(s, b, "engineer", n);
  setRooms(b, "workshop", Math.max(facilityCount(b, "workshop"), Math.ceil(n / 10)));
  for (const p of staffOf(s, b.id, "engineer")) p.aptitudes = flatAptitudes("engineer", v);
  return staffOf(s, b.id, "engineer");
};
/** A base with `n` scientists, every aptitude at `v`. */
const scientistsAt = (s: GameState, b: Installation, n: number, v = 50) => {
  setStaff(s, b, "scientist", n);
  setRooms(b, "lab", Math.max(facilityCount(b, "lab"), Math.ceil(n / 10)));
  for (const p of staffOf(s, b.id, "scientist")) p.aptitudes = flatAptitudes("scientist", v);
  return staffOf(s, b.id, "scientist");
};

/** Runs days, dismissing events; returns the titles posted. */
function days(s: GameState, n: number): string[] {
  const titles: string[] = [];
  const end = s.time + n * DAY;
  while (s.time < end) {
    if (s.events.length) {
      titles.push(s.events[0]!.title);
      dismissEvent(s);
      continue;
    }
    advance(s, end - s.time);
  }
  while (s.events.length) {
    titles.push(s.events[0]!.title);
    dismissEvent(s);
  }
  return titles;
}

describe("staff and facilities", () => {
  it("pays everyone by aptitude: the middle rate at 50 in every one, in proportion", () => {
    const at = (n: number) =>
      monthlyPay({
        role: "scientist",
        aptitudes: { biology: n, psychology: n, physics: n, humanities: n },
      });
    expect(at(50)).toBe(PAY_AT_MIDDLE);
    expect(at(40)).toBe(PAY_AT_MIDDLE * 0.8);
    expect(at(60)).toBe(PAY_AT_MIDDLE * 1.2);
    expect(
      monthlyPay({
        role: "operator",
        aptitudes: { combat: 70, tradecraft: 50, insight: 50, faith: 30 },
      }),
    ).toBe(PAY_AT_MIDDLE);
  });

  it("Padova starts able to work: a lab, a workshop, scientists, engineers and analysts; salaries are paid", () => {
    const s = quiet();
    const b = padova(s);
    expect(facilityCount(b, "lab")).toBeGreaterThan(0);
    expect(facilityCount(b, "workshop")).toBeGreaterThan(0);
    for (const role of ["scientist", "engineer", "analyst"] as const)
      expect(staffAt(s, b, role), role).toBeGreaterThan(0);
    const pay = s.staff.reduce((t, p) => t + monthlyPay(p), 0);
    expect(monthlyPersonnelCost(s).staff).toBe(pay);
    expect(monthlyIncome(s).staff).toBe(pay);
    expect(staffOf(s, b.id, "analyst").every((p) => p.aptitudes?.ci !== undefined)).toBe(true);
    expect(
      staffOf(s, b.id, "scientist").every(
        (p) => p.aptitudes?.biology !== undefined && p.aptitudes.ballistics === undefined,
      ),
    ).toBe(true);
  });

  it("hires up to the lab's room, and builds labs and containment", () => {
    const s = quiet();
    s.funds = 1e9;
    const b = padova(s);
    // 4 agents and 6 staff in 16 beds: six more, then quarters are full.
    for (let i = 0; i < 4; i++) expect(hire(s, b.id, "scientist")).toBeNull();
    for (let i = 0; i < 2; i++) expect(hire(s, b.id, "engineer")).toBeNull();
    expect(hireBlocker(s, b.id, "engineer")).toMatch(/no free beds/);
    expect(upgradeBase(s, b.id, "quarters")).toBeNull();
    days(s, 8);
    // 6 scientists now; the lab holds 10, the fusion centre 10 analysts.
    expect(staffAt(s, b, "scientist")).toBe(6);
    expect(hire(s, b.id, "analyst")).toBeNull();
    setStaff(s, b, "scientist", 10);
    expect(hireBlocker(s, b.id, "scientist")).toMatch(/No room/);
    expect(dismiss(s, staffOf(s, b.id, "scientist").at(-1)!.id)).toBeNull();
    expect(staffAt(s, b, "scientist")).toBe(9);
    // Containment comes with the houses' origins, after Vatican Digital Archives III.
    expect(upgradeBlocker(s, b.id, "containment")).toMatch(/Needs Vatican Digital Archives III/);
    s.research.done.push("archives-1", "archives-2", "palaeography");
    expect(upgradeBase(s, b.id, "containment")).toBeNull();
    expect(upgradeBase(s, b.id, "containment")).toBeNull();
    expect(upgradeBlocker(s, b.id, "containment")).toBeNull(); // the building is the cap now
    days(s, 21);
    expect(facilityCount(b, "containment")).toBe(2);
  });
});

describe("research", () => {
  it("Dr. Lehmann speaks for a finished topic while she is with us; without her, the laboratory's notice", () => {
    const finished = (withHer: boolean) => {
      const s = quiet();
      if (!withHer) s.staff = s.staff.filter((p) => p.advisor !== "science");
      scientistsAt(s, padova(s), 4);
      expect(queueResearch(s, "field-medicine")).toBeNull();
      for (let d = 0; d < 60 && !s.research.done.includes("field-medicine"); d++) dailyResearch(s);
      return s.events.find((e) => e.title === "Research complete: Advanced Trauma I")!;
    };
    const hers = finished(true);
    expect(hers.speaker).toBe("science");
    expect(hers.body).toMatch(/\n\n.*(New|report)/s); // her word, then what it opens
    const plain = finished(false);
    expect(plain.speaker).toBeUndefined();
    expect(plain.scene).toBe("lab");
  });

  it("every topic reads as a report; what is sold is a releasable portion, never the file", () => {
    for (const p of PROJECTS) {
      expect(p.proposal && p.outcome && p.findings, p.id).toBeTruthy();
      // A buyer gets the paragraph marked (R), so a topic for sale must have one.
      if (p.trade && "buyer" in p.trade) expect(p.release, p.id).toBeTruthy();
      // Science the world already has is nobody's secret, but our report on turning it on the
      // enemy may be the Congregation's (CDF); never the Order's most sensitive (OPV).
      if (p.trade && "public" in p.trade) expect(p.classification, p.id).not.toBe("opv");
      // The portion is written with the enemy taken out: never from an OPV file.
      if (p.release) expect(p.classification, p.id).not.toBe("opv");
      if (p.kind === "engineering") expect(p.classification, p.id).toBeUndefined();
    }
  });
  it("is one queue for the Order: every scientist, at every base, works the top topic", () => {
    const s = quiet();
    const b = padova(s);
    const other = {
      ...b,
      id: "ob-two",
      name: "Base Dallas",
      captives: [],
      upgrades: [],
    };
    s.installations.push(other);
    scientistsAt(s, b, 2);
    scientistsAt(s, other, 2); // 4 at 50: 9 points a day
    expect(visibleProjects(s, "research").map((p) => p.id)).not.toContain("uv-weaponry");
    expect(queueResearch(s, "field-medicine")).toBeNull();
    expect(queueResearch(s, "archives-1")).toBeNull();
    expect(researchBlocker(s, "field-medicine")).toMatch(/Already in the queue/);
    const [med, arm] = researchQueue(s);
    expect(runDays(s, med!)).toBe(7); // 60 points
    expect(runDays(s, arm!)).toBe(
      Math.ceil((projectById("field-medicine")!.points + projectById("archives-1")!.points) / 9),
    );
    for (let d = 0; d < 7; d++) dailyResearch(s);
    expect(s.research.done).toContain("field-medicine");
    expect(arm!.progress).toBe(0); // the next starts the day after
    // Reorder: signals first, then the archives.
    expect(queueResearch(s, "signal-analysis")).toBeNull();
    const sig = researchQueue(s)[1]!;
    expect(placeProject(s, sig.id, 0)).toBeNull();
    expect(topOfResearch(s)).toBe(sig);
    // Scientists can leave: nobody is tied to a topic.
    expect(dismiss(s, staffOf(s, b.id, "scientist").at(-1)!.id)).toBeNull();
    expect(researchTeam(s, projectById("signal-analysis")!).scientists).toBe(3);
  });

  it("works each topic at every scientist's own skill on it", () => {
    const s = quiet();
    const b = padova(s);
    const [ada] = scientistsAt(s, b, 3);
    ada!.aptitudes = { biology: 80, psychology: 40, physics: 30, humanities: 50 };
    const med = projectById("field-medicine")!; // biology
    const armour = projectById("composite-armour")!; // physics
    expect(researchTeam(s, med).rate).toBeCloseTo((2.25 * (80 + 50 + 50)) / 50);
    expect(researchTeam(s, armour).rate).toBeCloseTo((2.25 * (30 + 50 + 50)) / 50);
  });

  it("studies material only at a base with a laboratory and a scientist; the queue skips what it can't work", () => {
    const s = quiet();
    const b = padova(s);
    const other = {
      ...b,
      id: "ob-two",
      name: "Base Dallas",
      captives: [],
      armoury: { "sample-vampire-carcassonne": 1 },
      upgrades: [],
      labs: 1,
    };
    s.installations.push(other);
    s.research.done.push("archives-1");
    scientistsAt(s, b, 2);
    expect(researchBlocker(s, "vampire-physiology")).toMatch(/laboratory and a scientist/); // Dallas has the sample, nobody to study them
    setStaff(s, other, "scientist", 1);
    expect(queueResearch(s, "vampire-physiology")).toBeNull();
    expect(queueResearch(s, "field-medicine")).toBeNull();
    // The scientist in Dallas leaves: physiology waits, medicine goes on.
    expect(dismiss(s, staffOf(s, other.id, "scientist").at(-1)!.id)).toBeNull();
    const [phys, med] = researchQueue(s);
    expect(researchBlocked(s, phys!)).toMatch(/laboratory and a scientist/);
    expect(topOfResearch(s)).toBe(med);
    dailyResearch(s);
    expect([phys!.progress, med!.progress > 0]).toEqual([0, true]);
  });

  it("containment costs upkeep full or empty; vampires can be destroyed, thralls only released", () => {
    const s = quiet();
    const b = padova(s);
    expect(monthlyPersonnelCost(s).rooms).toBe(0);
    setRooms(b, "containment", 2);
    expect(monthlyPersonnelCost(s).rooms).toBe(2 * CONTAINMENT_UPKEEP); // nobody held yet
    expect(monthlyIncome(s).rooms).toBe(2 * CONTAINMENT_UPKEEP);
    holdCaptive(s, b, "vampire", "carcassonne", "Milan");
    holdCaptive(s, b, "thrall", "carcassonne", "Milan");
    const [vamp, thrall] = b.captives!;
    expect(executeBlocker(s, thrall!.id)).toMatch(/human/);
    expect(releaseBlocker(s, vamp!.id)).toMatch(/never released/);
    expect(executeCaptive(s, vamp!.id)).toBeNull();
    expect(stockAt(b, "sample-vampire-carcassonne")).toBe(1); // sampled first
    expect(releaseCaptive(s, thrall!.id)).toBeNull();
    expect(b.captives).toEqual([]);
    expect(monthlyPersonnelCost(s).rooms).toBe(2 * CONTAINMENT_UPKEEP); // still paid, empty
  });

  it("haematology raises every agent's vitality, and recruits get it too", () => {
    const s = quiet();
    s.research.done.push("field-medicine", "vampire-physiology");
    scientistsAt(s, padova(s), 30);
    const vit = s.agents.map((a) => a.vitality);
    expect(startProject(s, "haematology", padova(s).id)).toBeNull();
    days(s, 7);
    expect(s.agents.map((a) => a.vitality)).toEqual(
      vit.map((v) => Math.min(95, v + RESEARCH_EFFECTS.vitality)),
    );
  });

  it("grows the aptitudes a topic uses", () => {
    const s = quiet();
    const [a] = scientistsAt(s, padova(s), 1, 60);
    s.research.done.push("archives-1", "vampire-physiology");
    expect(queueResearch(s, "composite-armour")).toBeNull(); // physics; 100 points at 1.8 a day
    for (let d = 0; d < 30; d++) dailyResearch(s);
    expect(a!.aptitudes!.physics).toBeCloseTo(60 + 30 / APTITUDE_GROWTH.fastDays);
    expect(a!.aptitudes!.biology).toBe(60);
  });

  it("survives a save round trip mid-project", () => {
    const s = quiet();
    scientistsAt(s, padova(s), 2);
    queueResearch(s, "signal-analysis");
    days(s, 2);
    const back = deserialize(serialize(s));
    expect(back.projects).toEqual(s.projects);
  });
});

describe("the spine (docs/design/research.md)", () => {
  it("opens with the story's first topic among others, and finishing it opens more", () => {
    const s = quiet();
    expect(visibleProjects(s, "research").map((p) => p.id)).toContain("archives-1");
    s.research.done.push("archives-1");
    expect(visibleProjects(s, "research").map((p) => p.id)).toEqual(
      expect.arrayContaining(["archives-2", "vampire-physiology"]),
    );
    expect(visibleProjects(s, "engineering").map((p) => p.id)).toContain("make-biopsy-kit");
  });

  it("studies a tissue sample as vampire material", () => {
    const s = quiet();
    const b = padova(s);
    s.research.done.push("archives-1");
    scientistsAt(s, b, 2);
    expect(researchBlocker(s, "vampire-physiology")).toMatch(/tissue sample/);
    addStock(b, "sample-vampire-huaca", 1);
    expect(researchBlocker(s, "vampire-physiology")).toBeNull();
  });

  it("analyses a house only from a sample of that house", () => {
    const s = quiet();
    const b = padova(s);
    s.research.done.push("archives-1");
    scientistsAt(s, b, 2);
    expect(researchBlocker(s, "analysis-huaca")).toBe("Not yet understood.");
    s.research.done.push("vampire-physiology");
    expect(researchBlocker(s, "analysis-huaca")).toMatch(/The Huaca Line/);
    addStock(b, "sample-vampire-jade", 1);
    addStock(b, "sample-feral-huaca", 1);
    expect(researchBlocker(s, "analysis-huaca")).toMatch(/The Huaca Line/); // wrong house; feral
    addStock(b, "sample-elder-huaca", 1);
    expect(researchBlocker(s, "analysis-huaca")).toBeNull(); // an elder's will do
    // The next step in the house's branch needs a sample of the house, any of its vampires'.
    s.research.done.push("analysis-huaca");
    expect(researchBlocker(s, "feral-neuropathology")).toBeNull();
    addStock(b, "sample-elder-huaca", -1);
    expect(researchBlocker(s, "feral-neuropathology")).toMatch(/The Huaca Line/);
    addStock(b, "sample-vampire-huaca", 1);
    expect(researchBlocker(s, "feral-neuropathology")).toBeNull();
  });

  it("builds the new rooms only once researched, and works their topics only there", () => {
    const s = quiet();
    const b = padova(s);
    s.funds = 1e9;
    scientistsAt(s, b, 2);
    expect(upgradeBlocker(s, b.id, "bsl4")).toBe("Needs Biocontainment.");
    expect(upgradeBlocker(s, b.id, "tradecraft")).toBe("Needs Advanced case officer training.");
    expect(upgradeBlocker(s, b.id, "combat")).toBeNull(); // the battle academy needs no research
    expect(upgradeBlocker(s, b.id, "chapel")).toBe("Needs Pastoral theology.");
    s.research.done.push(
      "archives-1",
      "vampire-physiology",
      "vampire-physiology-2",
      "biocontainment",
      "sensory-physiology",
    );
    for (const h of ["ashgrove", "huaca", "sahel", "jade", "nullarbor"] as const)
      addStock(b, `sample-elder-${h}`, 1);
    expect(researchBlocker(s, "provirus")).toMatch(/BSL-4 suite, a laboratory/);
    expect(upgradeBlocker(s, b.id, "bsl4")).toBeNull();
    setRooms(b, "bsl4", 1);
    expect(upgradeBlocker(s, b.id, "bsl4")).toMatch(/No room for more/); // one a base
    expect(researchBlocker(s, "provirus")).toBeNull();
    // Each pays its upkeep flat, with containment's.
    expect(monthlyPersonnelCost(s).rooms).toBe(FACILITIES.bsl4.upkeep);
    // The tradecraft academy, once its research is done.
    s.research.done.push("trace-evidence", "archives-2", "humint-training");
    expect(upgradeBlocker(s, b.id, "tradecraft")).toBeNull();
  });

  it("the faith topics: the Exercises, thrall dependence, pastoral theology and the chapel", () => {
    const s = quiet();
    const b = padova(s);
    s.research.done.push("archives-1");
    const before = s.agents.map((a) => a.aptitudes.faith);
    expect(learnTopic(s, "spiritual-exercises")).toBeNull();
    expect(s.agents.map((a) => a.aptitudes.faith)).toEqual(
      before.map((f) => Math.min(100, f + RESEARCH_EFFECTS.faith)),
    );
    expect(flipThreshold(s)).toBeGreaterThan(
      flipThreshold({ ...s, research: { ...s.research, done: ["thrall-dependence"] } }),
    );
    s.research.done.push("thrall-dependence", "pastoral-theology");
    setRooms(b, "containment", 1);
    holdCaptive(s, b, "thrall", "carcassonne", "Milan", "italy");
    const support = s.regions.italy!.support;
    expect(releaseCaptive(s, b.captives![0]!.id)).toBeNull();
    expect(s.regions.italy!.support).toBeGreaterThan(support);
    setRooms(b, "chapel", 1);
    setRooms(b, "combat", 1);
    const a = s.agents.find((x) => x.baseId === b.id)!;
    a.aptitudes.faith = 40;
    a.aptitudes.combat = 70;
    a.aptitudes.tradecraft = 40;
    const week = (hours = TRAINING.hours) => {
      for (let h = 0; h < hours; h++) hourlyTraining(s);
    };
    week(TRAINING.hours - 1);
    expect(a.aptitudes.faith).toBe(40); // not a whole week yet
    week(1);
    expect(a.aptitudes.faith).toBe(41); // the chapel
    expect(a.aptitudes.combat).toBe(70); // the ceiling: the field does the rest
    expect(a.aptitudes.tradecraft).toBe(40); // no tradecraft academy here
    // Six days at home, an hour away, back: the week starts again.
    week(TRAINING.hours - 24);
    a.arriveAt = s.time + 1; // in transit
    week(1);
    a.arriveAt = undefined;
    week(24);
    expect(a.aptitudes.faith).toBe(41);
    week(TRAINING.hours - 24);
    expect(a.aptitudes.faith).toBe(42);
  });

  it("the spine's end: the Provirus from every other elder's blood at one base, then her strain from her house's", () => {
    const s = quiet();
    const b = padova(s);
    scientistsAt(s, b, 2);
    setRooms(b, "bsl4", 1);
    s.research.done.push(
      "archives-1",
      "archives-2",
      "palaeography",
      "vampire-physiology",
      "vampire-physiology-2",
      "sensory-physiology",
      "biocontainment",
    );
    const elders = ["ashgrove", "huaca", "sahel", "jade", "nullarbor"] as const;
    for (const h of elders.slice(0, 4)) addStock(b, `sample-elder-${h}`, 1);
    addStock(b, "sample-vampire-nullarbor", 1); // not an elder's
    expect(researchBlocker(s, "provirus")).toMatch(/elder of every house but the Perfecti/);
    const other = { ...b, id: "elsewhere", rooms: [], armoury: {} } as Installation;
    s.installations.push(other);
    addStock(other, "sample-elder-nullarbor", 1); // all at one base
    expect(researchBlocker(s, "provirus")).toMatch(/elder of every house but the Perfecti/);
    addStock(b, "sample-elder-nullarbor", 1);
    expect(researchBlocker(s, "provirus")).toBeNull();
    s.research.done.push("provirus");
    for (const h of elders) expect(stockAt(b, `sample-elder-${h}`)).toBe(1); // nothing used up
    expect(researchBlocker(s, "perfecti-strain")).toBe("Not yet understood."); // her house first
    s.research.done.push("analysis-carcassonne");
    expect(researchBlocker(s, "perfecti-strain")).toMatch(/a vampire of The Carcassonne Perfecti/);
    addStock(b, "sample-vampire-carcassonne", 1);
    expect(researchBlocker(s, "perfecti-strain")).toBeNull();
    s.research.done.push("perfecti-strain");
    expect(visibleProjects(s, "engineering").map((p) => p.id)).toEqual(
      expect.arrayContaining(["make-montsegur", "make-montsegur-knife"]),
    );
  });

  it("makes silencer bolts, a batch to a sample, only for a sequenced house", () => {
    const use = projectById("make-silencer-huaca")!.consumes!;
    const batch = Math.round(1 / use);
    const s = quiet();
    const b = padova(s);
    s.funds = 1e9;
    engineers(s, b, 10);
    expect(queueBlocker(s, "make-silencer-huaca", b.id, batch + 1)).toBe("Not yet understood.");
    s.research.done.push("analysis-huaca");
    expect(queueBlocker(s, "make-silencer-huaca", b.id, batch + 1)).toMatch(/tissue sample.*at /);
    addStock(b, "sample-elder-huaca", 1); // an elder's blood is never used up by the workshops
    expect(queueBlocker(s, "make-silencer-huaca", b.id, batch + 1)).toMatch(/tissue sample.*at /);
    addStock(b, "sample-vampire-huaca", 1);
    expect(queueJob(s, "make-silencer-huaca", b.id, batch + 1)).toBeNull();
    days(s, 30);
    // One sample makes a batch; the next bolt waits for another.
    expect(stockAt(b, "silencer-huaca")).toBe(batch);
    expect(stockAt(b, "sample-vampire-huaca")).toBe(0);
    expect(stockAt(b, "sample-elder-huaca")).toBe(1);
    addStock(b, "sample-vampire-huaca", 1);
    days(s, 5);
    expect(stockAt(b, "silencer-huaca")).toBe(batch + 1);
    expect(b.sampleUse?.["sample:huaca"]).toBeCloseTo(1 - use);
  });

  it("makes haem serum, a batch of doses to any tissue sample", () => {
    const batch = Math.round(1 / projectById("make-haem-serum")!.consumes!);
    const s = quiet();
    const b = padova(s);
    s.funds = 1e9;
    engineers(s, b, 10);
    s.research.done.push("tissue-regeneration");
    expect(queueBlocker(s, "make-haem-serum", b.id, batch)).toMatch(/tissue sample at/);
    addStock(b, "sample-feral-jade", 1);
    expect(queueJob(s, "make-haem-serum", b.id, batch)).toBeNull();
    days(s, 20);
    expect(stockAt(b, "haem-serum")).toBe(batch);
    expect(stockAt(b, "sample-feral-jade")).toBe(0);
  });

  it("makes combat stims from a feral sample: time at once, hurt or not", () => {
    const s = quiet();
    const b = padova(s);
    scientistsAt(s, b, 2);
    s.research.done.push(
      "archives-1",
      "vampire-physiology",
      "analysis-huaca",
      "feral-neuropathology",
    );
    addStock(b, "sample-vampire-huaca", 1);
    expect(researchBlocker(s, "combat-stims")).toMatch(/feral vampire's tissue sample/);
    addStock(b, "sample-feral-huaca", 1);
    expect(researchBlocker(s, "combat-stims")).toBeNull();
  });

  it("makes biopsy kits and batches of silver rounds into the base's armoury", () => {
    const s = quiet();
    const b = padova(s);
    s.funds = 1e9;
    s.research.done.push("archives-1", "vampire-physiology");
    const kits = stockAt(b, "biopsy-kit");
    expect(queueJob(s, "make-biopsy-kit", b.id, 2)).toBeNull();
    expect(queueJob(s, "make-9mm-silver", b.id, 3)).toBeNull();
    days(s, 30);
    expect(stockAt(b, "biopsy-kit")).toBe(kits + 2);
    expect(stockAt(b, "9mm-silver")).toBe(3 * CALIBRES["9mm"].batch);
  });

  it("fits fuel tanks to one aircraft at a time, which then reaches further", () => {
    const s = quiet();
    const b = padova(s);
    s.funds = 1e9;
    s.research.done.push("archives-1", "archives-2");
    const [jet, other] = s.aircraft.filter((a) => a.kind === "jet");
    expect(reachOf(jet!)).toBe(AIRCRAFT.jet.reachNm);
    expect(queueJob(s, "jet-tanks", b.id, 2)).toBeNull();
    expect(queueBlocker(s, "jet-tanks", b.id)).toMatch(/jet without fuel tanks/); // both promised
    days(s, 120);
    expect(jet!.tanks && other!.tanks).toBe(true);
    expect(reachOf(jet!)).toBe(AIRCRAFT.jet.tankReachNm);
    // Filled as they go in: on the ground at our base the tanks are full.
    expect(jet!.fuelNm).toBe(AIRCRAFT.jet.tankReachNm);
    expect(queueBlocker(s, "jet-tanks", b.id)).toMatch(/jet without fuel tanks/);
    // A save from when they were fitted empty: full again on load.
    jet!.fuelNm = AIRCRAFT.jet.reachNm;
    expect(deserialize(serialize(s)).aircraft.find((a) => a.id === jet!.id)!.fuelNm).toBe(
      AIRCRAFT.jet.tankReachNm,
    );
    expect(deserialize(serialize(s)).aircraft.find((a) => a.id === jet!.id)!.tanks).toBe(true);
  });

  it("fits a surgical module to a jet, after Advanced Trauma III", () => {
    const s = quiet();
    const b = padova(s);
    s.funds = 1e9;
    s.research.done.push("field-medicine", "combat-surgery");
    expect(queueBlocker(s, "jet-surgery", b.id)).not.toBeNull(); // not yet known
    s.research.done.push("trauma-3");
    expect(queueJob(s, "jet-surgery", b.id)).toBeNull();
    days(s, 90);
    expect(s.aircraft.filter((a) => a.surgery)).toHaveLength(1);
    expect(deserialize(serialize(s)).aircraft.filter((a) => a.surgery)).toHaveLength(1);
  });
});

describe("engineering", () => {
  it("draws materials as the work is done, and the station retrofit makes SIGINT hear more", () => {
    const s = quiet();
    const b = padova(s);
    engineers(s, b, 4);
    expect(projectBlocker(s, "station-retrofit", b.id)).toMatch(/understood/);
    s.research.done.push("signal-analysis");
    const before = new Map(sigintRates(s));
    const funds = s.funds;
    expect(startProject(s, "station-retrofit", b.id)).toBeNull();
    expect(s.funds).toBe(funds); // nothing paid up front
    dailyResearch(s);
    expect(funds - s.funds).toBe(Math.round(250_000 * (6 / 120))); // a day's share: 4 engineers at 50, 120 points
    for (let d = 0; d < 20; d++) dailyResearch(s);
    expect(s.engineering.done).toContain("station-retrofit");
    const after = sigintRates(s);
    for (const [id, r] of before) expect(after.get(id)!).toBeGreaterThan(r);
    // All of it, a little less as they got better at it on the way.
    expect(funds - s.funds).toBeLessThanOrEqual(250_000);
    expect(funds - s.funds).toBeGreaterThan(245_000);
  });

  it("builds jets into the base's own free hangars, one per hangar, one after another", () => {
    const s = quiet();
    s.funds = 1e9;
    const b = padova(s);
    engineers(s, b, 4); // 6 points a day: 50 days a jet
    expect(projectBlocker(s, "build-jet", b.id)).toMatch(/hangar/);
    b.hangars = 3;
    expect(startProject(s, "build-jet", b.id)).toBeNull();
    expect(projectBlocker(s, "build-jet", b.id)).toMatch(/hangar/); // that hangar is promised
    b.hangars = 4;
    expect(startProject(s, "build-jet", b.id)).toBeNull(); // a second: the order is for two
    expect(s.projects.map((a) => a.count)).toEqual([2]);
    s.aircraft.push({
      id: "air-x",
      kind: "jet",
      name: "SERAPH-9",
      baseId: b.id,
      pos: b.pos,
      at: { kind: "base", id: b.id },
      fuelNm: 2600,
      aboard: [],
    }); // a hangar filled meanwhile
    days(s, 102);
    expect(s.aircraft).toHaveLength(4); // two at the start, the stray, one built; one waiting
    expect(stalled(s.projects[0]!)).toBe(true);
    s.aircraft = s.aircraft.filter((a) => a.id !== "air-x");
    const titles = days(s, 2);
    expect(titles).toContain("Engineering complete: Build a jet");
    expect(s.aircraft).toHaveLength(4);
    expect(AIRCRAFT.jet.price).toBeGreaterThan(projectById("build-jet")!.cost!); // cheaper than buying
  });

  it("the laboratory and workshop refits make scientists and engineers faster", () => {
    const s = quiet();
    const b = padova(s);
    scientistsAt(s, b, 2);
    engineers(s, b, 2);
    const topic = projectById("field-medicine")!;
    const job = projectById("make-biopsy-kit")!;
    const [lab, shop] = [researchTeam(s, topic).rate, teamOn(s, b, job).rate];
    s.engineering.done.push("lab-refit", "workshop-refit");
    expect(researchTeam(s, topic).rate).toBeGreaterThan(lab);
    expect(teamOn(s, b, job).rate).toBeGreaterThan(shop);
  });

  it("makes the researched armour, trauma kits and UV flares into the armoury", () => {
    const s = quiet();
    const b = padova(s);
    s.funds = 1e9;
    s.research.done.push("archives-1", "vampire-physiology", "composite-armour", "field-medicine");
    expect(visibleProjects(s, "research").map((p) => p.id)).toEqual(
      expect.arrayContaining(["stf"]),
    );
    s.research.done.push("stf", "boron-carbide", "combat-surgery");
    s.research.done.push("vampire-physiology-2", "uv-weaponry");
    // The better kit is made from the plainer: a soft vest, a tactical vest, an IFAK.
    addStock(b, "soft-vest", 1);
    addStock(b, "tactical-vest", 1);
    addStock(b, "medkit", 1);
    for (const [job, item] of [
      ["make-stf-vest", "stf-vest"],
      ["make-heavy-plate", "heavy-plate"],
      ["make-trauma-kit", "trauma-kit-adv"],
      ["make-uv-flare", "uv-flare"],
    ] as const) {
      expect(queueJob(s, job, b.id)).toBeNull();
      days(s, 30);
      expect(stockAt(b, item)).toBe(1);
    }
    expect(PROJECTS.some((p) => p.id === "ceramic-plate" || p.id === "uv-munitions")).toBe(false);
  });

  it("makes a better thing from a plainer one: taken from the armoury when ordered, given back if cut", () => {
    const s = quiet();
    const b = padova(s);
    s.funds = 1e9;
    engineers(s, b, 4);
    const sd = projectById("make-rifle-sd")!;
    expect(sd.inputs).toEqual({ rifle: 1 });
    // Materials: 60% of what the work adds to the list price.
    expect(sd.cost).toBe(Math.round((ITEMS["rifle-sd"].cost - ITEMS.rifle.cost) * MATERIALS_SHARE));
    addStock(b, "rifle", 3);
    const rifles = stockAt(b, "rifle");
    expect(queueBlocker(s, sd.id, b.id, rifles + 1)).toMatch(/Only enough/);
    expect(queueJob(s, sd.id, b.id, 2)).toBeNull();
    expect(stockAt(b, "rifle")).toBe(rifles - 2);
    const run = s.projects.find((a) => a.projectId === sd.id)!;
    expect(setQuantity(s, run.id, 3)).toBeNull();
    expect(stockAt(b, "rifle")).toBe(rifles - 3);
    expect(setQuantity(s, run.id, 1)).toBeNull();
    expect(stockAt(b, "rifle")).toBe(rifles - 1);
    expect(cancelProject(s, run.id)).toBeNull();
    expect(stockAt(b, "rifle")).toBe(rifles);
    addStock(b, "rifle", -rifles);
    expect(queueBlocker(s, sd.id, b.id)).toMatch(/Made from one H&K 416: none in the armoury/);
  });

  it("makes anything an operative can carry, and builds jets", () => {
    const made = new Set(PROJECTS.map((p) => p.item).filter(Boolean));
    for (const id of ITEM_IDS)
      if (ITEMS[id].cost > 0 && !isAmmo(id)) expect(made.has(id), id).toBe(true);
    expect(projectById("make-rpg")!.requires).toEqual([]);
    const s = quiet();
    const b = padova(s);
    s.funds = 1e9;
    engineers(s, b, 4);
    s.aircraft = s.aircraft.filter((a) => a.baseId !== b.id);
    expect(queueJob(s, "build-jet", b.id)).toBeNull();
    days(s, 80);
    expect(s.aircraft.filter((a) => a.baseId === b.id && a.kind === "jet")).toHaveLength(1);
  });
});

describe("engineers", () => {
  /** The worked example in docs/design/base.md. */
  const example = () => {
    const s = quiet();
    const b = padova(s);
    const team: [string, Aptitudes][] = [
      ["Ana", { ballistics: 78, avionics: 40, electronics: 32, chemistry: 55 }],
      ["Ben", { ballistics: 50, avionics: 62, electronics: 58, chemistry: 45 }],
      ["Chiara", { ballistics: 45, avionics: 52, electronics: 70, chemistry: 40 }],
      ["Dario", { ballistics: 55, avionics: 48, electronics: 50, chemistry: 66 }],
    ];
    const people = engineers(s, b, 4);
    people.forEach((p, i) => {
      p.name = team[i]![0];
      p.aptitudes = { ...team[i]![1] };
    });
    const id = (name: string) => people.find((p) => p.name === name)!.id;
    return { s, b, id };
  };

  it("works the job at the base's summed skill on it", () => {
    const { s, b } = example();
    const plate = projectById("make-heavy-plate")!,
      retrofit = projectById("station-retrofit")!,
      heli = projectById("build-jet")!;
    expect(teamOn(s, b, plate).rate).toBeCloseTo(6.84); // ballistics 228 × 1.5 / 50
    expect(teamOn(s, b, retrofit).rate).toBeCloseTo(6.3); // electronics 210
    expect(teamOn(s, b, heli).rate).toBeCloseTo(6.156); // avionics 202 × 0.6 + electronics 210 × 0.4
  });

  it("wastes less material with a better team, more with a worse one", () => {
    const s = quiet();
    const b = padova(s);
    const people = engineers(s, b, 4);
    const plate = projectById("make-heavy-plate")!;
    expect(teamOn(s, b, plate).waste).toBe(1);
    for (const p of people) p.aptitudes = { ...flatAptitudes("engineer"), ballistics: 100 };
    expect(teamOn(s, b, plate).waste).toBe(0.75); // everyone at 100 on ballistics
    for (const p of people) p.aptitudes = flatAptitudes("engineer", 30);
    expect(teamOn(s, b, plate).waste).toBeCloseTo(1.1);
    // And it's what the job costs.
    for (const p of people) p.aptitudes = flatAptitudes("engineer", 100);
    s.research.done.push("boron-carbide");
    const funds = s.funds;
    addStock(b, "tactical-vest", 1);
    expect(startProject(s, "make-heavy-plate", b.id)).toBeNull();
    dailyResearch(s); // 2 points at 12 a day
    expect(stockAt(b, "heavy-plate")).toBe(1);
    expect(funds - s.funds).toBeCloseTo(plate.cost * 0.75, -2);
  });

  it("is a queue of orders: more of the same joins its order, and the next job waits for the whole order", () => {
    const s = quiet();
    s.funds = 1e9;
    s.research.done.push("excimer", "signal-analysis");
    const b = padova(s);
    engineers(s, b, 4); // 6 points a day; a lance is 15 points
    expect(queueJob(s, "make-excimer-lance", b.id, 12)).toBeNull();
    const ids = () => engineeringQueue(s, b.id).map((a) => `${a.projectId}×${a.count ?? 1}`);
    expect(ids()).toEqual(["make-excimer-lance×12"]);
    for (let d = 0; d < 9; d++) dailyResearch(s); // 54 points: three made
    expect(stockAt(b, "excimer-lance")).toBe(3);
    expect(ids()).toEqual(["make-excimer-lance×9"]);
    expect(queueJob(s, "station-retrofit", b.id)).toBeNull();
    expect(queueJob(s, "make-excimer-lance", b.id)).toBeNull(); // one more joins the order, ahead of the retrofit
    expect(ids()).toEqual(["make-excimer-lance×10", "station-retrofit×1"]);
    expect(queueBlocker(s, "station-retrofit", b.id)).toMatch(/Already/);
    expect(queueBlocker(s, "make-excimer-lance", b.id, 100)).toMatch(/Between 1 and 99/);
    const q = engineeringQueue(s, b.id);
    expect(queueDays(s, q[1]!)).toBe(
      Math.ceil(
        (10 * 15 - q[0]!.progress) / teamOn(s, b, projectById("make-excimer-lance")!).rate +
          120 / teamOn(s, b, projectById("station-retrofit")!).rate,
      ),
    );
    for (let d = 0; d < 15; d++) dailyResearch(s);
    expect(s.projects.find((a) => a.projectId === "station-retrofit")!.progress).toBe(0); // still on the lances
    for (let d = 0; d < 15; d++) dailyResearch(s);
    expect(stockAt(b, "excimer-lance")).toBe(13);
    expect(ids()).toEqual(["station-retrofit×1"]);
    // Orders can be cut, and jobs reordered.
    expect(queueJob(s, "make-excimer-lance", b.id, 5)).toBeNull();
    const ins = s.projects.find((a) => a.projectId === "make-excimer-lance")!;
    expect(setQuantity(s, ins.id, 2)).toBeNull();
    expect(setQuantity(s, ins.id, 0)).toMatch(/abandon/);
    // Dragged in the list: to any place, the rest keeping their order.
    const before = engineeringQueue(s, b.id).map((a) => a.id);
    expect(placeProject(s, ins.id, 0)).toBeNull();
    expect(engineeringQueue(s, b.id).map((a) => a.id)).toEqual([
      ins.id,
      ...before.filter((id) => id !== ins.id),
    ]);
    expect(placeProject(s, ins.id, before.length)).toMatch(/Not a place/);
    expect(placeProject(s, ins.id, before.length - 1)).toBeNull();
    expect(engineeringQueue(s, b.id).at(-1)).toBe(ins);
    expect(placeProject(s, ins.id, 0)).toBeNull();
    expect(topOfQueue(s, b.id)).toBe(ins);
  });

  it("stops for want of money, says so once, and goes on when there is some", () => {
    const s = quiet();
    const b = padova(s);
    engineers(s, b, 4);
    s.research.done.push("excimer");
    expect(startProject(s, "make-excimer-lance", b.id)).toBeNull();
    s.funds = 1_000;
    dailyResearch(s);
    dailyResearch(s);
    expect(s.projects[0]!.progress).toBe(0);
    expect(s.log.filter((l) => l.text.includes("No money for the materials"))).toHaveLength(1);
    s.funds = 1e6;
    dailyResearch(s);
    expect(s.projects[0]!.progress).toBeCloseTo(6);
  });

  it("grows the aptitudes a job uses, fast to 75 and slowly to 100", () => {
    const s = quiet();
    s.funds = 1e9;
    const b = padova(s);
    const [e] = engineers(s, b, 1, 60);
    expect(queueJob(s, "make-9mm-ball", b.id, 99)).toBeNull();
    days(s, 30);
    expect(e!.aptitudes!.ballistics).toBeCloseTo(60 + 30 / APTITUDE_GROWTH.fastDays);
    expect(e!.aptitudes!.chemistry).toBe(60); // unused, unchanged
    e!.aptitudes!.ballistics = 99.99;
    days(s, 5);
    expect(e!.aptitudes!.ballistics).toBe(100);
  });

  it("rolls engineers' aptitudes like an operator's, shows them before hiring, and keeps them on the payroll", () => {
    const s = quiet();
    const r = rng({ rng: 7 });
    for (let i = 0; i < 200; i++) {
      const apt = rollAptitudes(r, "engineer");
      for (const v of Object.values(apt) as number[]) {
        expect(v).toBeGreaterThanOrEqual(APTITUDE_ROLL[0]);
        expect(v).toBeLessThanOrEqual(APTITUDE_ROLL[1]);
      }
    }
    refreshCandidates(s);
    const c = candidatesOf(s, "engineer")[0]!;
    expect(c.aptitudes).toBeDefined();
    expect(candidatesOf(s, "scientist")[0]!.aptitudes!.biology).toBeDefined(); // their own four
    expect(candidatesOf(s, "scientist")[0]!.aptitudes!.ballistics).toBeUndefined();
    s.funds = 1e9;
    expect(hire(s, padova(s).id, "engineer", c.id)).toBeNull();
    expect(s.staff.at(-1)!.aptitudes).toEqual(c.aptitudes);
  });

  it("survives a save with its engineers' aptitudes", () => {
    const s = quiet();
    const b = padova(s);
    const [e] = engineers(s, b, 2, 61);
    s.research.done.push("boron-carbide");
    startProject(s, "make-heavy-plate", b.id);
    const back = deserialize(serialize(s));
    expect(back.staff.find((p) => p.id === e!.id)!.aptitudes).toEqual(
      flatAptitudes("engineer", 61),
    );
  });
});

describe("SIGINT centre", () => {
  it("lets a base listen like a station, and the upgrade waits for signal analysis", () => {
    const s = quiet();
    s.funds = 1e8;
    const b = padova(s);
    expect(b.sigintCentre).toBe(1); // Padova starts with one, upstairs
    setRooms(b, "sigint", 0);
    b.sigintCentre = 0;
    const before = sigintRates(s).get(b.regionId) ?? 0;
    expect(upgradeBase(s, b.id, "sigint")).toBeNull();
    expect(upgradeBlocker(s, b.id, "sigint")).toBe("Needs Signal processing.");
    days(s, 11);
    expect(b.sigintCentre).toBe(1);
    const one = sigintRates(s).get(b.regionId)!;
    expect(one).toBeGreaterThan(before);
    s.research.done.push("signal-analysis");
    expect(upgradeBase(s, b.id, "sigint")).toBeNull();
    days(s, 11);
    expect(b.sigintCentre).toBe(2);
    expect(sigintRates(s).get(b.regionId)! - before).toBeCloseTo((one - before) * 1.5);
    expect(upgradeBlocker(s, b.id, "sigint")).toMatch(/No room/);
  });
});

describe("the workshop by the hour", () => {
  it("fills a job's bar through the day, not only at its end", () => {
    const s = quiet();
    s.funds = 1e9;
    const b = padova(s);
    s.time = Math.floor(s.time / DAY) * DAY + 3600_000; // just past midnight: no daily tick in the next hours
    expect(queueJob(s, "make-9mm-ball", b.id, 1)).toBeNull();
    const a = topOfQueue(s, b.id)!;
    s.events = [];
    expect(advance(s, 6 * 3600_000)).toBe(6 * 3600_000);
    expect(a.progress).toBeGreaterThan(0);
    expect(a.progress).toBeLessThan(projectById("make-9mm-ball")!.points);
  });
});
