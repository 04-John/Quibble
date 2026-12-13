// Navigation (owner, 13 Dec 2026): the logo goes to "/" and nothing else does; "Audit" goes to /audit, which opens the
// last report this browser opened, else the connected wallet's, else an in-app start page; it never starts an audit.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AuditResponse } from "@/types/api";

vi.mock("next/navigation", () => ({ usePathname: () => "/audit", useRouter: () => ({ push() {}, replace() {} }), useSearchParams: () => new URLSearchParams() }));
let samples: unknown[] = [];
vi.mock("@/components/home-reads", () => ({ readSamples: async () => samples }));

const { activeNav, NAV_ITEMS } = await import("@/components/nav-items");
const { auditTarget, readLastWallet, rememberWallet, LAST_WALLET_KEY, AUDIT_START } = await import("@/components/last-wallet");
const { AuditChooser } = await import("@/components/AuditChooser");
const { AuditStart } = await import("@/components/AuditStart");
const { AuditSamples } = await import("@/components/AuditSamples");
const { SAMPLE_WALLETS } = await import("@/config/samples");
const { withWalletGrade } = await import("@/data/audit-plan");

const A = SAMPLE_WALLETS[2].address; // a real wallet with a saved report (812AJc…)
const B = SAMPLE_WALLETS[0].address;
const html = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/&#x27;/g, "'");
/** A localStorage stand-in. */
const memory = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return () => ({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m });
};

describe("menu: Audit goes to /audit and is lit on /audit, reports and swap pages", () => {
  it("links Audit to /audit and highlights it there, never on the home page", () => {
    expect(NAV_ITEMS[0]).toMatchObject({ href: "/audit", label: "Audit" });
    expect(activeNav("/audit")).toBe("/audit");
    expect(activeNav(`/wallet/${A}`)).toBe("/audit");
    expect(activeNav(`/wallet/${A}/swap/3PcDmmccCVTSFVsCf175f9ncdpCgEVuKiBaEBuxmG5PCsBFUs3F8ATgTvBa3yheXHUKucT4sSL27XgauhJUx7LSx`)).toBe("/audit");
    expect(activeNav("/")).toBeNull();
    expect(activeNav("/check")).toBe("/check");
  });
});

describe("where /audit goes", () => {
  it("the last report this browser opened comes first, then the connected wallet, else the start page", () => {
    expect(auditTarget({ fresh: false, last: A, connected: B })).toBe(`/wallet/${A}`);
    expect(auditTarget({ fresh: false, last: null, connected: B })).toBe(`/wallet/${B}`);
    expect(auditTarget({ fresh: false, last: null, connected: null })).toBeNull();
    expect(auditTarget({ fresh: false, last: null, connected: "not-an-address" })).toBeNull();
  });

  it("?new=1 or a rejected address always shows the start page", () => {
    expect(AUDIT_START).toBe("/audit?new=1");
    expect(auditTarget({ fresh: true, last: A, connected: B })).toBeNull();
  });
});

describe("remembering the last report: storage empty, blocked or holding junk", () => {
  it("reads and writes through localStorage under one key", () => {
    const store = memory();
    expect(readLastWallet(store)).toBeNull(); // empty
    rememberWallet(A, store);
    expect(store().m.get(LAST_WALLET_KEY)).toBe(A);
    expect(readLastWallet(store)).toBe(A);
  });

  it("works with no storage, blocked storage and a value that is not an address", () => {
    expect(readLastWallet(() => null)).toBeNull(); // server, or no window
    const blocked = () => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    };
    expect(readLastWallet(blocked)).toBeNull();
    expect(() => rememberWallet(A, blocked)).not.toThrow();
    const throwing = () => ({
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
    });
    expect(readLastWallet(throwing)).toBeNull();
    expect(() => rememberWallet(A, throwing)).not.toThrow();
    expect(readLastWallet(memory({ [LAST_WALLET_KEY]: "<script>" }))).toBeNull();
    const store = memory();
    rememberWallet("not-an-address", store);
    expect(store().m.size).toBe(0);
  });

  it("the wallet page records its wallet, for samples and audited wallets alike", () => {
    const page = readFileSync("src/app/wallet/[address]/page.tsx", "utf8");
    expect(page.match(/\{remember\}/g)?.length).toBe(2);
    expect(page).toContain("<RememberWallet wallet={wallet} />");
  });
});

describe("the start page, inside the app", () => {
  it("before the browser decides it shows a report skeleton, never a blank page; asked for fresh, the start page at once", () => {
    const deciding = html(createElement(AuditChooser, { fresh: false }, createElement("p", null, "START")));
    expect(deciding).toContain('class="hidden" data-audit-start=""');
    expect(deciding).toMatch(/skel/);
    expect(deciding).not.toContain('aria-label="Main"'); // the page's own shell only: one nav (view-transition-name site-nav is unique)
    const fresh = html(createElement(AuditChooser, { fresh: true }, createElement("p", null, "START")));
    expect(fresh).toContain('<div data-audit-start=""><p>START</p></div>');
    expect(fresh).not.toMatch(/skel/);
  });

  it("has the paste box, posting back to /audit, and says why an address was rejected", () => {
    const ok = html(createElement(AuditStart, { invalid: null }));
    expect(ok).toContain('action="/audit"');
    expect(ok).toContain('name="wallet"');
    expect(ok).not.toContain("That is not a Solana address.");
    const bad = html(createElement(AuditStart, { invalid: "abc-123" }));
    expect(bad).toContain("That is not a Solana address.");
    expect(bad).toContain('value="abc-123"');
  });

  it("offers the three sample wallets: their cards from saved reports, or plain links when those cannot be read", async () => {
    samples = [];
    const links = html((await AuditSamples())!);
    for (const s of SAMPLE_WALLETS) expect(links).toContain(`href="/wallet/${s.address}"`);
    expect(SAMPLE_WALLETS.length).toBe(3);
    const raw = JSON.parse(readFileSync("tests/fixtures/ui/sample-poor.json", "utf8")) as { body?: unknown };
    samples = [{ sample: SAMPLE_WALLETS[2], audit: withWalletGrade(AuditResponse.parse(raw.body ?? raw)) }];
    const cards = html((await AuditSamples())!);
    expect(cards).toContain("Open a sample report");
    expect(cards).toContain(`href="/wallet/${A}"`);
  });

  it("never starts an audit: nothing on /audit calls the audit API", () => {
    for (const f of ["src/app/audit/page.tsx", "src/components/AuditChooser.tsx", "src/components/AuditStart.tsx", "src/components/AuditSamples.tsx", "src/components/last-wallet.ts", "src/components/RememberWallet.tsx"]) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/api\/audit|fetch\(/);
    }
  });
});

describe('only the logo goes to "/"', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : [];
    });

  it('the logo links to "/" by default; no other link in the app does, except the home page clearing its own form', () => {
    expect(readFileSync("src/components/Logo.tsx", "utf8")).toContain('href = "/"');
    const hits = files("src")
      .filter((f) => !f.includes("/dev/"))
      .flatMap((f) => (readFileSync(f, "utf8").match(/href=(?:"\/"|\{"\/"\})|push\("\/"\)/g) ?? []).map(() => f));
    expect(hits).toEqual(["src/components/HomeInvalid.tsx"]);
  });
});
