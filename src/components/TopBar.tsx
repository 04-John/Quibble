import { Suspense } from "react";
import { ConnectButton } from "./ConnectButton";
import { Logo } from "./Logo";
import { NavLinks } from "./NavLinks";

/**
 * The top bar on public pages (home, shared report, not found): 64px, the logo, text links, and a pill
 * on the trailing side. Hidden at phone width, where the mobile header and tab bar take over. On the
 * landing page (`landing`) Connect wallet is the green pill and extra actions can sit before it.
 */
export function TopBar({
  landing = false,
  actions,
  links = true,
  cta,
}: {
  landing?: boolean;
  actions?: React.ReactNode;
  /** False on the shared report (09), whose top bar holds only the logo and its pill. */
  links?: boolean;
  /** A pill in place of Connect wallet (09: "Audit your own wallet"). */
  cta?: React.ReactNode;
}) {
  return (
    <header className="nav desk-only [view-transition-name:site-nav]">
      <div className="wrap">
        <Logo />
        {links ? (
          <Suspense fallback={<nav aria-label="Main" />}>
            <NavLinks landing={landing} />
          </Suspense>
        ) : (
          <nav aria-hidden="true" />
        )}
        {actions}
        {cta ?? <ConnectButton primary={landing} />}
      </div>
    </header>
  );
}
