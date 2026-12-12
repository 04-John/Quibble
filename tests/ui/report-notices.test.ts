// The wallet report's notices (SPEC 8, 11, "Sample wallets"), on a real saved audit from the deployed site.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fmtDayTime } from "@/components/format";
import { reportNotices } from "@/components/report-notices";
import { AuditResponse } from "@/types/api";

const saved = AuditResponse.parse((JSON.parse(readFileSync("tests/fixtures/api/audit-saved-routed.json", "utf8")) as { body: { audit: unknown } }).body.audit);
const with_ = (n: Partial<AuditResponse["notices"]>, fromSaved = false) => ({ ...saved, fromSaved, notices: { ...saved.notices, legsFailed: 0, savedOnly: false, moreSwaps: false, ...n } });

describe("wallet report notices", () => {
  it("says nothing for a fresh, complete report under the cap", () => {
    expect(reportNotices(with_({}))).toEqual([]);
  });

  it("states the cap when the wallet had more swaps than the report covers", () => {
    const [n] = reportNotices(with_({ moreSwaps: true }));
    expect(n.key).toBe("more_swaps");
    expect(n.text).toContain(`the ${saved.notices.legCap} most recent swaps`);
  });

  it("shows the saved time of a saved report, and the saved-only notice instead of it when audits are paused", () => {
    expect(reportNotices(with_({}, true))).toEqual([{ key: "saved", icon: "info", text: `This is the report saved on ${fmtDayTime(saved.createdAt)}.` }]);
    expect(reportNotices(with_({ savedOnly: true }, true)).map((n) => n.key)).toEqual(["saved_only"]);
  });

  it("keeps the order saved, cap, failed legs", () => {
    expect(reportNotices(with_({ moreSwaps: true, legsFailed: 2 }, true)).map((n) => n.key)).toEqual(["saved", "more_swaps", "legs_failed"]);
    expect(reportNotices(with_({ legsFailed: 1 }))[0].text).toMatch(/^1 swap could not/);
  });
});
