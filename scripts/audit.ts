// Run one real wallet audit (SPEC 6) and print where the time goes, so the per-swap impact
// fit can be weighed against stored hourly fits (owner, 9 Dec 2026). Also times, for each
// leg, the fit alone (costing the 6-hour window and the median slope) and a read of the
// stored hourly fit row it would use instead.
//   tsx --env-file=.env.local scripts/audit.ts <wallet> [--fixture name] [--now unix]
// --fixture writes the response to tests/fixtures/api/audit-<name>.json for lane B.
import { writeFileSync, mkdirSync } from "node:fs";
import { and, eq } from "drizzle-orm";
import { runAudit } from "../src/data/audit";
import { takeCallCounts } from "../src/data/coingecko";
import { closeDb, db, recordCalls, schema } from "../src/data/db";
import { fitHourFor } from "../src/engine/poolfit";
import { fitImpact, fitPoints, fitWindow } from "../src/engine/impact";
import { medianSizeUsd } from "../src/engine/reference";
import { storedTradeCosts } from "../src/engine/tradecost";

const arg = (k: string) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : undefined;
};

async function main() {
  const wallet = process.argv[2];
  if (!wallet || wallet.startsWith("--")) throw new Error("usage: scripts/audit.ts <wallet> [--fixture name]");
  const now = Number(arg("--now") ?? Math.floor(Date.now() / 1000));
  const t0 = performance.now();
  const log = (step: string, ms: number, detail?: Record<string, unknown>) =>
    console.error(`[${((performance.now() - t0) / 1000).toFixed(1)} s] ${step}${ms ? ` ${Math.round(ms)} ms` : ""}${detail ? " " + JSON.stringify(detail) : ""}`);
  const { response, timings, inputs } = await runAudit({ address: wallet, now, keepInputs: true, onStep: log });
  await recordCalls("scripts", takeCallCounts());
  log("calls recorded", 0);

  // The fit alone, per leg, as the per-swap design computes it inside the engine.
  let fitMs = 0;
  let fits = 0;
  for (const inp of inputs) {
    if (inp.fee.feePct === null) continue;
    const s = performance.now();
    const swap = { block: inp.trade.block, timestamp: inp.trade.timestamp };
    const med = medianSizeUsd({ swap, trades: inp.poolTrades });
    const inFit = fitWindow(swap);
    const costs = storedTradeCosts({ trades: inp.poolTrades, feePct: inp.fee.feePct, medianSizeUsd: med, select: inFit });
    fitImpact({ points: fitPoints({ swap, feePct: inp.fee.feePct, trades: inp.poolTrades, medianSizeUsd: med, costs }), feePct: inp.fee.feePct });
    const ms = performance.now() - s;
    fitMs += ms;
    fits++;
    log("fit timed", ms, { n: fits, poolTrades: inp.poolTrades.length });
  }
  // What the stored design reads instead: one pool_fits row per leg.
  let readMs = 0;
  let rowsFound = 0;
  for (const inp of inputs) {
    const s = performance.now();
    const [row] = await db().select().from(schema.poolFits).where(and(eq(schema.poolFits.poolAddress, inp.pool.address), eq(schema.poolFits.hour, fitHourFor(inp.trade.timestamp))));
    readMs += performance.now() - s;
    if (row) rowsFound++;
    log("stored fit read", performance.now() - s, { found: !!row });
  }

  const r = (x: number) => Math.round(x);
  console.log(
    JSON.stringify(
      {
        wallet,
        now,
        legsFound: response.notices.legsFound,
        legsAudited: response.legs.length,
        legsFailed: response.notices.legsFailed,
        cappedAt: response.notices.cappedAt,
        judged: response.summary.judgedLegs,
        confidence: Object.fromEntries(["high", "medium", "low"].map((c) => [c, response.legs.filter((l) => l.confidence === c).length])),
        impactSources: Object.fromEntries(["fit", "fit_24h", "constant_product", "none"].map((c) => [c, response.legs.filter((l) => l.impactSource === c).length])),
        timingsMs: Object.fromEntries(Object.entries(timings).map(([k, v]) => [k, k.endsWith("Ms") ? r(v) : v])),
        perSwapFit: { legs: fits, totalMs: r(fitMs), perLegMs: fits ? Number((fitMs / fits).toFixed(1)) : null },
        storedFitRead: { legs: inputs.length, rowsFound, totalMs: r(readMs), perLegMs: inputs.length ? Number((readMs / inputs.length).toFixed(1)) : null },
      },
      null,
      1,
    ),
  );
  const name = arg("--fixture");
  if (name) {
    mkdirSync("tests/fixtures/api", { recursive: true });
    writeFileSync(`tests/fixtures/api/audit-${name}.json`, JSON.stringify(response, null, 1) + "\n");
  }
  await closeDb();
}
main().catch(async (e) => {
  console.error(e);
  await closeDb();
  process.exit(1);
});
