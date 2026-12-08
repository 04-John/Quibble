// Phase 1: fetch the raw data behind the hand-checked swaps (SPEC 10.1).
//
// Steps:
//   trades  <pool> <fromUnix> <toUnix> <name>   every trade in the window, all pages, raw
//   sizes   <pool> <fromUnix> <toUnix> <name>   trades in a window covering the 6 hours before each
//                                               chosen swap in the pool (SPEC 4.2/4.4), kept as
//                                               [block, unix, kind, volume_in_usd] rows, gzipped, because
//                                               the raw pages for a busy pool run to tens of megabytes
//   window  <pool> <fromUnix> <toUnix> <name>   as sizes, but each row keeps what the impact fit (SPEC 4.4)
//                                               needs to cost the trade: [block, unix, kind, from_token_amount,
//                                               to_token_amount, volume_in_usd], gzipped
//   candles <pool> <swapUnix> <name>            the 1-second and 1-minute candles before the swap, raw
//   wallet  <wallet> <fromUnix> <toUnix> <name> a wallet's trades in the window, all pages, raw
//   pool    <pool> <name>                       the pool record (fee field, name, base and quote), raw
//
// Run: node --env-file=.env.local scripts/fetch-handcheck.mjs <step> [args]
// The key is read from the environment, sent only as a header, never logged, and every file is
// checked not to contain it before it is written.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const BASE = "https://pro-api.coingecko.com/api/v3";
const KEY = process.env.COINGECKO_API_KEY;
if (!KEY) {
  console.error("COINGECKO_API_KEY is not set in the environment.");
  process.exit(1);
}
const OUT = join(process.cwd(), "tests", "fixtures", "handcheck", "raw");
mkdirSync(OUT, { recursive: true });
const N = "/onchain/networks/solana";
let calls = 0;

async function call(path, params) {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)]),
  ).toString();
  const url = `${BASE}${path}?${qs}`;
  for (let attempt = 1; ; attempt++) {
    try {
      calls++;
      const res = await fetch(url, {
        headers: { accept: "application/json", "x-cg-pro-api-key": KEY },
        signal: AbortSignal.timeout(30000),
      });
      if (res.status === 429 || res.status >= 500) throw new Error(`http ${res.status}`);
      const body = await res.json();
      if (res.status !== 200) throw new Error(`http ${res.status}: ${JSON.stringify(body).slice(0, 200)}`);
      return { request: `${path}?${qs}`, status: res.status, body };
    } catch (err) {
      if (attempt >= 5 || String(err.message).startsWith("http 4")) throw err;
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

async function allPages(path, params) {
  const pages = [];
  let cursor;
  do {
    const r = await call(path, { ...params, per_page: 300, cursor });
    pages.push(r);
    cursor = r.body?.meta?.next_cursor ?? null;
  } while (cursor);
  return pages;
}

function write(file, text) {
  if (text.includes(KEY)) throw new Error(`Refusing to write ${file}: it contains the API key.`);
  return text;
}

function saveJson(name, doc) {
  const text = write(name, JSON.stringify(doc, null, 1));
  writeFileSync(join(OUT, `${name}.json`), text + "\n");
  console.log(`saved tests/fixtures/handcheck/raw/${name}.json (${calls} calls so far)`);
}

const meta = (requests, note) => ({ requests, fetched_at: new Date().toISOString(), note });
const [step, ...args] = process.argv.slice(2);

switch (step) {
  case "trades": {
    const [pool, from, to, name] = args;
    const pages = await allPages(`${N}/pools/${pool}/trades/range`, { from, to });
    const data = pages.flatMap((p) => p.body.data);
    saveJson(name, { _meta: meta(pages.map((p) => p.request), "Raw trades/range pages, merged in the order returned. Real data, unedited."), pages: pages.map((p) => p.body) });
    console.log(`${data.length} trades`);
    break;
  }
  case "sizes": {
    const [pool, from, to, name] = args;
    // The 30-day limit per request is far above 6 hours, so one cursor walk covers the window.
    const pages = await allPages(`${N}/pools/${pool}/trades/range`, { from, to });
    const rows = pages.flatMap((p) => p.body.data).map((t) => {
      const a = t.attributes;
      return [a.block_number, Math.floor(Date.parse(a.block_timestamp) / 1000), a.kind, a.volume_in_usd];
    });
    const doc = {
      _meta: {
        ...meta(pages.map((p) => p.request), "Trades from trades/range, reduced to [block_number, unix, kind, volume_in_usd] in the order returned. Values copied unedited from the raw pages; the full pages are not kept because of their size."),
        pool,
        window: [Number(from), Number(to)],
      },
      rows,
    };
    const text = write(name, JSON.stringify(doc));
    writeFileSync(join(OUT, `${name}.json.gz`), gzipSync(text));
    console.log(`saved tests/fixtures/handcheck/raw/${name}.json.gz: ${rows.length} trades, ${pages.length} pages (${calls} calls so far)`);
    break;
  }
  case "window": {
    const [pool, from, to, name] = args;
    const pages = await allPages(`${N}/pools/${pool}/trades/range`, { from, to });
    const rows = pages.flatMap((p) => p.body.data).map((t) => {
      const a = t.attributes;
      return [a.block_number, Math.floor(Date.parse(a.block_timestamp) / 1000), a.kind, a.from_token_amount, a.to_token_amount, a.volume_in_usd];
    });
    const doc = {
      _meta: {
        ...meta(pages.map((p) => p.request), "Trades from trades/range, reduced to [block_number, unix, kind, from_token_amount, to_token_amount, volume_in_usd] in the order returned. Values copied unedited from the raw pages; the full pages are not kept because of their size."),
        pool,
        window: [Number(from), Number(to)],
      },
      rows,
    };
    const text = write(name, JSON.stringify(doc));
    writeFileSync(join(OUT, `${name}.json.gz`), gzipSync(text));
    console.log(`saved tests/fixtures/handcheck/raw/${name}.json.gz: ${rows.length} trades, ${pages.length} pages (${calls} calls so far)`);
    break;
  }
  case "candles": {
    const [pool, swap, name] = args;
    const T = Number(swap);
    // before_timestamp includes the candle that contains it (SPEC 13 note), so T - 1 gives
    // the 1-second candles that ended at or before T, and the start of T's minute minus 1
    // gives the minute candles before the one that contains the swap.
    const sec = await call(`${N}/pools/${pool}/ohlcv/second`, { aggregate: 1, before_timestamp: T - 1, limit: 10, currency: "token" });
    const minute = await call(`${N}/pools/${pool}/ohlcv/minute`, { aggregate: 1, before_timestamp: Math.floor(T / 60) * 60 - 1, limit: 5, currency: "token" });
    saveJson(name, { _meta: meta([sec.request, minute.request], "Raw OHLCV responses. Real data, unedited."), second: sec.body, minute: minute.body });
    break;
  }
  case "wallet": {
    const [wallet, from, to, name] = args;
    const pages = await allPages(`${N}/wallets/${wallet}/trades`, { from, to });
    saveJson(name, { _meta: meta(pages.map((p) => p.request), "Raw wallet trades pages. Real data, unedited."), pages: pages.map((p) => p.body) });
    break;
  }
  case "pool": {
    const [pool, name] = args;
    const r = await call(`${N}/pools/${pool}`, { include: "base_token,quote_token,dex" });
    saveJson(name, { _meta: meta([r.request], "Raw pool record. Real data, unedited."), response: r.body });
    break;
  }
  default:
    console.error("steps: trades sizes window candles wallet pool");
    process.exit(1);
}
console.log(`calls used: ${calls}`);
