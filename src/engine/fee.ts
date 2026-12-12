// Pool fee (SPEC 4.4, "Pool fee source" and "Effect of the fee source on
// confidence"): which fee a leg uses, where it came from, and what that does
// to the leg's confidence. Pure: on-chain reads are done by the data layer and
// passed in. Percent units: 0.25 means 0.25%.

import { dec, type D, type DecimalInput } from "./decimal";

export type FeeSource = "pool" | "name" | "onchain" | "program-fixed" | "default" | "unknown";
export type ConfidenceCap = "medium" | "low" | null;

/** An on-chain fee reading (source 3), or Raydium AMM v4's documented fixed fee when the read failed. */
export interface OnchainFeeReading {
  feePct: DecimalInput;
  /** A Meteora dynamic-fee or Orca adaptive-fee base fee: the real fee can only be higher. */
  isLowerBound: boolean;
  source: "onchain" | "program-fixed";
}

export interface PoolFee {
  feePct: D | null;
  feeSource: FeeSource;
  feeIsLowerBound: boolean;
  confidenceCap: ConfidenceCap;
  /** What the interface shows beside the fee, if anything. */
  label: "at least" | "fee estimated" | "Not judged: pool fee unknown" | "Not judged: pool fee unverified" | null;
  /** Set when a fee was read but cannot be trusted as the trade's whole fee (owner, 12 Dec 2026). */
  unverified?: "transfer_fee";
}

/**
 * Owner, 12 Dec 2026 (Phase 5, SPEC 4.4): a pool with a Token-2022 transfer fee on either token charges more
 * than its pool fee, which the method does not model, so its fee is unverified: not used, and the leg is low,
 * "Not judged: pool fee unverified". Where the fee was read from is kept.
 */
export function unverifiedFee(fee: PoolFee): PoolFee {
  return { feePct: null, feeSource: fee.feeSource, feeIsLowerBound: false, confidenceCap: "low", label: "Not judged: pool fee unverified", unverified: "transfer_fee" };
}

/**
 * DEXes whose fee differs from pool to pool (SPEC 4.4): they never get a
 * per-DEX default. CoinGecko's `raydium` covers AMM v4 and CPMM; CPMM fees are
 * per config, so `raydium` is here too, and AMM v4 is covered by its own
 * on-chain read or the documented fixed fee ('program-fixed').
 */
export const PER_POOL_FEE_DEXES = new Set(["orca", "raydium-clmm", "raydium", "meteora", "meteora-damm-v2"]);

/** SPEC 4.4 source 2: a fee tier at the end of the pool name, e.g. "SOL / USDC 0.01%". */
export function feeFromPoolName(name: string | null): D | null {
  const m = name?.match(/(\d+(?:\.\d+)?)%\s*$/);
  return m ? dec(m[1]) : null;
}

function present(x: DecimalInput | null | undefined): D | null {
  if (x === null || x === undefined || x === "") return null;
  try {
    const d = dec(x);
    return d.isFinite() && d.gte(0) ? d : null;
  } catch {
    return null;
  }
}

/**
 * SPEC 4.4: the pool fee, from the first source that has one:
 * 1. CoinGecko's pool_fee_percentage; 2. the tier in the pool name; 3. an
 * on-chain read; 4. a per-DEX default, only for a DEX with a truly fixed fee;
 * 5. otherwise unknown.
 */
export function poolFee(a: {
  dex: string;
  recordFeePct: DecimalInput | null;
  name: string | null;
  onchain: OnchainFeeReading | null;
  /** Per-DEX defaults for truly fixed-fee DEXes; none of the tracked DEXes qualifies (7 Dec 2026). */
  defaults?: Record<string, DecimalInput>;
}): PoolFee {
  const exact = (feePct: D, feeSource: FeeSource): PoolFee => ({ feePct, feeSource, feeIsLowerBound: false, confidenceCap: null, label: null });

  const record = present(a.recordFeePct);
  if (record) return exact(record, "pool");
  const fromName = feeFromPoolName(a.name);
  if (fromName) return exact(fromName, "name");
  if (a.onchain) {
    const fee = present(a.onchain.feePct);
    if (fee) {
      if (a.onchain.source === "program-fixed") return exact(fee, "program-fixed");
      return a.onchain.isLowerBound
        ? { feePct: fee, feeSource: "onchain", feeIsLowerBound: true, confidenceCap: "medium", label: "at least" }
        : exact(fee, "onchain");
    }
  }
  const fallback = PER_POOL_FEE_DEXES.has(a.dex) ? null : present(a.defaults?.[a.dex]);
  if (fallback) return { feePct: fallback, feeSource: "default", feeIsLowerBound: false, confidenceCap: "medium", label: "fee estimated" };
  return { feePct: null, feeSource: "unknown", feeIsLowerBound: false, confidenceCap: "low", label: "Not judged: pool fee unknown" };
}
