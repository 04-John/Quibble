// Choose the tracked pools (SPEC 7.3, BUILD_CHECKLIST Phase 2).
//
//   tsx --env-file=.env.local scripts/select-pools.ts fetch    # megafilter -> data/pool-selection/candidates.json
//   tsx --env-file=.env.local scripts/select-pools.ts choose   # candidates -> src/data/tracked-pools.json
//
// Pools are chosen by 24-hour volume and transaction count, never by reserve
// (SPEC 13: reserve figures are unreliable). The snapshot is committed so the
// choice can be re-derived.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { coingecko, takeCallCounts, type Pool, type TokenMeta } from "../src/data/coingecko";
import { closeDb, recordCalls } from "../src/data/db";

const SNAPSHOT = "data/pool-selection/candidates.json";
const OUT = "src/data/tracked-pools.json";
const TRADERS = "data/pool-selection/fee-coverage.json";
const APPROVED = "data/pool-selection/approved-additions.json";

/**
 * Volume bands queried (24-hour USD volume); the band is the pool's liquidity
 * tier. Tier 3 is split in two so the volume sort does not stop at its top.
 */
const BANDS = [
  { tier: 1, volMin: 1_000_000, volMax: undefined },
  { tier: 2, volMin: 100_000, volMax: 1_000_000 },
  { tier: 3, volMin: 40_000, volMax: 100_000 },
  { tier: 3, volMin: 10_000, volMax: 40_000 },
] as const;
/** Trades a day. The floor keeps the 6-hour impact fit and the 60-minute rule (SPEC 4.4, 4.6) usable; the ceiling is the storage limit. */
const TX_MIN = 200;
const TX_MAX = 3000;
const PAGES = 40;

interface Candidate {
  address: string;
  name: string | null;
  dex: string;
  baseMint: string;
  quoteMint: string;
  baseSymbol: string | null;
  quoteSymbol: string | null;
  createdAt: number | null;
  txCount24h: number | null;
  txCount1h: number | null;
  volumeUsd24h: string | null;
  band: number;
  uniqueTraders24h?: number | null;
  /** 24-hour trades per unique trader, from the same response as the trader count. */
  tradesPerTrader?: number | null;
  tradersSource?: string;
}

async function fetchCandidates() {
  const cg = coingecko();
  const seen = new Map<string, Candidate>();
  for (const b of BANDS) {
    for (let page = 1; page <= PAGES; page++) {
      const r = await cg.megafilter({
        params: {
          sort: "h24_volume_usd_desc",
          tx_count_min: TX_MIN,
          tx_count_max: TX_MAX,
          tx_count_duration: "24h",
          h24_volume_usd_min: b.volMin,
          h24_volume_usd_max: b.volMax,
          page,
        },
      });
      const sym = new Map<string, TokenMeta>(r.tokens.map((t) => [t.mint, t]));
      for (const p of r.pools as Pool[]) {
        if (seen.has(p.address)) continue;
        seen.set(p.address, {
          address: p.address,
          name: p.name,
          dex: p.dex,
          baseMint: p.baseMint,
          quoteMint: p.quoteMint,
          baseSymbol: sym.get(p.baseMint)?.symbol ?? null,
          quoteSymbol: sym.get(p.quoteMint)?.symbol ?? null,
          createdAt: p.createdAt,
          txCount24h: p.txCount24h,
          txCount1h: p.txCount1h,
          volumeUsd24h: p.volumeUsd24h?.toFixed(2) ?? null,
          band: b.tier,
          uniqueTraders24h: p.uniqueTraders24h,
          tradesPerTrader: p.txCount24h && p.uniqueTraders24h ? p.txCount24h / p.uniqueTraders24h : null,
          tradersSource: "megafilter snapshot",
        });
      }
      console.log(`band ${b.tier} (${b.volMin}+) page ${page}: ${r.pools.length} pools (total ${seen.size})`);
      if (r.pools.length < 20) break;
    }
  }
  mkdirSync("data/pool-selection", { recursive: true });
  const doc = {
    _meta: {
      fetched_at: new Date().toISOString(),
      source: "/onchain/pools/megafilter?networks=solana, sorted h24_volume_usd_desc",
      filters: { tx_count_min: TX_MIN, tx_count_max: TX_MAX, tx_count_duration: "24h", bands: BANDS, pages_per_band: PAGES },
      note: "Snapshot of CoinGecko megafilter results used to choose the tracked pools. Real data.",
    },
    candidates: [...seen.values()],
  };
  writeFileSync(SNAPSHOT, JSON.stringify(doc, null, 1) + "\n");
  console.log(`saved ${seen.size} candidates to ${SNAPSHOT}`);
  await recordCalls("select-pools", takeCallCounts());
}

async function main() {
  const step = process.argv[2];
  if (step === "fetch") await fetchCandidates();
  else if (step === "choose") {
    const { choose } = await import("./select-pools-rules");
    const doc = JSON.parse(readFileSync(SNAPSHOT, "utf8"));
    // The 5 Dec snapshot predates trader counts; join them from the pool records
    // fetched by scripts/fee-coverage.ts (same response for trades and traders).
    if (existsSync(TRADERS)) {
      const t = JSON.parse(readFileSync(TRADERS, "utf8"));
      const by = new Map<string, { trades_per_trader: number | null; unique_traders24h: number | null }>(t.pools.map((p: { address: string }) => [p.address, p]));
      for (const c of doc.candidates as Candidate[]) {
        const r = by.get(c.address);
        if (r && c.tradesPerTrader == null) {
          c.uniqueTraders24h = r.unique_traders24h;
          c.tradesPerTrader = r.trades_per_trader;
          c.tradersSource = `pool record ${t._meta.fetched_at}`;
        }
      }
    }
    const result = choose(doc.candidates as Candidate[], Math.floor(Date.parse(doc._meta.fetched_at) / 1000));
    // Owner-approved additions beyond the tier ceilings (docs/pool-additions.md), appended as listed.
    const approved = existsSync(APPROVED) ? JSON.parse(readFileSync(APPROVED, "utf8")) : null;
    const chosen = new Set(result.pools.map((p: { address: string }) => p.address));
    const extra = approved ? (approved.pools as { address: string }[]).filter((p) => !chosen.has(p.address)).map((p: { address: string; additionsRank?: number }) => {
          const entry = { ...p };
          delete entry.additionsRank;
          return entry;
        }) : [];
    const additions = approved ? { file: APPROVED, approved_at: approved._meta.approved_at, pools: extra.length } : undefined;
    writeFileSync(OUT, JSON.stringify({ _meta: { ...result.meta, snapshot: SNAPSHOT, snapshot_fetched_at: doc._meta.fetched_at, additions }, pools: [...result.pools, ...extra] }, null, 1) + "\n");
    console.log(result.report);
    if (approved) console.log(`approved additions: ${extra.length} pools from ${APPROVED}`);
  } else {
    console.error("usage: select-pools.ts fetch|choose");
    process.exit(1);
  }
  await closeDb();
}

export type { Candidate };

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
