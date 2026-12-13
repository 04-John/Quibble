// Owner, 13 Dec 2026: "typing that number into /check always shows an estimate at or under 1%". For every pool whose
// largest size under 1% is a number, checking that exact size gives an estimate (not "Not estimated") whose likely
// total (fee + fitted impact + the size band's median extra) is at or under 1%. On the real any-token inputs saved
// on 13 Dec 2026 (tests/fixtures/api/pretrade-untracked-*.json) at several asked sizes, and on built pools.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { D } from "@/engine/decimal";
import type { PoolFee } from "@/engine/fee";
import { pretradePool } from "@/engine/pretrade";
import type { EngineTrade } from "@/engine/reference";
import { fetchedPretradeBody, type FetchedInputs } from "@/data/pretrade-fetch";

const load = (name: string) => JSON.parse(readFileSync(`tests/fixtures/api/pretrade-untracked-${name}.json`, "utf8")) as { inputs: FetchedInputs; body: { asOf: number } };

describe("largest size under 1%: the size typed into the check is estimated at or under 1%", () => {
  for (const name of ["fee", "nofee"]) {
    it(`${name}: every pool with a size`, () => {
      const f = load(name);
      let checked = 0;
      for (const asked of [50, 1000, 25000]) {
        const body = fetchedPretradeBody({ inputs: f.inputs, sizeUsd: asked, side: "buy", now: f.body.asOf });
        for (const p of body.pools) {
          const l = p.largestUnder1Pct;
          if (!l || l.sizeUsd === null) continue;
          const at = fetchedPretradeBody({ inputs: f.inputs, sizeUsd: l.sizeUsd, side: "buy", now: f.body.asOf }).pools.find((q) => q.poolAddress === p.poolAddress)!;
          expect(at.notEstimated, `${p.poolAddress} at ${l.sizeUsd}`).toBeNull();
          expect(at.expectedImpactPct).not.toBeNull();
          expect(at.likelyTotalPct).not.toBeNull();
          expect(at.likelyTotalPct!).toBeLessThanOrEqual(1);
          // The same answer whatever size was asked.
          expect(at.largestUnder1Pct).toEqual(l);
          checked++;
        }
      }
      if (name === "fee") expect(checked).toBeGreaterThan(0);
    });
  }

  const NOW = 200_000;
  const fee = (pct: string): PoolFee => ({ feePct: new D(pct), feeSource: "pool", feeIsLowerBound: false, confidenceCap: null, label: null });
  // A pool whose price moves with each buy and back with each sell, so each trade's cost against the prior trade is
  // the fee plus `slope` × size: sizes cycle through `sizes`, one trade every 20 seconds for 25 hours.
  function pool(sizes: number[], slopePctPerUsd: number, feePct: number): EngineTrade[] {
    const out: EngineTrade[] = [];
    let price = 100;
    for (let i = 0, ts = NOW - 25 * 3600; ts < NOW; i++, ts += 20) {
      const size = sizes[i % sizes.length];
      const sell = i % 2 === 1;
      const move = (slopePctPerUsd * size) / 100;
      const fill = sell ? price * (1 - feePct / 100 - move) : price * (1 + feePct / 100 + move);
      out.push({ id: `t${i}`, txHash: `t${i}`, block: ts, timestamp: ts, side: sell ? "sell" : "buy", baseAmount: "1", quoteAmount: fill.toFixed(12), sizeUsd: String(size) });
      price = sell ? price * (1 - move) : price * (1 + move);
    }
    return out;
  }

  const cases: [string, number[], number, string][] = [
    ["deep, small trades", [20, 60, 150, 400, 900], 0.0001, "0.25"],
    ["steep, mixed sizes", [30, 80, 300, 700, 2500, 6000], 0.0004, "0.3"],
    ["flat, one large trade", [50, 90, 120, 200, 15000], 0, "0.04"],
    ["high fee", [40, 140, 400, 1400], 0.00005, "0.9"],
  ];
  for (const [label, sizes, slope, f] of cases) {
    it(`built pool: ${label}`, () => {
      const trades = pool(sizes, slope, Number(f));
      const l = pretradePool({ trades, now: NOW, fee: fee(f), sizeUsd: "100" }).largestUnder1Pct;
      if (l.sizeUsd === null) return;
      const at = pretradePool({ trades, now: NOW, fee: fee(f), sizeUsd: l.sizeUsd });
      expect(at.notEstimated).toBeNull();
      expect(at.likelyTotalPct).not.toBeNull();
      expect(at.likelyTotalPct!.lte(1)).toBe(true);
    });
  }
});
