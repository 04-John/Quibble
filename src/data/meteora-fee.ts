// Meteora base-fee reader (SPEC 4.4, fee source 3): decode the pool fee from
// the pool account bytes. Pure: the RPC read is in rpc.ts.
//
// Layouts are from Meteora's published source, read 6 Dec 2026:
// - DLMM (program LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo), IDL lb_clmm 0.12.0,
//   github.com/MeteoraAg/dlmm-sdk ts-client/src/dlmm/idl/idl.json. LbPair is
//   bytemuck repr(C) after the 8-byte discriminator: StaticParameters (32 bytes:
//   base_factor u16 @8, filter_period, decay_period, reduction_factor u16,
//   variable_fee_control u32 @16, max_volatility_accumulator u32, min/max_bin_id
//   i32, protocol_share u16, base_fee_power_factor u8 @34, ...), then
//   VariableParameters (32 bytes @40), bump_seed @72, bin_step_seed [u8;2] @73,
//   pair_type @75, active_id i32 @76, bin_step u16 @80.
//   Base fee = base_factor × bin_step × 10 × 10^base_fee_power_factor ÷ 1e9
//   (helpers/fee.ts getBaseFee; constants FEE_PRECISION = 1_000_000_000). A
//   variable fee is added on top when variable_fee_control > 0.
// - DAMM v2 (program cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG), github.com/
//   MeteoraAg/damm-v2 programs/cp-amm/src/state/{pool,fee}.rs and
//   base_fee/fee_time_scheduler.rs. Pool is zero-copy after the discriminator;
//   PoolFeesStruct first: base fee info (cliff_fee_numerator u64 @8,
//   base_fee_mode u8 @16, number_of_period u16 @22, period_frequency u64 @24,
//   reduction_factor u64 @32), dynamic_fee.initialized u8 @56; activation_point
//   u64 @472, activation_type u8 @480. FEE_DENOMINATOR = 1_000_000_000. With
//   period_frequency 0 the time-scheduler base fee is the cliff fee; the
//   deprecated rate limiter also charges the cliff fee as its base.
//
// Checked against the 49 tracked Meteora accounts (tests/fixtures/onchain/
// meteora-pools.json): every DLMM discriminator matches and bin_step_seed
// equals bin_step in all 47.

import Decimal from "decimal.js";

export const DLMM_PROGRAM = "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo";
export const DAMM_V2_PROGRAM = "cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG";

const DLMM_DISCRIMINATOR = Uint8Array.from([33, 11, 49, 98, 181, 101, 177, 13]);
const DLMM_MIN_LENGTH = 82;
const DAMM_V2_LENGTH = 1112;
const FEE_PRECISION = new Decimal(1_000_000_000);

/** A decoded on-chain fee: percent units (0.2 means 0.2%). */
export type OnchainFee =
  | { ok: true; feePct: Decimal; feeIsLowerBound: boolean; detail: string }
  | { ok: false; reason: string };

function u16(b: Uint8Array, o: number): number {
  return b[o] | (b[o + 1] << 8);
}
function u32(b: Uint8Array, o: number): number {
  return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 0x1000000;
}
/** Unsigned 64-bit little-endian, as an exact Decimal (fee numerators can pass 2^53 in principle). */
function u64(b: Uint8Array, o: number): Decimal {
  let n = new Decimal(0);
  for (let i = 7; i >= 0; i--) n = n.mul(256).add(b[o + i]);
  return n;
}

/** DLMM LbPair base fee. The variable fee can only add to it, so it is a lower bound when the variable fee is on. */
export function decodeDlmmFee(data: Uint8Array): OnchainFee {
  if (data.length < DLMM_MIN_LENGTH) return { ok: false, reason: `account too short (${data.length} bytes)` };
  for (let i = 0; i < 8; i++) if (data[i] !== DLMM_DISCRIMINATOR[i]) return { ok: false, reason: "not an LbPair account" };
  const binStep = u16(data, 80);
  if (u16(data, 73) !== binStep) return { ok: false, reason: "bin_step does not match its seed; layout changed?" };
  const baseFactor = u16(data, 8);
  const powerFactor = data[34];
  const variableFeeControl = u32(data, 16);
  const numerator = new Decimal(baseFactor).mul(binStep).mul(10).mul(new Decimal(10).pow(powerFactor));
  return {
    ok: true,
    feePct: numerator.div(FEE_PRECISION).mul(100),
    feeIsLowerBound: variableFeeControl > 0,
    detail: `dlmm base_factor=${baseFactor} bin_step=${binStep} power=${powerFactor} variable_fee_control=${variableFeeControl}`,
  };
}

/**
 * DAMM v2 base fee. Only flat schedules are read (period_frequency 0, or the
 * deprecated rate limiter): a running fee schedule changes the fee with time,
 * and the market-cap schedulers depend on price, so those are left unknown.
 */
export function decodeDammV2Fee(data: Uint8Array): OnchainFee {
  if (data.length !== DAMM_V2_LENGTH) return { ok: false, reason: `unexpected account length ${data.length}` };
  const cliff = u64(data, 8);
  const mode = data[16];
  const periodFrequency = u64(data, 24);
  const dynamicFee = data[56] !== 0;
  const flat = ((mode === 0 || mode === 1) && periodFrequency.isZero()) || mode === 2;
  if (!flat) return { ok: false, reason: `base fee mode ${mode} with period_frequency ${periodFrequency} changes over time; not read` };
  return {
    ok: true,
    feePct: cliff.div(FEE_PRECISION).mul(100),
    feeIsLowerBound: dynamicFee,
    detail: `damm-v2 cliff_fee_numerator=${cliff} mode=${mode} dynamic_fee=${dynamicFee}`,
  };
}

/** Decode by owning program. */
export function decodeMeteoraFee(owner: string, data: Uint8Array): OnchainFee {
  if (owner === DLMM_PROGRAM) return decodeDlmmFee(data);
  if (owner === DAMM_V2_PROGRAM) return decodeDammV2Fee(data);
  return { ok: false, reason: `not a Meteora DLMM or DAMM v2 account (owner ${owner})` };
}
