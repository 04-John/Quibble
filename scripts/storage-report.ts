// Read-only storage report (owner, 12 Dec 2026: project the database size to 22 Dec). Prints the database
// size, each table's size and rows, tracked-pool trades per day by trade time, and trades that audits fetched
// for untracked pools per fetch day (from pool_ranges.fetched_at). Changes nothing. Run on GitHub Actions
// (.github/workflows/db-report.yml): the owner's machine cannot reach the database.
import { sql } from "drizzle-orm";
import { closeDb, db } from "../src/data/db";

const gb = (b: number) => (b / 1e9).toFixed(3);
const iso = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10);

async function main() {
  const [size] = await db().execute<{ bytes: string }>(sql`select pg_database_size(current_database())::text as bytes`);
  console.log(`database ${gb(Number(size.bytes))} GB`);
  const tables = await db().execute<{ t: string; total: string; heap: string; idx: string; rows: string; dead: string }>(sql`
    select c.relname t, pg_total_relation_size(c.oid)::text total, pg_relation_size(c.oid)::text heap, pg_indexes_size(c.oid)::text idx,
      greatest(c.reltuples, 0)::bigint::text rows, coalesce(s.n_dead_tup, 0)::text dead
    from pg_class c join pg_namespace n on n.oid = c.relnamespace left join pg_stat_user_tables s on s.relid = c.oid
    where n.nspname = 'public' and c.relkind = 'r' order by pg_total_relation_size(c.oid) desc`);
  for (const r of tables) console.log(`table ${r.t}: ${gb(Number(r.total))} GB (heap ${gb(Number(r.heap))}, indexes ${gb(Number(r.idx))}), ~${r.rows} rows, ${r.dead} dead`);
  const trades = tables.find((r) => r.t === "trades")!;
  const [n] = await db().execute<{ tracked: string; untracked: string }>(sql`
    select count(*) filter (where p.tracked)::text tracked, count(*) filter (where not p.tracked)::text untracked
    from trades t join pools p on p.id = t.pool_id`);
  const total = Number(n.tracked) + Number(n.untracked);
  console.log(`trades: ${total} (tracked pools ${n.tracked}, untracked ${n.untracked}); ${(Number(trades.total) / total).toFixed(0)} bytes a row with indexes`);
  const daily = await db().execute<{ day: number; n: string }>(sql`
    select (t.timestamp / 86400)::int as day, count(*)::text n
    from trades t where t.pool_id in (select id from pools where tracked) group by 1 order by 1`);
  console.log("tracked-pool trades by trade day: " + daily.map((r) => `${iso(r.day)} ${r.n}`).join(", "));
  const fetched = await db().execute<{ day: number; ranges: string; pools: string; n: string }>(sql`
    select (r.fetched_at / 86400)::int as day, count(*)::text ranges, count(distinct r.pool_id)::text pools,
      sum((select count(*) from trades t where t.pool_id = r.pool_id and t.timestamp between r.from_ts and r.to_ts))::text n
    from pool_ranges r join pools p on p.id = r.pool_id where not p.tracked group by 1 order by 1`);
  console.log("untracked-pool trades by fetch day (ranges, pools, trades): " + fetched.map((r) => `${iso(r.day)} ${r.ranges}/${r.pools}/${r.n}`).join(", "));
  const jobs = await db().execute<{ day: number; jobs: string; wallets: string }>(sql`
    select (started_at / 86400)::int as day, count(*)::text jobs, count(distinct wallet)::text wallets
    from audit_jobs group by 1 order by 1`);
  console.log("audit jobs by start day (jobs, wallets): " + jobs.map((r) => `${iso(r.day)} ${r.jobs}/${r.wallets}`).join(", "));
  const [old] = await db().execute<{ n21: string; n14: string; u: string }>(sql`
    select count(*) filter (where t.timestamp < extract(epoch from now())::int - 21 * 86400)::text n21,
      count(*) filter (where t.timestamp < extract(epoch from now())::int - 14 * 86400)::text n14,
      count(*) filter (where not p.tracked and t.timestamp < extract(epoch from now())::int - 7 * 86400)::text u
    from trades t join pools p on p.id = t.pool_id`);
  console.log(`trades older than 21 days: ${old.n21}; older than 14 days: ${old.n14}; untracked-pool trades older than 7 days: ${old.u}`);
  // Jobs not done, and lane B's accidental GW9u audit (12 Dec): status, runs, last update and what it fetched.
  const open = await db().execute<{ id: string; status: string; runs: number; updated: number; t: Record<string, unknown> | null }>(sql`
    select id, status, runs, updated_at updated, timings t from audit_jobs where status not in ('done', 'failed') or id like 'a885fbc9%' order by started_at`);
  for (const j of open) {
    const t = j.t ?? {};
    const pick = Object.fromEntries(["walletPages", "poolRecordCalls", "apiTradePages", "candleCalls", "blockCalls", "rpcCalls"].filter((k) => k in t).map((k) => [k, t[k]]));
    console.log(`job ${j.id.slice(0, 8)}: ${j.status}, runs ${j.runs}, updated ${new Date(j.updated * 1000).toISOString()}, ${JSON.stringify(pick)}`);
  }
  await closeDb();
}
main().catch((e) => {
  // The query and its cause (never the connection string).
  const cause = e instanceof Error && e.cause instanceof Error ? e.cause.message : "";
  console.error(e instanceof Error ? e.message.slice(0, 300) : e, cause.slice(0, 300));
  process.exit(1);
});
