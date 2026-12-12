// Untracked pools that audits have recorded (database reads only), by fee source, with their base token: the
// candidates for the any-token pre-trade fixtures (owner, 12 Dec 2026, late night). Token mints only, no wallet.
import { sql } from "drizzle-orm";
import { closeDb, db } from "@/data/db";

async function main() {
  const rows = await db().execute<{ base_mint: string; symbol: string | null; dex: string; fee_source: string; fee_pct: string | null; reserve_usd: string | null; tracked_pools: number }>(sql`
    select p.base_mint, t.symbol, p.dex, p.fee_source, p.fee_pct::text, p.reserve_usd::text,
           (select count(*)::int from pools q where q.base_mint = p.base_mint and q.tracked) as tracked_pools
    from pools p left join tokens t on t.mint = p.base_mint
    where not p.tracked and p.reserve_usd is not null and p.reserve_usd::numeric > 20000
    order by p.fee_source, p.reserve_usd::numeric desc`);
  const untracked = rows.filter((r) => r.tracked_pools === 0);
  const by = new Map<string, typeof untracked>();
  for (const r of untracked) by.set(`${r.fee_source}/${r.dex}`, [...(by.get(`${r.fee_source}/${r.dex}`) ?? []), r]);
  for (const [k, v] of by) console.log(k, v.length, JSON.stringify(v.slice(0, 4).map((r) => ({ mint: r.base_mint, symbol: r.symbol, fee: r.fee_pct, reserve: Math.round(Number(r.reserve_usd)) }))));
  await closeDb();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
