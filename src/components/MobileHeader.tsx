import { ConnectButton } from "./ConnectButton";
import { Logo } from "./Logo";

/** The mobile header on public pages (M1): the logo and a round connect button. Phone width only. */
export function MobileHeader() {
  return (
    <header className="mtop phone-only">
      <Logo />
      <ConnectButton variant="icon" />
    </header>
  );
}
