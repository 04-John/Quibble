// Judged share on real wallets (owner, 9 Dec 2026). Audits wallets with the live audit code, and for
// every swap left unjudged records why, how many trades were fetched and usable for the impact fit,
// and which proposed options would clear each "low" reason. A study only: no engine rule changes.
//
//   tsx --env-file=.env.local scripts/judged-share.ts --out file.json [--pick 10] [--verify-fetch] [wallet ...]
//
// --pick n        add n wallets from the database (senders in tracked pools over the last day), mixed by activity
// The audit's deadlines are lifted (30 minutes): this measures the engine's judgement, and swaps cut
// by the deadline are mostly in busy pools, which would bias the shares. A wallet is retried once on an error.
// --verify-fetch  for each "no impact" leg, fetch the pool's 24 hours before the swap again from CoinGecko
//                 and count what exists against what the audit had
//
// The options re-use the engine's own price rule: a trade's reference is passed only the trades of the
// nearest earlier block within the longer age, so `referencePrice` decides as usual; only the 60 s
// age limit changes.
import { writeFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { runAudit } from "../src/data/audit";
import { coingecko, takeCallCounts } from "../src/data/coingecko";
import { toTradeRow } from "../src/data/collector";
import { closeDb, db, recordCalls, schema } from "../src/data/db";
import type { AuditLegInput, LegAudit } from "../src/engine/audit";
import { D, dec } from "../src/engine/decimal";
import { fitPoints, MIN_FIT_TRADES, WIDE_WINDOW_SECONDS } from "../src/engine/impact";
import { type EngineTrade, medianSizeUsd, OVERSIZE_FACTOR, referencePrice, WINDOW_SECONDS } from "../src/engine/reference";
import { base58Encode } from "../src/lib/base58";

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const OUT = opt("--out");
const PICK = Number(opt("--pick") ?? 0);
const VERIFY = args.includes("--verify-fetch");
const given = args.filter((x, i) => !x.startsWith("--") && !["--out", "--pick"].includes(args[i - 1]));
const log = (m: string) => process.stderr.write(`${new Date().toISOString().slice(11, 19)} ${m}\n`);

// ------------------------------------------------------------------ counterfactual price rule

interface Ctx {
  trades: EngineTrade[]; // sorted by time, then block
  feePct: D;
  med: D | null;
}

/** Index of the last trade at or before `ts` (binary search), or −1. */
function lastAtOrBefore(trades: EngineTrade[], ts: number): number {
  let lo = 0;
  let hi = trades.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (trades[m].timestamp <= ts) lo = m + 1;
    else hi = m;
  }
  return lo - 1;
}

/**
 * A reference for a trade at `x` from the nearest earlier block holding a normal-sized trade at most
 * `maxAge` (and at least `minAge`) seconds old, priced by the engine's `referencePrice`.
 * "order" when the block's trades are too far apart and its RPC order would be needed.
 */
function refWithin(c: Ctx, x: { block: number; timestamp: number }, maxAge: number, minAge = 0): { price: D; age: number } | "order" | null {
  const limit = c.med === null ? null : c.med.mul(OVERSIZE_FACTOR);
  let block = -1;
  for (let i = lastAtOrBefore(c.trades, x.timestamp); i >= 0 && c.trades[i].timestamp >= x.timestamp - maxAge; i--) {
    const t = c.trades[i];
    if (t.block >= x.block || x.timestamp - t.timestamp < minAge) continue;
    if (limit !== null && dec(t.sizeUsd).gt(limit)) continue;
    block = t.block;
    break;
  }
  if (block < 0) return null;
  const cands = c.trades.filter((t) => t.block === block);
  const at = Math.max(...cands.map((t) => t.timestamp));
  const r = referencePrice({ swap: { block: x.block, timestamp: at }, feePct: c.feePct, priorTrades: cands, medianSizeUsd: c.med });
  if (r.kind === "prior_trade" || r.kind === "prior_block_median") return { price: r.price, age: x.timestamp - at };
  if (r.kind === "need_block_order") return "order";
  return null;
}

/** Usable fit trades (SPEC 4.4 points with size > 0) over `span` seconds, with references up to `maxAge` old. */
function fitCount(c: Ctx, swap: { block: number; timestamp: number }, span: number, maxAge: number): number {
  let n = 0;
  for (const x of c.trades) {
    if (x.block >= swap.block || x.timestamp < swap.timestamp - span || !dec(x.sizeUsd).gt(0)) continue;
    const r = refWithin(c, x, maxAge);
    if (r && r !== "order") n++;
  }
  return n;
}

// ------------------------------------------------------------------ options

interface Option {
  key: string;
  label: string;
  refAge: number; // seconds: the swap's own reference and each fit trade's
  minFit: number;
  thinMedium: boolean;
}
const OPTIONS: Option[] = [
  { key: "current", label: "current rules", refAge: 60, minFit: MIN_FIT_TRADES, thinMedium: false },
  { key: "ref5", label: "reference up to 5 min, medium", refAge: 300, minFit: MIN_FIT_TRADES, thinMedium: false },
  { key: "ref15", label: "reference up to 15 min, medium", refAge: 900, minFit: MIN_FIT_TRADES, thinMedium: false },
  { key: "ref60", label: "reference up to 60 min, medium", refAge: 3600, minFit: MIN_FIT_TRADES, thinMedium: false },
  { key: "fit10", label: "fit from 10 trades, medium", refAge: 60, minFit: 10, thinMedium: false },
  { key: "thin", label: "thin trading medium, not low", refAge: 60, minFit: MIN_FIT_TRADES, thinMedium: true },
  { key: "ref15+thin", label: "reference 15 min + thin medium", refAge: 900, minFit: MIN_FIT_TRADES, thinMedium: true },
  { key: "ref15+fit10+thin", label: "reference 15 min + fit 10 + thin medium", refAge: 900, minFit: 10, thinMedium: true },
  { key: "ref60+fit10+thin", label: "reference 60 min + fit 10 + thin medium", refAge: 3600, minFit: 10, thinMedium: true },
];

interface LegStudy {
  wallet: string;
  tradeId: string;
  pool: string;
  dex: string;
  sizeUsd: string;
  level: string;
  low: string[];
  feeKnown: boolean;
  referenceKind: string;
  /** Trades the audit held before the swap (earlier blocks), in 6 h and 24 h. */
  held6h: number;
  held24h: number;
  /** Whether the audit held the full 24 hours before the swap. */
  held24hComplete: boolean;
  /** Usable fit trades with today's 60 s reference rule: the engine's own count, and this script's. */
  usable6h: number | null;
  usable24h: number | null;
  usable24hScript: number | null;
  judgedUnder: Record<string, boolean>;
  /** For a "no recent price" leg: age of the newest earlier trade, and of the newest 1-second candle. */
  newestTradeAge?: number | null;
  newestSecondCandleAge?: number | null;
  /** For a judged leg with a fresh reference: |price of the newest trade at least 60 s old within N| − reference, %. */
  drift?: Record<string, number | null>;
  verify?: { exist6h: number; exist24h: number; convertible24h: number; held24h: number; missingTx: number };
}

function study(wallet: string, input: AuditLegInput, leg: LegAudit): LegStudy {
  const t = input.trade;
  const swap = { block: t.block, timestamp: t.timestamp };
  const T = t.timestamp;
  const before = (span: number) => input.poolTrades.filter((x) => x.block < t.block && x.timestamp >= T - span).length;
  const low = leg.confidence.reasons.filter((r) => r.level === "low").map((r) => r.reason as string);
  const feeKnown = leg.fee.feePct !== null;
  const s: LegStudy = {
    wallet,
    tradeId: leg.tradeId,
    pool: leg.poolAddress,
    dex: leg.dex,
    sizeUsd: dec(leg.sizeUsd).toFixed(2),
    level: leg.confidence.level,
    low,
    feeKnown,
    referenceKind: leg.reference.kind,
    held6h: before(WINDOW_SECONDS),
    held24h: before(WIDE_WINDOW_SECONDS),
    held24hComplete: input.tradesFrom <= T - WIDE_WINDOW_SECONDS - 60,
    usable6h: null,
    usable24h: null,
    usable24hScript: null,
    judgedUnder: {},
  };
  if (!feeKnown) {
    for (const o of OPTIONS) s.judgedUnder[o.key] = leg.confidence.level !== "low";
    return s;
  }
  const feePct = dec(leg.fee.feePct!);
  const med = medianSizeUsd({ swap, trades: input.poolTrades });
  const c: Ctx = { trades: [...input.poolTrades].sort((x, y) => x.timestamp - y.timestamp || x.block - y.block), feePct, med };
  const usable = (span: number) => fitPoints({ swap, feePct, trades: input.poolTrades, medianSizeUsd: med, spanSeconds: span }).filter((p) => p.sizeUsd.gt(0)).length;
  s.usable6h = usable(WINDOW_SECONDS);
  s.usable24h = s.held24hComplete ? usable(WIDE_WINDOW_SECONDS) : null;

  const needImpact = low.includes("no_impact");
  if (needImpact && s.held24hComplete) s.usable24hScript = fitCount(c, swap, WIDE_WINDOW_SECONDS, 60);
  const fits = new Map<number, number>();
  const fit24 = (age: number) => {
    if (!fits.has(age)) fits.set(age, fitCount(c, swap, WIDE_WINDOW_SECONDS, age));
    return fits.get(age)!;
  };
  for (const o of OPTIONS) {
    const remains = low.filter((r) => {
      if (r === "no_recent_price") return !(o.refAge > 60 && refWithin(c, swap, o.refAge) !== null);
      if (r === "no_impact") return !(s.held24hComplete && (o.refAge > 60 || o.minFit < MIN_FIT_TRADES) && fit24(o.refAge) >= o.minFit);
      if (r === "thin_recent_trading") return !o.thinMedium;
      return true;
    });
    s.judgedUnder[o.key] = remains.length === 0;
  }

  if (leg.reference.kind === "no_recent_price") {
    const prior = c.trades.filter((x) => x.block < t.block);
    s.newestTradeAge = prior.length ? T - prior[prior.length - 1].timestamp : null;
    const candles = (input.secondCandles ?? []).filter((k) => k.start + 1 <= T);
    s.newestSecondCandleAge = candles.length ? T - Math.max(...candles.map((k) => k.start)) : null;
  }
  const ref = leg.reference;
  if ((ref.kind === "prior_trade" || ref.kind === "prior_block_median") && ref.ageSeconds <= 15) {
    s.drift = {};
    for (const age of [300, 900, 3600]) {
      const r = refWithin(c, swap, age, 60);
      s.drift[age] = r && r !== "order" ? Number(r.price.div(ref.price).minus(1).abs().mul(100).toFixed(4)) : null;
    }
  }
  return s;
}

// ------------------------------------------------------------------ verify fetch

async function verifyFetch(s: LegStudy, input: AuditLegInput): Promise<void> {
  const T = input.trade.timestamp;
  const [pool] = await db().select({ id: schema.pools.id, baseMint: schema.pools.baseMint, quoteMint: schema.pools.quoteMint }).from(schema.pools).where(eq(schema.pools.address, s.pool));
  const raw: Awaited<ReturnType<ReturnType<typeof coingecko>["poolTradesRange"]>>["trades"] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 200; page++) {
    const r = await coingecko().poolTradesRange({ pool: s.pool, from: T - WIDE_WINDOW_SECONDS - 60, to: T, cursor });
    raw.push(...r.trades);
    if (!r.trades.length || !r.nextCursor || r.nextCursor === cursor) break;
    cursor = r.nextCursor;
  }
  const uniq = [...new Map(raw.map((x) => [x.id, x])).values()].filter((x) => x.blockNumber < input.trade.block);
  const inSpan = (span: number) => uniq.filter((x) => x.timestamp >= T - span).length;
  const convertible = uniq.filter((x) => x.timestamp >= T - WIDE_WINDOW_SECONDS && pool && toTradeRow(x, pool) !== null);
  const heldTx = new Set(input.poolTrades.map((x) => x.txHash));
  s.verify = {
    exist6h: inSpan(WINDOW_SECONDS),
    exist24h: inSpan(WIDE_WINDOW_SECONDS),
    convertible24h: convertible.length,
    held24h: s.held24h,
    missingTx: convertible.filter((x) => !heldTx.has(x.txHash)).length,
  };
}

// ------------------------------------------------------------------ wallets

async function pickWallets(n: number): Promise<string[]> {
  const since = Math.floor(Date.now() / 1000) - 86400;
  // Senders in tracked pools over the last day, in activity bands; a few at random from each.
  const bands: [number, number, number][] = [
    [1, 2, Math.ceil(n * 0.3)],
    [3, 15, Math.ceil(n * 0.3)],
    [16, 80, Math.ceil(n * 0.2)],
    [81, 100000, n],
  ];
  const out: string[] = [];
  for (const [lo, hi, k] of bands) {
    const take = Math.min(k, n - out.length);
    if (take <= 0) break;
    const rows = await db().execute<{ sender: Buffer }>(
      sql`select sender from trades t join pools p on p.id = t.pool_id where p.tracked and t.timestamp >= ${since} group by sender having count(*) between ${lo} and ${hi} order by random() limit ${take}`,
    );
    out.push(...rows.map((r) => base58Encode(r.sender)));
  }
  return out;
}

// ------------------------------------------------------------------ main

(async () => {
  if (!OUT) throw new Error("--out file.json is required");
  const wallets = [...given, ...(PICK ? await pickWallets(PICK) : [])];
  log(`wallets: ${wallets.join(" ")}`);
  const results: { wallet: string; ms: number; legsFound: number; legsFailed: number; moreSwaps: boolean; legs: LegStudy[]; error?: string }[] = [];
  const writes: Promise<void>[] = [];
  for (const wallet of wallets) {
    const t0 = Date.now();
    for (let attempt = 1; attempt <= 2; attempt++)
    try {
      const now = Math.floor(Date.now() / 1000);
      const r = await runAudit({ address: wallet, now, keepInputs: true, deadlineMs: 30 * 60_000, onStep: (name, ms, detail) => (ms || name.includes("failed") ? log(`${wallet.slice(0, 6)} ${name} ${Math.round(ms)} ms${name.includes("failed") && detail ? ` ${JSON.stringify(detail)}` : ""}`) : undefined) });
      writes.push(r.writes);
      const byId = new Map(r.inputs.map((i) => [i.trade.id, i]));
      const legs = r.legs.map((l) => study(wallet, byId.get(l.tradeId)!, l));
      if (VERIFY) for (const s of legs.filter((x) => x.low.includes("no_impact"))) await verifyFetch(s, byId.get(s.tradeId)!);
      const n = r.response.notices;
      results.push({ wallet, ms: Date.now() - t0, legsFound: r.legs.length + n.legsFailed, legsFailed: n.legsFailed, moreSwaps: n.moreSwaps, legs });
      log(`${wallet.slice(0, 6)} done: ${legs.length} legs, ${legs.filter((x) => x.level !== "low").length} judged, ${n.legsFailed} failed`);
      break;
    } catch (e) {
      if (attempt === 1) {
        log(`${wallet.slice(0, 6)} error, retrying: ${(e as Error).message.slice(0, 120)}`);
        continue;
      }
      results.push({ wallet, ms: Date.now() - t0, legsFound: 0, legsFailed: 0, moreSwaps: false, legs: [], error: (e as Error).message.slice(0, 200) });
      log(`${wallet.slice(0, 6)} failed: ${(e as Error).message.slice(0, 200)}`);
    }
    writeFileSync(OUT, JSON.stringify(results, null, 1));
  }
  await Promise.allSettled(writes);
  await recordCalls("scripts", takeCallCounts());
  await closeDb();
  log("calls recorded");
})();
