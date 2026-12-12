/** GeckoTerminal's link, the same as the footer's and the CSV's attribution line. */
export const GECKOTERMINAL_URL = "https://www.geckoterminal.com";
export const DATA_CREDIT = "On-chain data provided by GeckoTerminal";

/**
 * One quiet line directly under a page's main data block (owner, 12 Dec 2026, night): CoinGecko's
 * attribution guide asks for the credit close to where the data is displayed. One per page, on the
 * wallet report, swap evidence, /costs and /check/[mint]; the footer keeps both lines as it is. The
 * wording is the guide's own and implies no partnership or endorsement.
 */
export function DataCredit() {
  return (
    <p className="cap ink3" data-credit="">
      <a className="underline underline-offset-2 hover:text-primary-ink" href={GECKOTERMINAL_URL} target="_blank" rel="noopener">
        {DATA_CREDIT}
      </a>
    </p>
  );
}
