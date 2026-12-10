"use client";

import { usePathname } from "next/navigation";

/**
 * The two 3px bars at the top edge (DESIGN.md, The swap). On every route change green enters from
 * the right and black from the left 90ms later; they cross and leave, 800ms in all. With `loading`
 * they keep crossing back and forth until the page arrives.
 */
export function SwapBars({ loading = false }: { loading?: boolean }) {
  const pathname = usePathname();
  return <div key={pathname} className={`swapbars ${loading ? "loading" : ""}`} aria-hidden="true" />;
}
