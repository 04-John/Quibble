import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { auditCsv, CSV_ATTRIBUTION, CSV_COLUMNS, csvCell, csvFileName, legCells } from "@/components/audit-csv";
import { notJudgedReason } from "@/components/confidence-reasons";
import { filterLegs, peerOnly } from "@/components/report-data";
import { AuditResponse } from "@/types/api";

// GW9u's saved audit from the deployed site (11 Dec): fully judged legs, legs judged against peers only,
// and legs not judged at all.
const audit = AuditResponse.parse((JSON.parse(readFileSync("tests/fixtures/ui/audit-peers-judged.json", "utf8")) as { body: unknown }).body);

/** A small CSV reader for the test: quoted cells, doubled quotes, CRLF rows. */
function parse(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\r" && text[i + 1] === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i++;
    } else cell += c;
  }
  return rows;
}

describe("CSV export (extra 3; owner, 12 Dec 2026)", () => {
  const rows = parse(auditCsv(audit));

  it("has the report's columns, then one row per leg in the report's order", () => {
    expect(rows[0]).toEqual([...CSV_COLUMNS]);
    const legs = filterLegs(audit.legs, "all");
    expect(rows.slice(1, 1 + legs.length)).toEqual(legs.map(legCells));
    for (const r of rows.slice(1, 1 + legs.length)) expect(r).toHaveLength(CSV_COLUMNS.length);
    expect(rows.slice(1, 1 + legs.length).map((r) => r[CSV_COLUMNS.indexOf("Transaction")])).toEqual(legs.map((l) => l.txHash));
  });

  it("says Not judged with the reason, never a blank figure", () => {
    const col = (name: (typeof CSV_COLUMNS)[number]) => CSV_COLUMNS.indexOf(name);
    const lowLegs = audit.legs.filter((l) => l.unexplainedPct === null);
    expect(lowLegs.length).toBeGreaterThan(0);
    for (const leg of lowLegs) {
      const cells = legCells(leg);
      expect(cells[col("Unexplained")]).toBe("Not judged");
      expect(cells[col("Unexplained, USD")]).toBe("Not judged");
      expect(cells[col("Not judged because")]).toBe(notJudgedReason(leg.confidenceReasons));
    }
    for (const leg of audit.legs) for (const [i, c] of legCells(leg).entries()) if (CSV_COLUMNS[i] !== "Not judged because") expect(c).not.toBe("");
  });

  it("gives the peer verdict with its gap for a leg judged against peers only, and the grade otherwise", () => {
    const v = CSV_COLUMNS.indexOf("Verdict");
    const peer = audit.legs.find(peerOnly)!;
    expect(legCells(peer)[v]).toMatch(/^(In line with peers|Costlier than most peers|Cheaper than most peers), [+−]?\d+\.\d\d% vs peers' median$/);
    const graded = audit.legs.find((l) => l.grade !== null)!;
    expect(legCells(graded)[v]).toBe(graded.grade);
  });

  it("ends with the wallet, the audit's time and the CoinGecko attribution", () => {
    const tail = rows.slice(-3).map((r) => r[0]);
    expect(tail[0]).toContain(audit.wallet);
    expect(tail.slice(1)).toEqual([...CSV_ATTRIBUTION]);
  });

  it("quotes commas and quotes, and defuses formulas", () => {
    expect(csvCell("Meteora DLMM, 0.10% fee")).toBe('"Meteora DLMM, 0.10% fee"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("−$0.12")).toBe("−$0.12");
    expect(csvCell("+0.01%")).toBe("+0.01%");
    expect(csvCell("+1+cmd")).toBe("'+1+cmd");
  });

  it("names the file as drawn", () => {
    expect(csvFileName(audit.wallet)).toBe(`audit-${audit.wallet.slice(0, 4)}${audit.wallet.slice(-4)}.csv`);
  });
});
