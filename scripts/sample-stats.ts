// The figures the sample-wallet rule reads (owner, 12 Dec 2026), for every wallet's latest saved audit:
// unexplained USD over the judged legs' volume, and how many judged legs and graded swaps are C or worse.
// Read-only. Prints address prefixes only: the workflow log is public.
//   node node_modules/tsx/dist/cli.mjs --env-file=.env.local scripts/sample-stats.ts
import { sql } from "drizzle-orm";
import { savedAudit } from "@/data/audit";
import { db } from "@/data/db";

const BAD = new Set(["C", "D", "F"]);

async function main() {
  const wallets = await db().execute<{ wallet: string }>(sql`select distinct wallet from audits`);
  const now = Math.floor(Date.now() / 1000);
  for (const { wallet } of wallets) {
    // The same reader the site uses, with no age limit: the latest saved audit as the report shows it.
    const r = await savedAudit(wallet, now, null);
    if (!r) continue;
    const judged = r.legs.filter((l) => l.confidence !== "low");
    const volume = judged.reduce((n, l) => n + l.sizeUsd, 0);
    const u = r.summary.totalUnexplainedUsd ?? 0;
    const graded = r.swaps.filter((s) => s.grade);
    console.log(
      JSON.stringify({
        wallet: `${wallet.slice(0, 6)}…`,
        methodVersion: r.methodVersion,
        legs: r.legs.length,
        judged: judged.length,
        judgedVolumeUsd: Math.round(volume * 100) / 100,
        unexplainedUsd: Math.round(u * 1e4) / 1e4,
        bpOfVolume: volume ? Math.round((1e4 * u * 1e3) / volume) / 1e3 : null,
        legsCOrWorse: judged.filter((l) => l.grade && BAD.has(l.grade)).length,
        gradedSwaps: graded.length,
        swapsCOrWorse: graded.filter((s) => BAD.has(s.grade!)).length,
      }),
    );
  }
}

main().then(() => process.exit(0));
