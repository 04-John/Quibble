import { describe, expect, it } from "vitest";
import { swapCountText, windowDays } from "@/components/ShareCard";
import { readFileSync } from "node:fs";
import { AuditResponse } from "@/types/api";

const audit = AuditResponse.parse(JSON.parse(readFileSync("tests/fixtures/ui/handcheck-audit.json", "utf8")));

describe("share card text", () => {
  it("states the audit window in days", () => {
    expect(windowDays(audit)).toBe(30);
  });
  it("counts legs from the summary, and says 'most recent' when more exist", () => {
    const n = audit.summary.totalLegs;
    expect(swapCountText(audit)).toBe(`${n} swaps`);
    expect(swapCountText({ ...audit, notices: { ...audit.notices, moreSwaps: true } })).toBe(`${n} most recent swaps`);
    expect(swapCountText({ ...audit, summary: { ...audit.summary, totalLegs: 1 } })).toBe("1 swap");
  });
});

// Samples re-picked 12 Dec 2026, night (lane A): the negative total is now the "Mostly low-cost swaps" sample's.
describe("08 share card on the real samples (saved 12 Dec 2026)", () => {
  it("shows a negative total in green, as the report, the shared view and the image do", async () => {
    const { readFileSync: read } = await import("node:fs");
    const { createElement: h } = await import("react");
    const { renderToStaticMarkup: html } = await import("react-dom/server");
    const { ShareCard: Card } = await import("@/components/ShareCard");
    const { AuditResponse: A } = await import("@/types/api");
    const good = A.parse((JSON.parse(read("tests/fixtures/ui/sample-good.json", "utf8")) as { body: unknown }).body);
    expect(good.summary.totalUnexplainedUsd!).toBeLessThan(-0.005);
    expect(html(h(Card, { audit: good }))).toMatch(/class="num-xl[^"]*!text-on-hero-green"/);
    const poor = A.parse((JSON.parse(read("tests/fixtures/ui/sample-poor.json", "utf8")) as { body: unknown }).body);
    expect(poor.summary.totalUnexplainedUsd!).toBeGreaterThan(0.005);
    expect(html(h(Card, { audit: poor }))).not.toContain("!text-on-hero-green");
  });
});
