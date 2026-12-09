import { shortAddress } from "./format";

/**
 * The wallet page header (screens 04 to 05, 16, 17): a muted line over the shortened address. At
 * phone width it is the mobile header, a muted line over a 21px figure. The full address is the title.
 */
export function WalletHeader({ wallet, label = "Wallet report" }: { wallet: string; label?: React.ReactNode }) {
  return (
    <div className="stack g2 pagehead max-sm:gap-0">
      <span className="label">{label}</span>
      <h1 className="num-lg max-sm:text-[21px]" title={wallet}>
        {shortAddress(wallet)}
      </h1>
    </div>
  );
}
