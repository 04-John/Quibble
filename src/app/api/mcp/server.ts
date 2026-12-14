// The MCP server behind /api/mcp (owner, 13 Dec 2026): three read-only tools that answer from the site's own
// route handlers, called in-process with the caller's connection headers, so the per-IP limits and the daily
// call budget are the site's own, and the figures and wording come from the same functions the pages use. No
// new maths.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import Decimal from "decimal.js";
import { z } from "zod";
import { GET as auditStartRoute } from "@/app/api/audit/route";
import { GET as auditLatestRoute } from "@/app/api/audit/latest/route";
import { GET as indexRoute } from "@/app/api/index/route";
import { GET as pretradeRoute } from "@/app/api/pretrade/route";
import { GET as tokenSearchRoute } from "@/app/api/token-search/route";
import { siteUrl } from "@/app/site-url";
import { isSolanaAddress } from "@/components/address";
import { costliestSwaps } from "@/components/costliest";
import { fmtCount, fmtDay, fmtDayTime, fmtUsd, fmtUsdSigned, shortAddress } from "@/components/format";
import { GROUP_MIN_TRADES, allRow, fmtBp, fmtShare, groupItems, latestDate, tailOf, totalTrades } from "@/components/index-data";
import { netText } from "@/components/findings";
import { methodData } from "@/components/method-data";
import { pretradeLead, reportLead } from "@/components/leads";
import { MAX_SIZE, PARTIAL_TRADES, cheapestPool, checkHref, headline, poolLabel, poolRows, readLines, usdRangeText } from "@/components/pretrade-data";
import { coverageText } from "@/components/report-data";
import { PRODUCT_NAME } from "@/lib/brand";
import { withWalletGrade } from "@/data/audit-plan";
import { ApiError, AuditResponse, AuditStartResponse, IndexResponse, PretradeResponse, TokenSearchResponse } from "@/types/api";

/** The attribution every answer carries (DESIGN.md, Attribution). */
export const ATTRIBUTION = [
  "On-chain data provided by GeckoTerminal (https://www.geckoterminal.com)",
  "Powered by CoinGecko API (https://www.coingecko.com/en/api/)",
] as const;

/** Said when a wallet with no saved report gets a new audit (owner, 13 Dec 2026). */
export const READY_SOON = "ready in a few minutes";

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
type Handler = (request: Request) => Promise<Response>;
type Answer = { content: { type: "text"; text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean };

/** The headers a route reads to know the caller's connection (src/lib/client-key.ts); nothing else is passed on. */
function connectionHeaders(from: Headers): Headers {
  const h = new Headers();
  for (const name of ["x-real-ip", "x-forwarded-for"]) {
    const v = from.get(name);
    if (v) h.set(name, v);
  }
  return h;
}

/** One answer: the text, the links, then the attribution, with the same facts as structured content. */
function answer(lines: (string | null)[], links: string[], data: Record<string, unknown>): Answer {
  const text = [...lines.filter((l): l is string => l !== null), "", ...links, "", ...ATTRIBUTION].join("\n");
  return { content: [{ type: "text", text }], structuredContent: { ...data, links, attribution: [...ATTRIBUTION] } };
}

/** A route's refusal or failure, in its own words, with the attribution and a link to the page. */
function refusal(message: string, links: string[], extra: Record<string, unknown> = {}): Answer {
  return { ...answer([message], links, { error: message, ...extra }), isError: true };
}

/** The route's own message from an error body, else a plain fallback. */
function messageOf(body: unknown, fallback: string): string {
  const e = ApiError.safeParse(body);
  return e.success ? e.data.message : fallback;
}

/** Builds the server for one request; `headers` are the caller's, for the routes' per-IP limits. */
export function mcpServer(headers: Headers): McpServer {
  const site = siteUrl();
  const fwd = connectionHeaders(headers);
  const call = async (route: Handler, path: string): Promise<{ status: number; body: unknown }> => {
    const res = await route(new Request(`http://internal${path}`, { headers: fwd }));
    return { status: res.status, body: await res.json().catch(() => null) };
  };

  const server = new McpServer({ name: PRODUCT_NAME, version: "1.0.0" }, { instructions: `${PRODUCT_NAME} audits what Solana swaps really cost. Read-only: nothing is signed and no funds can move.` });

  server.registerTool(
    "check_trade_cost",
    {
      title: "Check a trade's likely cost",
      description:
        "Before a Solana swap: the likely cost of buying or selling a token in each of its pools, from the last 24 hours of trades, and the pool with the lowest likely cost. Give the token's name, symbol or mint.",
      inputSchema: {
        token: z.string().trim().min(2).max(64).describe("The token's name, symbol or mint address"),
        size_usd: z.number().positive().max(MAX_SIZE).describe("Trade size in US dollars"),
        side: z.enum(["buy", "sell"]).describe("buy or sell the token"),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ token, size_usd, side }) => {
      const checkPage = `${site}/check`;
      let mint = token;
      if (!MINT.test(token)) {
        const s = await call(tokenSearchRoute, `/api/token-search?q=${encodeURIComponent(token)}`);
        if (s.status !== 200) return refusal(messageOf(s.body, "Token search is not reachable right now. Give the token's mint instead."), [checkPage]);
        const found = TokenSearchResponse.parse(s.body);
        const only = found.match ?? (found.matches.length === 1 ? found.matches[0].mint : null);
        if (!only) {
          if (found.matches.length === 0) return refusal(`No Solana token matched "${token}". Give its mint instead.`, [checkPage]);
          // Several tokens share the name: list them and let the caller choose; never pick one for them.
          const list = found.matches.map((m) => `- ${m.symbol ?? "?"} (${m.name ?? "no name"}): mint ${m.mint}, ${fmtCount(m.pools)} pools, ${fmtUsd(m.liquidityUsd)} liquidity`);
          return answer([`Several Solana tokens match "${token}". Call again with the mint of the one you mean:`, ...list], [checkPage], { query: token, matches: found.matches });
        }
        mint = only;
      }
      const page = `${site}${checkHref(mint, size_usd, side)}`;
      const r = await call(pretradeRoute, `/api/pretrade?mint=${mint}&sizeUsd=${size_usd}&side=${side}`);
      if (r.status !== 200) return refusal(messageOf(r.body, "The pre-trade check could not be worked out."), [page], { mint });
      const res = PretradeResponse.parse(r.body);
      const name = res.symbol ?? shortAddress(res.mint);
      const rows = poolRows(res.pools);
      const cheapest = cheapestPool(res.pools);
      const h = headline(res);
      const likely = h.kind === "range" ? usdRangeText(h.low, h.high) : h.kind === "expected" ? h.value : null;
      const pools = rows.map((p) => {
        const parts = [p.range ? `likely cost ${p.range}${p.feeAtLeast ? " or more" : ""}` : p.reason, p.fee && `fee ${p.fee}${p.feeAtLeast ? " (at least)" : ""}`, p.impact && `expected impact ${p.impact}`, p.liquidity && `${p.liquidity} liquidity`, `${p.tradesText} trades in 24 hours`, p.largeTrades, p.note, p.partialTrades ? PARTIAL_TRADES : null];
        return { pool: p.label, address: p.address, tags: p.tags, text: parts.filter(Boolean).join(", ") };
      });
      const notes = readLines(res.pools);
      return answer(
        [
          pretradeLead(res, name) ?? `No pool of ${name} has enough recent trades to estimate a ${side} of $${fmtCount(size_usd)}.`,
          "",
          `Pools (likely cost as a share of the trade, from the last 24 hours):`,
          ...pools.map((p) => `- ${p.pool}${p.tags.length ? ` [${p.tags.join(", ")}]` : ""}: ${p.text}`),
          ...(notes.length ? ["", "How to read this:", ...notes.map((n) => `- ${n}`)] : []),
          "",
          "Estimates from public onchain trades. Not financial advice.",
        ],
        [page],
        { mint: res.mint, symbol: res.symbol, sizeUsd: res.sizeUsd, side: res.side, asOf: res.asOf, cheapestPool: cheapest ? poolLabel(cheapest, res.pools) : null, likelyCostUsd: likely, likelyCostAtLeast: h.kind !== "none" && h.atLeast, pools, notes },
      );
    },
  );

  server.registerTool(
    "get_wallet_report",
    {
      title: "Get a wallet's swap cost report",
      description:
        "What a Solana wallet's recent swaps cost beyond fees and price impact: its saved report's grade, extra cost, coverage and costliest swaps. If no report is saved, starts one (it is ready in a few minutes at the link).",
      inputSchema: { address: z.string().trim().describe("A Solana wallet address") },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ address }) => {
      if (!isSolanaAddress(address)) return refusal("That is not a Solana wallet address.", [`${site}/audit`]);
      const page = `${site}/wallet/${address}`;
      const latest = await call(auditLatestRoute, `/api/audit/latest?address=${address}`);
      let audit: AuditResponse | null = latest.status === 200 ? AuditResponse.parse(latest.body) : null;
      if (!audit) {
        if (latest.status !== 404) return refusal(messageOf(latest.body, "The saved report could not be read."), [page]);
        // No saved report: the same audit the site starts, with the same limits (owner, 13 Dec 2026).
        const start = await call(auditStartRoute, `/api/audit?address=${address}`);
        const parsed = AuditStartResponse.safeParse(start.body);
        if ((start.status === 200 || start.status === 202) && parsed.success && parsed.data.kind === "job") {
          return answer([`No report of this wallet was saved, so an audit has started. It will be ${READY_SOON} at ${page}`], [page], { wallet: address, status: "started" });
        }
        if (start.status === 200 && parsed.success && parsed.data.kind === "saved") audit = parsed.data.audit;
        else return refusal(messageOf(start.body, "The audit could not be started."), [page], { wallet: address });
      }
      const a = withWalletGrade(audit);
      const s = a.summary;
      const grade = s.walletGrade === null ? "Not graded: no transaction had every swap fully measured." : `${s.walletGrade}, over the ${fmtCount(s.walletGradeSwaps)} transactions with every swap fully measured.`;
      const extra = s.totalUnexplainedUsd === null ? "Not judged: no swap could be fully measured." : `${fmtUsdSigned(s.totalUnexplainedUsd)}, over the ${fmtCount(s.judgedLegs)} swaps fully measured.`;
      const listed = costliestSwaps(a);
      // When the listed swaps alone come to more than the total, say what brought it down, as the report's finding does
      // (owner, 14 Dec 2026): text only, the page's own sentence and figures.
      const listedUsd = listed.reduce((n, c) => n.plus(c.swap.unexplainedUsd), new Decimal(0));
      const offset =
        s.totalUnexplainedUsd !== null && listed.length > 0 && listedUsd.gt(s.totalUnexplainedUsd)
          ? `Swaps that cost less than expected ${netText(new Decimal(s.totalUnexplainedUsd))}, over the ${fmtCount(s.judgedLegs)} swaps fully measured.`
          : null;
      const costly = listed.map((c) => ({
        pair: c.pair,
        extraUsd: fmtUsd(c.swap.unexplainedUsd),
        at: fmtDayTime(c.swap.timestamp),
        link: `${page}/swap/${c.swap.txHash}`,
      }));
      return answer(
        [
          reportLead(a, "wallet"),
          "",
          `Wallet grade: ${grade}`,
          `Extra cost: ${extra}`,
          `Coverage: ${coverageText(s)}`,
          ...(costly.length ? ["", "Costliest swaps:", ...costly.map((c) => `- ${c.pair}: ${c.extraUsd} extra, ${c.at} (${c.link})`)] : []),
          offset,
          "",
          `Saved ${fmtDayTime(a.createdAt)}. Swaps made since then are not included.`,
        ],
        [page],
        { wallet: a.wallet, status: "saved", savedAt: a.createdAt, firstSentence: reportLead(a, "wallet"), walletGrade: s.walletGrade, extraCostUsd: s.totalUnexplainedUsd, coverage: coverageText(s), costliestSwaps: costly },
      );
    },
  );

  server.registerTool(
    "get_cost_index",
    {
      title: "Get the Solana execution cost index",
      description: "The latest daily execution cost index for Solana swaps: the median total cost per trade across every tracked pool, the unexplained part, and the figures by DEX.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const page = `${site}/costs`;
      const r = await call(indexRoute, "/api/index?days=7");
      if (r.status !== 200) return refusal(messageOf(r.body, "The index could not be read."), [page]);
      const index = IndexResponse.parse(r.body);
      const date = latestDate(index);
      if (!date) return refusal("The index has no days yet. It is built once a day from the tracked pools' trades.", [page]);
      const dayOf = (d: string) => fmtDay(Date.parse(`${d}T00:00:00Z`) / 1000);
      const day = dayOf(date);
      const all = allRow(index, date);
      const total = fmtBp(all?.medianTotalPct ?? null);
      const tail = all ? tailOf(all) : null;
      // Every breakdown is for the index day alone; only the trade count spans the range (owner, 14 Dec 2026).
      const group = (type: "dex" | "tier" | "size") => groupItems(index, type, date).map((d) => ({ group: d.label, medianTotal: d.total, trades: d.trades }));
      const [dexes, tiers, sizes] = [group("dex"), group("tier"), group("size")];
      const tracked = methodData().pools.total; // the tracked list as committed (src/data/tracked-pools.json), as /method counts it
      const dayTrades = fmtCount(all?.tradeCount ?? 0);
      const rows = (title: string, items: typeof dexes) =>
        items.length ? ["", `${title}, ${day} only (median total cost):`, ...items.map((d) => `- ${d.group}: ${d.medianTotal} (${fmtCount(d.trades)} trades)`)] : [];
      return answer(
        [
          `Execution-cost index for ${day}, the latest day it covers. It is rebuilt once a day.`,
          total === null ? `No median total cost was recorded for ${day}.` : `On ${day}: median total cost per trade ${total}, across ${dayTrades} trades in the tracked pools.`,
          tail && `The unexplained part that day: median ${tail.median}, p90 ${tail.p90}, ${tail.cOrWorse} graded C or worse.`,
          all?.pools != null ? `Pools with trades on ${day}: ${fmtCount(all.pools)} of the ${fmtCount(tracked)} tracked pools. High confidence: ${fmtShare(all.highShare) ?? "not recorded"} of that day's trades.` : null,
          `Over the range the index covers, ${dayOf(index.range.from)} to ${dayOf(index.range.to)}: ${fmtCount(totalTrades(index))} trades analysed. That count is the only figure here that spans the range; each day's medians stand alone.`,
          "",
          `The breakdowns below are for ${day} alone (${dayTrades} trades). The DEXes listed are those of the ${fmtCount(tracked)} tracked pools with trades that day; a group with fewer than ${GROUP_MIN_TRADES} trades that day is left out.`,
          ...rows("By DEX", dexes),
          ...rows("By liquidity tier", tiers),
          ...rows("By trade size", sizes),
        ],
        [page],
        { date, medianTotal: total, dayTrades: all?.tradeCount ?? null, unexplained: tail, range: index.range, rangeTrades: totalTrades(index), poolsWithTrades: all?.pools ?? null, trackedPools: tracked, byDex: dexes, byTier: tiers, bySize: sizes },
      );
    },
  );

  return server;
}
