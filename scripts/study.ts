// A short study for the submission (owner, 12 Dec 2026, late night), from data already stored: every
// wallet's latest saved audit and the daily index. Database reads only, no CoinGecko or RPC call.
// Writes the markdown of docs/STUDY.md to the file given; prints nothing that names a wallet.
//
//   node node_modules/tsx/dist/cli.mjs --env-file=.env.local scripts/study.ts <out.md> [--from YYYY-MM-DD --to YYYY-MM-DD]
//
// Definitions, fixed before the figures were read:
// - A "swap" in the report is one pool leg; transactions are counted separately.
// - Fully judged: confidence medium or high (SPEC 4.6). Judged against peers: low, with a peer verdict (4.6).
// - "Paid more than most peers": the peer verdict "Costlier than most peers" (4.5), over judged swaps with a verdict.
// - Extra cost: the unexplained USD of fully judged swaps where it is above zero (the main-driver rule, 12 Dec).
//   Concentration: the share of that extra cost from the costliest 10% of fully judged swaps (rounded up).
// - Costliest single swap: the fully judged leg with the largest unexplained USD.
// - Index tail: the stored daily figures per liquidity tier (index_daily), each day as published; the share
//   graded C or worse is also pooled over the days by trade count (exact, as it is a count ratio); a 90th
//   percentile cannot be pooled from daily figures, so each day's is shown.
import { writeFileSync } from "node:fs";
import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { savedAudit } from "@/data/audit";
import { closeDb, db } from "@/data/db";
import * as schema from "@/data/schema";
import type { AuditResponse } from "@/types/api";

const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const usd = (x: number) => `${x < 0 ? "−" : ""}$${Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (x: number, d = 1) => `${(100 * x).toFixed(d)}%`;
const bp = (p: number) => `${(100 * p).toFixed(1)} bp`;
const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);

async function main() {
  const out = process.argv[2];
  if (!out || out.startsWith("--")) throw new Error("usage: study.ts <out.md> [--from YYYY-MM-DD --to YYYY-MM-DD]");
  const from = arg("--from") ?? "2026-12-05";
  const to = arg("--to") ?? "2026-12-11";
  const now = Math.floor(Date.now() / 1000);

  // Every wallet's latest saved audit, read as the site reads it.
  const wallets = await db().execute<{ wallet: string }>(sql`select distinct wallet from audits order by wallet`);
  const audits: AuditResponse[] = [];
  for (const { wallet } of wallets) {
    const a = await savedAudit(wallet, now, null);
    if (a) audits.push(a);
  }
  const versions = [...new Set(audits.map((a) => a.methodVersion))].sort();
  const withSwaps = audits.filter((a) => a.legs.length > 0);
  const created = audits.map((a) => a.createdAt);
  const windowStart = Math.min(...audits.map((a) => a.window.start));
  const windowEnd = Math.max(...audits.map((a) => a.window.end));

  const legs = audits.flatMap((a) => a.legs);
  const txs = new Set(legs.map((l) => l.txHash)).size;
  const failed = audits.reduce((n, a) => n + a.notices.legsFailed, 0);
  const full = legs.filter((l) => l.confidence !== "low");
  const vsPeers = legs.filter((l) => l.confidence === "low" && l.peerVerdict);
  const judged = [...full, ...vsPeers];
  const withVerdict = judged.filter((l) => l.peerVerdict);
  const costlier = withVerdict.filter((l) => l.peerVerdict!.band === "costlier");
  const cheaper = withVerdict.filter((l) => l.peerVerdict!.band === "cheaper");

  const priced = full.filter((l) => l.unexplainedUsd !== null);
  const net = priced.reduce((n, l) => n + l.unexplainedUsd!, 0);
  const extra = priced.filter((l) => l.unexplainedUsd! > 0);
  const extraTotal = extra.reduce((n, l) => n + l.unexplainedUsd!, 0);
  const byCost = [...priced].sort((a, b) => b.unexplainedUsd! - a.unexplainedUsd!);
  const top = byCost.slice(0, Math.ceil(priced.length / 10));
  const topExtra = top.filter((l) => l.unexplainedUsd! > 0).reduce((n, l) => n + l.unexplainedUsd!, 0);
  const worst = byCost[0];
  const graded = full.filter((l) => l.grade);
  const cOrWorse = graded.filter((l) => l.grade === "C" || l.grade === "D" || l.grade === "F");

  // Index tail by liquidity tier, as stored per day.
  const d = schema.indexDaily;
  const rows = await db()
    .select()
    .from(d)
    .where(and(eq(d.groupType, "tier"), gte(d.date, from), lte(d.date, to)))
    .orderBy(asc(d.groupValue), asc(d.date));
  const tiers = [...new Set(rows.map((r) => r.groupValue))].sort();
  const days = [...new Set(rows.map((r) => r.date))].sort();

  const md: string[] = [];
  md.push(
    `# A short study of what Solana swaps cost`,
    ``,
    `Every figure below is printed by \`scripts/study.ts\` from the database: each wallet's latest saved audit, read as the site reads it, and the daily index (\`index_daily\`). No figure was typed by hand or adjusted. Run ${new Date(now * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC by \`.github/workflows/db-report.yml\`.`,
    ``,
    `## The sample`,
    ``,
    `- **Wallets:** every wallet with a saved audit, ${audits.length} in all; ${withSwaps.length} had swaps in their window and ${audits.length - withSwaps.length} had none. They are the wallets audited on the live site so far (benchmark wallets chosen from active traders in the tracked pools, the samples, and visitors' audits), not a random sample of Solana wallets.`,
    `- **Method version:** ${versions.join(", ")}. **Audits made:** ${day(Math.min(...created)) === day(Math.max(...created)) ? `on ${day(Math.min(...created))}` : `${day(Math.min(...created))} to ${day(Math.max(...created))}`} UTC, each covering up to the 100 most recent swaps in the 30 days before it (swaps from ${day(windowStart)} to ${day(windowEnd)}).`,
    `- **Index:** the tracked pools' daily index for ${days[0] ?? from} to ${days[days.length - 1] ?? to} (UTC), as published on /costs.`,
    ``,
    `## Wallet audits`,
    ``,
    `| | Count | Share |`,
    `| --- | --- | --- |`,
    `| Swaps audited (one per pool leg) | ${legs.length.toLocaleString("en-US")} in ${txs.toLocaleString("en-US")} transactions | |`,
    `| Fully judged | ${full.length.toLocaleString("en-US")} | ${pct(full.length / legs.length)} |`,
    `| Judged against peers only | ${vsPeers.length.toLocaleString("en-US")} | ${pct(vsPeers.length / legs.length)} |`,
    `| Judged, either way | ${judged.length.toLocaleString("en-US")} | ${pct(judged.length / legs.length)} |`,
    `| Not judged | ${(legs.length - judged.length).toLocaleString("en-US")} | ${pct((legs.length - judged.length) / legs.length)} |`,
    ``,
    `${failed} swaps could not be measured and are not counted above.`,
    ``,
    `**Against peers in the same pool.** Of the ${withVerdict.length.toLocaleString("en-US")} judged swaps with a peer verdict (same pool and side, half to double the size, within 30 minutes or 2 hours), ${costlier.length.toLocaleString("en-US")} (${pct(costlier.length / withVerdict.length)}) paid more than most of their peers and ${cheaper.length.toLocaleString("en-US")} (${pct(cheaper.length / withVerdict.length)}) paid less; the rest were in line.`,
    ``,
    `**Grades.** Of ${graded.length.toLocaleString("en-US")} graded swaps, ${cOrWorse.length.toLocaleString("en-US")} (${pct(cOrWorse.length / graded.length)}) were graded C or worse (more than 0.50% beyond the fee and expected impact).`,
    ``,
    `**Cost beyond fees and impact.** Over the ${priced.length.toLocaleString("en-US")} fully judged swaps, the unexplained cost sums to ${usd(net)} net. The swaps that cost extra add up to ${usd(extraTotal)}, from ${extra.length.toLocaleString("en-US")} swaps; the costliest 10% of fully judged swaps (${top.length}) account for ${usd(topExtra)} of it, ${extraTotal > 0 ? pct(topExtra / extraTotal) : "–"}.`,
    ``,
  );
  if (worst && worst.unexplainedUsd! > 0)
    md.push(
      `**The costliest single swap** beyond fees and impact: a ${worst.side} of ${usd(worst.sizeUsd)} in ${worst.poolName ?? "an unnamed pool"} (${worst.dex}) on ${day(worst.timestamp)}, ${usd(worst.unexplainedUsd!)} unexplained (${pct(worst.unexplainedPct! / 100, 2)} of its size; fee ${worst.feePct === null ? "unknown" : pct(worst.feePct / 100, 2)}, expected impact ${worst.expectedImpactPct === null ? "–" : pct(worst.expectedImpactPct / 100, 2)}), graded ${worst.grade}, transaction \`${worst.txHash.slice(0, 8)}…\`.`,
      ``,
    );
  md.push(
    `## The index: how far the costly tail reaches, by liquidity tier`,
    ``,
    `Index trades are the tracked pools' trades judged medium or high (SPEC 4.9). Tier 1 is the busiest pools, tier 3 the quietest. The 90th percentile is of the unexplained cost, in basis points (1 bp = 0.01%).`,
    ``,
    `| Tier | Index trades | Graded C or worse, pooled | 90th percentile by day |`,
    `| --- | --- | --- | --- |`,
  );
  for (const t of tiers) {
    const r = rows.filter((x) => x.groupValue === t);
    const n = r.reduce((s, x) => s + x.tradeCount, 0);
    const c = r.reduce((s, x) => s + (x.shareCOrWorse === null ? 0 : Number(x.shareCOrWorse) * x.tradeCount), 0);
    const p90s = r.map((x) => (x.p90UnexplainedPct === null ? "–" : bp(Number(x.p90UnexplainedPct)))).join(", ");
    md.push(`| ${t} | ${n.toLocaleString("en-US")} | ${pct(c / n, 2)} | ${p90s} |`);
  }
  md.push(``, `Days, in order: ${days.join(", ")}.`, ``);
  writeFileSync(out, md.join("\n"));
  console.log(md.join("\n"));
  await closeDb();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
