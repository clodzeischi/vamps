// The kit window's ◀ ▶: the operatives where this one is.
import { describe, expect, it } from "vitest";
import { newCampaign } from "../campaign/campaign";
import { operativesWith } from "./personnel";

describe("the kit window's group", () => {
  it("those aboard a jet with them, else those at home not aboard one", () => {
    const s = newCampaign("novice", 1);
    const [a, b, c, ...rest] = s.agents;
    const jet = s.aircraft[0]!;
    for (const x of s.aircraft) x.aboard = [];
    jet.aboard = [a!.id, b!.id];
    expect(operativesWith(s, a!).map((x) => x.id)).toEqual([a!.id, b!.id]);
    const home = operativesWith(s, c!).map((x) => x.id);
    expect(home).toContain(c!.id);
    expect(home).not.toContain(a!.id);
    expect(home).toHaveLength(1 + rest.length);
  });
});
