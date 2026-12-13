import Decimal from "decimal.js";
import type { IndexToken, PretradeBand, PretradePool, PretradeResponse } from "@/types/api";
import { dexName } from "./dex-names";
import { fmtBp, fmtCount, fmtDay, fmtUsd, shortAddress } from "./format";
import { GROUP_MIN_TRADES } from "./index-data";

/**
 * Screens 11 and 12 Pre-trade check (SPEC 4.9; owner, 12 Dec 2026) from `GET /api/pretrade` and the
 * tracked-tokens rows of `GET /api/index`. A pool's likely range is its fee + the expected impact of the
 * size + the middle half (p25 to p75) of the unexplained cost similar-sized trades paid in the last 24
 * hours. Percent units throughout, as the engine; USD and bp only for display.
 */

export const SIZE_PRESETS = [100, 1_000, 10_000] as const;
export const DEFAULT_SIZE = 1_000;
export const MAX_SIZE = 100_000_000;
/** The range bars run from 0% to 2%, or to the next whole percent above the highest figure shown. */
export const MIN_SCALE_PCT = 2;
/** A band's day shows on the chart only with this many trades (owner, 12 Dec 2026). */
export const BAND_MIN_TRADES = GROUP_MIN_TRADES;
/** "Paid more beyond fee and impact": the pool's p75 at least 5 bp above the next-highest pool's (owner, 12 Dec 2026). */
export const PAID_MORE_GAP_PCT = 0.05;
/** The "How to read this" card shows at most this many lines (owner, 12 Dec 2026). */
export const READ_MAX = 3;

export type PoolEstimate =
  | { kind: "range"; lowPct: number; highPct: number; expectedPct: number }
  | { kind: "expected"; expectedPct: number }
  | { kind: "none"; reason: string };

/** A fetched token's pool whose last 24 hours held more trades than were fetched: the estimate rests on the latest ones. */
export const PARTIAL_TRADES = "From its most recent trades only: the last 24 hours held more than were fetched.";

/** Under a pool's trade count when its estimate used the extra page of larger trades (owner, 13 Dec 2026). */
export const LARGE_TRADES = (n: number) => `includes ${fmtCount(n)} larger trade${n === 1 ? "" : "s"} from earlier in the 24 hours`;

/**
 * A pool's trade count as shown. A count that stops at the pages fetched (`tradesComplete` false) is a
 * floor, rounded down to the thousand and marked "+": 3,007 reads "3,000+" (owner, 13 Dec 2026).
 */
export function tradesText(count: number, complete: boolean): string {
  if (complete) return fmtCount(count);
  return `${fmtCount(count >= 1000 ? Math.floor(count / 1000) * 1000 : count)}+`;
}
/** A pool whose fee no source gave (SPEC 4.4 `fee_unknown`). */
export const FEE_UNKNOWN = "Fee unknown: not estimated";
/** A pool with a transfer-fee token, whose fee the method cannot verify (SPEC 4.4 `fee_unverified`). */
export const FEE_UNVERIFIED = "Fee unverified (transfer-fee token): not estimated";

/** What a pool can be estimated at: a full range, fee + impact only, or nothing, with the reason. */
export function estimateOf(pool: PretradePool): PoolEstimate {
  // Said plainly where the estimate would be (owner, 12 Dec 2026, late night): never a figure without a fee.
  if (pool.feePct === null) return { kind: "none", reason: pool.feeUnknownReason === "fee_unverified" ? FEE_UNVERIFIED : FEE_UNKNOWN };
  // SPEC 4.9 "Few trades this size" (owner, 12 Dec 2026, late night).
  if (pool.notEstimated === "few_trades_this_size") return { kind: "none", reason: "Not estimated: few trades this size in the last 24 hours" };
  if (pool.expectedImpactPct === null) return { kind: "none", reason: "Under 20 usable trades in 24 hours to fit the impact" };
  const expected = new Decimal(pool.feePct).plus(pool.expectedImpactPct);
  if (!pool.typicalUnexplained) return { kind: "expected", expectedPct: expected.toNumber() };
  return {
    kind: "range",
    expectedPct: expected.toNumber(),
    lowPct: expected.plus(pool.typicalUnexplained.p25).toNumber(),
    highPct: expected.plus(pool.typicalUnexplained.p75).toNumber(),
  };
}

type Ranged = { pool: PretradePool; e: Extract<PoolEstimate, { kind: "range" }> };
const ranged = (pools: PretradePool[]): Ranged[] =>
  pools.map((pool) => ({ pool, e: estimateOf(pool) })).filter((x): x is Ranged => x.e.kind === "range");

/**
 * The pool with the lowest likely cost (owner, 12 Dec 2026): the lowest upper end (fee + impact + p75)
 * among pools with a full range; when none has a range, the lowest fee + impact. Pools with no fee or no
 * fit are never picked. Ties keep the route's order (most liquid first). Null when no pool has a figure.
 */
export function cheapestPool(pools: PretradePool[]): PretradePool | null {
  const withRange = ranged(pools);
  if (withRange.length > 0) return withRange.reduce((a, b) => (b.e.highPct < a.e.highPct ? b : a)).pool;
  let best: { pool: PretradePool; pct: number } | null = null;
  for (const pool of pools) {
    const e = estimateOf(pool);
    if (e.kind === "expected" && (best === null || e.expectedPct < best.pct)) best = { pool, pct: e.expectedPct };
  }
  return best?.pool ?? null;
}

/** The deepest pool: the highest liquidity from its latest snapshot. Null when no pool has one. */
export function deepestPool(pools: PretradePool[]): PretradePool | null {
  let best: PretradePool | null = null;
  for (const p of pools) if (p.reserveUsd !== null && (best === null || p.reserveUsd > best.reserveUsd!)) best = p;
  return best;
}

/** Two decimals with a true minus sign and never "−0.00": 0.1803 -> "0.18", -0.05 -> "−0.05". */
function pct2(pct: number): string {
  const text = new Decimal(pct).toFixed(2);
  if (text === "-0.00") return "0.00";
  return text.startsWith("-") ? `−${text.slice(1)}` : text;
}

/** A percent for the pool table: 0.25 -> "0.25%". */
export const fmtPoolPct = (pct: number) => `${pct2(pct)}%`;

/** A percent range as the table shows it: "0.09–0.18%". */
export function fmtRange(lowPct: number, highPct: number): string {
  const [low, high] = [pct2(lowPct), pct2(highPct)];
  // Both ends the same as shown: one figure, never "0.20–0.20%" (MU, 13 Dec 2026).
  return low === high ? `${low}%` : `${low}–${high}%`;
}

/** A USD range as shown: "$5.54–$6.60", or one figure when both ends read the same ("$2.00"). */
export function usdRangeText(low: string, high: string, dash = "–"): string {
  return low === high ? low : `${low}${dash}${high}`;
}

/**
 * A pool's name for people: "Raydium · SOL / USDC". When another pool of the token has the same DEX and
 * name, its fee is added ("…, 0.10% fee"), or its short address when the fee does not tell them apart.
 */
export function poolLabel(pool: PretradePool, pools: PretradePool[]): string {
  const base = `${dexName(pool.dex)} · ${pool.poolName ?? shortAddress(pool.poolAddress)}`;
  const twins = pools.filter((p) => p !== pool && p.dex === pool.dex && p.poolName === pool.poolName);
  if (twins.length === 0) return base;
  const feeUnique = pool.feePct !== null && twins.every((p) => p.feePct !== pool.feePct);
  return feeUnique ? `${base}, ${fmtPoolPct(pool.feePct!)} fee` : `${base}, ${shortAddress(pool.poolAddress)}`;
}

/** Percent of a size in USD: 1,000 × 0.18% -> 1.8. */
export function usdAt(sizeUsd: number, pct: number): number {
  return new Decimal(sizeUsd).times(pct).div(100).toNumber();
}

/** Liquidity in short form: $12.8M, $161k, $950. */
export function fmtLiquidity(usd: number): string {
  const d = new Decimal(usd);
  if (d.gte(999_950)) return `$${d.div(1_000_000).toDecimalPlaces(1).toString()}M`;
  if (d.gte(999.5)) return `$${d.div(1_000).toDecimalPlaces(0).toString()}k`;
  return fmtUsd(usd);
}

/** A snapshot's age: "57 min old", "3 h old", "2 days old". */
export function fmtAge(seconds: number): string {
  if (seconds < 3_600) return `${Math.max(1, Math.round(seconds / 60))} min old`;
  if (seconds < 86_400) return `${Math.round(seconds / 3_600)} h old`;
  const days = Math.round(seconds / 86_400);
  return `${days} day${days === 1 ? "" : "s"} old`;
}

/** The end of the range bars' scale in percent: 2%, or the next whole percent above the highest figure. */
export function scaleMax(pools: PretradePool[]): number {
  const highs = pools.map(estimateOf).map((e) => (e.kind === "range" ? e.highPct : e.kind === "expected" ? e.expectedPct : 0));
  return Math.max(MIN_SCALE_PCT, Math.ceil(Math.max(0, ...highs)));
}

export type PoolTag = "Lowest likely cost" | "Deepest pool" | typeof FETCHED_ON_REQUEST;

/** A tracked token's pool that is not tracked, fetched for this check (SPEC 4.9 "Thin coverage"; owner's wording, 13 Dec 2026). */
export const FETCHED_ON_REQUEST = "Fetched on request";

export type PoolRow = {
  address: string;
  label: string;
  tags: PoolTag[];
  liquidity: string | null;
  age: string | null;
  fee: string | null;
  feeAtLeast: boolean;
  impact: string | null;
  /** "0.09–0.18%", or the single fee + impact figure when there is no range; null when not estimated. */
  range: string | null;
  /** Why the range is partial (fee and impact only); null otherwise. */
  note: string | null;
  /** Why there is no estimate at all, shown in the estimate's place; null when there is one. */
  reason: string | null;
  /** A fetched token's pool whose 24 hours of trades ran past what was fetched (SPEC 4.9 "Any token"). */
  partialTrades: boolean;
  /** The bar's left edge and width in percent of the scale; a thin mark for fee + impact alone. */
  bar: { left: number; width: number } | null;
  trades: number;
  /** "2,043", or a rounded-down floor such as "3,000+" when the count stops at the pages fetched. */
  tradesText: string;
  /** "includes 8 larger trades from earlier in the 24 hours" when the estimate used them, else null. */
  largeTrades: string | null;
  cheapest: boolean;
  /** "Under 1% up to $X.", "Under 1% up to at least $X. …", or none (owner, 13 Dec 2026); null in an answer from before it. */
  largest: { text: string; why: string | null } | null;
};

/**
 * The size line under each pool (owner's wording, 13 Dec 2026; SPEC 4.9 "Largest size under 1%"): exact, "Under 1%
 * up to $X."; the walk stopped early (the largest trade seen, or a band with too few trades), "Under 1% up to at least
 * $X. Too few larger trades to say more."; none, "Over 1% at any size (the pool fee alone is 1%)" when the fee is the
 * reason, else "None under 1%", with why in the line's title.
 */
export const LARGEST_TEXT = {
  upTo: (usd: string) => `Under 1% up to ${usd}.`,
  atLeast: (usd: string) => `Under 1% up to at least ${usd}. Too few larger trades to say more.`,
  /** A cap one cent under a size band's edge ($999.99) reads as the edge (owner, 13 Dec 2026). */
  below: (usd: string) => `Under 1% for trades below ${usd}.`,
  belowAtLeast: (usd: string) => `Under 1% for trades below ${usd}. Too few larger trades to say more.`,
  feeAtLimit: "Over 1% at any size (the pool fee alone is 1%)",
  none: "None under 1%",
} as const;
const NONE_WHY: Record<string, string> = {
  over_at_smallest: "Even small trades are likely to cost over 1%.",
  few_trades: "Too few small trades in the last 24 hours to tell.",
  no_estimate: "This pool has no estimate.",
};

/** The SPEC 4.9 size bands' upper edges in USD, as `sizeBand` draws them ($100, $1,000, $10,000). */
export const SIZE_BAND_EDGES = [100, 1_000, 10_000] as const;

/** The band edge a size sits one cent under ($999.99 -> 1000), else null. Display only: the size itself is unchanged. */
export function bandEdgeOf(sizeUsd: number): number | null {
  return SIZE_BAND_EDGES.find((edge) => new Decimal(edge).minus("0.01").eq(sizeUsd)) ?? null;
}

/** A pool's size line and, for "none" other than the fee, why; null when the answer has no figure. */
export function largestLine(l: PretradePool["largestUnder1Pct"]): PoolRow["largest"] {
  if (!l) return null;
  // One cent under a band edge: say "below" the edge, not "$999" (owner, 13 Dec 2026). The number behind it is as sent.
  const edge = l.sizeUsd === null ? null : bandEdgeOf(l.sizeUsd);
  if (edge !== null) return { text: (l.kind === "at_least" ? LARGEST_TEXT.belowAtLeast : LARGEST_TEXT.below)(fmtUsd(edge)), why: null };
  // Rounded down, never up (lane A, owner's rule 13 Dec 2026): the figure typed into /check must be estimated at or
  // under 1%, and $999.99 shown as "$1,000" would be in the next size band. fmtUsd shows whole dollars from $100.
  const shown = (v: number) => fmtUsd(v >= 100 ? Math.floor(v) : v);
  if (l.kind === "up_to") return { text: LARGEST_TEXT.upTo(shown(l.sizeUsd)), why: null };
  if (l.kind === "at_least") return { text: LARGEST_TEXT.atLeast(shown(l.sizeUsd)), why: null };
  if (l.reason === "fee_at_limit") return { text: LARGEST_TEXT.feeAtLimit, why: null };
  return { text: LARGEST_TEXT.none, why: NONE_WHY[l.reason] ?? null };
}

const clampPct = (v: number) => Math.min(100, Math.max(0, v));

/** Screen 12's pool table, in the route's order (most liquid first). */
export function poolRows(pools: PretradePool[]): PoolRow[] {
  const cheapest = cheapestPool(pools);
  const deepest = deepestPool(pools);
  const scale = scaleMax(pools);
  const at = (pct: number) => clampPct(new Decimal(pct).div(scale).times(100).toNumber());
  return pools.map((p) => {
    const e = estimateOf(p);
    const tags: PoolTag[] = [];
    if (p === cheapest) tags.push("Lowest likely cost");
    if (p === deepest && pools.length > 1) tags.push("Deepest pool");
    if (p.fetched) tags.push(FETCHED_ON_REQUEST);
    let range: string | null = null;
    let note: string | null = null;
    let reason: string | null = null;
    let bar: PoolRow["bar"] = null;
    if (e.kind === "range") {
      range = fmtRange(e.lowPct, e.highPct);
      const left = at(e.lowPct);
      bar = { left, width: Math.max(1, at(e.highPct) - left) };
    } else if (e.kind === "expected") {
      range = fmtPoolPct(e.expectedPct);
      note = "Fee and impact only: under 20 similar trades in 24 hours";
      bar = { left: Math.max(0, at(e.expectedPct) - 1), width: 2 };
    } else {
      reason = e.reason;
    }
    return {
      address: p.poolAddress,
      label: poolLabel(p, pools),
      tags,
      liquidity: p.reserveUsd === null ? null : fmtLiquidity(p.reserveUsd),
      age: p.reserveAgeSeconds === null ? null : fmtAge(p.reserveAgeSeconds),
      fee: p.feePct === null ? null : fmtPoolPct(p.feePct),
      feeAtLeast: p.feeIsLowerBound,
      impact: p.expectedImpactPct === null ? null : fmtPoolPct(p.expectedImpactPct),
      range,
      note,
      reason,
      partialTrades: !p.tradesComplete,
      bar,
      trades: p.tradeCount,
      // A fetched pool's count stops at the pages fetched, so it is a floor (lane A, 13 Dec 2026).
      tradesText: tradesText(p.tradeCount, p.tradesComplete),
      largeTrades: p.largeTradesAdded > 0 ? LARGE_TRADES(p.largeTradesAdded) : null,
      cheapest: p === cheapest,
      largest: largestLine(p.largestUnder1Pct),
    };
  });
}

export type Headline =
  | { kind: "range"; low: string; high: string; atLeast: boolean }
  | { kind: "expected"; value: string; atLeast: boolean }
  | { kind: "none" };

/** The likely cost in USD in the cheapest pool: "$1.80 – $2.70", one figure without a range, or none. */
export function headline(res: PretradeResponse): Headline {
  const pool = cheapestPool(res.pools);
  if (!pool) return { kind: "none" };
  const e = estimateOf(pool);
  if (e.kind === "range") {
    return { kind: "range", low: fmtUsd(usdAt(res.sizeUsd, Math.max(0, e.lowPct))), high: fmtUsd(usdAt(res.sizeUsd, e.highPct)), atLeast: pool.feeIsLowerBound };
  }
  if (e.kind === "expected") return { kind: "expected", value: fmtUsd(usdAt(res.sizeUsd, e.expectedPct)), atLeast: pool.feeIsLowerBound };
  return { kind: "none" };
}

/** The "How to read this" templates (owner, 12 Dec 2026; SPEC 4.9). */
export const READ_TEMPLATES = {
  deepestNotCheapest: (pool: string) => `The deepest pool isn't the cheapest here: ${pool} has the lowest likely cost at this size.`,
  paidMore: (pool: string) => `Trades in ${pool} have recently paid more beyond fee and impact than in the other pools.`,
  impactOverFee: (pool: string) => `At this size, expected impact is larger than the fee in ${pool}.`,
  rough: () => "Few similar trades in the last 24 hours, so these ranges are rough.",
  /** Templates 1 and 2 when they name the same pool, as one line (owner, 12 Dec 2026). */
  cheapestPaidMore: (pool: string) =>
    `${pool} has the lowest likely cost at this size, though its trades have recently paid more beyond fee and impact, so its range is wider.`,
} as const;

/**
 * The "How to read this" card (owner, 12 Dec 2026): each template shown only when its condition holds,
 * in this order, at most three; empty when none holds, and the card is hidden.
 * 1. The deepest pool is not the "Lowest likely cost" pool.
 * 2. A pool's p75 unexplained is at least 5 bp above the next-highest pool's (pools with a full range).
 * 3. In the "Lowest likely cost" pool, the expected impact exceeds the fee.
 * 4. A pool with a fee has no full range (too few trades to fit its impact or to give its range).
 * When 1 and 2 name the same pool they become one line, `cheapestPaidMore` (owner, 12 Dec 2026).
 */
export function readLines(pools: PretradePool[]): string[] {
  const lines: string[] = [];
  const cheapest = cheapestPool(pools);
  const deepest = deepestPool(pools);
  const name = (p: PretradePool) => poolLabel(p, pools);
  const byP75 = ranged(pools)
    .map((r) => ({ pool: r.pool, p75: new Decimal(r.pool.typicalUnexplained!.p75) }))
    .sort((a, b) => b.p75.comparedTo(a.p75));
  const notDeepest = cheapest !== null && deepest !== null && cheapest !== deepest;
  const paidMore = byP75.length >= 2 && byP75[0].p75.minus(byP75[1].p75).gte(PAID_MORE_GAP_PCT) ? byP75[0].pool : null;
  if (notDeepest && paidMore === cheapest) lines.push(READ_TEMPLATES.cheapestPaidMore(name(cheapest!)));
  else {
    if (notDeepest) lines.push(READ_TEMPLATES.deepestNotCheapest(name(cheapest!)));
    if (paidMore) lines.push(READ_TEMPLATES.paidMore(name(paidMore)));
  }
  if (cheapest && cheapest.expectedImpactPct !== null && cheapest.feePct !== null && new Decimal(cheapest.expectedImpactPct).gt(cheapest.feePct)) {
    lines.push(READ_TEMPLATES.impactOverFee(name(cheapest)));
  }
  // Only when some pool on screen has a range to be rough (owner with lane A, 13 Dec 2026).
  const kinds = pools.map((p) => ({ fee: p.feePct !== null, kind: estimateOf(p).kind }));
  if (kinds.some((k) => k.kind === "range") && kinds.some((k) => k.fee && k.kind !== "range")) lines.push(READ_TEMPLATES.rough());
  return lines.slice(0, READ_MAX);
}

const BAND_ORDER: PretradeBand["band"][] = ["lt100", "100to1k", "1kto10k", "gte10k"];
export const BAND_LABEL: Record<PretradeBand["band"], string> = {
  lt100: "Under $100",
  "100to1k": "$100 to $1,000",
  "1kto10k": "$1,000 to $10,000",
  gte10k: "$10,000 and over",
};

export type BandBar = { band: PretradeBand["band"]; label: string; text: string; date: string; dateText: string; trades: number; width: number };

/**
 * Screen 12's chart (owner, 12 Dec 2026): per size band, its most recent day within the 7 with at least
 * 20 trades, as the median total cost in bp with that day and its trades. A band with no such day is
 * left out; bar widths are relative to the largest shown figure. Daily medians are never combined.
 */
export function bandBars(bands: PretradeBand[]): BandBar[] {
  const latest = BAND_ORDER.map((band) =>
    bands
      .filter((b) => b.band === band && b.tradeCount >= BAND_MIN_TRADES)
      .reduce<PretradeBand | null>((a, b) => (a === null || b.date > a.date ? b : a), null),
  ).filter((b): b is PretradeBand => b !== null);
  const bp = (b: PretradeBand) => new Decimal(b.medianTotalPct).times(100).abs();
  const max = latest.reduce((m, b) => Decimal.max(m, bp(b)), new Decimal(0));
  return latest.map((b) => ({
    band: b.band,
    label: BAND_LABEL[b.band],
    text: fmtBp(b.medianTotalPct)!,
    date: b.date,
    dateText: fmtDay(Date.parse(`${b.date}T00:00:00Z`) / 1000).replace(/ \d{4}$/, ""),
    trades: b.tradeCount,
    width: max.isZero() ? 0 : bp(b).div(max).times(100).toNumber(),
  }));
}

/** Parses the size from the address bar: a positive number of USD up to 100,000,000, else the default. */
export function parseSize(raw: string | undefined): number {
  const n = Number((raw ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n > 0 && n <= MAX_SIZE ? n : DEFAULT_SIZE;
}

export const parseSide = (raw: string | undefined): PretradeResponse["side"] => (raw === "sell" ? "sell" : "buy");

/** The address of a pre-trade result. */
export const checkHref = (mint: string, sizeUsd: number = DEFAULT_SIZE, side: PretradeResponse["side"] = "buy") =>
  `/check/${mint}?size=${sizeUsd}&side=${side}`;

/** A preset's short label for the phone: $100, $1k, $10k. */
export const presetShort = (usd: number) => (usd >= 1_000 ? `$${usd / 1_000}k` : `$${usd}`);

export type TokenCard = { mint: string; name: string; pools: number; liquidity: string | null; liquidityAt: number | null; total: string | null; trades: number };

/** Screen 11's tracked tokens from the index's rows, busiest first: liquidity with its snapshot time, and the median total cost. */
export function tokenCards(tokens: IndexToken[]): TokenCard[] {
  return tokens.map((t) => ({
    mint: t.mint,
    name: t.symbol ?? shortAddress(t.mint),
    pools: t.pools,
    liquidity: t.liquidityUsd === null ? null : fmtLiquidity(t.liquidityUsd),
    liquidityAt: t.liquidityAt,
    total: fmtBp(t.medianTotalPct),
    trades: t.tradeCount,
  }));
}

/** Screen 11's search: tokens whose symbol starts with the text (any case), or whose mint is the text. */
export function searchTokens(cards: TokenCard[], query: string): TokenCard[] {
  const q = query.trim();
  if (q === "") return cards;
  const lower = q.toLowerCase();
  return cards.filter((c) => c.mint === q || c.name.toLowerCase().startsWith(lower));
}
