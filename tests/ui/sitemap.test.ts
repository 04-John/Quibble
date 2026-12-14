import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";

describe("sitemap and robots.txt", () => {
  it("list the shared pages, never a wallet report", () => {
    const urls = sitemap().map((e) => new URL(e.url).pathname);
    // /docs added by the owner on 14 Dec 2026.
    expect(urls).toEqual(["/", "/costs", "/check", "/method", "/method/validation", "/docs"]);
  });

  it("keep crawlers out of the API, the development pages and wallet reports, and point at the sitemap", () => {
    const r = robots();
    const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    expect(rule.disallow).toEqual(["/api/", "/dev/", "/wallet/"]);
    expect(String(r.sitemap)).toMatch(/\/sitemap\.xml$/);
  });
});
