import type { MetadataRoute } from "next";
import { siteUrl } from "./site-url";

/**
 * `/sitemap.xml` (owner, 12 Dec 2026): the public pages that show the same thing to everyone. Wallet
 * reports and share links are left out: each is one wallet's, and opening a report can start an audit.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  const pages: { path: string; changeFrequency: "daily" | "weekly" | "monthly"; priority: number }[] = [
    { path: "/", changeFrequency: "weekly", priority: 1 },
    { path: "/costs", changeFrequency: "daily", priority: 0.9 },
    { path: "/check", changeFrequency: "daily", priority: 0.8 },
    { path: "/method", changeFrequency: "monthly", priority: 0.6 },
    { path: "/method/validation", changeFrequency: "monthly", priority: 0.6 },
    { path: "/docs", changeFrequency: "monthly", priority: 0.5 },
  ];
  return pages.map((p) => ({ url: `${base}${p.path}`, changeFrequency: p.changeFrequency, priority: p.priority }));
}
