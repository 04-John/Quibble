import { describe, expect, it } from "vitest";
import { swapCountText, windowDays } from "@/components/ShareCard";
import { readFileSync } from "node:fs";
import { AuditResponse } from "@/types/api";

const audit = AuditResponse.parse(JSON.parse(readFileSync("tests/fixtures/ui/handcheck-audit.json", "utf8")));

describe("share card text", () => {
  it("states the audit window in days", () => {
    expect(windowDays(audit)).toBe(30);
  });
  it("counts swaps from the summary, and says 'most recent' when more exist", () => {
    const n = audit.summary.coverage.transactions;
    expect(swapCountText(audit)).toBe(`${n} swaps`);
    expect(swapCountText({ ...audit, notices: { ...audit.notices, moreSwaps: true } })).toBe(`${n} most recent swaps`);
    expect(swapCountText({ ...audit, summary: { ...audit.summary, coverage: { highTransactions: 0, transactions: 1 } } })).toBe("1 swap");
  });
});
