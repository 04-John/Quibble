import type { IconName } from "./Icon";

/** The four menu items (DESIGN.md, Screen map): side menu and top bar on desktop, tab bar on mobile. */
export const NAV_ITEMS: { href: string; label: string; short: string; icon: IconName; match: (path: string) => boolean }[] = [
  // "/audit" chooses the report to open (owner, 13 Dec 2026); the home page "/" is reached by the logo only.
  { href: "/audit", label: "Audit", short: "Audit", icon: "audit", match: (p) => p === "/audit" || p.startsWith("/wallet/") },
  { href: "/costs", label: "Index", short: "Index", icon: "index", match: (p) => p.startsWith("/costs") },
  { href: "/check", label: "Pre-trade check", short: "Check", icon: "check", match: (p) => p.startsWith("/check") },
  { href: "/method", label: "Method", short: "Method", icon: "method", match: (p) => p.startsWith("/method") },
];

/** The active menu item for a path, or null on pages outside the four sections. */
export function activeNav(path: string): string | null {
  return NAV_ITEMS.find((i) => i.match(path))?.href ?? null;
}
