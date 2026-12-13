// Network fee and tips for one swap (SPEC 4.10, definitions decided 7 Dec 2026; owner, 13 Dec 2026, item 4), from real
// transactions saved on 13 Dec 2026 (tests/fixtures/onchain/tx-*.json: three sample-wallet swaps, two transactions
// that tipped Jito) and real SOL/USD candles (tests/fixtures/coingecko/sol-usd-minute-*.json). Worked by hand.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import Decimal from "decimal.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const recordCalls = vi.fn(async () => undefined);
vi.mock("@/data/db", async (orig) => ({ ...(await orig<typeof import("@/data/db")>()), recordCalls: (...a: unknown[]) => recordCalls(...(a as [])) }));
let savedOnly = false;
vi.mock("@/data/jobs", async (orig) => ({ ...(await orig<typeof import("@/data/jobs")>()), savedOnlyMode: async () => savedOnly }));
const { networkFeeLamports, swapFees, clearSwapFeesCache, JITO_TIP_ACCOUNTS, SOL_USD_POOL } = await import("@/data/network-fees");
import type { CoinGeckoClient } from "@/data/coingecko";
import type { FeeTransaction } from "@/data/rpc";
import { SwapFeesResponse } from "@/types/api";

const fixture = (dir: string, name: string) => JSON.parse(readFileSync(join(__dirname, "..", "fixtures", dir, `${name}.json`), "utf8"));
const tx = (name: string) => fixture("onchain", name).response.result as FeeTransaction;
const candle = (t: number) => {
  const [ts, , , , close] = fixture("coingecko", `sol-usd-minute-${t}`).response.data.attributes.ohlcv_list[0];
  return { t: ts as number, close: new Decimal(String(close)) };
};

describe("networkFeeLamports", () => {
  it("Jito's tip accounts are the eight saved from its block engine", () => {
    expect([...JITO_TIP_ACCOUNTS].sort()).toEqual([...fixture("onchain", "jito-tip-accounts").response.result].sort());
  });

  it("a sample swap (v0, 1 signature): fee 6,648 = base 5,000 + priority 1,648; no tip", () => {
    expect(networkFeeLamports(tx("tx-good-3guyni"))).toEqual({ signatures: 1, feeLamports: 6648, baseLamports: 5000, priorityLamports: 1648, tipLamports: 0, tipAccounts: [], blockTime: 1797094772 });
  });

  it("a version 1 transaction: fee 505,000 = 5,000 + 500,000 priority", () => {
    expect(networkFeeLamports(tx("tx-poor-5x8ejg"))).toMatchObject({ feeLamports: 505000, baseLamports: 5000, priorityLamports: 500000, tipLamports: 0 });
  });

  it("loaded addresses follow the static keys (11 + 19 + 19 = 49 balances); fee 9,095 = 5,000 + 4,095", () => {
    const t = tx("tx-average-nxiuld");
    expect(t.transaction.message.accountKeys.length + t.meta.loadedAddresses!.writable.length + t.meta.loadedAddresses!.readonly.length).toBe(t.meta.preBalances.length);
    expect(networkFeeLamports(t)).toMatchObject({ feeLamports: 9095, priorityLamports: 4095, tipLamports: 0 });
  });

  it("tips: 1,000 lamports to 96gYZG… and 1,024 to Cw8CFy…, each the tip account's balance rise", () => {
    expect(networkFeeLamports(tx("tx-tip-2dcimz"))).toMatchObject({ feeLamports: 5000, priorityLamports: 0, tipLamports: 1000, tipAccounts: ["96gYZGLnJYVFmbjzopPSU6QiEV5fGqZNyN9nmNhvrZU5"] });
    expect(networkFeeLamports(tx("tx-tip-5wsxss"))).toMatchObject({ tipLamports: 1024, tipAccounts: ["Cw8CFyM9FkoMi7K7Crf6HNQqf4uEMzpKw6QNghXLvLkY"] });
  });
});

describe("swapFees", () => {
  const ohlcv = vi.fn();
  const client = { poolOhlcv: (a: unknown) => ohlcv(a) } as unknown as CoinGeckoClient;
  const readTx = vi.fn();
  beforeEach(() => {
    clearSwapFeesCache();
    savedOnly = false;
    ohlcv.mockReset();
    readTx.mockReset();
  });

  it("SOL and USD at the close of the swap's minute (57.7934…): 0.000006648 SOL = $0.000384; read once, then kept", async () => {
    readTx.mockResolvedValue(tx("tx-good-3guyni"));
    ohlcv.mockResolvedValue([candle(1797094772)]);
    const r = await swapFees({ client, signature: "S1", now: 1, clientKey: "k", readTx });
    const body = SwapFeesResponse.parse("body" in r ? r.body : null);
    expect(body).toMatchObject({ networkFeeSol: 0.000006648, baseFeeSol: 0.000005, priorityFeeSol: 0.000001648, tipSol: 0, networkFeeUsd: 0.000384, priorityFeeUsd: 0.000095, tipUsd: 0, solUsdAt: 1797094740, outsideExtraCost: true });
    expect(ohlcv).toHaveBeenCalledWith({ pool: SOL_USD_POOL, timeframe: "minute", beforeTimestamp: 1797094772, limit: 1, currency: "usd" });
    await swapFees({ client, signature: "S1", now: 2, clientKey: "k", readTx });
    expect(readTx).toHaveBeenCalledTimes(1);
    expect(ohlcv).toHaveBeenCalledTimes(1);
  });

  it("a tip in USD: 1,000 lamports at 57.6275… = $0.000058", async () => {
    readTx.mockResolvedValue(tx("tx-tip-2dcimz"));
    ohlcv.mockResolvedValue([candle(1797178464)]);
    const r = await swapFees({ client, signature: "S2", now: 1, clientKey: "k", readTx });
    expect("body" in r && r.body).toMatchObject({ tipSol: 0.000001, tipUsd: 0.000058, priorityFeeSol: 0 });
  });

  it("no candle for the swap's own minute, a failed price or the saved-only mode: USD null, SOL still shown, not kept", async () => {
    readTx.mockResolvedValue(tx("tx-good-3guyni"));
    ohlcv.mockResolvedValue([{ ...candle(1797094772), t: 1797094740 - 60 }]);
    let r = await swapFees({ client, signature: "S3", now: 1, clientKey: "k", readTx });
    expect("body" in r && r.body).toMatchObject({ networkFeeSol: 0.000006648, networkFeeUsd: null, solUsd: null });
    ohlcv.mockRejectedValue(new Error("HTTP 500"));
    r = await swapFees({ client, signature: "S3", now: 2, clientKey: "k", readTx });
    expect("body" in r && r.body.networkFeeUsd).toBeNull();
    savedOnly = true;
    ohlcv.mockClear();
    r = await swapFees({ client, signature: "S3", now: 3, clientKey: "k", readTx });
    expect("body" in r && r.body.networkFeeUsd).toBeNull();
    expect(ohlcv).not.toHaveBeenCalled();
    expect(readTx).toHaveBeenCalledTimes(3);
  });

  it("an unknown transaction: not found; over 20 new lookups a minute from one connection: retry later", async () => {
    readTx.mockResolvedValue(null);
    expect(await swapFees({ client, signature: "S4", now: 100, clientKey: "k", readTx })).toEqual({ notFound: true });
    for (let i = 0; i < 19; i++) await swapFees({ client, signature: `X${i}`, now: 100, clientKey: "k", readTx });
    expect(await swapFees({ client, signature: "S5", now: 100, clientKey: "k", readTx })).toHaveProperty("retryAfter");
    expect(await swapFees({ client, signature: "S5", now: 100, clientKey: "other", readTx })).toEqual({ notFound: true });
  });
});
