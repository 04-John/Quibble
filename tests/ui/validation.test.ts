import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ValidationCard } from "@/components/ValidationCard";
import { ValidationView } from "@/components/ValidationView";
import { conventionNotes, conventionRows, CROSS_CHECK_NOTE, fmtDetail, handRows, VALIDATION, validationCounts } from "@/components/validation-data";

// Lane A's published Phase 5 run (12 Dec 2026): src/data/published/validation.json, docs/VALIDATION.md and
// docs/validation/phase5-2026-12-12.json.
const doc = readFileSync("docs/VALIDATION.md", "utf8");
const unescape = (html: string) => html.replace(/<!-- -->/g, "").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const page = unescape(renderToStaticMarkup(createElement(ValidationView, { v: VALIDATION, convention: conventionRows(), notes: conventionNotes() })));

describe("screen 15 shows the run as published (SPEC 10.5)", () => {
  it("every property with Pass or Fail, its detail, and the investigation under a failure", () => {
    for (const p of VALIDATION.properties) {
      expect(page).toContain(p.name);
      expect(page).toContain(fmtDetail(p.detail)); // pp figures to 3 decimals (owner, 13 Dec 2026)
      if (p.note) expect(page).toContain(p.note);
    }
    const fails = VALIDATION.properties.filter((p) => !p.pass);
    expect(fails.length).toBeGreaterThan(0);
    // Each failed property once; each failed fee-convention pool twice (desktop table and phone list).
    expect(page.match(/>Fail</g)!.length).toBe(fails.length + 2 * conventionRows().filter((r) => !r.pass).length);
    expect(page).toContain(`Fails: ${fails.map((p) => p.name).join("; ")}`);
  });

  it("the property table in the write-up says the same", () => {
    for (const p of VALIDATION.properties) expect(doc).toContain(`| ${p.name} | ${p.pass ? "Pass" : "**Fail**"} | ${p.detail}${p.note ? `. ${p.note}` : ""} |`);
  });

  it("every hand-checked swap, with the write-up's figures", () => {
    const rows = handRows();
    expect(rows).toHaveLength(VALIDATION.handChecked.swaps);
    for (const r of rows) expect(doc).toContain(`| ${r.byHand} | ${r.engine} | ${r.match ? "Match" : "DIFFERS"} |`);
    expect(validationCounts().hand).toBe(`${VALIDATION.handChecked.matched} of ${VALIDATION.handChecked.swaps}`);
  });

  it("the second method's explanation is the write-up's sentence", () => {
    expect(doc).toContain(CROSS_CHECK_NOTE);
    expect(page).toContain(CROSS_CHECK_NOTE);
  });

  it("the fee-convention check keeps the write-up's pools and each failing pool's finding word for word", () => {
    const rows = conventionRows();
    for (const r of rows) expect(doc).toContain(`| ${r.name} | ${r.dex} | ${r.fee.replace("%", "")} | ${r.blocks} | ${r.rawGap} | ${r.expected} | ${r.after} |`);
    expect(rows.filter((r) => !r.pass).map((r) => r.name)).toEqual(["GP / GLDx"]);
    const notes = conventionNotes();
    expect(notes.map((n) => n.pool)).toEqual(rows.filter((r) => !r.pass).map((r) => r.pool));
    for (const n of notes) {
      expect(doc).toContain(`**${n.lead}** ${n.text}`);
      expect(page).toContain(n.lead);
      expect(page).toContain(n.text);
    }
  });
});

describe("screen 10's validation card", () => {
  it("shows the counts and names the failing property", () => {
    const card = unescape(renderToStaticMarkup(createElement(ValidationCard)));
    const n = validationCounts();
    expect(card).toContain(n.hand);
    expect(card).toContain(n.properties);
    expect(card).toContain("Fails: Cost rises with size within a pool");
    expect(card).toContain('href="/method/validation"');
  });
});

describe("15: grades, peer gap, reference window and peer verdicts on low legs (owner, 12 Dec 2026; lane A's validation.json)", async () => {
  const { GradeDistribution } = await import("@/components/GradeDistribution");
  const { PeerGapCheck } = await import("@/components/PeerGapCheck");
  const { ReferenceWindowCheck } = await import("@/components/ReferenceWindowCheck");
  const { ConfidenceShares } = await import("@/components/ConfidenceShares");
  const { fmtTiny, lowWithVerdict } = await import("@/components/validation-data");
  const { fmtShare } = await import("@/components/index-data");
  const { fmtCount } = await import("@/components/format");
  const v = VALIDATION;
  const r = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/&#x27;/g, "'");

  it("shows each grade's share of index trades and of audited legs, with the fixed-bands sentence", () => {
    const html = r(createElement(GradeDistribution, { g: v.grades! }));
    for (const g of ["A", "B", "C", "D", "F"]) {
      expect(html).toContain(fmtShare(v.grades!.indexTrades.shares[g])!);
      expect(html).toContain(`Audited legs: ${fmtShare(v.grades!.auditedLegs.shares[g])}`);
    }
    expect(html).toContain(fmtCount(v.grades!.indexTrades.n));
    expect(html).toContain("The bands are fixed.");
  });

  it("passes the peer-gap check only when every verdict lands in the same band", () => {
    const c = v.peerGapCheck!;
    expect(r(createElement(PeerGapCheck, { c }))).toContain(c.sameBand === c.verdicts ? ">Pass<" : ">Fail<");
    expect(r(createElement(PeerGapCheck, { c: { ...c, sameBand: c.verdicts - 1 } }))).toContain(">Fail<");
    expect(fmtTiny("2.2e-47")).toBe("2.2 × 10⁻⁴⁷");
    expect(fmtTiny("0")).toBe("0");
  });

  it("shows the 1-hour against 6-hour check as measured, with no pass mark", () => {
    const html = r(createElement(ReferenceWindowCheck, { c: v.referenceWindowCheck! }));
    expect(html).toContain(`${fmtCount(v.referenceWindowCheck!.sameReference)} of ${fmtCount(v.referenceWindowCheck!.sampled)}`);
    expect(html).toContain("No pass mark was set");
    expect(html).not.toMatch(/>Pass<|>Fail</);
  });

  it("notes under Low how many not-judged legs got a peer verdict", () => {
    const p = lowWithVerdict(v.confidence)!;
    expect(p.low).toBe(473); // lane A: 328 of 473 low legs
    expect(p.cheaper + p.inLine + p.costlier).toBe(p.legs);
    expect(r(createElement(ConfidenceShares, { c: v.confidence }))).toContain(`${fmtCount(p.legs)} of these ${fmtCount(p.low)} legs were judged against peers`);
    expect(lowWithVerdict({ ...v.confidence, auditedLowWithPeerVerdict: undefined })).toBeNull();
  });
});
