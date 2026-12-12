import type { Metadata } from "next";
import { Suspense } from "react";
import { PRODUCT_NAME } from "@/lib/brand";
import { AppShell } from "@/components/AppShell";
import { ExecutionIndex } from "@/components/ExecutionIndex";
import { IndexSkeleton } from "@/components/IndexSkeleton";
import { PageTransition } from "@/components/PageTransition";
import { readIndexPage } from "./index-read";

/** The browser tab (owner, 12 Dec 2026). */
export const metadata: Metadata = { title: `What swaps really cost · ${PRODUCT_NAME}` };

async function Index() {
  const index = await readIndexPage();
  if (!index) {
    return (
      <main className="wrap stack g6 pt16 pb16 enter">
        <section className="card stack g3 items-start">
          <h1 className="h1">The index could not be read</h1>
          <p className="ink2">Try again in a minute. The figures are rebuilt once a day.</p>
        </section>
      </main>
    );
  }
  return <ExecutionIndex index={index} />;
}

/**
 * `/costs`: screen 10 Execution index (M8). Not `/index`: Next.js serves `/index` as the home route, so
 * a page there is never reached in production (seen on the deployed site, 12 Dec 2026).
 */
export default function IndexPage() {
  return (
    <AppShell>
      <PageTransition>
        <Suspense fallback={<IndexSkeleton bare />}>
          <Index />
        </Suspense>
      </PageTransition>
    </AppShell>
  );
}
