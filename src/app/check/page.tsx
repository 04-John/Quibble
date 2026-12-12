import type { Metadata } from "next";
import { Suspense } from "react";
import { readIndexPage } from "@/app/costs/index-read";
import { AppShell } from "@/components/AppShell";
import { PageTransition } from "@/components/PageTransition";
import { tokenCards } from "@/components/pretrade-data";
import { TokenPicker } from "@/components/TokenPicker";
import { TokensSkeleton } from "@/components/TokensSkeleton";

export const metadata: Metadata = { title: "Pre-trade check" };

async function Picker() {
  const index = await readIndexPage();
  return <TokenPicker cards={index ? tokenCards(index.tokens) : null} />;
}

/** `/check`: screen 11 Pick a token (M9), from `GET /api/index`'s tracked tokens with their liquidity. */
export default function CheckPage() {
  return (
    <AppShell>
      <PageTransition>
        <Suspense fallback={<TokensSkeleton bare />}>
          <Picker />
        </Suspense>
      </PageTransition>
    </AppShell>
  );
}
