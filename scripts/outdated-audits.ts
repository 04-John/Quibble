// Wallets whose latest saved audit was made with an earlier method version (SPEC 7.7; owner,
// 12 Dec 2026). Writes the addresses, one a line, to the file given and prints only the count, so
// a workflow can re-run them through the deployed site without the addresses reaching its log.
//
//   node node_modules/tsx/dist/cli.mjs --env-file=.env.local scripts/outdated-audits.ts <out.txt>
import { writeFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { db } from "@/data/db";
import { METHOD_VERSION, UNSTAMPED_METHOD_VERSION } from "@/engine/method-version";

async function main() {
  const out = process.argv[2];
  if (!out) throw new Error("usage: outdated-audits.ts <out.txt>");
  const rows = await db().execute<{ wallet: string; v: number | null }>(
    sql`select wallet, v from (select distinct on (wallet) wallet, (summary->>'methodVersion')::int as v from audits order by wallet, created_at desc) latest`,
  );
  const outdated = rows.filter((r) => (r.v ?? UNSTAMPED_METHOD_VERSION) < METHOD_VERSION).map((r) => r.wallet);
  writeFileSync(out, outdated.join("\n") + (outdated.length ? "\n" : ""));
  console.log(`${rows.length} wallets with a saved audit; ${outdated.length} made with a method version before ${METHOD_VERSION}`);
}

main().then(() => process.exit(0));
