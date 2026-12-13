// Live checks of the any-token pre-trade (owner, 13 Dec 2026): each token's /api/pretrade on the deployed site,
// timed, with the CoinGecko calls it added (today's "pretrade" count before and after, from the call ledger),
// and the response saved in the fixture format. Requests are 21 seconds apart (3 new fetches a minute per
// connection). Run by .github/workflows/pretrade-live-check.yml. Token mints only, never a wallet.
//   node node_modules/tsx/dist/cli.mjs scripts/pretrade-live-check.ts <base url> <out dir> name=mint:size:side...
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { callsOnDay, closeDb } from "@/data/db";
import { DAILY_CALL_THRESHOLD } from "@/data/jobs";

const day = () => new Date().toISOString().slice(0, 10);
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const [base, out, ...items] = process.argv.slice(2);
  mkdirSync(out, { recursive: true });
  console.log("calls today before:", await callsOnDay(day()), "of threshold", DAILY_CALL_THRESHOLD, "| pretrade:", await callsOnDay(day(), "pretrade"));
  for (const [i, item] of items.entries()) {
    const m = item.match(/^([a-z0-9-]+)=([1-9A-HJ-NP-Za-km-z]{32,44}):(\d+(?:\.\d+)?):(buy|sell)$/);
    if (!m) throw new Error(`bad item: ${item}`);
    const [, name, mint, size, side] = m;
    if (i > 0) await pause(21_000);
    const path = `/api/pretrade?mint=${mint}&sizeUsd=${size}&side=${side}`;
    const before = await callsOnDay(day(), "pretrade");
    const t0 = Date.now();
    let status = 0;
    let body: unknown = null;
    let served: Record<string, string | null> = {};
    try {
      const res = await fetch(base + path, { signal: AbortSignal.timeout(90_000), headers: { "cache-control": "no-cache" } });
      status = res.status;
      // Whether Vercel's CDN answered, and which region ran the function: to tell a cold start from a slow fetch.
      served = { cache: res.headers.get("x-vercel-cache"), age: res.headers.get("age"), id: res.headers.get("x-vercel-id") };
      body = await res.json().catch(() => null);
    } catch (e) {
      body = { error: (e as Error).message };
    }
    const seconds = (Date.now() - t0) / 1000;
    await pause(1500);
    const calls = (await callsOnDay(day(), "pretrade")) - before;
    const file = `pretrade-live-${name}-${size}-${side}.json`;
    writeFileSync(join(out, file), JSON.stringify({ _meta: { request: path, status, savedAt: new Date(t0).toISOString().replace(/\.\d+Z$/, "Z"), seconds, calls, served, note: "Saved from the deployed site by .github/workflows/pretrade-live-check.yml (owner, 13 Dec 2026)." }, body }) + "\n");
    const b = body as { source?: string; symbol?: string; error?: string; message?: string; liquidity?: { reserveUsd: number } | null; pools?: Record<string, unknown>[] } | null;
    console.log(
      JSON.stringify({
        name,
        mint,
        status,
        seconds,
        calls,
        served,
        source: b?.source ?? null,
        symbol: b?.symbol ?? null,
        error: b?.error ?? null,
        message: b?.error ? b.message : undefined,
        liquidity: b?.liquidity?.reserveUsd ?? null,
        pools: (b?.pools ?? []).map((p) => ({
          dex: p.dex,
          name: p.poolName,
          reserve: p.reserveUsd,
          fee: p.feePct,
          lowerBound: p.feeIsLowerBound,
          feeUnknown: p.feeUnknownReason,
          impact: p.expectedImpactPct,
          notEstimated: p.notEstimated,
          range: p.typicalUnexplained,
          fitTrades: p.fitTrades,
          trades24h: p.tradeCount,
          complete: p.tradesComplete,
          largeAdded: p.largeTradesAdded,
          under1: p.largestUnder1Pct,
        })),
      }),
    );
  }
  console.log("calls today after:", await callsOnDay(day()), "of threshold", DAILY_CALL_THRESHOLD, "| pretrade:", await callsOnDay(day(), "pretrade"));
  await closeDb();
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
