import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LegVerdict } from "@/components/LegVerdict";
import { EMPTY_FILTER_TEXT, filterLegs, judgedShare, legFilters, peerOnly } from "@/components/report-data";
import { PEER_BAND_TEXT } from "@/components/swap-evidence";
import { fmtSignedPct } from "@/components/format";
import { AuditResponse } from "@/types/api";

const load = (path: string, pick: (raw: never) => unknown) => AuditResponse.parse(pick(JSON.parse(readFileSync(path, "utf8")) as never));
// GW9u's audit saved by the site on 11 Dec: 33 legs, 16 fully judged, 14 judged against peers only.
const peers = load("tests/fixtures/ui/audit-peers-judged.json", (r: { body: unknown }) => r.body);
// Lane A's 100-leg audit, saved before peer verdicts existed.
const before = load("tests/fixtures/api/audit-saved-judged.json", (r: { body: { audit: unknown } }) => r.body.audit);

describe("judged against peers on the report (owner, 11 Dec 2026), on real saved audits", () => {
  it("counts the legs judged against peers only as the audit's summary does", () => {
    expect(peers.legs.filter(peerOnly)).toHaveLength(peers.summary.peerJudgedLegs!);
    expect(peers.legs.filter(peerOnly).length).toBeGreaterThan(0);
  });

  it("judged share: two lines and their total out of every leg", () => {
    const j = judgedShare(peers.summary);
    expect(j).toEqual({
      full: peers.summary.judgedLegs,
      peers: peers.summary.peerJudgedLegs,
      total: peers.summary.judgedLegs + peers.summary.peerJudgedLegs!,
      of: peers.legs.length,
    });
    expect(judgedShare(before.summary).peers).toBeNull();
    expect(judgedShare(before.summary).total).toBe(before.summary.judgedLegs);
  });

  it("never enters the grade counts or the unexplained totals", () => {
    const only = peers.legs.filter(peerOnly);
    expect(only.every((l) => l.grade === null && l.unexplainedUsd === null)).toBe(true);
    expect(peers.legs.filter((l) => l.grade !== null)).toHaveLength(peers.summary.judgedLegs);
    const graded = peers.legs.reduce((sum, l) => sum + (l.unexplainedUsd ?? 0), 0);
    expect(graded).toBeCloseTo(peers.summary.totalUnexplainedUsd!, 9);
  });

  it("offers the filter chip only when a leg was judged that way, and it lists exactly those legs", () => {
    expect(legFilters(peers.legs).map((f) => f.value)).toContain("peers");
    expect(legFilters(before.legs).map((f) => f.value)).not.toContain("peers");
    const listed = filterLegs(peers.legs, "peers");
    expect(listed).toHaveLength(peers.summary.peerJudgedLegs!);
    expect(listed.every(peerOnly)).toBe(true);
    for (let i = 1; i < listed.length; i++) expect(listed[i - 1].timestamp).toBeGreaterThanOrEqual(listed[i].timestamp);
    expect(EMPTY_FILTER_TEXT.peers).toBe("No swap was judged against peers only.");
  });

  it("the swap list shows the verdict pill with its gap instead of a grade", () => {
    for (const leg of peers.legs.filter(peerOnly)) {
      const html = renderToStaticMarkup(createElement(LegVerdict, { leg }));
      expect(html).toContain(PEER_BAND_TEXT[leg.peerVerdict!.band]);
      expect(html).toContain(fmtSignedPct(leg.peerVerdict!.gapPct));
      expect(html).not.toContain("Grade");
    }
  });

  it("a graded leg keeps its grade, even with a peer verdict; a leg with neither says Not judged", () => {
    const graded = peers.legs.find((l) => l.grade !== null && l.peerVerdict !== null)!;
    const html = renderToStaticMarkup(createElement(LegVerdict, { leg: graded }));
    expect(html).toContain(`Grade ${graded.grade}`);
    expect(html).not.toContain(PEER_BAND_TEXT[graded.peerVerdict!.band]);
    const neither = peers.legs.find((l) => l.grade === null && l.peerVerdict === null);
    if (neither) expect(renderToStaticMarkup(createElement(LegVerdict, { leg: neither }))).toContain("Not judged");
  });
});
