import { readFileSync } from "node:fs";
import { join } from "node:path";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { HomeIndexBand } from "@/components/HomeIndexBand";
import { HomeLanding } from "@/components/HomeLanding";
import { SampleCards } from "@/components/SampleCards";
import { SampleHeroCard } from "@/components/SampleHeroCard";
import { SAMPLE_WALLETS } from "@/config/samples";
import { AuditResponse, IndexResponse } from "@/types/api";

// Development only: 01 Home with its data blocks filled from saved responses, for checking the screen when
// the database is out of reach. Each sample uses tests/fixtures/ui/sample-{good,average,poor}.json (lane A's
// saved responses, in SAMPLE_WALLETS order). With `?stand-in`, a missing one is drawn from GW9u's saved audit
// to check the layout only. 404 in production.
const read = (file: string) => (JSON.parse(readFileSync(join(process.cwd(), file), "utf8")) as { body: unknown }).body;
const tryAudit = (file: string) => {
  try {
    return AuditResponse.parse(read(file));
  } catch {
    return null;
  }
};

type Search = { searchParams: Promise<Record<string, string | undefined>> };

export default function HomePreview(props: Search) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense fallback={<HomeLanding />}>
      <Preview {...props} />
    </Suspense>
  );
}

async function Preview({ searchParams }: Search) {
  const standIn = "stand-in" in (await searchParams) ? tryAudit("tests/fixtures/ui/audit-peers-judged.json") : null;
  const index = IndexResponse.parse(read("tests/fixtures/api/index-all-7d.json"));
  const samples = SAMPLE_WALLETS.map((sample, i) => ({ sample, audit: tryAudit(`tests/fixtures/ui/sample-${["good", "average", "poor"][i]}.json`) ?? standIn })).filter(
    (s): s is { sample: (typeof SAMPLE_WALLETS)[number]; audit: AuditResponse } => s.audit !== null,
  );
  const hero = samples.find((s) => s.sample.label === "Costlier swaps");
  return (
    <HomeLanding
      hero={hero ? <SampleHeroCard audit={hero.audit} label={hero.sample.label} /> : null}
      after={
        <>
          <HomeIndexBand index={index} />
          <SampleCards samples={samples} />
        </>
      }
    />
  );
}
