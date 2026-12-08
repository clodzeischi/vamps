// Ranks and the memorial: an operative's rank follows what they've learned
// since joining; whoever the Order loses is remembered, operatives with their
// rank and record, staff who die with a base or are lost when it goes.
import { describe, expect, it } from "vitest";
import { RANKS, gainSince, nextRank, rankFor, rankOf } from "../../data/ranks";
import { newCampaign } from "../campaign/campaign";
import { improvementLine, remember, train } from "../core/state";
import { dailyPersonnel, enlist, loseBase } from "./personnel";

const quiet = () => {
  const s = newCampaign("inquisitor", 3);
  s.story.fallAt = 8.64e15;
  return s;
};

describe("ranks", () => {
  it("climb with what's been learned since joining, the steps widening", () => {
    expect(rankFor(0).name).toBe("Novice");
    expect(rankFor(RANKS[1]!.at - 1).index).toBe(0);
    expect(rankFor(RANKS[1]!.at).index).toBe(1);
    expect(rankFor(999).name).toBe("Seneschal");
    for (let i = 2; i < RANKS.length; i++)
      expect(RANKS[i]!.at - RANKS[i - 1]!.at).toBeGreaterThanOrEqual(
        RANKS[i - 1]!.at - (RANKS[i - 2]?.at ?? 0),
      );
  });

  it("start a new operative as a novice, and a debrief says when one is earned", () => {
    const s = quiet();
    const a = enlist(s, s.installations[0]!.id, "operator");
    expect(rankOf(a).name).toBe("Novice");
    expect(a.enlisted).toEqual(a.aptitudes);
    a.aptitudes.combat = 30; // room to grow under the cap
    a.enlisted!.combat = 30;
    const g = train(a, "combat", RANKS[1]!.at);
    expect(gainSince(a.aptitudes, a.enlisted)).toBe(g);
    expect(improvementLine(a, { combat: g })).toMatch(/; now a Squire$/);
    expect(improvementLine(a, { combat: 0 })).toBeNull();
    expect(nextRank(a)).toMatchObject({ rank: { name: "Sergeant" } });
  });

  it("call a woman a dame where a man is a knight", () => {
    const knight = RANKS.find((r) => r.name === "Knight")!;
    expect(knight.female).toBe("Dame");
  });
});

describe("the memorial", () => {
  it("remembers an operative with their rank and record", () => {
    const s = quiet();
    const a = enlist(s, s.installations[0]!.id, "operator");
    a.missions = 4;
    a.kills = 2;
    remember(s, a, "Lyon");
    expect(s.fallen.at(-1)).toMatchObject({
      name: a.name,
      where: "Lyon",
      how: "killed",
      role: "operator",
      rank: 0,
      missions: 4,
      kills: 2,
    });
  });

  it("remembers the staff of a base that falls, as lost with it", () => {
    const s = quiet();
    const home = s.installations.find((i) => i.kind === "base")!;
    // A second base for the operatives to get out to.
    const other = { ...home, id: "ob-other", name: "Base Other", upgrades: [], rooms: [] };
    s.installations.push(other as typeof home);
    const staff = s.staff.filter((p) => p.baseId === home.id);
    expect(staff.length).toBeGreaterThan(0);
    const before = s.fallen.length;
    loseBase(s, home);
    dailyPersonnel(s);
    const lost = s.fallen.slice(before);
    expect(lost).toHaveLength(staff.length);
    for (const f of lost) expect(f).toMatchObject({ how: "lost", where: home.name });
    expect(lost.map((f) => f.role)).not.toContain("operator");
  });
});
