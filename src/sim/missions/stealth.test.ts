import { describe, expect, it } from "vitest";
import { newCampaign } from "../campaign/campaign";
import { seesHidden, stealthWarning } from "./stealth";

describe("the Jade Court's stealth, told to the player", () => {
  it("is warned of for a hiding house only, naming the research until it's done", () => {
    const s = newCampaign("inquisitor", 1);
    expect(stealthWarning(s, "ashgrove")).toBeNull();
    expect(stealthWarning(s, "jade")).toMatch(/research Multispectral imaging/);
    expect(stealthWarning(s, "jade")).toMatch(/Matrice/);
    s.research.done.push("image-intensification");
    expect(stealthWarning(s, "jade")).not.toMatch(/research/);
  });

  it("a team sees them with multispectral goggles, or a Matrice and goggles to fly it", () => {
    const s = newCampaign("inquisitor", 1);
    const a = structuredClone(s.agents[0]!);
    a.gear = { stowed: [] };
    expect(seesHidden([a])).toBe(false);
    a.gear = { head: "night-optics", stowed: [] };
    expect(seesHidden([a])).toBe(true);
    a.gear = { stowed: [{ item: "recon-drone", x: 0, y: 0, in: "pack" }] };
    expect(seesHidden([a])).toBe(false);
    a.gear = { head: "uas-goggles", stowed: [{ item: "recon-drone", x: 0, y: 0, in: "pack" }] };
    expect(seesHidden([a])).toBe(true);
  });
});
