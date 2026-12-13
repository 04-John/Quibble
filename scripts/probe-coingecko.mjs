// Phase 1 discovery probe (BUILD_CHECKLIST Phase 1, SPEC 5 and 13).
// Calls each SPEC 5 endpoint once with real Solana inputs and saves the raw
// response under tests/fixtures/coingecko/. Plain fetch on purpose: the typed,
// Zod-validated client is built in Phase 2 against these saved shapes.
//
// Run: node --env-file=.env.local scripts/probe-coingecko.mjs <step> [args]
// The API key is read from the environment, sent only as a header, never
// logged, and every file is checked not to contain it before it is written.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BASE = "https://pro-api.coingecko.com/api/v3";
const KEY = process.env.COINGECKO_API_KEY;
if (!KEY) {
  console.error("COINGECKO_API_KEY is not set in the environment.");
  process.exit(1);
}
const OUT = join(process.cwd(), "tests", "fixtures", "coingecko");
mkdirSync(OUT, { recursive: true });

async function call(path, params = {}) {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)]),
  ).toString();
  const url = `${BASE}${path}${qs ? `?${qs}` : ""}`;
  let res;
  for (let attempt = 1; ; attempt++) {
    try {
      res = await fetch(url, {
        headers: { accept: "application/json", "x-cg-pro-api-key": KEY },
        signal: AbortSignal.timeout(30000),
      });
      break;
    } catch (err) {
      if (attempt >= 4) throw new Error(`network error after ${attempt} attempts: ${err.cause?.code ?? err.name}`);
      console.log(`  network error (${err.cause?.code ?? err.name}), retry ${attempt}`);
      await new Promise((r) => setTimeout(r, 3000 * attempt));
    }
  }
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { non_json_body: text.slice(0, 2000) };
  }
  console.log(`${res.status} ${path}${qs ? `?${qs}` : ""}`);
  return { status: res.status, url: url.replace(BASE, ""), body };
}

function save(name, result) {
  const doc = {
    _meta: {
      request: result.url,
      status: result.status,
      fetched_at: new Date().toISOString(),
      note: "Raw CoinGecko response saved by scripts/probe-coingecko.mjs. Real data, unedited.",
    },
    response: result.body,
  };
  const json = JSON.stringify(doc, null, 2);
  if (json.includes(KEY)) throw new Error(`Refusing to write ${name}: it contains the API key.`);
  writeFileSync(join(OUT, `${name}.json`), json + "\n");
  console.log(`  saved tests/fixtures/coingecko/${name}.json`);
}

const iso = (sec) => new Date(sec * 1000).toISOString().slice(0, 16); // YYYY-MM-DDTHH:MM

const [step, ...args] = process.argv.slice(2);
const N = "/onchain/networks/solana";

switch (step) {
  case "token-pools": {
    const [mint, name = "token-pools"] = args;
    save(name, await call(`${N}/tokens/${mint}/pools`, { include: "base_token,quote_token,dex" }));
    break;
  }
  case "search-pools": {
    // Owner, 13 Dec 2026: name or symbol to Solana pools (docs.coingecko.com/reference/search-pools).
    const [query, name = "search-pools"] = args;
    save(name, await call(`/onchain/search/pools`, { query, network: "solana", include: "base_token,quote_token,dex" }));
    break;
  }
  case "token-info": {
    const [mint, name = "token-info"] = args;
    save(name, await call(`${N}/tokens/${mint}/info`));
    break;
  }
  case "pool": {
    const [pool, name = "pool"] = args;
    save(name, await call(`${N}/pools/${pool}`, { include: "base_token,quote_token,dex", include_composition: true }));
    break;
  }
  case "pool-trades": {
    const [pool, name = "pool-trades"] = args;
    save(name, await call(`${N}/pools/${pool}/trades`));
    break;
  }
  case "pool-trades-range": {
    // args: pool fromUnix toUnix name [cursor]
    const [pool, from, to, name = "pool-trades-range", cursor] = args;
    save(name, await call(`${N}/pools/${pool}/trades/range`, { from, to, per_page: 300, cursor }));
    break;
  }
  case "ohlcv": {
    // args: pool timeframe aggregate beforeUnix limit name
    const [pool, timeframe, aggregate, before, limit, name] = args;
    save(name, await call(`${N}/pools/${pool}/ohlcv/${timeframe}`, {
      aggregate, before_timestamp: before, limit, currency: "token",
    }));
    break;
  }
  case "sol-usd-minute": {
    // args: beforeUnix name. SOL in USD for that minute on the tracked Raydium SOL/USDC pool (owner, 13 Dec 2026: network fees).
    const [before, name] = args;
    save(name, await call(`${N}/pools/58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2/ohlcv/minute`, { aggregate: 1, before_timestamp: before, limit: 1, currency: "usd" }));
    break;
  }
  case "wallet-trades": {
    // args: wallet fromUnix toUnix name [cursor]
    const [wallet, from, to, name = "wallet-trades", cursor] = args;
    save(name, await call(`${N}/wallets/${wallet}/trades`, { from, to, per_page: 300, cursor }));
    break;
  }
  case "megafilter": {
    const [name = "megafilter", ...kv] = args;
    const extra = Object.fromEntries(kv.map((s) => s.split("=")));
    save(name, await call(`/onchain/pools/megafilter`, { networks: "solana", include: "base_token,quote_token,dex", ...extra }));
    break;
  }
  case "pool-fee-sample": {
    // Fetches the pool record for every pool in the given saved list fixtures
    // and records only whether pool_fee_percentage is filled (SPEC 13).
    const { readFileSync } = await import("node:fs");
    const addrs = new Set();
    for (const f of args) {
      const d = JSON.parse(readFileSync(join(OUT, `${f}.json`), "utf8")).response.data;
      for (const p of d) addrs.add(p.attributes.address);
    }
    const rows = [];
    for (const a of addrs) {
      const r = await call(`${N}/pools/${a}`, { include: "dex" });
      const at = r.body?.data?.attributes ?? {};
      rows.push({
        address: a,
        status: r.status,
        dex: r.body?.data?.relationships?.dex?.data?.id ?? null,
        name: at.name ?? null,
        pool_name: at.pool_name ?? null,
        pool_fee_percentage: at.pool_fee_percentage ?? null,
        reserve_in_usd: at.reserve_in_usd ?? null,
      });
      await new Promise((r) => setTimeout(r, 250));
    }
    save("pool-fee-sample", { status: 200, url: `(pool records for ${args.join(", ")})`, body: rows });
    break;
  }
  default:
    console.error("steps: token-pools token-info pool pool-trades pool-trades-range ohlcv wallet-trades megafilter");
    console.error(`(helper) iso(now) = ${iso(Math.floor(Date.now() / 1000))}`);
    process.exit(1);
}
