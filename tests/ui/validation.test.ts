import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ValidationCard } from "@/components/ValidationCard";
import { ValidationView } from "@/components/ValidationView";
import { conventionNotes, conventionRows, CROSS_CHECK_NOTE, handRows, VALIDATION, validationCounts } from "@/components/validation-data";

// Lane A's published Phase 5 run (12 Dec 2026): src/data/published/validation.json, docs/VALIDATION.md and
// docs/validation/phase5-2026-12-12.json.
const doc = readFileSync("docs/VALIDATION.md", "utf8");
const unescape = (html: string) => html.replace(/<!-- -->/g, "").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const page = unescape(renderToStaticMarkup(createElement(ValidationView, { v: VALIDATION, convention: conventionRows(), notes: conventionNotes() })));

describe("screen 15 shows the run as published (SPEC 10.5)", () => {
  it("every property with Pass or Fail, its detail, and the investigation under a failure", () => {
    for (const p of VALIDATION.properties) {
      expect(page).toContain(p.name);
      expect(page).toContain(p.detail);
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
