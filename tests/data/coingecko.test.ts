import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { CoinGeckoError, createClient, schemas, takeCallCounts } from "@/data/coingecko";
import { createRateLimiter } from "@/data/ratelimit";

// Client tests (SPEC 10.4): every saved CoinGecko response parses with the
// client's schemas, so a renamed or retyped field fails loudly.

const dir = join(__dirname, "..", "fixtures", "coingecko");
const load = (f: string) => JSON.parse(readFileSync(join(dir, f), "utf8")) as { _meta: { request: string }; response: unknown };

function schemaFor(request: string) {
  if (/^\/onchain\/search\/pools/.test(request)) return schemas.search;
  if (/\/wallets\/[^/]+\/trades/.test(request)) return schemas.walletTradesPage;
  if (/\/trades(\/range)?(\?|$)/.test(request)) return schemas.poolTradesPage;
  if (/\/ohlcv\//.test(request)) return schemas.ohlcv;
  if (/\/tokens\/[^/]+\/info/.test(request)) return schemas.tokenInfo;
  if (/\/tokens\/[^/]+\/pools|\/megafilter|\/pools\/multi\//.test(request)) return schemas.poolList;
  if (/\/pools\/[^/?]+(\?|$)/.test(request)) return schemas.pool;
  return null;
}

const files = readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "pool-fee-sample.json");

describe("CoinGecko response schemas", () => {
  it.each(files)("%s parses", (f) => {
    const doc = load(f);
    const schema = schemaFor(doc._meta.request);
    expect(schema, `no schema for ${doc._meta.request}`).not.toBeNull();
    const r = schema!.safeParse(doc.response);
    expect(r.success, r.success ? "" : r.error.message).toBe(true);
  });

  it("parses amounts as Decimals without float rounding", () => {
    const page = schemas.walletTradesPage.parse(load("wallet-trades.json").response);
    const t = page.trades[0];
    expect(t.volumeUsd).toBeInstanceOf(Decimal);
    // 70-digit string survives exactly.
    expect(t.volumeUsd.toFixed()).toBe("5.296016230108616911835738750921329064867157335569230420844347935893632");
    expect(t.poolAddress).toBe("BRGdU1HcCXjUQ6aQCFY25ctArT5KCXEU6xshpEiyo17g");
    expect(t.timestamp).toBe(Date.parse("2026-12-03T19:13:30Z") / 1000);
    expect(t.legIndex).toBe(65);
  });

  it("reads pool tokens, dex and an empty fee", () => {
    const r = schemas.pool.parse(load("pool.json").response);
    expect(r.pool.dex).toBe("orca");
    expect(r.pool.baseMint).toBe("So11111111111111111111111111111111111111112");
    expect(r.pool.quoteMint).toBe("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
    expect(r.pool.feePct).toBeNull();
    expect(r.tokens.map((t) => t.symbol)).toEqual(["SOL", "USDC"]);
    expect(r.dexNames.orca).toBe("Orca");
  });

  it("reads several pools from pools/multi, with their tokens (saved 9 Dec 2026)", () => {
    const r = schemas.poolList.parse(load("pools-multi.json").response);
    expect(r.pools.map((p) => p.address).sort()).toEqual(["32Pjh9mVYogZ5KsLsuHvtAATWY2eXx75ZFVF1sLMhQat", "8PiW2VViJ6pP3My6xWMi55cBf6Xu5oCr6EKLiW1ZKTKF", "HCfytQ49w6Dn9UhHCqjNYTZYQ6z5SwqmsyYYqW4EKDdA"]);
    expect(r.pools.every((p) => p.baseMint.length >= 32 && p.quoteMint.length >= 32)).toBe(true);
    expect(r.tokens.length).toBeGreaterThan(0);
  });

  it("accepts null trader counts in a pool's time buckets (tokens/{mint}/pools, 13 Dec 2026, run 49043326226)", () => {
    const raw = structuredClone(load("pools-multi.json").response) as { data: { attributes: { transactions?: Record<string, Record<string, unknown>> } }[] };
    const tx = raw.data[0].attributes.transactions ?? {};
    raw.data[0].attributes.transactions = { ...tx, m5: { buys: 0, sells: 1, buyers: null, sellers: null, unique_traders: null }, m15: { buys: 2, sells: 1, buyers: null, sellers: null, unique_traders: null } };
    expect(schemas.poolList.safeParse(raw).success).toBe(true);
  });

  it("returns the paging cursor", () => {
    const r = schemas.poolTradesPage.parse(load("pool-trades.json").response);
    expect(r.trades).toHaveLength(300);
    expect(typeof r.nextCursor).toBe("string");
  });
});

describe("rate limiter", () => {
  it("never allows more than the limit in any window", async () => {
    let t = 0;
    const limiter = createRateLimiter({
      maxPerWindow: 5,
      windowMs: 1000,
      now: () => t,
      sleep: async (ms) => {
        t += ms;
      },
    });
    const times: number[] = [];
    await Promise.all(Array.from({ length: 17 }, () => limiter.acquire().then(() => times.push(t))));
    expect(times).toHaveLength(17);
    for (let i = 5; i < times.length; i++) expect(times[i] - times[i - 5]).toBeGreaterThanOrEqual(1000);
  });
});

function fakeResponse(status: number, body: unknown = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("client retry and counter", () => {
  const limiter = { acquire: async () => undefined };
  const sleep = async () => undefined;
  const okBody = load("token-info.json").response;

  it("retries 429 and 5xx, then succeeds", async () => {
    takeCallCounts();
    const statuses = [429, 503, 200];
    const client = createClient({ apiKey: "test", limiter, sleep, fetch: async () => fakeResponse(statuses.shift()!, okBody) });
    const info = await client.tokenInfo({ mint: "So11111111111111111111111111111111111111112" });
    expect(info.symbol).toBe("SOL");
    const counts = takeCallCounts().sort((a, b) => a.status - b.status);
    expect(counts).toEqual([
      { endpoint: "token_info", status: 200, count: 1 },
      { endpoint: "token_info", status: 429, count: 1 },
      { endpoint: "token_info", status: 503, count: 1 },
    ]);
  });

  it("retries when the body breaks off after the headers", async () => {
    let calls = 0;
    const broken = () =>
      new Response(new ReadableStream({ start: (c) => c.error(new DOMException("timeout", "TimeoutError")) }), { status: 200 });
    const client = createClient({ apiKey: "test", limiter, sleep, fetch: async () => (calls++ === 0 ? broken() : fakeResponse(200, okBody)) });
    expect((await client.tokenInfo({ mint: "So11111111111111111111111111111111111111112" })).symbol).toBe("SOL");
    expect(calls).toBe(2);
    takeCallCounts();
  });

  it("gives up after three attempts", async () => {
    let calls = 0;
    const client = createClient({ apiKey: "test", limiter, sleep, fetch: async () => (calls++, fakeResponse(500)) });
    await expect(client.tokenInfo({ mint: "x".repeat(44) })).rejects.toBeInstanceOf(CoinGeckoError);
    expect(calls).toBe(3);
    takeCallCounts();
  });

  it("does not retry a 4xx other than 429", async () => {
    let calls = 0;
    const client = createClient({ apiKey: "test", limiter, sleep, fetch: async () => (calls++, fakeResponse(404)) });
    await expect(client.tokenInfo({ mint: "x".repeat(44) })).rejects.toMatchObject({ status: 404 });
    expect(calls).toBe(1);
    takeCallCounts();
  });

  it("rejects a response of the wrong shape", async () => {
    const client = createClient({ apiKey: "test", limiter, sleep, fetch: async () => fakeResponse(200, { data: [] }) });
    await expect(client.tokenInfo({ mint: "x".repeat(44) })).rejects.toThrow(/unexpected response shape/);
    takeCallCounts();
  });

  it("sends the key only as a header", async () => {
    let seenUrl = "";
    let seenKey: string | null = null;
    const client = createClient({
      apiKey: "secret-test-key",
      limiter,
      sleep,
      fetch: async (url, init) => {
        seenUrl = String(url);
        seenKey = new Headers(init?.headers).get("x-cg-pro-api-key");
        return fakeResponse(200, okBody);
      },
    });
    await client.tokenInfo({ mint: "So11111111111111111111111111111111111111112" });
    expect(seenUrl).not.toContain("secret-test-key");
    expect(seenKey).toBe("secret-test-key");
    takeCallCounts();
  });
});
