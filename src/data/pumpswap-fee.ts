// PumpSwap (Pump AMM) fee accounts, decoded from the program's published IDLs (pump-fun/pump-public-docs,
// idl/pump_amm.json and idl/pump_fees.json) and checked against the live accounts (9 Dec 2026).
//
// The fee rule (FEE_PROGRAM_README, getFees / computeFeesBps; pump.fun/docs/fees):
// - a canonical pool (pool.creator is the Pump program's "pool-authority" PDA for the base mint, i.e. the
//   pool `migrate` created for a graduated coin) pays the tier for the coin's market cap;
// - any other pool pays FeeConfig.flat_fees.
// The live FeeConfig holds two tier tables and two flat sets. Matched to pump.fun/docs/fees value by value:
// `fee_tiers` is the SOL-paired table (thresholds in lamports), `stable_fee_tiers` the USDC-paired one
// (thresholds in micro-USDC), `exotic_flat_fees` the canonical custom-pair rate, `flat_fees` the
// non-canonical rate.
//
// Decoding only: how a swap's market cap is taken, and which pools are left unknown, are owner decisions
// still open (see docs/SPEC.md 4.4), so nothing here is wired into the audit yet.
import { base58Decode, base58Encode } from "../lib/base58";
import { findProgramAddress } from "../lib/pda";

export const PUMP_SWAP_PROGRAM = "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA";
export const PUMP_PROGRAM = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
export const PUMP_FEE_PROGRAM = "pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ";
export const WSOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const FEE_CONFIG_DISCRIMINATOR = [143, 52, 146, 187, 219, 123, 76, 155];
const POOL_DISCRIMINATOR = [241, 154, 109, 4, 17, 177, 109, 188];

/** Basis points, as the program stores them. */
export interface PumpFees {
  lpFeeBps: number;
  protocolFeeBps: number;
  creatorFeeBps: number;
}

export interface PumpFeeTier {
  /** In the quote's smallest unit: lamports for SOL, micro-USDC for USDC. */
  marketCapThreshold: bigint;
  fees: PumpFees;
}

export interface PumpFeeConfig {
  flatFees: PumpFees;
  feeTiers: PumpFeeTier[];
  stableFeeTiers: PumpFeeTier[];
  exoticFlatFees: PumpFees;
}

export interface PumpSwapPool {
  index: number;
  creator: string;
  baseMint: string;
  quoteMint: string;
  poolBaseTokenAccount: string;
  poolQuoteTokenAccount: string;
  /** Null on pools from before coin-creator fees (the default key). */
  coinCreator: string | null;
  isMayhemMode: boolean;
  isCashbackCoin: boolean;
  virtualQuoteReserves: bigint;
  /** A custom pair's creator rate; 0 means the standard schedule. */
  creatorFeeBps: number;
  isHolderReward: boolean;
}

/** PumpSwap's FeeConfig account: `["fee_config", PumpSwap program id]` under the Fee Program (pump_amm IDL, buy accounts). */
export function pumpSwapFeeConfigAddress(): string {
  return findProgramAddress([Buffer.from("fee_config"), base58Decode(PUMP_SWAP_PROGRAM, 32)], PUMP_FEE_PROGRAM).address;
}

class Reader {
  private o = 8;
  constructor(private readonly b: Buffer) {}
  has(n: number) {
    return this.b.length >= this.o + n;
  }
  u8() {
    return this.b.readUInt8(this.o++);
  }
  bool() {
    return this.u8() !== 0;
  }
  u16() {
    const v = this.b.readUInt16LE(this.o);
    this.o += 2;
    return v;
  }
  u32() {
    const v = this.b.readUInt32LE(this.o);
    this.o += 4;
    return v;
  }
  u64() {
    const v = this.b.readBigUInt64LE(this.o);
    this.o += 8;
    return v;
  }
  u128() {
    const lo = this.u64();
    return lo + (this.u64() << BigInt(64));
  }
  i128() {
    const lo = this.u64();
    return lo + (this.b.readBigInt64LE((this.o += 8) - 8) << BigInt(64));
  }
  key() {
    const v = base58Encode(this.b.subarray(this.o, this.o + 32));
    this.o += 32;
    return v;
  }
  skip(n: number) {
    this.o += n;
  }
}

function checkDiscriminator(b: Buffer, expected: number[], what: string): void {
  if (b.length < 8 || expected.some((x, i) => b[i] !== x)) throw new Error(`not a PumpSwap ${what} account`);
}

const fees = (r: Reader): PumpFees => ({ lpFeeBps: Number(r.u64()), protocolFeeBps: Number(r.u64()), creatorFeeBps: Number(r.u64()) });

/** FeeConfig: bump u8, admin, flat_fees, fee_tiers vec, stable_fee_tiers vec, exotic_flat_fees (pump_amm IDL types). */
export function decodePumpFeeConfig(data: Uint8Array): PumpFeeConfig {
  const b = Buffer.from(data);
  checkDiscriminator(b, FEE_CONFIG_DISCRIMINATOR, "FeeConfig");
  const r = new Reader(b);
  r.u8(); // bump
  r.key(); // admin
  const flatFees = fees(r);
  const tiers = () => Array.from({ length: r.u32() }, () => ({ marketCapThreshold: r.u128(), fees: fees(r) }));
  const feeTiers = tiers();
  const stableFeeTiers = tiers();
  return { flatFees, feeTiers, stableFeeTiers, exoticFlatFees: fees(r) };
}

/** Pool (pump_amm IDL types); fields added by later upgrades read as their defaults on shorter, older accounts. */
export function decodePumpSwapPool(data: Uint8Array): PumpSwapPool {
  const b = Buffer.from(data);
  checkDiscriminator(b, POOL_DISCRIMINATOR, "Pool");
  const r = new Reader(b);
  r.u8(); // pool_bump
  const index = r.u16();
  const creator = r.key();
  const baseMint = r.key();
  const quoteMint = r.key();
  r.key(); // lp_mint
  const poolBaseTokenAccount = r.key();
  const poolQuoteTokenAccount = r.key();
  r.u64(); // lp_supply
  const coinCreatorKey = r.has(32) ? r.key() : null;
  const coinCreator = coinCreatorKey && coinCreatorKey !== "11111111111111111111111111111111" ? coinCreatorKey : null;
  const isMayhemMode = r.has(1) ? r.bool() : false;
  const isCashbackCoin = r.has(1) ? r.bool() : false;
  const virtualQuoteReserves = r.has(16) ? r.i128() : BigInt(0);
  const creatorFeeBps = r.has(8) ? Number(r.u64()) : 0;
  if (r.has(1)) r.skip(1); // can_edit_creator_fee
  const isHolderReward = r.has(1) ? r.bool() : false;
  return { index, creator, baseMint, quoteMint, poolBaseTokenAccount, poolQuoteTokenAccount, coinCreator, isMayhemMode, isCashbackCoin, virtualQuoteReserves, creatorFeeBps, isHolderReward };
}

/** FEE_PROGRAM_README `isPumpPool`: the pool's creator is the Pump program's "pool-authority" PDA for its base mint. */
export function isCanonicalPumpSwapPool(pool: Pick<PumpSwapPool, "creator" | "baseMint">): boolean {
  return findProgramAddress([Buffer.from("pool-authority"), base58Decode(pool.baseMint, 32)], PUMP_PROGRAM).address === pool.creator;
}

/**
 * FEE_PROGRAM_README `calculateFeeTier`: the first tier below the first threshold; otherwise the
 * highest tier whose threshold is at or below the market cap.
 */
export function feeTierFor(tiers: PumpFeeTier[], marketCap: bigint): PumpFees {
  if (tiers.length === 0) throw new Error("empty fee tier table");
  for (let i = tiers.length - 1; i >= 0; i--) if (marketCap >= tiers[i].marketCapThreshold) return tiers[i].fees;
  return tiers[0].fees;
}

/** Which of FeeConfig's fee sets a pool pays from: a tier table (by market cap) or a flat set. */
export function pumpFeeSchedule(pool: PumpSwapPool, config: PumpFeeConfig): { kind: "tiers"; quote: "SOL" | "USDC"; tiers: PumpFeeTier[] } | { kind: "flat"; fees: PumpFees } {
  if (!isCanonicalPumpSwapPool(pool)) return { kind: "flat", fees: config.flatFees };
  if (pool.quoteMint === WSOL_MINT) return { kind: "tiers", quote: "SOL", tiers: config.feeTiers };
  if (pool.quoteMint === USDC_MINT) return { kind: "tiers", quote: "USDC", tiers: config.stableFeeTiers };
  return { kind: "flat", fees: config.exoticFlatFees };
}

/** Total fee in percent units (SPEC conventions: 1.25 means 1.25%). */
export function totalFeePct(f: PumpFees): number {
  return (f.lpFeeBps + f.protocolFeeBps + f.creatorFeeBps) / 100;
}
