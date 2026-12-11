// PumpSwap fees in an audit (owner, 11 Dec 2026; SPEC 4.4 "PumpSwap fee rule"): the swap's own fee
// exactly from the BuyEvent or SellEvent its transaction logged, and every other trade's fee from the
// market-cap tier it traded in, the tiers read from PumpSwap's on-chain FeeConfig in their own units
// (lamports for SOL pairs, micro-USDC for USDC pairs) and the coin's supply from its mint account.
// A trade's market cap is its fill price × the coin's supply (the program uses the pool's reserves
// just before the trade, which a stored trade does not carry); a trade within 2% of a tier boundary
// may be in the neighbouring tier, so a leg whose reference trade is that close is medium at most.
import { D, dec } from "../engine/decimal";
import { fillPrice, type EngineTrade, type Side } from "../engine/reference";
import { base58Decode, base58Encode } from "../lib/base58";
import {
  decodePumpFeeConfig,
  decodePumpSwapPool,
  feeTierFor,
  pumpFeeSchedule,
  pumpSwapFeeConfigAddress,
  totalFeePct,
  type PumpFeeTier,
} from "./pumpswap-fee";
import { getAccounts, getTransaction } from "./rpc";

/** A trade within this fraction of a tier threshold may belong to the next tier (owner, 11 Dec 2026). */
export const TIER_BOUNDARY_MARGIN = new D("0.02");
const QUOTE_UNITS = { SOL: new D(1e9), USDC: new D(1e6) } as const;

export type PumpSwapFeeModel =
  | { kind: "flat"; feePct: D; estimated: boolean }
  | { kind: "tiers"; tiers: PumpFeeTier[]; quoteUnits: D; supply: D; estimated: boolean };

/**
 * The pool's fee model from chain: a flat set (non-canonical pools, canonical custom pairs) or the
 * market-cap tier table with the coin's supply in whole tokens. Null when the accounts cannot be read,
 * or the pool carries a feature whose effect on the fee is not documented (a custom pair's own creator
 * rate, mayhem mode): its fee then stays unknown. `estimated` (cashback or holder-reward coins): the
 * fee schedule may not be the whole charge, so the leg is medium at most.
 */
export async function pumpSwapFeeModel(poolAddress: string): Promise<PumpSwapFeeModel | null> {
  const [poolAcc, cfgAcc] = await getAccounts([poolAddress, pumpSwapFeeConfigAddress()]);
  if (!poolAcc || !cfgAcc) return null;
  const pool = decodePumpSwapPool(poolAcc.data);
  if (pool.creatorFeeBps > 0 || pool.isMayhemMode) return null;
  const estimated = pool.isCashbackCoin || pool.isHolderReward;
  const schedule = pumpFeeSchedule(pool, decodePumpFeeConfig(cfgAcc.data));
  if (schedule.kind === "flat") return { kind: "flat", feePct: new D(totalFeePct(schedule.fees)), estimated };
  const [mint] = await getAccounts([pool.baseMint]);
  if (!mint || mint.data.length < 45) return null;
  // SPL Token (and Token-2022) mint layout: mint authority (4 + 32 bytes), supply u64 at 36, decimals u8 at 44.
  const raw = Buffer.from(mint.data).readBigUInt64LE(36);
  const decimals = mint.data[44];
  return { kind: "tiers", tiers: schedule.tiers, quoteUnits: QUOTE_UNITS[schedule.quote], supply: new D(raw.toString()).div(new D(10).pow(decimals)), estimated };
}

/** A trade's market cap in the tier table's units: fill (quote per token) × supply × quote units, rounded down. */
export function marketCapUnits(model: Extract<PumpSwapFeeModel, { kind: "tiers" }>, t: Pick<EngineTrade, "baseAmount" | "quoteAmount">): bigint {
  return BigInt(fillPrice(t).mul(model.supply).mul(model.quoteUnits).floor().toFixed());
}

/** Each trade's fee from its own tier (or the flat set), and whether it is within 2% of a tier boundary. */
export function pumpSwapTradeFees(model: PumpSwapFeeModel): { feeOf: (t: EngineTrade) => D; nearBoundary: (t: EngineTrade) => boolean } {
  if (model.kind === "flat") return { feeOf: () => model.feePct, nearBoundary: () => false };
  const fees = new WeakMap<EngineTrade, { fee: D; near: boolean }>();
  const of = (t: EngineTrade) => {
    let v = fees.get(t);
    if (!v) {
      const cap = marketCapUnits(model, t);
      const capD = new D(cap.toString());
      const near = model.tiers.some((x) => x.marketCapThreshold > BigInt(0) && capD.minus(x.marketCapThreshold.toString()).abs().lte(TIER_BOUNDARY_MARGIN.mul(x.marketCapThreshold.toString())));
      v = { fee: new D(totalFeePct(feeTierFor(model.tiers, cap))), near };
      fees.set(t, v);
    }
    return v;
  };
  return { feeOf: (t) => of(t).fee, nearBoundary: (t) => of(t).near };
}

const BUY = [103, 244, 82, 31, 44, 245, 119, 119];
const SELL = [62, 47, 55, 10, 165, 3, 220, 42];

export interface PumpSwapEventFee {
  side: Side;
  pool: string;
  /** LP + protocol + coin creator, in percent. */
  feePct: D;
  /**
   * The event names cashback or holder rewards, whose part in the cost is not documented. Buyback is
   * not one: it is half the protocol fee (checked on real events, 11 Dec 2026), a split of a fee
   * already counted, not an extra charge.
   */
  extra: boolean;
}

/** BuyEvent and SellEvent from an event's bytes (discriminator first), per the pump_amm IDL (checked 11 Dec 2026). */
export function decodePumpSwapEvent(b: Buffer): PumpSwapEventFee | null {
  const isBuy = BUY.every((x, i) => b[i] === x);
  const isSell = SELL.every((x, i) => b[i] === x);
  if ((!isBuy && !isSell) || b.length < 360) return null;
  const u = (o: number) => (o + 8 <= b.length ? b.readBigUInt64LE(o) : BigInt(0));
  const lp = u(72);
  const protocol = u(88);
  const creator = u(344);
  let extra = BigInt(0);
  if (isSell) {
    // cashback_fee_basis_points @360; holder_rewards_bps @417 (after buyback, virtual_quote_reserves (i128), can_boost, base_supply).
    extra = u(360) + u(417);
  } else if (b.length >= 405) {
    // track_volume … min_base_amount_out, then ix_name (u32 length + bytes) @401; cashback bps and holder rewards bps follow.
    const s = 405 + b.readUInt32LE(401);
    extra = u(s) + u(s + 57);
  }
  return { side: isBuy ? "buy" : "sell", pool: base58Encode(b.subarray(120, 152)), feePct: new D((lp + protocol + creator).toString()).div(100), extra: extra > BigInt(0) };
}

/**
 * The fee the audited swap paid, from its own transaction's PumpSwap event for this pool and side
 * (SPEC 4.4, owner, 11 Dec 2026). Null when the transaction or a single matching event cannot be read.
 */
export async function pumpSwapEventFee(txHash: string, poolAddress: string, side: Side): Promise<PumpSwapEventFee | null> {
  const tx = await getTransaction(txHash);
  if (!tx) return null;
  const blobs = new Map<string, Buffer>();
  for (const l of tx.logMessages) if (l.startsWith("Program data: ")) blobs.set(l.slice(14), Buffer.from(l.slice(14), "base64"));
  // Anchor emit_cpi: an inner instruction whose data is an 8-byte event tag, then the event.
  for (const d of tx.innerInstructionData) {
    const raw = Buffer.from(base58Decode(d));
    if (raw.length > 16) blobs.set(raw.subarray(8).toString("base64"), raw.subarray(8));
  }
  const events = [...blobs.values()].map(decodePumpSwapEvent).filter((e): e is PumpSwapEventFee => e !== null && e.pool === poolAddress && e.side === side);
  return events.length === 1 || (events.length > 1 && events.every((e) => e.feePct.eq(events[0].feePct) && e.extra === events[0].extra)) ? events[0] : null;
}

