import type { MetadataRoute } from "next";
import { siteUrl } from "./site-url";

/**
 * `/robots.txt` (owner, 12 Dec 2026): crawlers may read the public pages, but not the API, the
 * development pages, or wallet reports, where a crawler's visit could start an audit and spend API calls.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/dev/", "/wallet/"] },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
