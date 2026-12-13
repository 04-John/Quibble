// Live responses for tracked tokens with thin coverage (owner, 13 Dec 2026; SPEC 4.9 "Thin coverage"), saved from the
// deployed site: they pass the contract, the tracked pools come first and unchanged in kind, the added pools are
// marked fetched, untracked, and their liquidity is left out of the token's tracked liquidity.
// SOL and MEW were saved before the owner's limits of the same day ($1M tracked, half the top pools, active pools only),
// under which neither gets fetched pools now; they stay as records of the first rule.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PretradeResponse } from "@/types/api";

const load = (n: string) => PretradeResponse.parse(JSON.parse(readFileSync(`tests/fixtures/api/pretrade-live-${n}.json`, "utf8")).body);

describe("thin-coverage live responses", () => {
  it.each(["bonk-top-100-buy", "bonk-top-1000-buy", "bonk-top-10000-buy", "sol-top-1000-buy", "mew-top-1000-buy"])("%s", (n) => {
    const b = load(n);
    expect(b.source).toBe("tracked");
    const firstFetched = b.pools.findIndex((p) => p.fetched);
    expect(firstFetched).toBeGreaterThan(0);
    expect(b.pools.slice(firstFetched).every((p) => p.fetched)).toBe(true);
    expect(b.fetchedAt).not.toBeNull();
    const tracked = b.pools.slice(0, firstFetched);
    expect(b.liquidity!.reserveUsd).toBeCloseTo(tracked.reduce((s, p) => s + (p.reserveUsd ?? 0), 0), 2);
    expect(new Set(b.pools.map((p) => p.poolAddress)).size).toBe(b.pools.length);
  });

  it("BONK: its one tracked pool had no estimate; fetched pools give one at $100 and $1,000", () => {
    for (const n of ["bonk-top-100-buy", "bonk-top-1000-buy"]) {
      const b = load(n);
      expect(b.pools[0].expectedImpactPct).toBeNull();
      expect(b.pools.some((p) => p.fetched && p.expectedImpactPct !== null)).toBe(true);
    }
  });
});
