// SPEC 4.4 "Pool fee source" and "Effect of the fee source on confidence".
import { describe, expect, it } from "vitest";
import { feeFromPoolName, poolFee } from "@/engine/fee";

const none = { recordFeePct: null, name: null, onchain: null };
const plain = (r: ReturnType<typeof poolFee>) => JSON.parse(JSON.stringify(r)) as unknown;

describe("fee tier from the pool name (source 2)", () => {
  it("reads a trailing percentage", () => {
    expect(feeFromPoolName("SOL / USDC 0.01%")?.toFixed()).toBe("0.01");
    expect(feeFromPoolName("WBTC / SOL 0.05%")?.toFixed()).toBe("0.05");
  });
  it("ignores names without a trailing tier", () => {
    expect(feeFromPoolName("SOL / USDC")).toBeNull();
    expect(feeFromPoolName("50% / SOL")).toBeNull();
    expect(feeFromPoolName(null)).toBeNull();
  });
});

describe("pool fee in SPEC 4.4 order", () => {
  it("1. CoinGecko's pool_fee_percentage comes first", () => {
    const r = poolFee({ ...none, dex: "orca", recordFeePct: "0.3", name: "A / B 0.01%", onchain: { feePct: "0.04", isLowerBound: false, source: "onchain" } });
    expect(plain(r)).toEqual({ feePct: "0.3", feeSource: "pool", feeIsLowerBound: false, confidenceCap: null, label: null });
  });

  it("2. then the tier in the pool name", () => {
    const r = poolFee({ ...none, dex: "raydium-clmm", name: "SOL / USDC 0.01%", onchain: { feePct: "0.04", isLowerBound: false, source: "onchain" } });
    expect(r.feePct?.toFixed()).toBe("0.01");
    expect(r.feeSource).toBe("name");
  });

  it("3. then the on-chain read, with no confidence effect for an exact fee", () => {
    const r = poolFee({ ...none, dex: "orca", onchain: { feePct: "0.04", isLowerBound: false, source: "onchain" } });
    expect(plain(r)).toEqual({ feePct: "0.04", feeSource: "onchain", feeIsLowerBound: false, confidenceCap: null, label: null });
  });

  it("a Meteora or Orca adaptive base fee is 'at least' and caps the leg at medium", () => {
    const r = poolFee({ ...none, dex: "meteora", onchain: { feePct: "0.2", isLowerBound: true, source: "onchain" } });
    expect(plain(r)).toEqual({ feePct: "0.2", feeSource: "onchain", feeIsLowerBound: true, confidenceCap: "medium", label: "at least" });
  });

  it("Raydium AMM v4's fixed 0.25% when the pool read failed: 'program-fixed', no penalty", () => {
    const r = poolFee({ ...none, dex: "raydium", onchain: { feePct: "0.25", isLowerBound: false, source: "program-fixed" } });
    expect(plain(r)).toEqual({ feePct: "0.25", feeSource: "program-fixed", feeIsLowerBound: false, confidenceCap: null, label: null });
  });

  it("4. a per-DEX default only for a DEX whose fee is truly fixed: medium, 'fee estimated'", () => {
    const r = poolFee({ ...none, dex: "fixed-dex", defaults: { "fixed-dex": "0.3" } });
    expect(plain(r)).toEqual({ feePct: "0.3", feeSource: "default", feeIsLowerBound: false, confidenceCap: "medium", label: "fee estimated" });
  });

  it("never a default for a DEX whose fee varies per pool, even if one is listed", () => {
    for (const dex of ["orca", "raydium-clmm", "meteora", "meteora-damm-v2", "raydium"]) {
      const r = poolFee({ ...none, dex, defaults: { [dex]: "0.3" } });
      expect(r.feeSource, dex).toBe("unknown");
    }
  });

  it("5. otherwise unknown: low confidence, 'Not judged: pool fee unknown'", () => {
    const r = poolFee({ ...none, dex: "orca" });
    expect(plain(r)).toEqual({ feePct: null, feeSource: "unknown", feeIsLowerBound: false, confidenceCap: "low", label: "Not judged: pool fee unknown" });
  });

  it("an empty or non-numeric record fee is treated as missing", () => {
    expect(poolFee({ ...none, dex: "orca", recordFeePct: "" }).feeSource).toBe("unknown");
  });
});
