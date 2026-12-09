import { Suspense } from "react";
import { ConnectButton } from "./ConnectButton";
import { Logo } from "./Logo";
import { NavLinks } from "./NavLinks";

/**
 * The top bar on public pages (home, shared report, not found): 64px, the logo, text links, and a pill
 * on the trailing side. Hidden at phone width, where the mobile header and tab bar take over. On the
 * landing page (`landing`) Connect wallet is the green pill and extra actions can sit before it.
 */
export function TopBar({ landing = false, actions }: { landing?: boolean; actions?: React.ReactNode }) {
  return (
    <header className="nav desk-only [view-transition-name:site-nav]">
      <div className="wrap">
        <Logo />
        <Suspense fallback={<nav aria-label="Main" />}>
          <NavLinks landing={landing} />
        </Suspense>
        {actions}
        <ConnectButton primary={landing} />
      </div>
    </header>
  );
}
