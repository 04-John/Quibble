// PumpSwap fee accounts, decoded from real mainnet accounts saved on 9 Dec 2026
// (tests/fixtures/onchain/pumpswap-accounts.json: FeeConfig first, then 40 pools CoinGecko lists as pumpswap).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodePumpFeeConfig, decodePumpSwapPool, feeTierFor, isCanonicalPumpSwapPool, pumpFeeSchedule, pumpSwapFeeConfigAddress, totalFeePct, WSOL_MINT } from "../../src/data/pumpswap-fee";

const accounts: ({ address: string; owner: string; data: string } | null)[] = JSON.parse(readFileSync("tests/fixtures/onchain/pumpswap-accounts.json", "utf8"));
const bytes = (a: { data: string }) => Buffer.from(a.data, "base64");
const config = decodePumpFeeConfig(bytes(accounts[0]!));
const pools = accounts.slice(1).filter((a): a is NonNullable<typeof a> => a !== null).map((a) => decodePumpSwapPool(bytes(a)));
const SOL = BigInt(1_000_000_000);
const USDC = BigInt(1_000_000);

describe("PumpSwap FeeConfig", () => {
  it("lives at [fee_config, PumpSwap program] under the Fee Program", () => {
    expect(accounts[0]!.address).toBe(pumpSwapFeeConfigAddress());
    expect(accounts[0]!.owner).toBe("pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ");
  });

  it("holds pump.fun's published SOL tier thresholds (pump.fun/docs/fees), in lamports", () => {
    const published = [0, 420, 1470, 2460, 3440, 4420, 9820, 14740, 19650, 24560, 29470, 34380, 39300, 44210, 49120, 54030, 58940, 63860, 68770, 73681, 78590, 83500, 88400, 93330, 98240];
    expect(config.feeTiers.map((t) => t.marketCapThreshold)).toEqual(published.map((x) => BigInt(x) * SOL));
  });

  it("charges 1.25% below 420 SOL and 0.30% from 98,240 SOL; the page's half basis points are whole on-chain", () => {
    expect(totalFeePct(feeTierFor(config.feeTiers, BigInt(100) * SOL))).toBe(1.25);
    expect(feeTierFor(config.feeTiers, BigInt(100) * SOL)).toEqual({ lpFeeBps: 2, protocolFeeBps: 93, creatorFeeBps: 30 });
    expect(totalFeePct(feeTierFor(config.feeTiers, BigInt(98_240) * SOL))).toBe(0.3);
    // pump.fun/docs/fees shows a 0.275% creator fee from 54,030 SOL; the account stores 28 bps, which is what is charged.
    expect(feeTierFor(config.feeTiers, BigInt(54_030) * SOL).creatorFeeBps).toBe(28);
  });

  it("holds the published USDC thresholds (micro-USDC) and the flat sets", () => {
    expect(config.stableFeeTiers[1].marketCapThreshold).toBe(BigInt(59_000) * USDC);
    expect(config.stableFeeTiers.at(-1)!.marketCapThreshold).toBe(BigInt(20_000_000) * USDC);
    expect(config.flatFees).toEqual({ lpFeeBps: 25, protocolFeeBps: 5, creatorFeeBps: 0 });
    expect(config.exoticFlatFees).toEqual({ lpFeeBps: 20, protocolFeeBps: 5, creatorFeeBps: 5 });
  });

  it("takes a tier at its threshold, the one below just under it", () => {
    expect(feeTierFor(config.feeTiers, BigInt(420) * SOL).creatorFeeBps).toBe(95);
    expect(feeTierFor(config.feeTiers, BigInt(420) * SOL - BigInt(1)).creatorFeeBps).toBe(30);
  });
});

describe("PumpSwap pools", () => {
  it("decodes every saved pool, most of them canonical SOL pools on the tier table", () => {
    expect(pools).toHaveLength(40);
    const canonicalSol = pools.filter((p) => isCanonicalPumpSwapPool(p) && p.quoteMint === WSOL_MINT);
    expect(canonicalSol.length).toBeGreaterThan(30);
    for (const p of canonicalSol) expect(pumpFeeSchedule(p, config)).toMatchObject({ kind: "tiers", quote: "SOL" });
  });

  it("a pool whose creator is not the Pump pool authority pays the flat fees", () => {
    const other = pools.filter((p) => !isCanonicalPumpSwapPool(p));
    expect(other.length).toBeGreaterThan(0);
    for (const p of other) expect(pumpFeeSchedule(p, config)).toEqual({ kind: "flat", fees: config.flatFees });
  });
});
