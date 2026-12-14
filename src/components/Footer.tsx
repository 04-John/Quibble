import Link from "next/link";
import { PRODUCT_NAME } from "@/lib/brand";

/** The footer's tagline (owner, 12 Dec 2026, night). */
export const FOOTER_TAGLINE = `${PRODUCT_NAME}. Because small costs add up.`;

/**
 * The footer with the attribution required on every screen that shows data (DESIGN.md, Attribution;
 * hard rule 7). Linked text only; no CoinGecko logo, and no claim of partnership or endorsement.
 */
export function Footer({ wide = false }: { wide?: boolean }) {
  return (
    <footer className="foot">
      <div className={`wrap ${wide ? "" : "max-w-container"}`}>
        <span className="self-center stack">
          <span className="font-semibold text-ink">{FOOTER_TAGLINE}</span>
          <span>Estimates from public onchain trades. Not financial advice.</span>
        </span>
        <span className="row g5 max-sm:gap-y-0">
          {/* Docs (owner, 14 Dec 2026). */}
          <Link href="/docs">Docs</Link>
          <a href="https://www.geckoterminal.com" target="_blank" rel="noopener">
            On-chain data provided by GeckoTerminal
          </a>
          <a href="https://www.coingecko.com/en/api/" target="_blank" rel="noopener">
            Powered by CoinGecko API
          </a>
        </span>
      </div>
    </footer>
  );
}
