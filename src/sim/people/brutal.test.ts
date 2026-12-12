import { describe, expect, it } from "vitest";
import { BRUTAL_GROWTH } from "../../data/aptitudes";
import { newCampaign } from "../campaign/campaign";
import { rng } from "../core/rng";
import type { StaffMember } from "../core/state";
import { gainOf, growAptitudes, growth } from "./aptitudes";

describe("a Brutal campaign", () => {
  it("is marked only when chosen", () => {
    expect(newCampaign("inquisitor", 1, false, true).brutal).toBe(true);
    expect(newCampaign("inquisitor", 1).brutal).toBeUndefined();
  });

  it("grows staff a tenth faster", () => {
    const one = () => ({ aptitudes: { biology: 50 } }) as unknown as StaffMember;
    const plain = one();
    const brutal = one();
    growAptitudes([plain], { biology: 1 }, growth({}));
    growAptitudes([brutal], { biology: 1 }, growth({ brutal: true }));
    expect((brutal.aptitudes.biology! - 50) / (plain.aptitudes.biology! - 50)).toBeCloseTo(
      BRUTAL_GROWTH,
    );
  });

  it("gives operators whole points, a tenth more on average, and leaves others alone", () => {
    const r = rng({ rng: 7 });
    let sum = 0;
    for (let i = 0; i < 20000; i++) {
      const g = gainOf({ brutal: true }, r, 2);
      expect(Number.isInteger(g) && g >= 2 && g <= 3).toBe(true);
      sum += g;
    }
    expect(sum / 20000 / 2).toBeCloseTo(BRUTAL_GROWTH, 1);
    expect(gainOf({}, r, 2)).toBe(2);
    expect(gainOf({ brutal: true }, r, 0)).toBe(0);
  });
});
