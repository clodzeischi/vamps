import { describe, expect, it } from "vitest";
import { PROJECTS } from "../../data/research";
import { ARCHIVE } from "../../data/archive";
import { addPage } from "../intel/networks";
import { newCampaign } from "./campaign";
import { archiveKeyOf, archiveKeys, houseFile } from "./archive";

describe("the Archive", () => {
  it("starts with Agnes's history and her bio, and nothing else", () => {
    const s = newCampaign("inquisitor", 1);
    expect(archiveKeys(s)).toEqual(["house:carcassonne"]);
    const f = houseFile(s, "carcassonne");
    expect(f.entries).toHaveLength(2);
    expect(f.named && f.told).toBe(true);
    expect(f.lineage).toBeUndefined();
    expect(f.words).toBeUndefined();
  });

  it("files what is learned: a house's pages, lore research, the dispatches", () => {
    const s = newCampaign("inquisitor", 1);
    addPage(s, "jade");
    s.research.done.push("archives-1", "lineage-jade", "signal-analysis");
    s.story.dispatches = 2;
    expect(archiveKeys(s)).toEqual([
      "house:carcassonne",
      "house:jade",
      "research:archives-1",
      "dispatch:0",
      "dispatch:1",
    ]);
    expect(houseFile(s, "jade").named).toBe(true);
    expect(houseFile(s, "jade").told).toBe(false);
    expect(houseFile(s, "jade").lineage).toBeTruthy();
  });

  it("links a report to its write-up, or a Lineage to its house", () => {
    expect(archiveKeyOf("archives-1")).toBe("research:archives-1");
    expect(archiveKeyOf("lineage-huaca")).toBe("house:huaca");
    expect(archiveKeyOf("signal-analysis")).toBeNull();
  });

  it("writes up only research topics that exist", () => {
    const ids = new Set(PROJECTS.filter((p) => p.kind === "research").map((p) => p.id));
    for (const id of Object.keys(ARCHIVE)) expect(ids.has(id)).toBe(true);
  });
});
