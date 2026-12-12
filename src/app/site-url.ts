/**
 * The site's public address for the sitemap and robots.txt: `NEXT_PUBLIC_SITE_URL` when set (see
 * `.env.example`), else the deployed site. No trailing slash.
 */
export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://quibble-rho.vercel.app").replace(/\/+$/, "");
}
