"use client";

import { usePathname } from "next/navigation";

/**
 * The two logo bars (DESIGN.md, Logo and The swap). Keyed on the route, so on every route change
 * they start swapped and settle into place: green first, black 90ms later, 700ms (`barG`, `barK`).
 */
export function LogoBars() {
  const pathname = usePathname();
  return <i key={pathname} />;
}
