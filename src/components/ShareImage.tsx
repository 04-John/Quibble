import type { AuditResponse } from "@/types/api";
import { fmtRank, fmtUsdSigned, shortAddress } from "./format";
import { swapCountText, windowDays } from "./ShareCard";
import { SHARE_IMAGE_SIZE, SHARE_IMAGE_TOKENS as T } from "./share-image-tokens";
import { EXTRA_COST } from "./terms";

/**
 * The 1200 by 630 share image (08 "Download as an image", owner, 10 Dec 2026): the report card from
 * 08 at image size, for Next's ImageResponse (flex layout and inline styles only). Every figure comes
 * from the saved audit's summary; the attribution line is on it (DESIGN.md, Attribution).
 */
export function ShareImage({ audit, logo }: { audit: AuditResponse; logo: string }) {
  const { totalUnexplainedUsd: total, peerRank } = audit.summary;
  // Cheaper than expected shows in green, as on the report's hero.
  const better = total !== null && total <= -0.005;
  return (
    <div
      style={{
        ...SHARE_IMAGE_SIZE,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "64px 72px",
        background: T["--color-hero"],
        color: T["--color-on-hero"],
        fontFamily: "Google Sans Flex",
        fontWeight: 500,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse draws plain img elements */}
        <img src={logo} alt="quibble" height={56} width={207} />
        <span style={{ fontSize: 30, color: T["--color-on-hero-muted"] }}>
          {shortAddress(audit.wallet)} · {windowDays(audit)} days
        </span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <span style={{ fontFamily: "Bricolage Grotesque", fontWeight: 800, fontSize: 168, lineHeight: 1, color: better ? T["--color-on-hero-green"] : T["--color-highlight"], letterSpacing: -4 }}>
          {total === null ? "Not judged" : fmtUsdSigned(total)}
        </span>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 36, color: T["--color-on-hero-muted"] }}>
          <span>{EXTRA_COST}, {swapCountText(audit)}</span>
          <span style={{ color: T["--color-on-hero"], fontWeight: 700 }}>{peerRank === null ? "No peer rank" : `Peer rank ${fmtRank(peerRank)} / 100`}</span>
        </div>
      </div>
      <span style={{ fontSize: 24, color: T["--color-on-hero-muted"] }}>On-chain data provided by GeckoTerminal · Powered by CoinGecko API</span>
    </div>
  );
}
