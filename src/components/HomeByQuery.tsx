import { redirect } from "next/navigation";
import { Suspense } from "react";
import { HomeIndex } from "./HomeIndex";
import { HomeSampleHero } from "./HomeSampleHero";
import { HomeSamples } from "./HomeSamples";
import { SampleHeroSkeleton } from "./SampleHeroCard";
import { HomeInvalid } from "./HomeInvalid";
import { HomeLanding } from "./HomeLanding";
import { isSolanaAddress } from "./address";

/**
 * Screen 01 (with its live sample and index blocks) or 02 from the `?wallet=` query. The address form submits there when the browser could
 * not check the address first (no JavaScript, or an invalid address): a valid address goes on to its
 * audit, anything else shows screen 02, and no query shows the landing page.
 */
export async function HomeByQuery({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = (await searchParams).wallet;
  const text = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";
  if (text === "") {
    return (
      <HomeLanding
        hero={
          <Suspense fallback={<SampleHeroSkeleton />}>
            <HomeSampleHero />
          </Suspense>
        }
        after={
          <>
            <Suspense fallback={null}>
              <HomeIndex />
            </Suspense>
            <Suspense fallback={null}>
              <HomeSamples />
            </Suspense>
          </>
        }
      />
    );
  }
  if (isSolanaAddress(text)) redirect(`/wallet/${text}`);
  return <HomeInvalid value={text.slice(0, 200)} />;
}
