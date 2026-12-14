// README screenshots from the live site (owner, 14 Dec 2026), 1440×900, from a GitHub runner with Playwright
// installed there only. Sample wallets only: their reports are saved, so no page starts an audit.
//   node scripts/screenshots.mjs <base url> <out dir> name=/path[#receipt] ...
// "#receipt": click "Get your receipt" and wait for the printed receipt before the shot.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const [base, out, ...items] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: "light", reducedMotion: "reduce" });
for (const item of items) {
  const m = item.match(/^([a-z0-9-]+)=(\/[A-Za-z0-9/_?=&.-]*)(#receipt)?$/);
  if (!m) throw new Error(`bad item: ${item}`);
  const [, name, path, receipt] = m;
  const t0 = Date.now();
  const res = await page.goto(base + path, { waitUntil: "networkidle", timeout: 90_000 });
  // No skeleton may be in the shot: wait for the page's data to replace it.
  await page.waitForFunction(() => !document.querySelector(".skel"), null, { timeout: 60_000 }).catch(() => undefined);
  if (receipt) {
    await page.click("[data-receipt-button]");
    await page.waitForSelector("[data-receipt]", { timeout: 30_000 });
    await page.waitForTimeout(2500); // the print animation, even with reduced motion
  } else {
    await page.waitForTimeout(1500);
  }
  await page.screenshot({ path: join(out, `${name}.png`) });
  console.log(JSON.stringify({ name, path, status: res?.status(), seconds: (Date.now() - t0) / 1000 }));
}
await browser.close();
