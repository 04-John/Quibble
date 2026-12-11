// PumpSwap fees in an audit (owner, 11 Dec 2026; SPEC 4.4): the tiers from the live FeeConfig saved on
// 9 Dec (tests/fixtures/onchain/pumpswap-accounts.json), each trade's market cap from its fill × supply,
// the 2% boundary margin, and the swap's own fee from its event bytes laid out as the pump_amm IDL says.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { D } from "@/engine/decimal";
import type { EngineTrade } from "@/engine/reference";
import { decodePumpFeeConfig, feeTierFor, totalFeePct } from "@/data/pumpswap-fee";
import { decodePumpSwapEvent, marketCapUnits, pumpSwapTradeFees, type PumpSwapFeeModel } from "@/data/pumpswap-audit";
import { base58Decode } from "@/lib/base58";

const accounts: ({ data: string } | null)[] = JSON.parse(readFileSync("tests/fixtures/onchain/pumpswap-accounts.json", "utf8"));
const config = decodePumpFeeConfig(Buffer.from(accounts[0]!.data, "base64"));
// A coin of 1,000,000,000 tokens paired with SOL.
const model: Extract<PumpSwapFeeModel, { kind: "tiers" }> = { kind: "tiers", tiers: config.feeTiers, quoteUnits: new D(1e9), supply: new D(1e9), estimated: false };
const trade = (solPerToken: string): EngineTrade => ({ id: solPerToken, txHash: "x", block: 1, timestamp: 1, side: "buy", baseAmount: "1000", quoteAmount: new D(solPerToken).mul(1000).toFixed(), sizeUsd: "10" });
const first = config.feeTiers.find((x) => x.marketCapThreshold > BigInt(0))!;
const firstSol = new D(first.marketCapThreshold.toString()).div(1e9);

describe("PumpSwap trade fees from the on-chain tiers", () => {
  it("market cap in the table's own units: fill × supply × lamports per SOL", () => {
    expect(marketCapUnits(model, trade("0.0000005"))).toBe(BigInt("500000000000")); // 500 SOL
  });

  it("each trade pays its own tier, read from FeeConfig, not a hard-coded rate", () => {
    const fees = pumpSwapTradeFees(model);
    for (const sol of ["100", firstSol.toFixed(), "5000", "100000"]) {
      const t = trade(new D(sol).div(1e9).toFixed());
      expect(fees.feeOf(t).toNumber()).toBe(totalFeePct(feeTierFor(config.feeTiers, BigInt(new D(sol).mul(1e9).toFixed()))));
    }
  });

  it("a trade within 2% of a tier threshold is near a boundary; one further away is not", () => {
    const fees = pumpSwapTradeFees(model);
    expect(fees.nearBoundary(trade(firstSol.mul("1.019").div(1e9).toFixed()))).toBe(true);
    expect(fees.nearBoundary(trade(firstSol.mul("0.981").div(1e9).toFixed()))).toBe(true);
    expect(fees.nearBoundary(trade(firstSol.mul("1.03").div(1e9).toFixed()))).toBe(false);
  });

  it("a flat pool charges the same to every trade and has no boundary", () => {
    const fees = pumpSwapTradeFees({ kind: "flat", feePct: new D("0.3"), estimated: false });
    expect([fees.feeOf(trade("1")).toFixed(), fees.nearBoundary(trade("1"))]).toEqual(["0.3", false]);
  });
});

describe("the swap's own fee from its PumpSwap event", () => {
  const pool = "A6KHMiFzVugRjrMtE4L4H3SqY3T1hEAK2Q5mswSRbM9P";
  const sell = (bps: { lp: number; protocol: number; creator: number; cashback?: number; buyback?: number }) => {
    const b = Buffer.alloc(440);
    Buffer.from([62, 47, 55, 10, 165, 3, 220, 42]).copy(b, 0);
    b.writeBigUInt64LE(BigInt(bps.lp), 72);
    b.writeBigUInt64LE(BigInt(bps.protocol), 88);
    Buffer.from(base58Decode(pool, 32)).copy(b, 120);
    b.writeBigUInt64LE(BigInt(bps.creator), 344);
    b.writeBigUInt64LE(BigInt(bps.cashback ?? 0), 360);
    b.writeBigUInt64LE(BigInt(bps.buyback ?? 0), 376);
    return b;
  };

  it("adds LP, protocol and creator basis points (the 9 Dec sell: 20 + 5 + 85 = 1.10%)", () => {
    expect(decodePumpSwapEvent(sell({ lp: 20, protocol: 5, creator: 85 }))).toEqual({ side: "sell", pool, feePct: new D("1.1"), extra: false });
  });

  it("flags cashback or holder rewards, whose part in the cost is not documented", () => {
    expect(decodePumpSwapEvent(sell({ lp: 20, protocol: 5, creator: 85, cashback: 10 }))!.extra).toBe(true);
  });

  it("does not flag the buyback: it is half the protocol fee, a split of a fee already counted (every event checked on 11 Dec has 5000 bps)", () => {
    expect(decodePumpSwapEvent(sell({ lp: 25, protocol: 5, creator: 0, buyback: 5000 }))).toEqual({ side: "sell", pool, feePct: new D("0.3"), extra: false });
  });

  it("ignores anything that is not a PumpSwap buy or sell event", () => {
    expect(decodePumpSwapEvent(Buffer.alloc(440))).toBeNull();
  });
});
