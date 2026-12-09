import { ViewTransition } from "react";

/**
 * Wraps one page's content for the swap transition (DESIGN.md, The swap). On a route change the old
 * page slides 18px toward the leading side and fades out in 280ms (`.swap-page` in the stylesheet);
 * the new page's sections arrive from alternate sides through `.enter`. Put it in each page, not a
 * layout: layouts persist across navigations, so enter and exit never fire there.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="swap-page" exit="swap-page" default="none">
      {children}
    </ViewTransition>
  );
}
