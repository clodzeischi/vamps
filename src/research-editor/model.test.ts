import { describe, expect, it } from "vitest";
import { PROJECTS } from "../data/research";
import {
  ancestors,
  changeOf,
  descendants,
  idFor,
  isDraft,
  pathPoints,
  problems,
  renameTopic,
  seedDraft,
} from "./model";

describe("the research editor's draft", () => {
  it("starts as the game's research, every topic in a line, with nothing wrong", () => {
    const d = seedDraft();
    expect(d.topics.map((t) => t.id).sort()).toEqual(
      PROJECTS.filter((p) => p.kind === "research")
        .map((p) => p.id)
        .sort(),
    );
    expect(problems(d)).toEqual([]);
    expect(isDraft(JSON.parse(JSON.stringify(d)))).toBe(true);
    const seed = new Map(d.topics.map((t) => [t.id, t]));
    expect(d.topics.every((t) => changeOf(t, seed) === "")).toBe(true);
  });

  it("totals a topic's path once each, however many ways lead to a topic under it", () => {
    const d = seedDraft();
    const goal = d.goal!;
    const under = ancestors(d, goal);
    const by = new Map(d.topics.map((t) => [t.id, t]));
    expect(pathPoints(d, goal)).toBe(
      by.get(goal)!.points + [...under].reduce((s, id) => s + by.get(id)!.points, 0),
    );
    for (const id of under) expect(descendants(d, id).has(goal)).toBe(true);
  });

  it("finds a loop, a requirement on nothing, and a topic in no line", () => {
    const d = seedDraft();
    const [a, b] = d.topics.filter((t) => t.requires.length === 1);
    a!.requires.push(...descendants(d, a!.id)); // whatever waits on it, it now needs: a loop
    b!.requires.push("no-such-topic");
    d.topics[0]!.line = "";
    const text = problems(d)
      .map((p) => p.text)
      .join("\n");
    expect(text).toMatch(/loop/);
    expect(text).toMatch(/no-such-topic/);
    expect(text).toMatch(/in no line/);
  });

  it("names a new topic by its title, uniquely, and renames one everywhere it's needed", () => {
    const d = seedDraft();
    expect(idFor(d, "Pulsed xenon")).toBe("pulsed-xenon-2"); // taken
    expect(idFor(d, "Vampire Physiology I")).toBe("vampire-physiology-i");
    expect(idFor(d, "Excimer lasers")).toBe("excimer-lasers");
    const needers = d.topics.filter((t) => t.requires.includes("provirus")).length;
    renameTopic(d, "provirus", "the-provirus");
    expect(d.topics.filter((t) => t.requires.includes("the-provirus"))).toHaveLength(needers);
    expect(problems(d)).toEqual([]);
  });
});
