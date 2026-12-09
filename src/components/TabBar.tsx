"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";
import { NAV_ITEMS, activeNav } from "./nav-items";

/** The mobile tab bar (76px, four items, a green dot under the active one). Phone width only. */
export function TabBar() {
  const active = activeNav(usePathname());
  return (
    <nav className="tabbar phone-only" aria-label="Sections">
      {NAV_ITEMS.map((item) => {
        const on = item.href === active;
        return (
          <Link key={item.href} href={item.href} className={on ? "on" : undefined} aria-current={on ? "page" : undefined}>
            <Icon name={item.icon} size={22} />
            {item.short}
          </Link>
        );
      })}
    </nav>
  );
}
