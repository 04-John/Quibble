import { Footer } from "./Footer";
import { MobileHeader } from "./MobileHeader";
import { TabBar } from "./TabBar";
import { TopBar } from "./TopBar";
import { PageTransition } from "./PageTransition";

/**
 * Layout for public pages (DESIGN.md, Layout): top bar, content centred at 1120px, footer. At phone
 * width: mobile header, the same content, and the tab bar. `white` gives the landing page its white
 * ground with grey cards.
 */
export function PublicShell({
  children,
  white = false,
  topBar,
}: {
  children: React.ReactNode;
  white?: boolean;
  topBar?: React.ComponentProps<typeof TopBar>;
}) {
  return (
    <PageTransition>
      <div className={`page has-tabs ${white ? "bg-card" : ""}`}>
        <TopBar {...topBar} />
        <MobileHeader />
        {children}
        <Footer />
        <TabBar />
      </div>
    </PageTransition>
  );
}
