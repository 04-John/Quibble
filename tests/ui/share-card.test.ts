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

describe("08 share card on lane A's real samples", () => {
  it("shows a negative total in green and a positive one not, as the report, the shared view and the image do", async () => {
    const { readFileSync: read } = await import("node:fs");
    const { createElement: h } = await import("react");
    const { renderToStaticMarkup: html } = await import("react-dom/server");
    const { ShareCard: Card } = await import("@/components/ShareCard");
    const { AuditResponse: A } = await import("@/types/api");
    const all = ["good", "average", "poor"].map((n) => A.parse((JSON.parse(read(`tests/fixtures/ui/sample-${n}.json`, "utf8")) as { body: unknown }).body));
    const neg = all.find((a) => a.summary.totalUnexplainedUsd! <= -0.005)!;
    const pos = all.find((a) => a.summary.totalUnexplainedUsd! >= 0.005)!;
    expect(html(h(Card, { audit: neg }))).toMatch(/class="num-xl[^"]*!text-on-hero-green"/);
    expect(html(h(Card, { audit: pos }))).not.toContain("!text-on-hero-green");
  });
});
