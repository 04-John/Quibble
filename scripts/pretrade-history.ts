// A tracked pool's pre-trade figures as they would have read at past times (owner, 12 Dec 2026, late night:
// a 2.50% impact at $1,000 was seen on the 0.20% Meteora SOL/USDC pool). Database reads only; the same
// reader /api/pretrade uses, with `now` set to each hour.
//   node node_modules/tsx/dist/cli.mjs --env-file=.env.local scripts/pretrade-history.ts <mint> <pool prefix> <size USD> <from unix> <to unix> [step s]
import { closeDb } from "@/data/db";
import { readPretrade } from "@/data/pretrade-read";

async function main() {
  const [mint, prefix, size, from, to, step] = process.argv.slice(2);
  for (let t = Number(from); t <= Number(to); t += Number(step ?? 3600)) {
    const r = await readPretrade({ mint, sizeUsd: Number(size), side: "buy", now: t });
    const p = r?.pools.find((x) => x.poolAddress.startsWith(prefix));
    console.log(JSON.stringify({ at: new Date(t * 1000).toISOString().slice(0, 16), impactPct: p?.expectedImpactPct ?? null, fitTrades: p?.fitTrades ?? null, trades24h: p?.tradeCount ?? null, feePct: p?.feePct ?? null }));
  }
  await closeDb();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
