/**
 * The footer with the attribution required on every screen that shows data (DESIGN.md, Attribution;
 * hard rule 7). Linked text only; no CoinGecko logo, and no claim of partnership or endorsement.
 */
export function Footer({ wide = false }: { wide?: boolean }) {
  return (
    <footer className="foot">
      <div className={`wrap ${wide ? "" : "max-w-container"}`}>
        <span className="self-center">Estimates from public onchain trades. Not financial advice.</span>
        <span className="row g5 max-sm:gap-y-0">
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
