// /api/mcp (owner, 13 Dec 2026) through the MCP SDK's own client, over Streamable HTTP into the route handler.
// Answers come from saved responses: the pre-trade, saved-report and index routes return lane A's fixtures saved
// from the deployed site; token search runs the real route over CoinGecko's saved search responses.
import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, describe, expect, it, vi } from "vitest";

const load = (path: string) => JSON.parse(readFileSync(path, "utf8")) as { _meta: { status: number; request?: string }; body: unknown };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => undefined }));
vi.mock("@/data/jobs", async (orig) => ({ ...(await orig<typeof import("@/data/jobs")>()), savedOnlyMode: async () => false }));
vi.mock("@/data/db", async (orig) => ({ ...(await orig<typeof import("@/data/db")>()), recordCalls: async () => undefined }));
let search = "bonk";
vi.mock("@/data/coingecko", async (orig) => {
  const real = await orig<typeof import("@/data/coingecko")>();
  const raw = () => JSON.parse(readFileSync(`tests/fixtures/coingecko/search-pools-${search}.json`, "utf8"));
  return { ...real, coingecko: () => real.createClient({ apiKey: "test", fetch: (async () => new Response(JSON.stringify(raw().response))) as never, sleep: async () => undefined }) };
});

/** Every request a site route received from the MCP tools: path and the connection header passed on. */
const seen: { path: string; ip: string | null; other: string | null }[] = [];
const note = (req: Request) => {
  const u = new URL(req.url);
  seen.push({ path: u.pathname + u.search, ip: req.headers.get("x-forwarded-for"), other: req.headers.get("cookie") });
};
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const WIF = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
const pretrade = load("tests/fixtures/api/pretrade-live-bonk-top-1000-buy.json");
const untracked = load("tests/fixtures/api/pretrade-untracked.json"); // WIF, saved before any-token checks: a real 404
vi.mock("@/app/api/pretrade/route", () => ({
  GET: async (req: Request) => {
    note(req);
    const mint = new URL(req.url).searchParams.get("mint");
    return mint === BONK ? json(200, pretrade.body) : mint === WIF ? json(untracked._meta.status, untracked.body) : json(500, { error: "internal", message: "unexpected" });
  },
}));
const poor = load("tests/fixtures/ui/sample-poor.json");
const POOR = (poor.body as { wallet: string }).wallet;
// The three sample wallets' saved reports, by address.
const saved = Object.fromEntries(["good", "average", "poor"].map((n) => {
  const f = load(`tests/fixtures/ui/sample-${n}.json`);
  return [(f.body as { wallet: string }).wallet, f.body];
}));
const walletOf = (n: string) => (load(`tests/fixtures/ui/sample-${n}.json`).body as { wallet: string }).wallet;
vi.mock("@/app/api/audit/latest/route", () => ({
  GET: async (req: Request) => {
    note(req);
    const body = saved[new URL(req.url).searchParams.get("address") ?? ""];
    return body ? json(200, body) : json(404, { error: "not_found", message: "No saved report for this wallet yet." });
  },
}));
let start: Response | null = null;
vi.mock("@/app/api/audit/route", () => ({ GET: async (req: Request) => (note(req), start!) }));
const index = load("tests/fixtures/ui/index-latest.json");
vi.mock("@/app/api/index/route", () => ({ GET: async (req: Request) => (note(req), json(200, index.body)) }));

const { POST } = await import("@/app/api/mcp/route");
const { ATTRIBUTION, READY_SOON } = await import("@/app/api/mcp/server");

/** A connected SDK client whose HTTP goes straight into the route, from one caller address. */
async function client() {
  const c = new Client({ name: "test", version: "1.0.0" });
  const fetch = async (url: string | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    headers.set("x-forwarded-for", "203.0.113.7");
    headers.set("cookie", "secret=1");
    return POST(new Request(url, { ...init, headers }));
  };
  await c.connect(new StreamableHTTPClientTransport(new URL("http://localhost/api/mcp"), { fetch }));
  return c;
}
const textOf = (r: Awaited<ReturnType<Client["callTool"]>>) => (r.content as { type: string; text: string }[])[0].text;

afterEach(() => {
  seen.length = 0;
  start = null;
});

describe("/api/mcp lists three read-only tools", () => {
  it("check_trade_cost, get_wallet_report and get_cost_index", async () => {
    const c = await client();
    const { tools } = await c.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["check_trade_cost", "get_cost_index", "get_wallet_report"]);
    for (const t of tools) expect(t.annotations?.readOnlyHint, t.name).toBe(true);
    await c.close();
  });
});

describe("check_trade_cost", () => {
  it("by mint: the page's first sentence, each pool's likely cost and notes, the link to /check/<mint>, and the attribution", async () => {
    const c = await client();
    const r = await c.callTool({ name: "check_trade_cost", arguments: { token: BONK, size_usd: 1000, side: "buy" } });
    const text = textOf(r);
    expect(r.isError).toBeFalsy();
    expect(text).toMatch(/^Cheapest place to buy \$1,000 of Bonk right now: .+, likely \$/);
    expect(text).toContain("[Lowest likely cost");
    expect(text).toMatch(/likely cost [\d.]+(–[\d.]+)?%/);
    expect(text).toContain(`/check/${BONK}`);
    for (const line of ATTRIBUTION) expect(text).toContain(line);
    const data = r.structuredContent as { pools: unknown[]; cheapestPool: string; links: string[] };
    expect(data.pools.length).toBe((pretrade.body as { pools: unknown[] }).pools.length);
    expect(data.links[0]).toMatch(new RegExp(`/check/${BONK}`));
    // Only the connection header reaches the site's route, so its per-IP limit applies; nothing else is passed on.
    expect(seen).toEqual([{ path: `/api/pretrade?mint=${BONK}&sizeUsd=1000&side=buy`, ip: "203.0.113.7", other: null }]);
    await c.close();
  });

  it("by name: one clear match opens its check; several are listed for the caller to choose; none says so", async () => {
    const c = await client();
    search = "wif";
    const one = await c.callTool({ name: "check_trade_cost", arguments: { token: "wif", size_usd: 500, side: "buy" } });
    expect(seen.map((s) => s.path)).toEqual([`/api/pretrade?mint=${WIF}&sizeUsd=500&side=buy`]);
    expect(one.isError).toBe(true); // the route's own refusal, passed on
    expect(textOf(one)).toMatch(/^quibble does not track a pool for this token\./);
    expect(textOf(one)).toContain(`/check/${WIF}`);
    seen.length = 0;
    search = "jupiter";
    const several = await c.callTool({ name: "check_trade_cost", arguments: { token: "jupiter", size_usd: 100, side: "sell" } });
    expect(textOf(several)).toMatch(/^Several Solana tokens match "jupiter"\. Call again with the mint/);
    expect(seen.filter((s) => s.path.startsWith("/api/pretrade")).length).toBe(0); // no pick made for them
    search = "none";
    const none = await c.callTool({ name: "check_trade_cost", arguments: { token: "zzqqxx", size_usd: 100, side: "buy" } });
    expect(none.isError).toBe(true);
    expect(textOf(none)).toContain('No Solana token matched "zzqqxx"');
    for (const line of ATTRIBUTION) expect(textOf(none)).toContain(line);
    await c.close();
  });
});

describe("get_wallet_report", () => {
  it("when the listed swaps come to more than the total, the report's own sentence says what brought it down (owner, 14 Dec 2026)", async () => {
    const c = await client();
    const text = textOf(await c.callTool({ name: "get_wallet_report", arguments: { address: POOR } }));
    // $1.73 + $1.18 + $1.13 listed, against $1.05 in all: the page's finding says the same.
    const line = "Swaps that cost less than expected brought the total down to $1.05, over the 50 swaps fully measured.";
    expect(text).toContain(line);
    expect(text.indexOf(line)).toBeGreaterThan(text.indexOf("Costliest swaps:"));
    const { findings } = await import("@/components/findings");
    const { AuditResponse } = await import("@/types/api");
    const { withWalletGrade } = await import("@/data/audit-plan");
    expect(JSON.stringify(findings(withWalletGrade(AuditResponse.parse(poor.body))))).toContain("Swaps that cost less than expected brought the total down to $1.05.");
    // Below zero (the "Typical swaps" sample): the page's wording for a total under nothing.
    const avg = textOf(await c.callTool({ name: "get_wallet_report", arguments: { address: walletOf("average") } }));
    expect(avg).toMatch(/Swaps that cost less than expected brought the total below zero: \$[\d.]+ less than expected, over the \d+ swaps fully measured\./);
    // No costly swap listed (the "Mostly low-cost swaps" sample): no sentence.
    const good = textOf(await c.callTool({ name: "get_wallet_report", arguments: { address: walletOf("good") } }));
    expect(good).not.toContain("Swaps that cost less than expected");
    await c.close();
  });

  it("a saved report: grade, the first sentence, extra cost, coverage and the costliest swaps, with links; no audit started", async () => {
    const c = await client();
    const r = await c.callTool({ name: "get_wallet_report", arguments: { address: POOR } });
    const text = textOf(r);
    expect(text).toMatch(/^Of this wallet's last 100 swaps, the 50 we could fully measure cost \$1\.05 extra beyond fees and price impact\./);
    expect(text).toContain("Wallet grade: D, over the 19 transactions with every swap fully measured.");
    expect(text).toContain("Extra cost: $1.05, over the 50 swaps fully measured.");
    expect(text).toContain("Coverage: 81 of 100 swaps could be judged: 50 fully measured, 31 judged against peers only.");
    expect(text).toContain("Costliest swaps:");
    expect(text).toContain(`/wallet/${POOR}/swap/`);
    for (const line of ATTRIBUTION) expect(text).toContain(line);
    expect(seen.map((s) => s.path)).toEqual([`/api/audit/latest?address=${POOR}`]);
    await c.close();
  });

  it("no saved report: starts the site's audit and links to it, ready in a few minutes; a refused start says why", async () => {
    const c = await client();
    // A real wallet from lane A's saved start responses (tests/fixtures/api/audit-start-notjudged.json).
    const other = new URL(`http://x${load("tests/fixtures/api/audit-start-notjudged.json")._meta.request}`).searchParams.get("address")!;
    start = json(202, { kind: "job", jobId: "job-1" });
    const r = await c.callTool({ name: "get_wallet_report", arguments: { address: other } });
    expect(textOf(r)).toContain(`It will be ${READY_SOON} at `);
    expect(textOf(r)).toContain(`/wallet/${other}`);
    expect(seen.map((s) => s.path)).toEqual([`/api/audit/latest?address=${other}`, `/api/audit?address=${other}`]);
    expect(seen.every((s) => s.ip === "203.0.113.7")).toBe(true);
    start = json(429, { error: "rate_limited", message: "Too many new audits from this connection. Try again in a minute.", retryAfter: 42 });
    const limited = await c.callTool({ name: "get_wallet_report", arguments: { address: other } });
    expect(limited.isError).toBe(true);
    expect(textOf(limited)).toMatch(/^Too many new audits from this connection/);
    const bad = await c.callTool({ name: "get_wallet_report", arguments: { address: "not-a-wallet" } });
    expect(textOf(bad)).toMatch(/^That is not a Solana wallet address\./);
    await c.close();
  });
});

describe("get_cost_index", () => {
  it("the latest day's median total cost, the unexplained part and the DEXes, with the link and attribution", async () => {
    const c = await client();
    const r = await c.callTool({ name: "get_cost_index", arguments: {} });
    const text = textOf(r);
    // Owner, 14 Dec 2026: the index day first; every breakdown is that day's; only the trade count spans the range.
    const body = index.body as { range: { from: string; to: string }; rows: { date: string; groupType: string; tradeCount: number; pools: number | null }[] };
    const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    const all = body.rows.find((x) => x.groupType === "all" && x.date === body.range.to)!;
    const tracked = (JSON.parse(readFileSync("src/data/tracked-pools.json", "utf8")) as { pools: unknown[] }).pools.length;
    const D = day(body.range.to);
    const N = all.tradeCount.toLocaleString("en-US");
    expect(text).toMatch(new RegExp(`^Execution-cost index for ${D}, the latest day it covers\\.`));
    expect(text).toMatch(new RegExp(`On ${D}: median total cost per trade [\\d.]+ bp, across ${N} trades in the tracked pools\\.`));
    expect(text).toContain(`Pools with trades on ${D}: ${all.pools} of the ${tracked} tracked pools.`);
    expect(text).toContain(`Over the range the index covers, ${day(body.range.from)} to ${D}: `);
    expect(text).toContain(`The breakdowns below are for ${D} alone (${N} trades). The DEXes listed are those of the ${tracked} tracked pools with trades that day`);
    for (const g of ["By DEX", "By liquidity tier", "By trade size"]) expect(text).toContain(`${g}, ${D} only (median total cost):`);
    expect(text).toContain("/costs");
    for (const line of ATTRIBUTION) expect(text).toContain(line);
    await c.close();
  });
});
