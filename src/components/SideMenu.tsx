import { Suspense } from "react";
import { ConnectButton } from "./ConnectButton";
import { Logo } from "./Logo";
import { NavLinks } from "./NavLinks";

/**
 * The 212px white side menu on app pages: the logo, four pill menu items (the active one an ink pill
 * with white text) and "Connect wallet" pinned to the bottom. Below 860px it becomes a top row, and
 * at phone width it is replaced by the tab bar.
 */
export function SideMenu() {
  return (
    <header className="nav desk-only [view-transition-name:site-nav]">
      <div className="wrap">
        <Logo />
        <Suspense fallback={null}>
          <NavLinks />
        </Suspense>
        <ConnectButton />
      </div>
    </header>
  );
}
