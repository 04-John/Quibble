import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { MCP_CLAUDE_CODE, MCP_TOOLS, MCP_URL, REPO_URL, SAMPLE_REPORT_HREF, docsIntro, docsLimits } from "@/components/docs-data";
import { PRODUCT_NAME } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Docs",
  description: `What ${PRODUCT_NAME} does, how to use it from AI agents over MCP, where its data comes from, and its limits.`,
};

// /docs (owner, 14 Dec 2026): one static page in the Method page's voice and styles. Wording from the README;
// figures from docs-data.ts, none typed here. No new APIs, data or claims.

const SECTIONS = [
  ["what", `What ${PRODUCT_NAME} does`],
  ["mcp", `Use ${PRODUCT_NAME} from AI agents (MCP)`],
  ["data", "Data and limits"],
  ["links", "Links"],
] as const;

function Section({ i, children }: { i: number; children: React.ReactNode }) {
  const [id, title] = SECTIONS[i];
  return (
    <section id={id} className="stack g4 scroll-mt-6 max-w-[760px]">
      <span className="num-md ink3">{String(i + 1).padStart(2, "0")}</span>
      <h2 className="h1">{title}</h2>
      {children}
    </section>
  );
}

function Code({ children }: { children: string }) {
  return <pre className="card bg-ground mono sm whitespace-pre-wrap break-all max-w-full">{children}</pre>;
}

export default function DocsPage() {
  return (
    <AppShell>
      <main className="wrap stack g10 pt24 pb16 enter max-sm:gap-6 max-sm:pt-3">
        <div className="stack pagehead phone-only">
          <span className="label">Docs</span>
          <span className="h2">{PRODUCT_NAME} docs</span>
        </div>

        <section className="stack g4 max-w-[720px] max-sm:gap-2">
          <span className="label desk-only">Docs</span>
          <h1 className="title max-sm:font-sans max-sm:text-base max-sm:tracking-normal">Using {PRODUCT_NAME}</h1>
          <p className="lg ink2 max-sm:text-[14.5px]">
            What it does, how to ask it from an AI agent, where its data comes from and what it cannot tell you.
          </p>
        </section>

        <Section i={0}>
          <ul className="stack g2 ink2 list-disc pl-5">
            {docsIntro().map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="ink2">
            Every rule is on the <Link className="font-semibold text-ink underline underline-offset-2" href="/method">Method</Link> page; the checks the method was put through, with the
            results, are on the <Link className="font-semibold text-ink underline underline-offset-2" href="/method/validation">Validation</Link> page.
          </p>
        </Section>

        <Section i={1}>
          <p className="ink2">
            {PRODUCT_NAME} is also an MCP server, at <span className="mono break-all text-ink">{MCP_URL}</span> (Streamable HTTP, no key,
            read-only). Every answer carries its links and the GeckoTerminal and CoinGecko attribution. The tools answer through the
            site&apos;s own routes, so they share its per-connection limits and its daily data allowance.
          </p>
          <span className="label">Claude Code</span>
          <Code>{MCP_CLAUDE_CODE}</Code>
          <span className="label">Tools</span>
          <div className="stack g3">
            {MCP_TOOLS.map((t) => (
              <div key={t.name} className="card stack g2" data-tool={t.name}>
                <span className="mono h3 break-all">{t.name}</span>
                <span className="sm ink2">
                  <b className="text-ink">Arguments:</b> {t.args}
                </span>
                <span className="sm">{t.what}</span>
                <span className="sm ink2 break-words">
                  <b className="text-ink">Ask:</b> &ldquo;{t.example}&rdquo;
                </span>
              </div>
            ))}
          </div>
        </Section>

        <Section i={2}>
          <p className="ink2">
            On-chain data provided by{" "}
            <a className="font-semibold text-ink underline underline-offset-2" href="https://www.geckoterminal.com" target="_blank" rel="noopener">
              GeckoTerminal
            </a>
            . Powered by{" "}
            <a className="font-semibold text-ink underline underline-offset-2" href="https://www.coingecko.com/en/api/" target="_blank" rel="noopener">
              CoinGecko API
            </a>
            . {PRODUCT_NAME} only reads: nothing is signed and no wallet connection is needed, an address is enough.
          </p>
          <ul className="stack g3 ink2 list-disc pl-5">
            {docsLimits().map((l) => (
              <li key={l.lead}>
                <b className="text-ink">{l.lead}</b> Why: {l.why}
              </li>
            ))}
            <li>Estimates from public on-chain trades. Not financial advice.</li>
          </ul>
        </Section>

        <Section i={3}>
          <ul className="stack g2 list-disc pl-5">
            <li>
              <a className="font-semibold text-ink underline underline-offset-2" href={REPO_URL} target="_blank" rel="noopener">
                Source code on GitHub
              </a>
            </li>
            <li>
              <Link className="font-semibold text-ink underline underline-offset-2" href={SAMPLE_REPORT_HREF}>
                A sample wallet report
              </Link>
            </li>
            <li>
              <Link className="font-semibold text-ink underline underline-offset-2" href="/costs">
                The execution-cost index
              </Link>
            </li>
          </ul>
        </Section>
      </main>
    </AppShell>
  );
}
