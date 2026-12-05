// Propose pools to add once storage allows (owner, 5 Dec 2026, point 6): the
// high-volume pools the per-tier trade ceilings left out. Same rules as
// scripts/select-pools-rules.ts except the ceilings; nothing is added here.
//   tsx --env-file=.env.local scripts/propose-additions.ts
import { readFileSync, writeFileSync } from "node:fs";
import { createClient, takeCallCounts, type Pool, type TokenMeta } from "../src/data/coingecko";
import { createRateLimiter } from "../src/data/ratelimit";
import { closeDb, recordCalls } from "../src/data/db";
import { imitationPair, RULES } from "./select-pools-rules";

const OUT = "data/pool-selection/additions.json";
const BANDS = [
  { tier: 1, volMin: 1_000_000, volMax: undefined },
  { tier: 2, volMin: 100_000, volMax: 1_000_000 },
] as const;
const PAGES = 5;

async function main() {
  const client = createClient({ apiKey: process.env.COINGECKO_API_KEY!, limiter: createRateLimiter({ maxPerWindow: 60, windowMs: 60_000 }) });
  const tracked = new Set((JSON.parse(readFileSync("src/data/tracked-pools.json", "utf8")).pools as { address: string }[]).map((p) => p.address));
  const now = Math.floor(Date.now() / 1000);
  const rows: Record<string, unknown>[] = [];
  const dropped: Record<string, number> = {};
  const drop = (why: string) => (dropped[why] = (dropped[why] ?? 0) + 1);
  for (const b of BANDS) {
    for (let page = 1; page <= PAGES; page++) {
      const r = await client.megafilter({
        params: { sort: "h24_volume_usd_desc", tx_count_min: RULES.minTx24h, tx_count_duration: "24h", h24_volume_usd_min: b.volMin, h24_volume_usd_max: b.volMax, page },
      });
      const sym = new Map<string, TokenMeta>(r.tokens.map((t) => [t.mint, t]));
      for (const p of r.pools as Pool[]) {
        if (tracked.has(p.address)) continue;
        if (!p.txCount24h || p.txCount24h <= RULES.maxTx24h[b.tier]) { drop("under the ceiling (already considered)"); continue; }
        if (!p.createdAt || now - p.createdAt < RULES.minAgeDays * 86400) { drop("younger than 14 days"); continue; }
        if (!RULES.feePathDexes.includes(p.dex)) { drop(`DEX ${p.dex}`); continue; }
        const bs = sym.get(p.baseMint)?.symbol ?? null, qs = sym.get(p.quoteMint)?.symbol ?? null;
        if (imitationPair(bs, qs)) { drop("imitation pair"); continue; }
        const perTrader = p.uniqueTraders24h ? p.txCount24h / p.uniqueTraders24h : null;
        if (perTrader !== null && perTrader > RULES.maxTradesPerTrader) { drop("implausible trades per trader"); continue; }
        rows.push({ address: p.address, name: p.name, dex: p.dex, tier: b.tier, baseMint: p.baseMint, quoteMint: p.quoteMint, txCount24h: p.txCount24h, uniqueTraders24h: p.uniqueTraders24h, tradesPerTrader: perTrader && Number(perTrader.toFixed(2)), volumeUsd24h: p.volumeUsd24h?.toFixed(0), createdAt: p.createdAt });
      }
      if (r.pools.length < 20) break;
    }
  }
  rows.sort((a, b) => Number(b.volumeUsd24h) - Number(a.volumeUsd24h));
  writeFileSync(OUT, JSON.stringify({ _meta: { fetched_at: new Date(now * 1000).toISOString(), bands: BANDS, pages_per_band: PAGES, note: "Megafilter, sorted by 24h volume, no trade ceiling. Real data." }, dropped, candidates: rows }, null, 1) + "\n");
  console.log(`${rows.length} candidates; dropped ${JSON.stringify(dropped)}`);
  await recordCalls("propose-additions", takeCallCounts());
  await closeDb();
}
main().catch((e) => { console.error(e); process.exit(1); });
