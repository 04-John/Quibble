// The rules that turn the megafilter snapshot into the tracked list (SPEC 7.3).
// Kept apart from the fetch so the choice can be re-run offline and reviewed.

import type { Candidate } from "./select-pools";

export const RULES = {
  /** Only pools at least this old: the 14-day backfill then covers the whole window, and the pool has survived. */
  minAgeDays: 14,
  /** Trades a day, floor: keeps the 6-hour impact fit (20 trades) and the 60-minute rule (5 trades) usable (SPEC 4.4, 4.6). */
  minTx24h: 200,
  /**
   * Trades a day, ceiling per tier. Set on 5 Dec 2026 for the 1 GB free tier; the owner has since
   * moved to a paid plan, and pools above these ceilings are proposed separately after the backfill.
   */
  maxTx24h: { 1: 3000, 2: 1000, 3: 500 } as Record<number, number>,
  /** Pools per tier, at most. Tier = 24-hour USD volume band: 1 is $1M+, 2 is $100k-$1M, 3 is $10k-$100k. */
  quota: { 1: 20, 2: 65, 3: 65 } as Record<number, number>,
  /** No DEX takes more than this share of a tier's quota, so the index compares DEXes. */
  dexShare: 0.4,
  /**
   * DEXes with a fee path in SPEC 4.4 (pool record, name, on-chain read or a fixed program fee).
   * PumpSwap is left out until its fee rules are checked in Phase 3 (owner, 5 Dec 2026).
   */
  feePathDexes: ["orca", "raydium", "raydium-clmm", "meteora", "meteora-damm-v2"],
  /** Every pool is polled every 15 minutes, so the database can scale to zero between runs (owner, 5 Dec 2026). */
  pollMinutes: 15,
  /**
   * Imitation pairs (owner, 5 Dec 2026): a pool is excluded when its two token symbols are the
   * same or near-identical (one contains the other, after dropping a lowercase wrapper prefix or
   * suffix such as the w in wNEAR or the x in NVDAx). Not applied when the shared part is a major
   * asset, so liquid-staking and wrapped pairs such as bSOL / mSOL or xBTC / WBTC stay.
   */
  majorSymbols: ["sol", "usdc", "usdt", "usd", "btc", "eth"],
  /** Trades per unique trader in 24 hours above which a pool's activity is treated as implausible (wash trading). */
  /**
   * Proposed 5 Dec 2026 from the 90 tracked pools: median 4.2, 90th percentile 10.2; busy pools
   * with arbitrage bots (SOL / USDC, MET / SOL) sit near 10. Twice that is treated as implausible.
   */
  maxTradesPerTrader: 20,
  /** Measured on this database, 5 Dec 2026: 200 B heap + 116 B index per trade after REINDEX, 195 B index before. */
  bytesPerTrade: 400,
};

export interface TrackedEntry {
  address: string;
  name: string | null;
  dex: string;
  baseMint: string;
  quoteMint: string;
  baseSymbol: string | null;
  quoteSymbol: string | null;
  tier: number;
  pollMinutes: number;
  snapshot: { txCount24h: number; volumeUsd24h: string; createdAt: number | null; uniqueTraders24h: number | null };
}

/** Symbol forms compared by the imitation rule: lowercase alphanumerics, with and without a lowercase wrapper prefix or suffix. */
function symbolForms(symbol: string): string[] {
  const forms = new Set<string>();
  const clean = symbol.replace(/[^A-Za-z0-9]/g, "");
  forms.add(clean.toLowerCase());
  const pre = clean.match(/^[a-z]{1,4}(?=[A-Z0-9])/);
  const core = pre ? clean.slice(pre[0].length) : clean;
  forms.add(core.toLowerCase());
  const suf = core.match(/(?<=[A-Z0-9])[a-z]{1,2}$/);
  if (suf) forms.add(core.slice(0, -suf[0].length).toLowerCase());
  return [...forms].filter((f) => f.length > 0);
}

/** True when two symbols are the same or near-identical (see RULES.majorSymbols). Returns the shared form, or null. */
export function imitationPair(a: string | null, b: string | null): string | null {
  if (!a || !b) return null;
  for (const x of symbolForms(a)) {
    for (const y of symbolForms(b)) {
      const [short, long] = x.length <= y.length ? [x, y] : [y, x];
      if (RULES.majorSymbols.includes(short)) continue;
      if (short === long || (short.length >= 3 && long.includes(short))) return short;
    }
  }
  return null;
}

export interface Exclusion {
  address: string;
  name: string | null;
  dex: string;
  tier: number;
  reason: string;
}

export function choose(candidates: Candidate[], snapshotTime: number) {
  const pools: TrackedEntry[] = [];
  const excluded: Record<string, number> = {};
  /** Pools that would otherwise have been eligible but were removed by the imitation or trader rules. */
  const quality: Exclusion[] = [];
  const skip = (why: string) => (excluded[why] = (excluded[why] ?? 0) + 1);

  for (const tier of [1, 2, 3]) {
    const eligible = candidates
      .filter((c) => {
        if (c.band !== tier) return false;
        if (c.txCount24h === null || c.volumeUsd24h === null) return skip("missing activity"), false;
        if (c.createdAt === null || snapshotTime - c.createdAt < RULES.minAgeDays * 86400) return skip(`younger than ${RULES.minAgeDays} days`), false;
        if (c.txCount24h < RULES.minTx24h) return skip("too few trades"), false;
        if (c.txCount24h > RULES.maxTx24h[tier]) return skip("too many trades for the tier ceiling"), false;
        if (!RULES.feePathDexes.includes(c.dex)) return skip(c.dex === "pumpswap" ? "PumpSwap (fee rules unchecked)" : "DEX without a fee path"), false;
        return true;
      })
      // Rank by 24-hour volume, then by trade count.
      .sort((a, b) => Number(b.volumeUsd24h) - Number(a.volumeUsd24h) || (b.txCount24h ?? 0) - (a.txCount24h ?? 0));

    const perDex: Record<string, number> = {};
    const dexCap = Math.ceil(RULES.dexShare * RULES.quota[tier]);
    let taken = 0;
    for (const c of eligible) {
      if (taken >= RULES.quota[tier]) break;
      const n = perDex[c.dex] ?? 0;
      if (n >= dexCap) continue;
      const shared = imitationPair(c.baseSymbol, c.quoteSymbol);
      if (shared) {
        skip("imitation pair");
        quality.push({ address: c.address, name: c.name, dex: c.dex, tier, reason: `symbols ${c.baseSymbol} / ${c.quoteSymbol} share "${shared}"` });
        continue;
      }
      const perTrader = c.tradesPerTrader ?? null;
      if (RULES.maxTradesPerTrader > 0 && perTrader !== null && perTrader > RULES.maxTradesPerTrader) {
        skip("implausible trades per trader");
        quality.push({ address: c.address, name: c.name, dex: c.dex, tier, reason: `${perTrader.toFixed(1)} trades per unique trader in 24 hours (${c.tradersSource})` });
        continue;
      }
      perDex[c.dex] = n + 1;
      taken++;
      pools.push({
        address: c.address,
        name: c.name,
        dex: c.dex,
        baseMint: c.baseMint,
        quoteMint: c.quoteMint,
        baseSymbol: c.baseSymbol,
        quoteSymbol: c.quoteSymbol,
        tier,
        pollMinutes: RULES.pollMinutes,
        snapshot: { txCount24h: c.txCount24h!, volumeUsd24h: c.volumeUsd24h!, createdAt: c.createdAt, uniqueTraders24h: c.uniqueTraders24h ?? null },
      });
    }
  }

  const meta = { chosen_at: new Date(snapshotTime * 1000).toISOString(), rules: RULES, totals: budget(pools), excluded, quality_exclusions: quality };
  const lines: string[] = [];
  for (const t of [1, 2, 3]) {
    const tp = pools.filter((p) => p.tier === t);
    const dex: Record<string, number> = {};
    for (const p of tp) dex[p.dex] = (dex[p.dex] ?? 0) + 1;
    lines.push(`tier ${t}: ${tp.length} pools, ${tp.reduce((n, p) => n + p.snapshot.txCount24h, 0)} trades/day, ${JSON.stringify(dex)}`);
  }
  const report = [JSON.stringify(meta.totals, null, 1), ...lines, `excluded: ${JSON.stringify(excluded)}`].join("\n");
  return { pools, meta, report };
}

/** Projected trades, calls and storage for a set of pools (SPEC 7.8, 11), from their snapshot 24-hour counts. */
export function budget(pools: { pollMinutes: number; snapshot: { txCount24h: number } }[]) {
  const tradesPerDay = pools.reduce((n, p) => n + p.snapshot.txCount24h, 0);
  const pollCalls = pools.reduce((n, p) => {
    const polls = (24 * 60) / p.pollMinutes;
    return n + polls * Math.max(1, Math.ceil(p.snapshot.txCount24h / polls / 300));
  }, 0);
  const refreshCalls = pools.length * 24; // hourly fee and reserve refresh, one call per pool
  const backfillCalls = pools.reduce((n, p) => n + Math.ceil((p.snapshot.txCount24h * 14) / 300) + 56, 0); // pages + a partial page per 6-hour window
  const gb = (rows: number) => Number(((rows * RULES.bytesPerTrade) / 1e9).toFixed(2));
  return {
    pools: pools.length,
    tradesPerDay,
    collectorCallsPerDay: pollCalls + refreshCalls,
    backfillCalls,
    storageGb: { backfill14d: gb(tradesPerDay * 14), perDay: gb(tradesPerDay), "22 Dec (31 days)": gb(tradesPerDay * 31) },
  };
}
