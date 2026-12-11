import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ageText, fmtPrice, legsOf, partUsd, PEERS_STEP, peerTable, rowsAround, swapNav } from "@/components/swap-evidence";
import { AuditPeersResponse } from "@/types/api";
import { AuditResponse } from "@/types/api";

const audit = AuditResponse.parse((JSON.parse(readFileSync("tests/fixtures/api/audit-saved-routed.json", "utf8")) as { body: { audit: unknown } }).body.audit);

describe("swap evidence (06)", () => {
  it("turns a part's percent into dollars of the leg's size with decimal maths", () => {
    expect(partUsd(1240, 0.25)).toBe(3.1);
    expect(partUsd(0.1, 0.3)).toBe(0.0003);
    expect(partUsd(100, null)).toBeNull();
  });

  it("states a reference's age", () => {
    expect(ageText(4)).toBe("4 s earlier");
    expect(ageText(124)).toBe("2 min 4 s earlier");
    expect(ageText(120)).toBe("2 min earlier");
  });

  it("shows prices to five significant figures", () => {
    expect(fmtPrice(0.00412049)).toBe("0.0041205");
    expect(fmtPrice(151.2345)).toBe("151.23");
    expect(fmtPrice(12345.67)).toBe("12,346");
  });

  it("steps through the swaps newest first", () => {
    const sorted = [...audit.swaps].sort((a, b) => b.timestamp - a.timestamp);
    const first = swapNav(audit, sorted[0].txHash);
    expect(first).toMatchObject({ index: 0, count: sorted.length, previous: null, next: sorted[1] ?? null });
    const last = swapNav(audit, sorted[sorted.length - 1].txHash);
    expect(last.next).toBeNull();
    expect(swapNav(audit, "missing").index).toBe(-1);
  });

  it("finds every leg of a routed transaction in order", () => {
    const routed = audit.swaps.find((s) => s.legCount > 1)!;
    const legs = legsOf(audit, routed);
    expect(legs).toHaveLength(routed.legCount);
    for (let i = 1; i < legs.length; i++) expect(legs[i].order).toBeGreaterThan(legs[i - 1].order);
  });

  describe("peer table", () => {
    // Peers built from the audit's own legs (real times, sizes and costs), never typed figures.
    const legs = audit.legs.filter((l) => l.totalCostPct !== null);
    const [mine, ...others] = legs;
    const peers = others.map((l, i) => ({ timestamp: l.timestamp, trader: null, sizeUsd: l.sizeUsd, totalCostPct: l.totalCostPct, gapPct: l.totalCostPct!, position: i + 1 }));

    it("places the swap at its position, with positions counting the swap and its peers", () => {
      const rows = peerTable({ basis: "total_cost", swapGapPct: mine.totalCostPct!, swapPosition: 2, peers }, mine, "You");
      expect(rows).toHaveLength(peers.length + 1);
      expect(rows.findIndex((r) => r.you)).toBe(1);
      expect(rows.map((r) => r.position)).toEqual(rows.map((_, i) => i + 1));
      expect(rows[1].costPct).toBe(mine.totalCostPct);
    });

    it("compares on the gap to the median when the fee is unknown", () => {
      const rows = peerTable({ basis: "fill_ratio", swapGapPct: others[0].totalCostPct!, swapPosition: 1, peers }, mine, "You");
      expect(rows[0]).toMatchObject({ you: true, costPct: others[0].totalCostPct });
      expect(rows[1].costPct).toBe(peers[0].gapPct);
    });

    it("keeps a swap past the end of the list at the end", () => {
      const rows = peerTable({ basis: "total_cost", swapGapPct: 0, swapPosition: peers.length + 5, peers }, mine, "You");
      expect(rows[rows.length - 1].you).toBe(true);
    });

    it("shows up to two rows on each side of the swap before Show all", () => {
      if (peers.length < 4) return;
      const rows = peerTable({ basis: "total_cost", swapGapPct: 0, swapPosition: 1, peers }, mine, "You");
      expect(rowsAround(rows).length).toBe(Math.min(5, rows.length));
      expect(rowsAround(rows)[0].you).toBe(true);
      const last = peerTable({ basis: "total_cost", swapGapPct: 0, swapPosition: peers.length + 1, peers }, mine, "You");
      expect(rowsAround(last).at(-1)?.you).toBe(true);
    });
  });

  describe("peer table on lane A's saved responses", () => {
    const load = (name: string) => {
      const f = JSON.parse(readFileSync(`tests/fixtures/api/peers-${name}.json`, "utf8")) as { body: unknown; _meta: { request: string } };
      const q = new URL(f._meta.request, "http://x").searchParams;
      return { data: AuditPeersResponse.parse(f.body), tx: q.get("tx")!, order: Number(q.get("order")) };
    };
    const own = { timestamp: 0, sizeUsd: 0, totalCostPct: null, txHash: "", order: 0 };

    for (const name of ["total-cost", "fill-ratio"]) {
      it(`${name}: the swap stands at swapPosition among its peers, ordered by the cost column`, () => {
        const { data } = load(name);
        const rows = peerTable(data, { ...own, totalCostPct: data.swapGapPct }, "You");
        expect(rows).toHaveLength(data.peers.length + 1);
        expect(rows.find((r) => r.you)?.position).toBe(data.swapPosition);
        if (data.basis === "fill_ratio") {
          expect(data.peers.every((p) => p.totalCostPct === null)).toBe(true);
          const costs = rows.map((r) => r.costPct as number);
          expect(costs.every((c, i) => i === 0 || c >= costs[i - 1])).toBe(true);
        }
      });

      it(`${name}: each "Show more" widens around the swap until every peer shows`, () => {
        const { data } = load(name);
        const rows = peerTable(data, own, "You");
        let around = 2;
        let shown = rowsAround(rows, around);
        expect(shown).toHaveLength(5);
        while (shown.length < rows.length) {
          const next = rowsAround(rows, (around += PEERS_STEP));
          expect(next.some((r) => r.you)).toBe(true);
          expect(next.length - shown.length).toBeLessThanOrEqual(2 * PEERS_STEP);
          shown = next;
        }
        expect(shown).toHaveLength(rows.length);
      });
    }
  });
});
