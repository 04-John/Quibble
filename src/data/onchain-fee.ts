// On-chain pool fee reader for every tracked program (SPEC 4.4, fee source 3,
// and the Raydium AMM v4 and CPMM reads). Pure: the RPC reads are in rpc.ts.
// A pool's fee may live in a separate config account (Raydium CLMM and CPMM):
// `feeConfigAddress` names it, and `decodePoolFee` takes both.
//
// Layouts, from each program's published source (read 4 to 7 Dec 2026):
// - Orca Whirlpool (whirLbMi…): disc 8 | whirlpools_config 32 | bump 1 |
//   tick_spacing u16 @41 | fee_tier_index_seed u16 @43 | fee_rate u16 @45, in
//   millionths. A seed different from tick_spacing marks an adaptive-fee pool,
//   whose fee_rate is the base fee only (SPEC 4.4, decided 4 Dec 2026).
// - Raydium CLMM (CAMMCzo5…), github.com/raydium-io/raydium-clmm
//   programs/amm/src/states/{pool,config,pool_fee}.rs: PoolState (1544 bytes)
//   disc 8 | bump 1 | amm_config Pubkey @9; dynamic_fee_info (80 bytes) @1096,
//   all zeros unless dynamic fees are on. AmmConfig: trade_fee_rate u32 @47,
//   millionths. With dynamic fees on, trade_fee_rate is the base fee only.
// - Raydium AMM v4 (675kPX9M…): AmmInfo.fees swap_fee_numerator u64 @176 ÷
//   swap_fee_denominator u64 @184 (SPEC 4.4, decided 5 Dec 2026).
// - Raydium CPMM (CPMMoo8L…), github.com/raydium-io/raydium-cp-swap
//   programs/cp-swap/src/states/{pool,config}.rs and curve/fees.rs: PoolState
//   (637 bytes) disc 8 | amm_config Pubkey @8 | … | creator_fee_on u8 @389 |
//   enable_creator_fee bool @390. AmmConfig (236 bytes): trade_fee_rate u64 @12,
//   creator_fee_rate u64 @108, both over FEE_RATE_DENOMINATOR_VALUE 1,000,000.
//   With the creator fee on, the fee is trade + creator (decided 7 Dec 2026).
// - Meteora DLMM and DAMM v2: `decodeMeteoraFee` in meteora-fee.ts.

import Decimal from "decimal.js";
import { DAMM_V2_PROGRAM, decodeMeteoraFee, DLMM_PROGRAM } from "./meteora-fee";

export const WHIRLPOOL_PROGRAM = "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc";
export const RAYDIUM_CLMM_PROGRAM = "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK";
export const RAYDIUM_AMM_V4_PROGRAM = "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8";
export const RAYDIUM_CPMM_PROGRAM = "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C";

export type PoolProgram = "orca-whirlpool" | "raydium-clmm" | "raydium-amm-v4" | "raydium-cpmm" | "meteora-dlmm" | "meteora-damm-v2";

const PROGRAMS: Record<string, PoolProgram> = {
  [WHIRLPOOL_PROGRAM]: "orca-whirlpool",
  [RAYDIUM_CLMM_PROGRAM]: "raydium-clmm",
  [RAYDIUM_AMM_V4_PROGRAM]: "raydium-amm-v4",
  [RAYDIUM_CPMM_PROGRAM]: "raydium-cpmm",
  [DLMM_PROGRAM]: "meteora-dlmm",
  [DAMM_V2_PROGRAM]: "meteora-damm-v2",
};

const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const WHIRLPOOL_DISC = "3f95d10ce1806309";
const POOL_STATE_DISC = "f7ede3f5d7c3de46"; // Anchor "account:PoolState", Raydium CLMM and CPMM
const AMM_CONFIG_DISC = "daf42168cbcb2b6f"; // Anchor "account:AmmConfig", Raydium CLMM and CPMM
const MILLION = new Decimal(1_000_000);

export type PoolFeeReading =
  | { ok: true; program: PoolProgram; feePct: Decimal; feeIsLowerBound: boolean; detail: string }
  | { ok: false; program: PoolProgram | null; reason: string };

export function programOf(owner: string): PoolProgram | null {
  return PROGRAMS[owner] ?? null;
}

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 2 ** 24;
const u64 = (b: Uint8Array, o: number) => new Decimal(u32(b, o + 4)).mul(2 ** 32).plus(u32(b, o));

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
/** Base58 of 32 bytes (a public key). */
export function base58(bytes: Uint8Array): string {
  const digits: number[] = [];
  for (const byte of bytes) {
    let carry = byte;
    for (let i = 0; i < digits.length; i++) {
      carry += digits[i] << 8;
      digits[i] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  let out = "";
  for (const byte of bytes) {
    if (byte !== 0) break;
    out += "1";
  }
  for (let i = digits.length - 1; i >= 0; i--) out += B58[digits[i]];
  return out;
}

/** The config account that holds the pool's fee, for Raydium CLMM and CPMM; null for the others. */
export function feeConfigAddress(owner: string, data: Uint8Array): string | null {
  const program = programOf(owner);
  if (program === "raydium-clmm" && data.length >= 41) return base58(data.subarray(9, 41));
  if (program === "raydium-cpmm" && data.length >= 40) return base58(data.subarray(8, 40));
  return null;
}

/**
 * SPEC 4.4 fee source 3: the pool's fee in percent from its account (and its
 * config account, where the fee lives there). `feeIsLowerBound` marks a base
 * fee with a variable part on top: Orca adaptive, Meteora dynamic, Raydium CLMM
 * dynamic.
 */
export function decodePoolFee(a: { owner: string; data: Uint8Array; config?: Uint8Array | null }): PoolFeeReading {
  const program = programOf(a.owner);
  const d = a.data;
  const fail = (reason: string): PoolFeeReading => ({ ok: false, program, reason });
  const ok = (feePct: Decimal, feeIsLowerBound: boolean, detail: string): PoolFeeReading => ({ ok: true, program: program!, feePct, feeIsLowerBound, detail });

  switch (program) {
    case "orca-whirlpool": {
      if (d.length < 47 || hex(d.subarray(0, 8)) !== WHIRLPOOL_DISC) return fail("not a Whirlpool account");
      const tickSpacing = u16(d, 41);
      const seed = u16(d, 43);
      const rate = u16(d, 45);
      const adaptive = seed !== tickSpacing;
      return ok(new Decimal(rate).div(MILLION).mul(100), adaptive, `fee_rate ${rate} millionths, tick_spacing ${tickSpacing}, seed ${seed}${adaptive ? " (adaptive: base fee)" : ""}`);
    }
    case "raydium-clmm": {
      if (d.length !== 1544 || hex(d.subarray(0, 8)) !== POOL_STATE_DISC) return fail("not a Raydium CLMM PoolState of 1544 bytes");
      const c = a.config;
      if (!c) return fail("config account not read");
      if (c.length < 51 || hex(c.subarray(0, 8)) !== AMM_CONFIG_DISC) return fail("not a Raydium CLMM AmmConfig");
      const rate = u32(c, 47);
      const dynamic = d.subarray(1096, 1176).some((x) => x !== 0);
      return ok(new Decimal(rate).div(MILLION).mul(100), dynamic, `trade_fee_rate ${rate} millionths${dynamic ? " (dynamic fee on: base fee)" : ""}`);
    }
    case "raydium-amm-v4": {
      if (d.length !== 752) return fail("not an AMM v4 AmmInfo of 752 bytes");
      const num = u64(d, 176);
      const den = u64(d, 184);
      if (den.isZero()) return fail("swap fee denominator is zero");
      return ok(num.div(den).mul(100), false, `swap_fee ${num.toFixed()}/${den.toFixed()}`);
    }
    case "raydium-cpmm": {
      if (d.length !== 637 || hex(d.subarray(0, 8)) !== POOL_STATE_DISC) return fail("not a Raydium CPMM PoolState of 637 bytes");
      const c = a.config;
      if (!c) return fail("config account not read");
      if (c.length !== 236 || hex(c.subarray(0, 8)) !== AMM_CONFIG_DISC) return fail("not a Raydium CPMM AmmConfig of 236 bytes");
      const trade = u64(c, 12);
      const creatorOn = d[390] !== 0;
      const creator = creatorOn ? u64(c, 108) : new Decimal(0);
      return ok(trade.plus(creator).div(MILLION).mul(100), false, `trade_fee_rate ${trade.toFixed()}${creatorOn ? ` + creator_fee_rate ${creator.toFixed()} (on token ${d[389] === 1 ? "0" : d[389] === 2 ? "1" : "in/out"})` : ""} millionths`);
    }
    case "meteora-dlmm":
    case "meteora-damm-v2": {
      const r = decodeMeteoraFee(a.owner, d);
      return r.ok ? ok(r.feePct, r.feeIsLowerBound, r.detail) : fail(r.reason);
    }
    default:
      return fail(`unsupported program ${a.owner}`);
  }
}

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

/**
 * A mint's Token-2022 transfer fee in basis points (owner, 12 Dec 2026): the larger of the older and newer
 * fees of its TransferFeeConfig extension (whichever is in force, the trade may have paid either), 0 for a
 * classic SPL mint or a Token-2022 mint without the extension, null for an account of neither program.
 * Layout: the 82-byte base mint, padding to 165, the account type at 165, then TLV entries (u16 type, u16
 * length) from 166. TransferFeeConfig (type 1): two authorities (64), withheld amount (8), then the older and
 * newer fees, each epoch u64, maximum fee u64, basis points u16.
 */
export function transferFeeBps(a: { owner: string; data: Uint8Array }): number | null {
  if (a.owner === TOKEN_PROGRAM) return 0;
  if (a.owner !== TOKEN_2022_PROGRAM) return null;
  const d = a.data;
  if (d.length <= 166) return 0;
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  for (let o = 166; o + 4 <= d.length; ) {
    const type = v.getUint16(o, true);
    const len = v.getUint16(o + 2, true);
    if (type === 0 && len === 0) break;
    if (type === 1 && len >= 108 && o + 4 + 108 <= d.length) {
      const x = o + 4;
      return Math.max(v.getUint16(x + 72 + 16, true), v.getUint16(x + 90 + 16, true));
    }
    o += 4 + len;
  }
  return 0;
}
