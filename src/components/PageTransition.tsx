import { ViewTransition } from "react";

/**
 * Wraps one page for the swap transition (DESIGN.md, The swap). On a route change the old page slides
 * 18px toward the leading side and fades out in 280ms (`.swap-page` in the stylesheet); the new page's
 * sections arrive from alternate sides through `.enter`. React runs enter and exit only for a boundary
 * above every DOM element of the page, so `AppShell` and `PublicShell` put it outermost; a boundary
 * inside a page's own element never fires. The side menu and tab bar are named apart and stay still.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="swap-page" exit="swap-page" default="none">
      {children}
    </ViewTransition>
  );
}
