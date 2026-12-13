// The API contract (SPEC 7.4, 7.5): one Zod schema per response, shared by the route
// handlers (lane A) and the pages (lane B). Routes parse what they return with these
// schemas; pages import the inferred types. Change a shape here first, in its own commit,
// and merge it to main before either lane depends on it.
//
// Figures are JSON numbers at this edge only: the engine works in decimal.js and converts
// when it builds a response. Percentages are in percent units (1.28 means 1.28%), times are
// UNIX seconds, money is USD unless a field says SOL. A null is intentional: the engine
// could not judge that figure, and the page shows "Not judged" with the reason.
import { z } from "zod";

const pct = z.number();
const usd = z.number();
const unix = z.number().int();

export const Side = z.enum(["buy", "sell"]);
export const ConfidenceLevel = z.enum(["high", "medium", "low"]);
export const Grade = z.enum(["A", "B", "C", "D", "F"]);
export const FeeSource = z.enum(["pool", "name", "onchain", "program-fixed", "default", "unknown"]);
/**
 * SPEC 4.4: "fit" over the 6 hours before the swap; "fit_24h" over 24 hours when the 6-hour
 * window has fewer than 20 usable trades (owner, 9 Dec 2026; medium at most, shown with the
 * note "impact fitted over 24 hours"); "constant_product" fallback; "none".
 */
export const ImpactSource = z.enum(["fit", "fit_24h", "constant_product", "none"]);
export const ReferenceSource = z.enum(["prior_trade", "prior_block_median", "second_candle", "minute_candle"]);

/** Why a leg is not high confidence (SPEC 4.6); the page turns each into a sentence. */
export const ConfidenceReason = z.enum([
  "reference_over_15s",
  /** Medium: the reference is a prior trade 61 s to 5 minutes old (rule 2b, owner, 10 Dec 2026); its age is in `reference.ageSeconds`. */
  "reference_over_60s",
  /** Medium: the reference trade paid a PumpSwap market-cap fee tier within 2% of a tier boundary (owner, 11 Dec 2026). */
  "fee_tier_boundary",
  "block_order_failed",
  "second_candle",
  "minute_candle",
  "candle_fee_over_030",
  /** Owner, 12 Dec 2026: "Not judged: reference from a candle in a high-fee pool" (fee 0.1% or more). */
  "candle_high_fee",
  "no_recent_price",
  "fee_lower_bound",
  "fee_estimated",
  "fee_unknown",
  /** Owner, 12 Dec 2026: a Token-2022 transfer fee on either token; "Not judged: pool fee unverified". */
  "fee_unverified",
  "impact_fallback",
  /** Medium: the impact was fitted over 24 hours, as the 6-hour window had too few trades (owner, 9 Dec 2026). */
  "impact_fit_24h",
  "no_impact",
  "thin_recent_trading",
]);

/** SPEC 7.5. `reference` is null when no recent price exists (the leg is then low and "Not judged"). */
export const AuditedLeg = z.object({
  txHash: z.string(),
  /** Position inside the transaction (fourth segment of the trade id, SPEC 13). */
  order: z.number().int(),
  blockNumber: z.number().int(),
  timestamp: unix,
  poolAddress: z.string(),
  poolName: z.string().nullable(),
  dex: z.string(),
  side: Side,
  baseMint: z.string(),
  quoteMint: z.string(),
  baseSymbol: z.string().nullable(),
  quoteSymbol: z.string().nullable(),
  sizeUsd: usd,
  fillPrice: z.number(),
  reference: z
    .object({
      price: z.number(),
      source: ReferenceSource,
      spreadPct: pct.optional(),
      uncertaintyPct: pct.optional(),
      ageSeconds: z.number(),
      txHash: z.string().optional(),
    })
    .nullable(),
  totalCostPct: pct.nullable(),
  feePct: pct.nullable(),
  feeSource: FeeSource,
  feeIsLowerBound: z.boolean(),
  expectedImpactPct: pct.nullable(),
  impactSource: ImpactSource,
  unexplainedPct: pct.nullable(),
  unexplainedUsd: usd.nullable(),
  peers: z.object({ count: z.number().int(), rank: pct.nullable(), windowMinutes: z.number().int() }),
  confidence: ConfidenceLevel,
  confidenceReasons: z.array(ConfidenceReason),
  grade: Grade.nullable(),
  /** SPEC 4.8; `probable` stays false while the sandwich feature is off. */
  sandwich: z.object({ probable: z.boolean(), frontTx: z.string().optional(), backTx: z.string().optional() }),
  /**
   * Where this leg's pool trades came from (owner, 10 Dec 2026), for the swap's evidence: "collector"
   * (stored by the collector for a tracked pool), "earlier_audit" (stored when an earlier audit fetched
   * them), "fetched" (fetched from CoinGecko for this audit). Empty in audits saved before 11 Dec.
   */
  tradeSources: z.array(z.enum(["collector", "earlier_audit", "fetched"])).default([]),
  /**
   * SPEC 4.5 peer verdict (owner, 10 Dec 2026): the swap's gap to its same-side peers' median, in
   * percent (positive: costlier), and its band. A leg is "Judged against peers" when its confidence is
   * low and this is set: show the verdict, never a grade or unexplained cost (medium at most). A fully
   * judged leg (medium or high) may carry it too. `basis` "fill_ratio": the pool fee is unknown and the
   * fee cancels between the swap and its peers. `feeMayVary`: say "fee may vary". Null when the leg has
   * no reference trade or fewer than 10 same-side peers, and in audits saved before 11 Dec.
   */
  peerVerdict: z
    .object({
      gapPct: pct,
      band: z.enum(["cheaper", "in_line", "costlier"]),
      peers: z.number().int(),
      windowMinutes: z.union([z.literal(30), z.literal(120)]),
      basis: z.enum(["total_cost", "fill_ratio"]),
      feeMayVary: z.boolean(),
    })
    .nullable()
    .default(null),
}).superRefine((leg, ctx) => {
  // Hard rule 3: a leg the engine cannot judge never carries a guessed figure.
  if (leg.confidence === "low" && (leg.unexplainedPct !== null || leg.unexplainedUsd !== null || leg.grade !== null)) {
    ctx.addIssue({ code: "custom", message: "a low-confidence leg carries no unexplained cost and no grade" });
  }
  if (leg.confidence !== "low" && leg.grade === null) {
    ctx.addIssue({ code: "custom", message: "a judged leg (medium or high) carries a grade" });
  }
  if (leg.reference === null && leg.totalCostPct !== null) {
    ctx.addIssue({ code: "custom", message: "no reference, so no total cost" });
  }
});

/** One transaction (SPEC 4.7, decided 4 and 7 Dec 2026): legs grouped, graded on summed unexplained USD ÷ input. */
export const AuditedSwap = z.object({
  txHash: z.string(),
  timestamp: unix,
  legCount: z.number().int(),
  inputUsd: usd.nullable(),
  status: z.enum(["graded", "partly_judged", "no_input"]),
  totalCostUsd: usd.nullable(),
  totalCostPct: pct.nullable(),
  unexplainedUsd: usd.nullable(),
  unexplainedPct: pct.nullable(),
  grade: Grade.nullable(),
});

/** The summary strip (SPEC 3, counting decided 7 Dec 2026). */
export const AuditSummary = z.object({
  /** Σ unexplained USD over judged legs (medium or high). */
  totalUnexplainedUsd: usd.nullable(),
  /** Median unexplained % over judged legs. */
  medianUnexplainedPct: pct.nullable(),
  /**
   * Owner, 10 Dec 2026 (screen 09's cost bar): Σ fee USD and Σ expected-impact USD over judged legs
   * (medium or high), each leg's percent of its size. With `totalUnexplainedUsd` they make up the
   * judged legs' total cost. A fee shown as "at least" makes its part a lower bound. Null when no leg is
   * judged, and in audits saved before 11 Dec (not recorded then).
   */
  totalFeeUsd: usd.nullable().default(null),
  totalImpactUsd: usd.nullable().default(null),
  /** Wallet peer rank (SPEC 4.5): share of comparable trades that executed better. */
  peerRank: pct.nullable(),
  /** The judged legs with a peer group that `peerRank` covers (SPEC 4.5). Null in audits saved before 11 Dec. */
  peerRankLegs: z.number().int().nullable().default(null),
  /** Comparable trades behind `peerRank`: each covered leg's peers, added up (a trade compared with two legs counts twice). Null in audits saved before 11 Dec. */
  peerRankTrades: z.number().int().nullable().default(null),
  /** Legs judged against peers only (low, with a peer verdict, SPEC 4.5); `judgedLegs` are the fully judged. Null before 11 Dec. */
  peerJudgedLegs: z.number().int().nullable().default(null),
  /** Median peer gap (percent) over every leg with a peer verdict. Null when none has one, and before 11 Dec. */
  medianPeerGapPct: pct.nullable().default(null),
  /**
   * SPEC 4.7 "Wallet grade" (owner, 12 Dec 2026): the grade bands applied to `walletGradePct`, Σ unexplained USD ÷
   * Σ input USD (percent) over the graded swaps (every leg judged), `walletGradeSwaps` of them. Null when no swap
   * is graded. Worked out from the swaps whenever an audit is served, saved ones included.
   */
  walletGrade: Grade.nullable().default(null),
  walletGradePct: pct.nullable().default(null),
  walletGradeSwaps: z.number().int().default(0),
  judgedLegs: z.number().int(),
  totalLegs: z.number().int(),
  /** Transactions whose every leg is high, out of all transactions found. */
  coverage: z.object({ highTransactions: z.number().int(), transactions: z.number().int() }),
});

/** The DEX chart: median unexplained % of judged legs per DEX. */
export const DexBreakdownRow = z.object({ dex: z.string(), medianUnexplainedPct: pct.nullable(), judgedLegs: z.number().int() });

export const AuditResponse = z.object({
  wallet: z.string(),
  window: z.object({ start: unix, end: unix }),
  createdAt: unix,
  /** True when served from a saved audit (SPEC 7.7, 10 minutes) or the saved-audits-only mode. */
  fromSaved: z.boolean(),
  /**
   * The method version the audit was made with (`METHOD_VERSION`, owner, 12 Dec 2026); audits saved before
   * stamping read as 1. An earlier version than the current one is shown with "Made with an earlier version
   * of the method".
   */
  methodVersion: z.number().int().positive().default(1),
  summary: AuditSummary,
  dex: z.array(DexBreakdownRow),
  swaps: z.array(AuditedSwap),
  legs: z.array(AuditedLeg),
  notices: z.object({
    /** Legs whose data could not be fetched (SPEC 8 "Some legs failed"). */
    legsFailed: z.number().int(),
    /** The cap on audited legs (SPEC 8): an audit covers at most the 100 most recent, in whole transactions. */
    legCap: z.number().int(),
    /**
     * True when the wallet has more swaps in the 30 days than the audit covered (owner, 9 Dec 2026): the
     * page says "100 most recent swaps". Paging stops once the cap is filled, so no total is known.
     */
    moreSwaps: z.boolean(),
    /**
     * True when new audits are paused for the day to stay within the call allowance (SPEC 11) and this
     * is the wallet's last saved audit, whatever its age: the page says so and shows `createdAt`.
     */
    savedOnly: z.boolean().default(false),
  }),
});

/**
 * The audit runs as a background job (owner, 9 Dec 2026): no web request waits for a whole audit.
 * GET /api/audit?address=… returns a saved audit newer than 10 minutes at once (SPEC 7.7), or the id
 * of the job auditing that wallet (started, or already running), to poll at GET /api/audit/jobs/{jobId}.
 */
export const AuditStartResponse = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("saved"), audit: AuditResponse }),
  z.object({ kind: z.literal("job"), jobId: z.string() }),
]);

/** Screen 04's steps, in order: find the swaps, load the trades around them, measure each, then rank and sum. */
export const AuditStep = z.enum(["find_swaps", "load_trades", "measure", "rank"]);

/** GET /api/audit/jobs/{jobId}: progress for screen 04's live count, the finished report when done. */
export const AuditJob = z.object({
  jobId: z.string(),
  wallet: z.string(),
  status: z.enum(["running", "done", "failed"]),
  step: AuditStep,
  /** Legs found in the 30 days, up to the cap; null until the wallet's swaps are fetched. */
  legsFound: z.number().int().nullable(),
  moreSwaps: z.boolean(),
  /** Pools whose trades are being loaded; null until known. */
  pools: z.number().int().nullable(),
  /** Legs measured so far, out of `legsFound` (failed legs count as measured). */
  legsDone: z.number().int(),
  /** The legs measured so far, newest first, for the rows that fill in on screen 04. */
  legs: z.array(AuditedLeg),
  startedAt: unix,
  updatedAt: unix,
  /** When done: the report (also saved, so a reload within 10 minutes is instant). */
  audit: AuditResponse.nullable(),
  /** When failed: the reason, as in every route's error body (SPEC 8: data error → screen 17, too many requests → 18). */
  error: z.object({ error: z.enum(["upstream_unavailable", "rate_limited", "internal"]), message: z.string() }).nullable(),
});

/** GET /api/index (SPEC 4.9, decided 7 Dec 2026): per UTC day and group. */
export const IndexGroupType = z.enum(["all", "dex", "tier", "size"]);
/**
 * Owner, 11 Dec 2026: the index leads with the median total cost; the unexplained part (about zero at the
 * median by construction, SPEC 10.2) as its 90th percentile and the share graded C or worse. Shares are
 * 0 to 1. All the new figures are null in rows written before 11 Dec.
 */
const IndexFigures = {
  /** Trades in the index (medium or high). */
  tradeCount: z.number().int(),
  medianTotalPct: pct.nullable().default(null),
  medianUnexplainedPct: pct.nullable(),
  /** Nearest-rank 90th percentile of the unexplained cost. */
  p90UnexplainedPct: pct.nullable().default(null),
  /** Share (0 to 1) of index trades graded C, D or F (SPEC 4.7). */
  shareCOrWorse: z.number().nullable().default(null),
  /** Share (0 to 1) of every collected trade in the group that is high confidence. */
  highShare: z.number().nullable().default(null),
  /** Tracked pools with a collected trade in the group. */
  pools: z.number().int().nullable().default(null),
};
export const IndexRow = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  groupType: IndexGroupType,
  groupValue: z.string(),
  ...IndexFigures,
});
/** The tracked-tokens table (owner, 11 Dec 2026): per base token of the tracked pools, its latest day in the range. */
export const IndexToken = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mint: z.string(),
  symbol: z.string().nullable(),
  /** The DEX with the most index trades for the token that day. */
  mainDex: z.string().nullable(),
  ...IndexFigures,
  pools: z.number().int(),
  /**
   * Owner, 12 Dec 2026: the token's liquidity now, the sum of `reserve_in_usd` over its tracked pools from
   * their latest snapshots, dated by the oldest of them (as `/api/pretrade`). Null when none has one.
   */
  liquidityUsd: usd.nullable().default(null),
  liquidityAt: unix.nullable().default(null),
});
export const IndexResponse = z.object({
  range: z.object({ from: z.string(), to: z.string() }),
  rows: z.array(IndexRow),
  /** One row per tracked token, at its latest day in the range. */
  tokens: z.array(IndexToken).default([]),
});

/** GET /api/pretrade (SPEC 4.9; owner, 12 Dec 2026). */
/**
 * Facts about the checked token (owner, 13 Dec 2026; SPEC 4.9 "Token facts"), read once and cached 15 minutes. Facts,
 * not a verdict or a score; "unknown" (transfer fee null) when the read failed or the source does not say.
 */
export const TokenFacts = z.object({
  /** From the mint account: "active" when an address can still mint, "renounced" when it is null. */
  mintAuthority: z.enum(["active", "renounced", "unknown"]),
  /** From the mint account: "active" when an address can freeze holders' accounts, "renounced" when it is null. */
  freezeAuthority: z.enum(["active", "renounced", "unknown"]),
  /** Token-2022 transfer fee in effect, in basis points (100 = 1%); 0 none; null unknown. */
  transferFeeBps: z.number().int().min(0).max(10_000).nullable(),
  /** CoinGecko token info `is_honeypot`, as given. */
  honeypot: z.enum(["yes", "no", "unknown"]),
  /** When the facts were read (UNIX seconds). */
  readAt: unix,
});
export type TokenFacts = z.infer<typeof TokenFacts>;

/**
 * Owner, 13 Dec 2026 (item 3; SPEC 4.9 "Largest size under 1%"): the largest trade size whose likely total (fee +
 * fitted impact + the median unexplained cost of that size's band) stays under 1%, in whole cents. Typing `sizeUsd` into
 * the check always gives an estimate at or under 1% (owner, 13 Dec 2026). `up_to`: the total reaches 1% at `sizeUsd`
 * (or one cent under a band edge where the next band's median lifts it over). `at_least`: under 1% as far as the
 * evidence goes: `sizeUsd` is the largest trade in the last 24 hours (`largest_trade`), the largest size the estimate
 * covers (`largest_estimate`: twice the fifth-largest fit trade), or one cent under a size band with under 20 trades
 * (`band_data`). `none`: the fee alone is 1% or
 * more (`fee_at_limit`), even the smallest trades are likely over 1% (`over_at_smallest`), the smallest band has
 * under 20 trades (`few_trades`), or the pool has no estimate (`no_estimate`: fee unknown or no fit).
 */
export const LargestSize = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("up_to"), sizeUsd: usd, reason: z.null() }),
  z.object({ kind: z.literal("at_least"), sizeUsd: usd, reason: z.enum(["largest_trade", "largest_estimate", "band_data"]) }),
  z.object({ kind: z.literal("none"), sizeUsd: z.null(), reason: z.enum(["fee_at_limit", "over_at_smallest", "few_trades", "no_estimate"]) }),
]);
export type LargestSize = z.infer<typeof LargestSize>;

export const PretradePool = z.object({
  poolAddress: z.string(),
  poolName: z.string().nullable(),
  dex: z.string(),
  feePct: pct.nullable(),
  feeIsLowerBound: z.boolean(),
  /** Fee plus this is the expected cost before anything unexplained; null without a fee or a 24-hour fit. */
  expectedImpactPct: pct.nullable(),
  /** fit_24h, or none. */
  impactSource: ImpactSource,
  /** Usable trades behind the 24-hour fit. */
  fitTrades: z.number().int(),
  /** Middle half (nearest-rank 25th to 75th percentile) of the unexplained cost that trades in the same size band paid in the last 24 hours; null under 20 of them. */
  typicalUnexplained: z.object({ p25: pct, p75: pct, trades: z.number().int() }).nullable(),
  /** Trades in the last 24 hours. */
  tradeCount: z.number().int(),
  /**
   * SPEC 4.9 (owner, 12 Dec 2026, late night): "few_trades_this_size" when the pool has a fee and a 24-hour fit but
   * fewer than 5 of the fit's trades were at least half the size asked for; `expectedImpactPct` and
   * `typicalUnexplained` are then null. Show "Not estimated: few trades this size in the last 24 hours".
   */
  notEstimated: z.enum(["few_trades_this_size"]).nullable().default(null),
  /**
   * Why `feePct` is null (SPEC 4.4): "fee_unknown" (no source gave one; show "Fee unknown: not estimated") or
   * "fee_unverified" (a token in the pool charges a transfer fee). Null when the fee is known.
   */
  feeUnknownReason: z.enum(["fee_unknown", "fee_unverified"]).nullable().default(null),
  /** False only for a fetched token's pool whose 24 hours of trades were more than the pages fetched (SPEC 4.9 "Any token"). */
  tradesComplete: z.boolean().default(true),
  /**
   * A fetched token's capped pool (owner, 13 Dec 2026): trades of at least half the asked size from the rest of the
   * 24 hours, added to its trades under the same rules. 0 otherwise.
   */
  largeTradesAdded: z.number().int().nonnegative().default(0),
  /**
   * A tracked token's pool that is not tracked, fetched on request because its tracked pools hold less liquidity
   * than its top pools on CoinGecko (owner, 13 Dec 2026; SPEC 4.9 "Thin coverage"). False for every other pool,
   * including every pool of an untracked token (whose response says `source: "fetched"`).
   */
  fetched: z.boolean().default(false),
  /** The pool's liquidity (CoinGecko `reserve_in_usd`) from its latest snapshot, its time and age in seconds. */
  reserveUsd: usd.nullable(),
  reserveAt: unix.nullable(),
  reserveAgeSeconds: z.number().int().nullable(),
  /** Largest size under 1% likely total (owner, 13 Dec 2026); null before 13 Dec 2026 evening. Independent of the size asked for. */
  largestUnder1Pct: LargestSize.nullable().default(null),
  /** Fee + fitted impact + the median unexplained cost of the asked size's band, in percent (owner, 13 Dec 2026); null without an estimate or that median. */
  likelyTotalPct: pct.nullable().default(null),
});
export const PretradeBand = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  band: z.enum(["lt100", "100to1k", "1kto10k", "gte10k"]),
  tradeCount: z.number().int(),
  medianTotalPct: pct,
});
export const PretradeResponse = z.object({
  mint: z.string(),
  symbol: z.string().nullable(),
  sizeUsd: usd,
  side: Side,
  asOf: unix,
  /** "tracked": from the database; "fetched": a token quibble does not track, fetched on request (SPEC 4.9 "Any token", behind `anyTokenPretrade`). */
  source: z.enum(["tracked", "fetched"]).default("tracked"),
  /** When a fetched token's pools and trades were fetched (kept 15 minutes), or a tracked token's added pools (SPEC 4.9 "Thin coverage"); else null. */
  fetchedAt: unix.nullable().default(null),
  /** Sum of `reserve_in_usd` over the token's tracked pools with a snapshot; `snapshotAt` is the oldest of those snapshots. Null when none has one. */
  liquidity: z.object({ reserveUsd: usd, snapshotAt: unix, pools: z.number().int() }).nullable(),
  /** The token's tracked pools, most liquid first, then any pools fetched on request (`fetched: true`). */
  pools: z.array(PretradePool),
  /**
   * The last 7 days, per UTC day and size band, over all the token's tracked pools: the median total cost and
   * count of index trades (SPEC 4.9 index rules). Bands with fewer than 20 trades are left out.
   */
  bands: z.array(PretradeBand),
  /** Facts about the token (behind `tokenFacts`); null when the flag is off. */
  tokenFacts: TokenFacts.nullable().default(null),
});
export type PretradeBand = z.infer<typeof PretradeBand>;

/**
 * Phase 5 validation (SPEC 10.5; screen 15): `src/data/published/validation.json`, written by
 * `scripts/validation-publish.ts` from the phase5 workflow's results. Shares are 0 to 1.
 */
/** One pool in the fee convention check (SPEC 4.2), gaps in percentage points. */
export const FeeConventionRow = z.object({
  pool: z.string(),
  name: z.string().nullable(),
  dex: z.string(),
  feePct: z.number().nullable(),
  blocks: z.number().int(),
  rawGapPp: z.number().nullable(),
  expectedFromFeePp: z.number().nullable(),
  afterFeePp: z.number().nullable(),
  pass: z.boolean(),
  /** Blocks where the pool's only trades are one small buy and one small sell; null before 12 Dec 2026. */
  isolatedBlocks: z.number().int().nullable(),
  isolatedRawGapPp: z.number().nullable(),
  isolatedAfterFeePp: z.number().nullable(),
  isolatedResult: z.enum(["pass", "fail", "inconclusive", "not run"]),
  /** The larger Token-2022 transfer fee of the two tokens, in basis points; 0 none. */
  transferFeeBps: z.number().int(),
  afterPoolAndTransferPp: z.number().nullable(),
  isolatedAfterPoolAndTransferPp: z.number().nullable(),
});
export type FeeConventionRow = z.infer<typeof FeeConventionRow>;

export const ValidationResults = z.object({
  computedAt: z.string(),
  days: z.object({ from: z.string(), to: z.string() }),
  handChecked: z.object({
    swaps: z.number().int(),
    matched: z.number().int(),
    tolerancePp: z.number(),
    rows: z.array(z.object({ id: z.string(), label: z.string(), txHash: z.string(), legs: z.number().int(), byHandPct: pct.nullable(), enginePct: pct.nullable(), judged: z.boolean(), match: z.boolean() })),
  }),
  /** `note`: what the investigation of a failed property found (SPEC 10.2), else null. */
  properties: z.array(z.object({ key: z.string(), name: z.string(), pass: z.boolean(), detail: z.string(), note: z.string().nullable() })),
  crossCheck: z.object({
    legs: z.number().int(),
    withCandle: z.number().int(),
    agree: z.number().int(),
    agreeRate: z.number().nullable(),
    tolerancePct: z.number(),
    /** Agreement split by the pool's fee (a candle's close includes the fee; the prior-trade reference does not). */
    byFee: z.array(z.object({ label: z.string(), legs: z.number().int(), agree: z.number().int(), rate: z.number().nullable() })),
    /** The fee that splits `byFee`: `CANDLE_HIGH_FEE_PCT`, also the candle rule's threshold (SPEC 4.2; owner, 12 Dec 2026). */
    highFeePct: z.number().optional(),
  }),
  /** Grade bands and the share of trades in each (SPEC 4.7; owner, 12 Dec 2026: the fixed bands are kept). */
  grades: z
    .object({
      /** Each band's upper bound on unexplained cost, percent; null for the last (F). */
      bands: z.array(z.object({ grade: z.string(), upToPct: z.number().nullable() })),
      decision: z.string(),
      indexTrades: z.object({ n: z.number().int(), shares: z.record(z.string(), z.number()) }),
      auditedLegs: z.object({ n: z.number().int(), shares: z.record(z.string(), z.number()) }),
    })
    .optional(),
  /** The peer gap from exact total costs against fee-cancelled ratios, on fee-known swaps (SPEC 4.5). */
  peerGapCheck: z
    .object({ verdicts: z.number().int(), sameBand: z.number().int(), noPeerGroup: z.number().int(), maxAbsGapDiffPct: z.string() })
    .optional(),
  /** The oversize median over 1 hour against 6 hours, on fee-known swaps (SPEC 4.5, fee-unknown rule). */
  referenceWindowCheck: z
    .object({
      sampled: z.number().int(),
      sameReference: z.number().int(),
      sameShare: z.number(),
      differentBothPriced: z.number().int(),
      costDiffMedianPp: z.number().nullable(),
      costDiffP90Pp: z.number().nullable(),
    })
    .optional(),
  /**
   * The fee convention check (SPEC 4.2; section 5 of docs/VALIDATION.md), from runs since 12 Dec 2026:
   * all blocks and isolated blocks, the transfer fee where a token has one, and each failing pool's note
   * as the write-up gives it: `lead` in bold, then `text`.
   */
  feeConvention: z
    .object({
      minBlocks: z.number().int(),
      isolatedMinBlocks: z.number().int(),
      rows: z.array(FeeConventionRow),
      notes: z.array(z.object({ pool: z.string(), lead: z.string(), text: z.string() })),
      /** Tracked pools with a transfer-fee token: their fee is unverified (owner, 12 Dec 2026). */
      transferFeePools: z.array(z.object({ pool: z.string(), name: z.string().nullable(), transferFeeBps: z.number().int(), trades: z.number().int() })),
    })
    .optional(),
  confidence: z.object({
    trades: z.number().int(),
    high: z.number(),
    medium: z.number(),
    low: z.number(),
    auditedLegs: z.number().int(),
    auditedHigh: z.number(),
    auditedMedium: z.number(),
    auditedLow: z.number(),
    /** Low audited legs ("Not judged") that got a peer verdict, by band: "Judged against peers" (SPEC 4.6). */
    auditedLowWithPeerVerdict: z.object({ legs: z.number().int(), cheaper: z.number().int(), inLine: z.number().int(), costlier: z.number().int() }).optional(),
    /** How many low audited legs carry each reason (a leg may carry several). */
    auditedLowReasons: z.record(z.string(), z.number().int()).optional(),
  }),
});
export type ValidationResults = z.infer<typeof ValidationResults>;

/**
 * GET /api/swap-fees?tx= (SPEC 4.10, decided 7 Dec 2026; built 13 Dec 2026, owner): the audited swap's network fee and
 * any Jito tip, read from its own transaction when the evidence page opens. Outside the extra cost: shown apart from
 * the cost split. Network fee = base (5,000 lamports × signatures) + priority. USD at SOL's price in the swap's minute
 * (`solUsd`, from the Raydium SOL/USDC pool's 1-minute candle in USD); null when that price could not be read.
 */
export const SwapFeesResponse = z.object({
  txHash: z.string(),
  /** The block's time (UNIX seconds), null when the RPC does not give it. */
  blockTime: unix.nullable(),
  signatures: z.number().int().min(1),
  networkFeeSol: z.number(),
  baseFeeSol: z.number(),
  priorityFeeSol: z.number(),
  /** SOL sent to Jito's published tip accounts in this transaction; 0 when none. */
  tipSol: z.number(),
  /** The tip accounts paid, empty when none. */
  tipAccounts: z.array(z.string()),
  networkFeeUsd: usd.nullable(),
  priorityFeeUsd: usd.nullable(),
  tipUsd: usd.nullable(),
  solUsd: usd.nullable(),
  /** The start of the minute `solUsd` is the close of. */
  solUsdAt: unix.nullable(),
  /** Always true: these are network costs, not part of the fee, impact or extra cost. */
  outsideExtraCost: z.literal(true),
  readAt: unix,
});
export type SwapFeesResponse = z.infer<typeof SwapFeesResponse>;

/**
 * GET /api/audit/peers (owner, 11 Dec 2026): screen 06's peer table for one leg of a saved audit, the
 * peers its peer verdict used (SPEC 4.5), read on demand when the swap's evidence opens. `gapPct` is each
 * peer's gap to the peers' median on the verdict's formula (positive: costlier); `position` 1 is the
 * cheapest. `totalCostPct` only when the pool fee is known (`basis` "total_cost").
 */
export const AuditPeer = z.object({
  timestamp: unix,
  /** The trader's address shortened (first and last four characters), null when not known. */
  trader: z.string().nullable(),
  sizeUsd: usd,
  totalCostPct: pct.nullable(),
  gapPct: pct,
  position: z.number().int(),
});
export const AuditPeersResponse = z.object({
  windowMinutes: z.union([z.literal(30), z.literal(120)]),
  basis: z.enum(["total_cost", "fill_ratio"]),
  /** The swap's own gap and where it would stand among its peers (1 = cheapest). */
  swapGapPct: pct,
  swapPosition: z.number().int(),
  peers: z.array(AuditPeer),
});
export type AuditPeer = z.infer<typeof AuditPeer>;
export type AuditPeersResponse = z.infer<typeof AuditPeersResponse>;

/** Every route's error body (SPEC 7.4): a plain message, never a stack trace. */
/** One token a name lookup found (owner, 13 Dec 2026): its mint, symbol, name and liquidity in the matching pools. */
export const TokenMatch = z.object({
  mint: z.string().min(32).max(44),
  shortMint: z.string(),
  symbol: z.string().nullable(),
  name: z.string().nullable(),
  /** Sum of CoinGecko `reserve_in_usd` over the token's pools among the search results (20 pools at most). */
  liquidityUsd: usd,
  pools: z.number().int().positive(),
});
export type TokenMatch = z.infer<typeof TokenMatch>;

/**
 * GET /api/token-search?q=… (owner, 13 Dec 2026): a name, symbol or mint to Solana tokens. `match` is the mint to
 * open at once when one token clearly leads (SPEC 4.9 "Name lookup"), else null; `matches` holds up to 5 tokens by
 * liquidity for a pick list (empty: nothing found).
 */
export const TokenSearchResponse = z.object({
  query: z.string(),
  match: z.string().nullable(),
  matches: z.array(TokenMatch).max(5),
  /** UNIX seconds of the CoinGecko search behind it (kept 15 minutes); null when no call was needed (a mint). */
  searchedAt: unix.nullable(),
});
export type TokenSearchResponse = z.infer<typeof TokenSearchResponse>;

export const ApiError = z.object({
  error: z.enum(["invalid_input", "not_found", "rate_limited", "upstream_unavailable", "internal"]),
  message: z.string(),
  /** Seconds until a rate-limited caller may retry. */
  retryAfter: z.number().int().optional(),
});

export type AuditedLeg = z.infer<typeof AuditedLeg>;
export type AuditedSwap = z.infer<typeof AuditedSwap>;
export type AuditSummary = z.infer<typeof AuditSummary>;
export type DexBreakdownRow = z.infer<typeof DexBreakdownRow>;
export type AuditResponse = z.infer<typeof AuditResponse>;
export type AuditStartResponse = z.infer<typeof AuditStartResponse>;
export type AuditStep = z.infer<typeof AuditStep>;
export type AuditJob = z.infer<typeof AuditJob>;
export type IndexRow = z.infer<typeof IndexRow>;
export type IndexResponse = z.infer<typeof IndexResponse>;
export type IndexToken = z.infer<typeof IndexToken>;
export type PretradePool = z.infer<typeof PretradePool>;
export type PretradeResponse = z.infer<typeof PretradeResponse>;
export type ApiError = z.infer<typeof ApiError>;
