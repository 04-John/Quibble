import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import MethodPage from "@/app/method/page";
import { NOT_JUDGED_REASONS, REASON_TEXT } from "@/components/confidence-reasons";
import { fmtPct } from "@/components/format";
import { PEER_BAND_TEXT } from "@/components/swap-evidence";
import { TIER_BOUNDARY_MARGIN } from "@/data/pumpswap-audit";
import { CANDLE_HIGH_FEE_PCT } from "@/engine/confidence";
import { PEER_GAP_FLOOR_PCT } from "@/engine/peerverdict";

vi.mock("@/components/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => children }));

const html = renderToStaticMarkup(createElement(MethodPage)).replace(/&#x27;/g, "'").replace(/&quot;/g, '"');

describe("14 Method (owner, 12 Dec 2026)", () => {
  it("has a Judged against peers section: the three bands, the gap floor, medium at most, never graded or totalled", () => {
    expect(html).toContain('id="vs-peers"');
    for (const t of Object.values(PEER_BAND_TEXT)) expect(html).toContain(t);
    expect(html).toContain(`${PEER_GAP_FLOOR_PCT.toString()} percentage points`);
    expect(html).toMatch(/medium\s+confidence at most, has no grade and no unexplained cost, and is never counted in a total or a grade/);
  });

  it("lists every reason the current method gives for Not judged, and not the retired one", () => {
    for (const r of NOT_JUDGED_REASONS) expect(html).toContain(REASON_TEXT[r].slice(1));
    expect(NOT_JUDGED_REASONS).toContain("candle_high_fee");
    expect(NOT_JUDGED_REASONS).toContain("fee_unverified");
    expect(NOT_JUDGED_REASONS).not.toContain("candle_fee_over_030");
    expect(html).not.toContain(REASON_TEXT.candle_fee_over_030.slice(1));
  });

  it("reads the confidence rule's candle threshold from lane A's constant", () => {
    expect(html).toContain(`a one-second candle in a pool with a fee of ${fmtPct(CANDLE_HIGH_FEE_PCT.toNumber())} or more`);
  });

  it("notes transfer-fee tokens and PumpSwap fees", () => {
    expect(html).toContain("Transfer-fee tokens.");
    expect(html).toContain("PumpSwap.");
    expect(html).toContain(`within ${TIER_BOUNDARY_MARGIN.times(100).toString()}% of a tier`);
  });

  it("states the grade bands are fixed, with the decided wording", () => {
    expect(html).toMatch(/These bands are fixed\. Most market trades grade A, which is what makes a C or worse meaningful\./);
    expect(html).not.toMatch(/provisional/i);
  });
});
