// Untracked tokens that audits have recorded (database reads only), by kind: candidates for the any-token
// pre-trade fixtures and live checks (owner, 12 and 13 Dec 2026). Token mints only, never a wallet.
import { sql } from "drizzle-orm";
import { closeDb, db } from "@/data/db";

async function main() {
  // Base tokens with no tracked pool, each with its untracked pools' DEXes and largest liquidity.
  const result = await db().execute<{ base_mint: string; symbol: string | null; dexes: string; pools: number; top_reserve: string | null; transfer_fee_bps: number | null }>(sql`
    select p.base_mint, t.symbol, string_agg(distinct p.dex, ',' order by p.dex) as dexes, count(*)::int as pools,
           max(p.reserve_usd::numeric)::text as top_reserve, t.transfer_fee_bps
    from pools p left join tokens t on t.mint = p.base_mint
    where not p.tracked and not exists (select 1 from pools q where q.base_mint = p.base_mint and q.tracked)
    group by p.base_mint, t.symbol, t.transfer_fee_bps
    order by max(p.reserve_usd::numeric) desc nulls last`);
  const rows = [...result];
  const show = (label: string, xs: typeof rows) =>
    console.log(label, xs.length, JSON.stringify(xs.slice(0, 6).map((r) => ({ mint: r.base_mint, symbol: r.symbol, dexes: r.dexes, reserve: r.top_reserve === null ? null : Math.round(Number(r.top_reserve)), tfBps: r.transfer_fee_bps }))));
  show("pump-fun:", rows.filter((r) => r.dexes.split(",").includes("pump-fun")));
  show("pumpswap-only:", rows.filter((r) => r.dexes === "pumpswap"));
  show("meteora-only:", rows.filter((r) => r.dexes.split(",").every((d) => d.startsWith("meteora"))));
  show("raydium-only:", rows.filter((r) => r.dexes.split(",").every((d) => d.startsWith("raydium"))));
  show("transfer-fee:", rows.filter((r) => (r.transfer_fee_bps ?? 0) > 0));
  show("largest:", rows);
  const dexCounts = await db().execute<{ dex: string; n: number }>(sql`select dex, count(*)::int as n from pools where not tracked group by dex order by n desc`);
  console.log("untracked pools by dex:", JSON.stringify(dexCounts));
  await closeDb();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
