import type { ReceiptData, ReceiptLine } from "./receipt-data";
import { RECEIPT_ATTRIBUTION, RECEIPT_PREVIEW_TITLE, RECEIPT_TAGLINE, RECEIPT_TITLE } from "./receipt-data";
import { RECEIPT_INK_FAINT as F, RECEIPT_PAPER as P, RECEIPT_PREVIEW_SIZE, RECEIPT_SIZE, RECEIPT_TOKENS as T } from "./receipt-tokens";

/**
 * The swap receipt ("Get your receipt", owner, 14 Dec 2026): thermal paper with torn zigzag edges, dashed
 * rules, a faint grain, and the wallet grade as a tilted rubber stamp. Drawn with flex layout and inline
 * styles only, so the page and Next's ImageResponse (`/r/[address]/receipt.png`) draw the same thing.
 * Every value comes from `receiptData`, which reads the saved report alone.
 */

/** The torn edge: a row of teeth, pointing up (top) or down (bottom). */
function Edge({ side, width = P.width }: { side: "top" | "bottom"; width?: number }) {
  const n = Math.round(width / P.tooth);
  const pts: string[] = [];
  const base = side === "top" ? P.edge : 0;
  const tip = side === "top" ? 0 : P.edge;
  pts.push(`0,${base}`);
  for (let i = 0; i < n; i++) pts.push(`${i * P.tooth + P.tooth / 2},${tip}`, `${(i + 1) * P.tooth},${base}`);
  pts.push(`${width},${side === "top" ? P.edge : 0}`);
  const close = side === "top" ? `${width},${P.edge + 1} 0,${P.edge + 1}` : `${width},-1 0,-1`;
  return (
    <svg width={width} height={P.edge} viewBox={`0 0 ${width} ${P.edge}`} style={{ display: "flex" }} aria-hidden="true">
      <polygon points={`${pts.join(" ")} ${close}`} fill={T["--color-paper"]} />
    </svg>
  );
}

function Rule({ gap = 20 }: { gap?: number }) {
  return <div style={{ display: "flex", height: 0, borderTop: `3px dashed ${F.rule}`, margin: `${gap}px 0` }} />;
}

function Row({ line, size = 24, bold = false }: { line: ReceiptLine; size?: number; bold?: boolean }) {
  return (
    <div style={{ flexShrink: 0, display: "flex", justifyContent: "space-between", alignItems: "baseline", fontSize: size, lineHeight: 1.45, fontWeight: bold ? 700 : 500 }}>
      <span style={{ textTransform: "uppercase" }}>{line.label}</span>
      <span>{line.value}</span>
    </div>
  );
}

/** The rubber stamp: ink with a rough, uneven edge, tilted. */
function Stamp({ grade, id, place = { right: 6, top: 2 } }: { grade: string | null; id: string; place?: { right: number; top: number } }) {
  const w = 236;
  const h = 196;
  return (
    <div
      style={{
        position: "absolute",
        ...place,
        width: w,
        height: h,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        transform: "rotate(-11deg)",
        color: T["--color-primary-ink"],
        opacity: 0.86,
      }}
    >
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: "absolute", left: 0, top: 0 }} aria-hidden="true">
        <defs>
          <filter id={id} x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.08" numOctaves="2" seed="7" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="7" />
          </filter>
        </defs>
        <g filter={`url(#${id})`} fill="none" stroke={T["--color-primary-ink"]}>
          <rect x="8" y="8" width={w - 16} height={h - 16} rx="18" strokeWidth="7" />
          <rect x="21" y="21" width={w - 42} height={h - 42} rx="10" strokeWidth="2.5" />
        </g>
      </svg>
      <span style={{ fontSize: 19, fontWeight: 700, letterSpacing: 3, textTransform: "uppercase", marginTop: 6 }}>Wallet grade</span>
      <span style={{ fontSize: grade === null ? 32 : 104, fontWeight: 700, lineHeight: 1, marginTop: grade === null ? 18 : 0 }}>{grade ?? "NOT GRADED"}</span>
    </div>
  );
}

/** The paper alone, 840 wide: what slides out of the slot in the page. */
export function ReceiptPaper({
  data,
  logo,
  font,
  stampId = "receipt-stamp",
  fixed = true,
}: {
  data: ReceiptData;
  logo: string;
  font: string;
  stampId?: string;
  /** The image's fixed height; in the page the paper grows with its text, whose browser line metrics differ slightly. */
  fixed?: boolean;
}) {
  // Whole pixels per module, so every module is drawn the same size and the code scans cleanly.
  const qrPx = data.qr.size * Math.max(3, Math.floor(150 / data.qr.size));
  // Sized for the fullest receipt (three costliest swaps, the line under them, the peers row) with room to spare
  // inside 1350 (tests/ui/receipt.test.ts checks the bottom edge and the attribution in every sample's PNG). No
  // child may shrink: if text ever ran long, it would push the torn edge out of the frame rather than under it.
  const ns = { flexShrink: 0 } as const;
  return (
    <div style={{ display: "flex", flexDirection: "column", width: P.width, ...(fixed ? { height: P.height } : { minHeight: P.height }), fontFamily: font, color: T["--color-ink"] }}>
      <Edge side="top" />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flexGrow: 1,
          padding: "30px 60px 26px",
          backgroundColor: T["--color-paper"],
          backgroundImage: `radial-gradient(${F.grain} 1px, transparent 1.2px), radial-gradient(${F.grain2} 1px, transparent 1.2px)`,
          backgroundSize: "7px 7px, 13px 13px",
          backgroundPosition: "0 0, 4px 6px",
        }}
      >
        <div style={{ ...ns, display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse draws plain img elements */}
          <img src={logo} alt="quibble" height={42} width={155} />
          <span style={{ fontSize: 32, fontWeight: 700, letterSpacing: 10 }}>{RECEIPT_TITLE}</span>
        </div>
        <Rule gap={15} />
        {data.header.map((l) => (
          <Row key={l.label} line={l} size={22} />
        ))}
        <Rule gap={15} />
        {data.costs.map((l) => (
          <Row key={l.label} line={l} size={22} />
        ))}
        <div style={{ ...ns, display: "flex", margin: "6px -14px 0", padding: "4px 14px", backgroundColor: T["--color-highlight"], flexDirection: "column" }}>
          <Row line={data.total} size={28} bold />
        </div>
        {data.costsNote && <span style={{ ...ns, fontSize: 18, color: T["--color-muted"], marginTop: 6 }}>{data.costsNote}</span>}
        <Rule gap={15} />
        <span style={{ ...ns, fontSize: 22, fontWeight: 700, textTransform: "uppercase", marginBottom: 4 }}>Costliest swaps</span>
        {data.swaps.length === 0 ? (
          <span style={{ ...ns, fontSize: 20, color: T["--color-muted"] }}>{data.noSwaps}</span>
        ) : (
          data.swaps.map((x, i) => (
            <div key={i} style={{ ...ns, display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginTop: i ? 6 : 0 }}>
              <div style={{ display: "flex", flexDirection: "column", width: 470 }}>
                {/* One line whatever the symbols: a long pair is cut with an ellipsis rather than wrapping. */}
                <span style={{ fontSize: 22, lineHeight: 1.35, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{x.pair}</span>
                <span style={{ fontSize: 17, color: T["--color-muted"] }}>{`${x.side}${x.side ? " · " : ""}${x.size}`}</span>
              </div>
              <span style={{ fontSize: 22, lineHeight: 1.35 }}>{`${x.extra} extra`}</span>
            </div>
          ))
        )}
        {data.offset && <span style={{ ...ns, fontSize: 18, lineHeight: 1.35, color: T["--color-muted"], marginTop: 8 }}>{data.offset}</span>}
        <Rule gap={15} />
        <div style={{ ...ns, display: "flex", position: "relative", minHeight: 176 }}>
          <div style={{ display: "flex", flexDirection: "column", width: 440 }}>
            <span style={{ fontSize: 22, fontWeight: 700, textTransform: "uppercase", marginBottom: 4 }}>{data.coverageOf}</span>
            {data.coverage.map((l) => (
              <Row key={l.label} line={l} size={20} />
            ))}
          </div>
          <Stamp grade={data.grade} id={stampId} />
        </div>
        <div style={{ ...ns, display: "flex", flexDirection: "column", marginTop: "auto" }}>
          <Rule gap={15} />
          <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
            <svg width={qrPx} height={qrPx} viewBox={`0 0 ${data.qr.size} ${data.qr.size}`} shapeRendering="crispEdges" style={{ display: "flex", flexShrink: 0 }} role="img" aria-label={`QR code: ${data.qr.target}`}>
              <rect width={data.qr.size} height={data.qr.size} fill={T["--color-paper"]} />
              <path d={data.qr.path} fill={T["--color-ink"]} />
            </svg>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, width: P.width - 120 - qrPx - 28 }}>
              <span style={{ fontSize: 22, lineHeight: 1.35 }}>{RECEIPT_TAGLINE}</span>
              <span style={{ fontSize: 22, fontWeight: 700 }}>{data.site}</span>
            </div>
          </div>
          <span style={{ display: "flex", justifyContent: "center", fontSize: 15, color: T["--color-muted"], marginTop: 16 }}>{RECEIPT_ATTRIBUTION}</span>
        </div>
      </div>
      <Edge side="bottom" />
    </div>
  );
}

/** The 1080 by 1350 image: the paper on the hero ground, as `/r/[address]/receipt.png` draws it. */
export function ReceiptImage({ data, logo, font }: { data: ReceiptData; logo: string; font: string }) {
  return (
    <div style={{ ...RECEIPT_SIZE, display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: T["--color-hero"] }}>
      <ReceiptPaper data={data} logo={logo} font={font} />
    </div>
  );
}

/** The link preview's paper: the receipt's top half, torn off below the stamp. */
const PREVIEW_PAPER = { width: 560, height: 590 } as const;
/** What is left beside it: 1200 less the side padding (48 + 56), the paper and the gap (56). */
const PREVIEW_TEXT_WIDTH = RECEIPT_PREVIEW_SIZE.width - 48 - 56 - PREVIEW_PAPER.width - 56;

/**
 * The 1200 by 630 link preview (owner, 14 Dec 2026): the receipt's top half (logo, wallet, the three totals
 * with "Extra you paid" highlighted, the grade stamp) on the left; "My Solana swap receipt" and the site
 * address on the right. `/r/[address]/receipt-preview.png`, the og:image of `/r/` while `receiptCard` is on.
 */
export function ReceiptPreview({ data, logo, font, headFont }: { data: ReceiptData; logo: string; font: string; headFont: string }) {
  return (
    <div style={{ ...RECEIPT_PREVIEW_SIZE, display: "flex", alignItems: "center", padding: "0 56px 0 48px", backgroundColor: T["--color-hero"], gap: 56 }}>
      <div style={{ display: "flex", flexDirection: "column", width: PREVIEW_PAPER.width, height: PREVIEW_PAPER.height, flexShrink: 0, fontFamily: font, color: T["--color-ink"] }}>
        <Edge side="top" width={PREVIEW_PAPER.width} />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            flexGrow: 1,
            padding: "24px 40px 18px",
            backgroundColor: T["--color-paper"],
            backgroundImage: `radial-gradient(${F.grain} 1px, transparent 1.2px), radial-gradient(${F.grain2} 1px, transparent 1.2px)`,
            backgroundSize: "7px 7px, 13px 13px",
            backgroundPosition: "0 0, 4px 6px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse draws plain img elements */}
            <img src={logo} alt="quibble" height={38} width={140} />
            <span style={{ fontSize: 26, fontWeight: 700, letterSpacing: 8 }}>{RECEIPT_TITLE}</span>
          </div>
          <Rule gap={14} />
          <Row line={data.header[0]} size={22} />
          <Rule gap={14} />
          {data.costs.map((l) => (
            <Row key={l.label} line={l} size={22} />
          ))}
          <div style={{ display: "flex", margin: "6px -12px 0", padding: "4px 12px", backgroundColor: T["--color-highlight"], flexDirection: "column" }}>
            <Row line={data.total} size={26} bold />
          </div>
          <div style={{ display: "flex", position: "relative", flexGrow: 1 }}>
            {data.costsNote && <span style={{ fontSize: 17, color: T["--color-muted"], marginTop: 8, width: 230 }}>{data.costsNote}</span>}
            <Stamp grade={data.grade} id="receipt-preview-stamp" place={{ right: 0, top: 12 }} />
          </div>
        </div>
        <Edge side="bottom" width={PREVIEW_PAPER.width} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", alignSelf: "stretch", padding: "64px 0 44px", width: PREVIEW_TEXT_WIDTH }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <span style={{ fontFamily: headFont, fontWeight: 800, fontSize: 76, lineHeight: 1.02, letterSpacing: -2, color: T["--color-on-hero"], width: PREVIEW_TEXT_WIDTH }}>{RECEIPT_PREVIEW_TITLE}</span>
          <span style={{ fontFamily: font, fontWeight: 700, fontSize: 28, color: T["--color-on-hero-green"] }}>{data.site}</span>
        </div>
        <span style={{ fontFamily: font, fontSize: 15, lineHeight: 1.4, color: T["--color-on-hero-muted"], width: PREVIEW_TEXT_WIDTH }}>{RECEIPT_ATTRIBUTION}</span>
      </div>
    </div>
  );
}
