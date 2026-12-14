import { readFileSync, writeFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import QRCode from "qrcode";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReceiptPaper, ReceiptPreview } from "@/components/Receipt";
import { RECEIPT_ATTRIBUTION, RECEIPT_PREVIEW_TITLE, RECEIPT_TAGLINE, RECEIPT_X_TEXT, qrPath, receiptData, receiptShareUrl, receiptUsd, receiptXIntent } from "@/components/receipt-data";
import { RECEIPT_PAPER, RECEIPT_PREVIEW_SIZE, RECEIPT_SIZE, RECEIPT_TOKENS } from "@/components/receipt-tokens";
import { coverageText } from "@/components/report-data";
import { withWalletGrade } from "@/data/audit-plan";
import { AuditResponse } from "@/types/api";

// "Get your receipt" (owner, 14 Dec 2026). The three sample wallets' saved reports, as saved: a positive total
// (812AJc, "Costlier swaps"), one that rounds to zero (82ureU, "Mostly low-cost swaps") and a negative one
// (CGMeSH, "Typical swaps").
const audit = (name: string) => withWalletGrade(AuditResponse.parse((JSON.parse(readFileSync(`tests/fixtures/ui/sample-${name}.json`, "utf8")) as { body: unknown }).body));
const poor = audit("poor");
const good = audit("good");
const average = audit("average");

const flag = vi.hoisted(() => ({ on: true }));
vi.mock("@/config/features", async (orig) => {
  const real = await orig<typeof import("@/config/features")>();
  return { ...real, isOn: (f: string) => (f === "receiptCard" ? flag.on : real.isOn(f as never)) };
});
const savedFor = vi.hoisted(() => ({ map: new Map<string, unknown>() }));
vi.mock("@/app/r/[address]/saved-audit", () => ({ latestSavedAudit: async (w: string) => savedFor.map.get(w) ?? null }));

/** A PNG's pixels (8-bit RGB or RGBA, not interlaced, as the image renderer writes them), decoded with zlib alone. */
function decodePng(buf: Buffer): { width: number; height: number; at: (x: number, y: number) => [number, number, number] } {
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const type = buf[25];
  expect(buf[24]).toBe(8);
  expect(buf[28]).toBe(0);
  const bpp = type === 6 ? 4 : type === 2 ? 3 : 0;
  expect(bpp).toBeGreaterThan(0);
  const parts: Buffer[] = [];
  for (let o = 8; o < buf.length; ) {
    const len = buf.readUInt32BE(o);
    if (buf.toString("latin1", o + 4, o + 8) === "IDAT") parts.push(buf.subarray(o + 8, o + 8 + len));
    o += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const stride = width * bpp;
  const px = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const v = raw[y * (stride + 1) + 1 + i];
      const a = i >= bpp ? px[y * stride + i - bpp] : 0;
      const b = y > 0 ? px[(y - 1) * stride + i] : 0;
      const c = i >= bpp && y > 0 ? px[(y - 1) * stride + i - bpp] : 0;
      const p = a + b - c;
      const pr = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      px[y * stride + i] = (v + [0, a, b, (a + b) >> 1, pr][f]) & 255;
    }
  }
  return { width, height, at: (x, y) => [px[y * stride + x * bpp], px[y * stride + x * bpp + 1], px[y * stride + x * bpp + 2]] };
}
const lum = ([r, g, b]: [number, number, number]) => 0.299 * r + 0.587 * g + 0.114 * b;
/** How often a row flips between the paper (light) and the ground (dark) from x0 to x1. */
const changes = (img: ReturnType<typeof decodePng>, y: number, x0: number, x1: number) => {
  let n = 0;
  let prev = lum(img.at(x0, y)) > 128;
  for (let x = x0 + 1; x < x1; x++) {
    const cur = lum(img.at(x, y)) > 128;
    if (cur !== prev) n++;
    prev = cur;
  }
  return n;
};
/** Pixels dark enough to be text (the grain is far lighter) on one row of the paper. */
const inkIn = (img: ReturnType<typeof decodePng>, y: number, x0: number, x1: number) => {
  let n = 0;
  for (let x = x0; x < x1; x++) if (lum(img.at(x, y)) < 170) n++;
  return n;
};

const html = (a: AuditResponse) => renderToStaticMarkup(createElement(ReceiptPaper, { data: receiptData(a), logo: "/logo/quibble-logo-light.svg", font: "monospace" }));
const text = (a: AuditResponse) => html(a).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");

describe("receipt contents, from the saved report alone", () => {
  it("812AJc (positive total): the report's totals, the three costliest swaps and the coverage", () => {
    expect(poor.wallet.startsWith("812AJc")).toBe(true);
    const d = receiptData(poor);
    const s = poor.summary;
    expect(d.header).toEqual([
      { label: "Wallet", value: "812A…W9nC" },
      { label: "Period", value: expect.stringMatching(/^\d+ \w{3} 2026 – \d+ \w{3} 2026$/) },
      // As the report says "100 most recent swaps" when the wallet has more.
      { label: poor.notices.moreSwaps ? "Most recent swaps" : "Swaps", value: String(s.totalLegs) },
      { label: "Fully measured", value: String(s.judgedLegs) },
    ]);
    expect(d.total).toEqual({ label: "Extra you paid", value: "$1.05", below: false });
    expect(d.costs.map((c) => c.label)).toEqual([expect.stringMatching(/^Pool fees(, at least)?$/), "Price impact"]);
    expect(d.costs[0].value).toBe(`$${s.totalFeeUsd!.toFixed(2)}`);
    expect(d.costs[1].value).toBe(`$${s.totalImpactUsd!.toFixed(2)}`);
    expect(d.costsNote).toBe("Over the 50 swaps fully measured.");
    // The same three as the report's "Costliest swaps", with side and size from the saved swap and its first leg.
    expect(d.swaps.map((x) => x.extra)).toEqual(["$1.73", "$1.18", "$1.13"]);
    expect(d.swaps.map((x) => x.pair)).toEqual(["BLOXIOM / SOL", "BLOXIOM / SOL", "FFM / SOL"]);
    for (const x of d.swaps) {
      expect(x.side).toMatch(/^(Buy|Sell)$/);
      expect(x.size).toMatch(/^\$[\d,.]+$/);
    }
    // Coverage: the report's own counts (coverageText says "81 of 100 … 50 fully measured, 31 judged against peers").
    expect(coverageText(s)).toBe("81 of 100 swaps could be judged: 50 fully measured, 31 judged against peers only.");
    expect(d.coverage).toEqual([
      { label: "Fully measured", value: "50" },
      { label: "Judged against peers", value: "31" },
      { label: "Not judged", value: "19" },
    ]);
    expect(d.grade).toBe(s.walletGrade);
    expect(d.grade).not.toBeNull();
    const t = text(poor);
    for (const w of ["SWAP RECEIPT", "Extra you paid", "$1.05", "Costliest swaps", "Wallet grade", RECEIPT_TAGLINE, RECEIPT_ATTRIBUTION]) expect(t).toContain(w);
  });

  it("82ureU (total above zero but under a cent): 'under $0.01', and no costliest swaps listed, as the shared report says", () => {
    expect(good.wallet.startsWith("82ureU")).toBe(true);
    const d = receiptData(good);
    // Owner, 14 Dec 2026: above zero but rounding to $0.00 reads "under $0.01".
    expect(good.summary.totalUnexplainedUsd).toBeGreaterThan(0);
    expect(d.total).toEqual({ label: "Extra you paid", value: "under $0.01", below: false });
    expect(d.costs.map((c) => c.value)).toEqual(["under $0.01", "under $0.01"]);
    expect(d.offset).toBeNull();
    expect(d.swaps).toEqual([]);
    expect(text(good)).toContain("No swaps cost more than expected");
    expect(d.coverage.at(-1)).toEqual({ label: "Not judged", value: "0" });
  });

  it("CGMeSH (negative total): the report's 'less than expected' wording, never a minus sign", () => {
    expect(average.wallet.startsWith("CGMeSH")).toBe(true);
    const d = receiptData(average);
    expect(d.total).toEqual({ label: "Less than expected", value: "$0.03", below: true });
    expect(text(average)).not.toContain("−");
    expect(text(average)).not.toContain("Extra you paid");
  });

  it("the link preview: logo, wallet, the three totals with the total highlighted, the stamp, the headline and the site", () => {
    for (const a of [poor, good, average]) {
      const d = receiptData(a);
      const out = renderToStaticMarkup(createElement(ReceiptPreview, { data: d, logo: "/logo/quibble-logo-light.svg", font: "monospace", headFont: "sans-serif" }));
      const t = out.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      expect(out).toContain('alt="quibble"');
      expect(t).toContain(d.header[0].value);
      for (const l of [...d.costs, d.total]) expect(t).toContain(`${l.label} ${l.value}`);
      expect(out).toMatch(new RegExp(`background-color:${RECEIPT_TOKENS["--color-highlight"]}[^>]*>(<[^>]+>)*<span[^>]*>${d.total.label}`));
      expect(t).toContain(`Wallet grade ${d.grade}`);
      expect(t).toContain(RECEIPT_PREVIEW_TITLE);
      expect(t).toContain(d.site);
      expect(t).toContain(RECEIPT_ATTRIBUTION);
    }
    expect(RECEIPT_PREVIEW_TITLE).toBe("My Solana swap receipt");
  });

  it("a dollar amount above zero that rounds to $0.00 reads 'under $0.01'; exactly zero stays $0.00", () => {
    const s = good.summary;
    for (const v of [s.totalUnexplainedUsd!, s.totalFeeUsd!, s.totalImpactUsd!]) {
      expect(v).toBeGreaterThan(0);
      expect(receiptUsd(v)).toBe("under $0.01");
    }
    expect(receiptUsd(0)).toBe("$0.00");
    expect(receiptUsd(poor.summary.totalUnexplainedUsd!)).toBe("$1.05");
  });

  it("under the costliest swaps, when they add up to more than the total, the report's own sentence", async () => {
    const { findings } = await import("@/components/findings");
    // 812AJc: $1.73 + $1.18 + $1.13 listed against $1.05 in all; the report's finding says the same sentence.
    expect(receiptData(poor).offset).toBe("Swaps that cost less than expected brought the total down to $1.05.");
    expect(JSON.stringify(findings(poor))).toContain("Swaps that cost less than expected brought the total down to $1.05.");
    expect(text(poor)).toContain("Swaps that cost less than expected brought the total down to $1.05.");
    // CGMeSH, below zero: the report's own wording for a total under nothing.
    expect(receiptData(average).offset).toBe("Swaps that cost less than expected brought the total below zero: $0.03 less than expected.");
    // 82ureU lists no costly swap: no sentence.
    expect(receiptData(good).offset).toBeNull();
  });

  it("uses no wording about the person", () => {
    for (const a of [poor, good, average]) expect(text(a)).not.toMatch(/\b(you are|you're|bad trader|good trader|smart|dumb|noob|degen|rekt)\b/i);
  });

  it("uses the design tokens' own values (light theme)", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    for (const [name, value] of Object.entries(RECEIPT_TOKENS)) expect(css.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim().toLowerCase(), name).toBe(value);
  });
});

describe("QR code and share links", () => {
  it("the QR code encodes the shared report's address, /r/<address>", () => {
    const d = receiptData(poor);
    expect(d.qr.target).toBe(receiptShareUrl(poor.wallet));
    expect(d.qr.target).toMatch(new RegExp(`^https://[^/]+/r/${poor.wallet}$`));
    // The drawn modules are exactly those of a QR code for that address.
    const { modules } = QRCode.create(d.qr.target, { errorCorrectionLevel: "M" });
    let dark = 0;
    for (let i = 0; i < modules.data.length; i++) dark += modules.data[i] ? 1 : 0;
    expect((d.qr.path.match(/M/g) ?? []).length).toBe(dark);
    expect(d.qr).toEqual({ target: d.qr.target, ...qrPath(d.qr.target) });
    expect(html(poor)).toContain(`aria-label="QR code: ${d.qr.target}"`);
  });

  it("Share on X: the owner's sentence plus the /r/ link", () => {
    const u = new URL(receiptXIntent(poor.wallet));
    expect(u.origin + u.pathname).toBe("https://x.com/intent/tweet");
    expect(u.searchParams.get("text")).toBe(RECEIPT_X_TEXT);
    expect(RECEIPT_X_TEXT).toBe("My Solana swap receipt from quibble");
    expect(u.searchParams.get("url")).toBe(receiptShareUrl(poor.wallet));
  });
});

describe("GET /r/[address]/receipt.png", () => {
  beforeEach(() => {
    flag.on = true;
    savedFor.map = new Map([poor, good, average].map((a) => [a.wallet, a]));
  });
  const get = async (wallet: string) => {
    const { GET } = await import("@/app/r/[address]/receipt.png/route");
    return GET(new Request(`http://localhost/r/${wallet}/receipt.png`), { params: Promise.resolve({ address: wallet }) });
  };

  // One wallet per test: the renderer is slow to start when the whole suite runs at once.
  it.each([["812AJc", poor], ["82ureU", good], ["CGMeSH", average]] as const)("returns a 1080 by 1350 PNG for %s", async (_name, a) => {
    {
      const r = await get(a.wallet);
      expect(r.status).toBe(200);
      expect(r.headers.get("content-type")).toBe("image/png");
      const png = Buffer.from(await r.arrayBuffer());
      expect(png.subarray(1, 4).toString()).toBe("PNG");
      expect({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) }).toEqual(RECEIPT_SIZE);
      if (process.env.RECEIPT_SHOTS) writeFileSync(`${process.env.RECEIPT_SHOTS}/receipt-${a.wallet.slice(0, 6)}.png`, png);
      // Owner, 14 Dec 2026: the whole receipt inside the frame. Both torn edges are drawn (teeth alternate paper
      // and ground along their middle row), and the last line of text, the attribution, sits clear of the bottom edge.
      const img = decodePng(png);
      const top = (RECEIPT_SIZE.height - RECEIPT_PAPER.height) / 2;
      const left = (RECEIPT_SIZE.width - RECEIPT_PAPER.width) / 2;
      const bottomEdge = top + RECEIPT_PAPER.height - RECEIPT_PAPER.edge;
      const teeth = Math.round(RECEIPT_PAPER.width / RECEIPT_PAPER.tooth);
      expect(changes(img, top + RECEIPT_PAPER.edge / 2, left, left + RECEIPT_PAPER.width), "top edge").toBeGreaterThanOrEqual(2 * teeth - 4);
      expect(changes(img, bottomEdge + RECEIPT_PAPER.edge / 2, left, left + RECEIPT_PAPER.width), "bottom edge").toBeGreaterThanOrEqual(2 * teeth - 4);
      let last = -1;
      for (let y = bottomEdge - 1; y > top && last < 0; y--) if (inkIn(img, y, left + 20, left + RECEIPT_PAPER.width - 20) >= 3) last = y;
      expect(bottomEdge - last, "gap between the attribution and the bottom edge").toBeGreaterThanOrEqual(10);
      expect(bottomEdge - last, "the attribution is the last line, near the bottom").toBeLessThan(80);
    }
  }, 180_000);

  it.each([["812AJc", poor], ["82ureU", good], ["CGMeSH", average]] as const)("the link preview is a 1200 by 630 PNG for %s", async (_name, a) => {
    const { GET } = await import("@/app/r/[address]/receipt-preview.png/route");
    const r = await GET(new Request(`http://localhost/r/${a.wallet}/receipt-preview.png`), { params: Promise.resolve({ address: a.wallet }) });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/png");
    const png = Buffer.from(await r.arrayBuffer());
    expect({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) }).toEqual(RECEIPT_PREVIEW_SIZE);
    expect(RECEIPT_PREVIEW_SIZE).toEqual({ width: 1200, height: 630 });
    if (process.env.RECEIPT_SHOTS) writeFileSync(`${process.env.RECEIPT_SHOTS}/preview-${a.wallet.slice(0, 6)}.png`, png);
  }, 180_000);

  it("404 with the flag off, and when no report is saved", async () => {
    expect((await get("9HkpNLjGGWtXT6gZf8zcBXUuRuqUgPjgcJbNcqTgA8T6")).status).toBe(404);
    flag.on = false;
    expect((await get(poor.wallet)).status).toBe(404);
    const { GET } = await import("@/app/r/[address]/receipt-preview.png/route");
    expect((await GET(new Request("http://localhost/x"), { params: Promise.resolve({ address: poor.wallet }) })).status).toBe(404);
  });
});

describe("the Get your receipt button follows the receiptCard flag", () => {
  it("is on the wallet report and the shared report only when the flag is on", async () => {
    const { WalletReport } = await import("@/components/WalletReport");
    const { SharedReport } = await import("@/components/SharedReport");
    const { ToastProvider } = await import("@/components/ToastProvider");
    const wrap = (el: ReturnType<typeof createElement>) => renderToStaticMarkup(createElement(ToastProvider, null, el));
    expect(wrap(createElement(WalletReport, { audit: poor }))).not.toContain("Get your receipt");
    expect(wrap(createElement(WalletReport, { audit: poor, receipt: false }))).not.toContain("data-receipt-button");
    expect(wrap(createElement(WalletReport, { audit: poor, receipt: true }))).toContain(">Get your receipt</button>");
    expect(renderToStaticMarkup(createElement(SharedReport, { audit: poor }))).not.toContain("Get your receipt");
    expect(renderToStaticMarkup(createElement(SharedReport, { audit: poor, receipt: true }))).toContain(">Get your receipt</button>");
  });

  it("/r/<address> previews as the receipt with the flag on, as the card with it off", async () => {
    const { generateMetadata } = await import("@/app/r/[address]/page");
    const meta = () => generateMetadata({ params: Promise.resolve({ address: poor.wallet }) });
    flag.on = true;
    // The landscape preview, which X shows whole (owner, 14 Dec 2026); the portrait receipt stays the download.
    expect((await meta()).openGraph?.images).toEqual([{ url: `/r/${poor.wallet}/receipt-preview.png`, width: 1200, height: 630 }]);
    expect((await meta()).twitter?.images).toEqual([{ url: `/r/${poor.wallet}/receipt-preview.png`, width: 1200, height: 630 }]);
    flag.on = false;
    expect((await meta()).openGraph?.images).toEqual([{ url: `/r/${poor.wallet}/card`, width: 1200, height: 630 }]);
  });

  it("is on: the owner turned it on after the receipt review (14 Dec 2026)", async () => {
    const real = await vi.importActual<typeof import("@/config/features")>("@/config/features");
    expect(real.FEATURES.receiptCard).toBe(true);
  });
});
