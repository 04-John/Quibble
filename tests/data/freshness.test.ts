import { describe, expect, it } from "vitest";
import { freshness, POOL_STALE_SECONDS } from "@/lib/freshness";

const now = 2_000_000_000;

describe("freshness", () => {
  it("gives the age of the newest trade per tier, in tier order", () => {
    const f = freshness({ now, tiers: [{ tier: 2, newestTrade: now - 40 }, { tier: 1, newestTrade: now - 10 }, { tier: 3, newestTrade: null }], pools: [] });
    expect(f.tiers).toEqual([
      { tier: 1, newestTrade: now - 10, ageSeconds: 10 },
      { tier: 2, newestTrade: now - 40, ageSeconds: 40 },
      { tier: 3, newestTrade: null, ageSeconds: null },
    ]);
    expect(f.warning).toBeNull();
  });

  it("warns only for pools collected more than two hours ago, or never", () => {
    const f = freshness({
      now,
      tiers: [],
      pools: [
        { address: "fresh", name: "A / B", tier: 1, collectedTo: now - 900 },
        { address: "edge", name: "C / D", tier: 1, collectedTo: now - POOL_STALE_SECONDS },
        { address: "old", name: "E / F", tier: 2, collectedTo: now - POOL_STALE_SECONDS - 1 },
        { address: "never", name: null, tier: 3, collectedTo: null },
      ],
    });
    expect(f.stalePools.map((p) => p.address)).toEqual(["never", "old"]);
    expect(f.stalePools[1].ageSeconds).toBe(POOL_STALE_SECONDS + 1);
    expect(f.warning).toBe("2 tracked pools have not been collected for over 2 hours.");
  });

  it("uses the singular for one pool", () => {
    const f = freshness({ now, tiers: [], pools: [{ address: "old", name: null, tier: 1, collectedTo: now - 3 * 3600 }] });
    expect(f.warning).toBe("1 tracked pool has not been collected for over 2 hours.");
  });
});
