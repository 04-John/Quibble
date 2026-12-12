import { Footer } from "./Footer";
import { SideMenu } from "./SideMenu";
import { TabBar } from "./TabBar";
import { PageTransition } from "./PageTransition";

/**
 * Layout for app pages (report, swap, index, pre-trade, method, states): the side menu, content on grey
 * with 22px top padding and fluid side padding, and the footer. At phone width the side menu gives way
 * to the tab bar and the page header serves as the mobile header. `tabs={false}` hides the tab bar on
 * a route whose phone screen has a fixed primary action or none (M6, M10); a state that shares its route
 * with a screen that has tabs (M3, audit in progress) marks its content `no-tabs` instead.
 */
export function AppShell({ children, tabs = true }: { children: React.ReactNode; tabs?: boolean }) {
  return (
    <PageTransition>
      <div className={`page shell ${tabs ? "has-tabs" : ""}`}>
        <SideMenu />
        {children}
        <Footer wide />
        {tabs && <TabBar />}
      </div>
    </PageTransition>
  );
}
