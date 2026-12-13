import { describe, expect, it } from "vitest";
import { costBarLabel, costShares } from "@/components/cost-shares";
import { fmtClock, fmtCount, fmtDay, fmtDayTime, fmtPct, fmtSignedPct, fmtRank, fmtUsd, fmtUsdShort, shortAddress } from "@/components/format";
import { activeNav } from "@/components/nav-items";
import { REASON_TEXT, notJudgedReason } from "@/components/confidence-reasons";
import { ConfidenceReason } from "@/types/api";

describe("costShares", () => {
  it("splits the bar by each part's size", () => {
    const s = costShares(0.75, 0.25, 1)!;
    expect(s.map((x) => x.part)).toEqual(["fee", "impact", "unexplained"]);
    expect(s.map((x) => x.share)).toEqual([37.5, 12.5, 50]);
  });

  it("draws a negative unexplained cost as better than expected, by its size", () => {
    const s = costShares(0.1, 0.1, -0.2)!;
    expect(s[2]).toEqual({ part: "better", share: 50 });
  });

  it("draws nothing when any part was not judged", () => {
    expect(costShares(0.25, 0.03, null)).toBeNull();
    expect(costShares(null, 0.03, 0.1)).toBeNull();
    expect(costShares(0, 0, 0)).toBeNull();
  });

  it("names the parts in the text alternative", () => {
    expect(costBarLabel(costShares(0.75, 0.25, 1)!)).toBe("Fee 38 percent, expected impact 13 percent, unexplained 50 percent");
  });
});

describe("format", () => {
  it("shows percentages to two decimals", () => {
    expect(fmtPct(1.196219)).toBe("1.20%");
    expect(fmtPct(-0.0027)).toBe("0.00%");
    expect(fmtPct(0)).toBe("0.00%");
    expect(fmtPct(-0)).toBe("0.00%");
    expect(fmtPct(-0.005)).toBe("-0.01%");
    expect(fmtSignedPct(1.2801)).toBe("+1.28%");
    expect(fmtSignedPct(-0.02)).toBe("\u22120.02%");
    expect(fmtSignedPct(-0.001)).toBe("0.00%");
    expect(fmtSignedPct(0)).toBe("0.00%");
  });

  it("shows USD to the cent below $100 and to the dollar above", () => {
    expect(fmtUsd(0.5304)).toBe("$0.53");
    expect(fmtUsd(99.994)).toBe("$99.99");
    expect(fmtUsd(120.91)).toBe("$121");
    expect(fmtUsd(1356.4)).toBe("$1,356");
    expect(fmtUsd(-0.05)).toBe("-$0.05");
  });

  it("shortens an address to its first and last four characters", () => {
    expect(shortAddress("Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE")).toBe("Czfq…44zE");
  });

  it("shows a countdown as minutes and seconds, hours past an hour", () => {
    expect(fmtClock(42)).toBe("00:42");
    expect(fmtClock(41.2)).toBe("00:42");
    expect(fmtClock(0)).toBe("00:00");
    expect(fmtClock(-3)).toBe("00:00");
    expect(fmtClock(3900)).toBe("1:05:00");
  });

  it("shows counts with separators and round USD edges compactly", () => {
    expect(fmtCount(113182)).toBe("113,182");
    expect(fmtUsdShort(1000000)).toBe("$1M");
    expect(fmtUsdShort(100000)).toBe("$100k");
    expect(fmtUsdShort(10000)).toBe("$10k");
  });

  it("shows a peer rank as a whole number out of 100", () => {
    expect(fmtRank(27.77777777777778)).toBe("28");
    expect(fmtRank(71.4)).toBe("71");
  });

  it("shows days and times in UTC", () => {
    // 2026-11-03T00:00:00Z and one second before it, then 2026-12-03T08:14:00Z.
    expect(fmtDay(1793664000)).toBe("3 Nov 2026");
    expect(fmtDay(1793663999)).toBe("2 Nov 2026");
    expect(fmtDayTime(1796285640)).toBe("3 Dec 2026, 08:14 UTC");
  });
});

describe("activeNav", () => {
  it("marks the section a path belongs to", () => {
    // Owner, 13 Dec 2026: Audit (/audit) is lit on /audit, reports and swap pages; the home page lights nothing.
    expect(activeNav("/")).toBeNull();
    expect(activeNav("/audit")).toBe("/audit");
    expect(activeNav("/wallet/abc/swap/def")).toBe("/audit");
    expect(activeNav("/costs")).toBe("/costs");
    expect(activeNav("/check/So11111111111111111111111111111111111111112")).toBe("/check");
    expect(activeNav("/method/validation")).toBe("/method");
    expect(activeNav("/r/abc")).toBeNull();
  });
});

describe("notJudgedReason", () => {
  it("names the most fundamental low reason", () => {
    expect(notJudgedReason(["thin_recent_trading", "no_recent_price"])).toBe("No recent price");
    expect(notJudgedReason(["fee_lower_bound", "fee_unknown"])).toBe("Pool fee unknown");
  });

  it("never returns an empty phrase", () => {
    expect(notJudgedReason([])).toBe("Low confidence");
    expect(notJudgedReason(["fee_estimated"])).toBe("Low confidence");
  });

  it("has a sentence for every reason in the API contract", () => {
    for (const r of ConfidenceReason.options) expect(REASON_TEXT[r]).toMatch(/\S/);
  });
});
