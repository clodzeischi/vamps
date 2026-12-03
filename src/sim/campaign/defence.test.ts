// Our bases attacked, on the battlescape (docs/design/levels.md, Defence): the
// attack waits for the player; commanded, the battle's result settles it;
// left to the defenders, the auto-combat does, as it always has.
import { afterEach, describe, expect, it } from "vitest";
import { newCampaign } from "./campaign";
import { theFall } from "./story";
import { assaultBase } from "../intel/networks";
import { tactical } from "../missions/plays";
import { autoResolveDefence, finishDefence } from "./defence";
import { battleForDefence, defenceOutcome } from "../../tactical/campaign";
import { agents } from "../../tactical/battle";
import { checkEnd } from "../../tactical/turns";
import { deserialize, serialize } from "../../save/format";
import { dismissEvent } from "../core/clock";

const quiet = (seed = 1) => {
  const s = newCampaign("inquisitor", seed);
  s.events = [];
  return s;
};
const padova = (s: ReturnType<typeof quiet>) => s.installations.find((i) => i.id === "ob-padova")!;

afterEach(() => {
  tactical.on = false;
});

describe("an attack on a base", () => {
  it("waits for the player; the battle is the base as built, its people, the staff making for the roof", () => {
    tactical.on = true;
    const s = quiet();
    assaultBase(s, "carcassonne", padova(s));
    expect(s.defence).toMatchObject({ kind: "assault", baseId: "ob-padova" });
    expect(s.events.at(-1)?.kind).toBe("defence");
    // It survives a save.
    expect(deserialize(serialize(s)).defence).toEqual(s.defence);
    const { battle: b, title } = battleForDefence(s);
    expect(title).toMatch(/under attack/);
    expect(b.defence).toEqual({ doomed: false });
    const home = s.agents.filter((a) => a.baseId === "ob-padova");
    expect(
      agents(b)
        .map((a) => a.id)
        .sort(),
    ).toEqual(home.map((a) => a.id).sort());
    const staff = s.staff.filter((p) => p.baseId === "ob-padova" && !p.arriveAt);
    expect(
      b.units
        .filter((u) => u.kind === "staff")
        .map((u) => u.id)
        .sort(),
    ).toEqual(staff.map((p) => p.id).sort());
    // The rooms as built: one built from each the base has.
    for (const r of padova(s).rooms ?? [])
      expect(b.map.baseRooms!.some((x) => x.kind === r.kind)).toBe(true);
  });

  it("held on the battlescape: the base stands, the staff who died are gone", () => {
    tactical.on = true;
    const s = quiet();
    assaultBase(s, "carcassonne", padova(s));
    const { battle: b } = battleForDefence(s);
    const staff = b.units.filter((u) => u.kind === "staff");
    staff[0]!.alive = false;
    b.waves!.sent = b.waves!.total!;
    checkEnd(b);
    expect(b.result).toBe("won");
    expect(finishDefence(s, defenceOutcome(b))).toBeNull();
    expect(s.defence).toBeUndefined();
    expect(s.installations.some((i) => i.id === "ob-padova")).toBe(true);
    expect(s.staff.some((p) => p.id === staff[0]!.id)).toBe(false);
    expect(s.events.at(-1)).toMatchObject({
      kind: "debrief",
      title: expect.stringMatching(/held/),
    });
  });

  it("left to the defenders: the auto-combat, as before (dismissing the event does it too)", () => {
    tactical.on = true;
    const s = quiet();
    assaultBase(s, "carcassonne", padova(s));
    expect(autoResolveDefence(s)).toBeNull();
    expect(s.defence).toBeUndefined();
    expect(s.events.some((e) => e.kind === "defence")).toBe(false);
    const t = quiet();
    assaultBase(t, "carcassonne", padova(t));
    while (t.events.some((e) => e.kind === "defence")) dismissEvent(t);
    expect(t.defence).toBeUndefined();
  });

  it("the fall of Padova: doomed; those who got to the roof live, and the act turns", () => {
    tactical.on = true;
    const s = quiet();
    theFall(s);
    expect(s.story.act).toBe(1); // waiting
    expect(s.defence?.kind).toBe("fall");
    const { battle: b, title } = battleForDefence(s);
    expect(title).toMatch(/fall/);
    expect(b.defence).toEqual({ doomed: true });
    const staff = b.units.filter((u) => u.kind === "staff");
    staff[0]!.evacuated = true;
    for (const a of agents(b)) a.evacuated = true;
    b.waves!.sent = 2;
    checkEnd(b);
    expect(b.result).toBe("aborted");
    expect(finishDefence(s, defenceOutcome(b))).toBeNull();
    expect(s.story.act).toBe(2);
    // Everyone who went by the roof lives (the staff who did, as the refuge has beds: story.ts).
    const team = b.units.filter((u) => u.kind === "agent");
    expect(team.length).toBeGreaterThan(0);
    for (const a of team) expect(s.agents.some((x) => x.id === a.id)).toBe(true);
  });
});
