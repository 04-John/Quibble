// Screen 06's network fee and tips (owner, 13 Dec 2026), from lane A's pure body builder over real transactions and
// SOL/USD candles saved on 13 Dec 2026 (tests/fixtures/onchain/tx-*.json, tests/fixtures/coingecko/sol-usd-minute-*.json),
// the same pairs as tests/data/network-fees.test.ts.
import { readFileSync } from "node:fs";
import Decimal from "decimal.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { FeeTransaction } from "@/data/rpc";

vi.mock("@/data/db", async (orig) => ({ ...(await orig<typeof import("@/data/db")>()), recordCalls: async () => undefined }));
const { networkFeeLamports, swapFeesBody } = await import("@/data/network-fees");
const { feesLines, FEES_UNREAD } = await import("@/components/network-fees");
const { NetworkFeesCard } = await import("@/components/NetworkFees");

const fixture = (dir: string, name: string) => JSON.parse(readFileSync(`tests/fixtures/${dir}/${name}.json`, "utf8"));
const tx = (name: string) => fixture("onchain", name).response.result as FeeTransaction;
const price = (t: number) => {
  const [ts, , , , close] = fixture("coingecko", `sol-usd-minute-${t}`).response.data.attributes.ohlcv_list[0];
  return { price: new Decimal(String(close)), at: ts as number };
};
const body = (name: string, candle: number | null) => {
  const fees = networkFeeLamports(tx(name));
  return swapFeesBody({ txHash: name, fees, solUsd: candle === null ? null : price(candle), readAt: fees.blockTime ?? 0 });
};
const html = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/&#x27;/g, "'");

describe("network fee and tips, outside the extra cost", () => {
  it("the good sample's swap: the owner's line in SOL and USD, then the parts", () => {
    const { line, parts } = feesLines(body("tx-good-3guyni", 1797094772));
    expect(line).toBe("Network fee and tips: 0.000006648 SOL ($0.000384), outside the extra cost.");
    expect(parts).toBe("Base fee 0.000005 SOL · priority fee 0.000001648 SOL · no tip");
  });

  it("a tipped transaction: the tip is added to the network fee and named in the parts", () => {
    const b = body("tx-tip-2dcimz", 1797178464);
    const { line, parts } = feesLines(b);
    const sol = new Decimal(b.networkFeeSol).plus(b.tipSol).toFixed();
    expect(line).toMatch(new RegExp(`^Network fee and tips: ${sol.replace(".", "\\.")} SOL \\(\\$0\\.0\\d+\\), outside the extra cost\\.$`));
    expect(parts).toContain("tip 0.000001 SOL");
  });

  it("no SOL price read: SOL only, never a guessed dollar figure", () => {
    expect(feesLines(body("tx-good-3guyni", null)).line).toBe("Network fee and tips: 0.000006648 SOL, outside the extra cost.");
  });

  it("the card: labelled apart from the cost split, a skeleton while reading, a plain line when it cannot be read", () => {
    const ready = html(createElement(NetworkFeesCard, { state: { kind: "ready", fees: body("tx-good-3guyni", 1797094772) } }));
    expect(ready).toContain('aria-label="Network fee and tips"');
    expect(ready).toContain("not part of the fee, impact or extra cost above");
    expect(html(createElement(NetworkFeesCard, { state: { kind: "loading" } }))).toMatch(/skel/);
    expect(html(createElement(NetworkFeesCard, { state: { kind: "unread" } }))).toContain(FEES_UNREAD);
  });

  it("the evidence page reads it once, after the legs and before the attribution; the Method page no longer says it is not shown", () => {
    const page = readFileSync("src/components/SwapEvidence.tsx", "utf8");
    expect(page.match(/<NetworkFees /g)?.length).toBe(1);
    expect(page.indexOf("<LegEvidence")).toBeLessThan(page.indexOf("<NetworkFees "));
    expect(page.indexOf("<NetworkFees ")).toBeLessThan(page.indexOf("<DataCredit />", page.indexOf("<LegEvidence")));
    const method = readFileSync("src/app/method/page.tsx", "utf8");
    expect(method).not.toContain("does not show");
    expect(method).toContain("evidence page shows");
  });
});
