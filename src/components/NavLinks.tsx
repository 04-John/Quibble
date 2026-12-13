"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS, activeNav } from "./nav-items";

/**
 * The menu links; the active one is an ink pill in the side menu, bold in the top bar. The landing
 * page (01) leads with an in-page link and leaves out Audit, since it is the audit page itself.
 */
export function NavLinks({ landing = false }: { landing?: boolean }) {
  const active = activeNav(usePathname());
  const items = landing ? NAV_ITEMS.filter((i) => i.href !== "/audit") : NAV_ITEMS;
  return (
    <nav aria-label="Main">
      {landing && <a href="#how">How it works</a>}
      {items.map((item) => {
        const on = !landing && item.href === active;
        return (
          <Link key={item.href} href={item.href} className={on ? "on" : undefined} aria-current={on ? "page" : undefined}>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
