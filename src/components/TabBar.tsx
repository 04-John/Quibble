"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { Icon } from "./Icon";
import { NAV_ITEMS, activeNav } from "./nav-items";

function Tabs({ active }: { active: string | null }) {
  return (
    <nav className="tabbar phone-only [view-transition-name:tab-bar]" aria-label="Sections">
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

function LiveTabs() {
  return <Tabs active={activeNav(usePathname())} />;
}

/**
 * The mobile tab bar (76px, one item per section, a green dot under the active one). Phone width only. The path
 * is read inside Suspense, so the bar prerenders with no active item and marks it once the path is known.
 */
export function TabBar() {
  return (
    <Suspense fallback={<Tabs active={null} />}>
      <LiveTabs />
    </Suspense>
  );
}
