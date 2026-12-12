// Real fixtures for the any-token pre-trade (owner, 12 Dec 2026, late night; SPEC 4.9 "Any token"): for each
// name=mint, the fetch the route makes (CoinGecko and RPC calls, counted), saved as the fetched inputs and the
// response they give, so tests recompute one from the other. Run by .github/workflows/pretrade-fixture.yml.
//   node node_modules/tsx/dist/cli.mjs scripts/pretrade-fixture.ts <out dir> <size USD> <buy|sell> name=mint...
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { coingecko, takeCallCounts } from "@/data/coingecko";
import { closeDb, recordCalls } from "@/data/db";
import { fetchedPretradeBody, loadFetchedInputs } from "@/data/pretrade-fetch";
import { PretradeResponse, Side } from "@/types/api";

async function main() {
  const [out, size, sideArg, ...pairs] = process.argv.slice(2);
  const sizeUsd = Number(size);
  const side = Side.parse(sideArg);
  mkdirSync(out, { recursive: true });
  try {
    for (const pair of pairs) {
      const [name, mint] = pair.split("=");
      if (!/^[a-z0-9-]+$/.test(name) || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint ?? "")) throw new Error(`bad pair: ${pair}`);
      const now = Math.floor(Date.now() / 1000);
      const inputs = await loadFetchedInputs({ client: coingecko(), mint, now });
      if (!inputs) {
        console.log(JSON.stringify({ name, mint, pools: 0 }));
        continue;
      }
      const body = PretradeResponse.parse(fetchedPretradeBody({ inputs, sizeUsd, side, now }));
      const file = join(out, `pretrade-untracked-${name}.json`);
      writeFileSync(
        file,
        JSON.stringify({
          _meta: {
            request: `/api/pretrade?mint=${mint}&sizeUsd=${sizeUsd}&side=${side}`,
            status: 200,
            savedAt: new Date(now * 1000).toISOString().replace(/\.\d+Z$/, "Z"),
            note: "Fetched by scripts/pretrade-fixture.ts (.github/workflows/pretrade-fixture.yml) through the any-token path: `inputs` are what it fetched, `body` the response they give.",
          },
          inputs,
          body,
        }) + "\n",
      );
      console.log(
        JSON.stringify({
          name,
          mint,
          symbol: body.symbol,
          file,
          pools: body.pools.map((p, i) => ({ dex: p.dex, fee: p.feePct, feeUnknownReason: p.feeUnknownReason, impact: p.expectedImpactPct, notEstimated: p.notEstimated, fitTrades: p.fitTrades, trades: inputs.pools[i].trades.length, complete: p.tradesComplete })),
        }),
      );
    }
  } finally {
    const counts = takeCallCounts();
    console.log("calls", JSON.stringify(counts));
    await recordCalls("pretrade-fixture", counts).catch((e) => console.error("call counter not saved:", (e as Error).message));
    await closeDb();
  }
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
