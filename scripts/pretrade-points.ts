// The points behind one pool's 24-hour pre-trade fit at a past time (owner, 12 Dec 2026, late night: the 2.50%
// impact at $1,000 on the 0.20% Meteora SOL/USDC pool). Database reads only; the same points pretradePool fits.
//   node node_modules/tsx/dist/cli.mjs --env-file=.env.local scripts/pretrade-points.ts <pool address> <unix time>...
import { eq } from "drizzle-orm";
import { db, closeDb } from "@/data/db";
import { engineTradesInPool } from "@/data/fits";
import * as schema from "@/data/schema";
import { WIDE_WINDOW_SECONDS, fitImpact, fitPoints } from "@/engine/impact";
import { MAX_AGE_SECONDS, WINDOW_SECONDS, medianSizeUsd } from "@/engine/reference";

const q = (xs: number[], f: number) => [...xs].sort((a, b) => a - b)[Math.max(0, Math.ceil(f * xs.length) - 1)];

async function main() {
  const [address, ...times] = process.argv.slice(2);
  const [pool] = await db().select().from(schema.pools).where(eq(schema.pools.address, address));
  const f = pool.feePct!;
  for (const t of times.map(Number)) {
    const trades = await engineTradesInPool({ poolId: pool.id, from: t - Math.max(WIDE_WINDOW_SECONDS, WINDOW_SECONDS) - Math.max(300, MAX_AGE_SECONDS), to: t, timeoutMs: 60_000 });
    const swap = { block: Number.MAX_SAFE_INTEGER, timestamp: t };
    const points = fitPoints({ swap, feePct: f, trades, medianSizeUsd: medianSizeUsd({ swap, trades }), spanSeconds: WIDE_WINDOW_SECONDS }).filter((p) => p.sizeUsd.gt(0));
    const fit = fitImpact({ points, feePct: f });
    const size = points.map((p) => p.sizeUsd.toNumber());
    const over = points.map((p) => p.costPct.minus(f).toNumber());
    const slope = points.map((p) => p.costPct.minus(f).div(p.sizeUsd).toNumber());
    console.log(
      JSON.stringify({
        at: new Date(t * 1000).toISOString().slice(0, 16),
        points: points.length,
        kPctPerUsd: fit?.k.toNumber() ?? null,
        impactAt1000: fit ? fit.k.mul(1000).toNumber() : null,
        sizeUsd: { p10: q(size, 0.1), p50: q(size, 0.5), p90: q(size, 0.9), max: Math.max(...size) },
        under10Usd: size.filter((s) => s < 10).length,
        costMinusFeePct: { p10: q(over, 0.1), p50: q(over, 0.5), p90: q(over, 0.9) },
        aboveFee: over.filter((o) => o > 0).length,
        slope: { p25: q(slope, 0.25), p50: q(slope, 0.5), p75: q(slope, 0.75) },
        over500Usd: points.filter((p) => p.sizeUsd.gte(500)).map((p) => ({ size: p.sizeUsd.toNumber(), costMinusFee: p.costPct.minus(f).toNumber() })),
      }),
    );
  }
  await closeDb();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
