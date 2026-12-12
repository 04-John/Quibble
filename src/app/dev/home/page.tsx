import { notFound } from "next/navigation";
import { Suspense } from "react";
import { HomeIndexBand } from "@/components/HomeIndexBand";
import { HomeLanding } from "@/components/HomeLanding";
import { SampleCards } from "@/components/SampleCards";
import { SampleHeroCard } from "@/components/SampleHeroCard";
import { SAMPLE_WALLETS } from "@/config/samples";
import { withWalletGrade } from "@/data/audit-plan";
import { AuditResponse, IndexResponse } from "@/types/api";
import indexAll7d from "../../../../tests/fixtures/api/index-all-7d.json";
import auditPeersJudged from "../../../../tests/fixtures/ui/audit-peers-judged.json";
import sampleAverage from "../../../../tests/fixtures/ui/sample-average.json";
import sampleGood from "../../../../tests/fixtures/ui/sample-good.json";
import samplePoor from "../../../../tests/fixtures/ui/sample-poor.json";

// Development only: 01 Home with its data blocks filled from saved responses, for checking the screen when
// the database is out of reach. Each sample uses tests/fixtures/ui/sample-{good,average,poor}.json (lane A's
// saved responses, in SAMPLE_WALLETS order). With `?stand-in`, a missing one is drawn from GW9u's saved audit
// to check the layout only. 404 in production.
// Imported at build time: no file is read at run time, so the build does not trace the whole project.
const FILES = {
  good: sampleGood,
  average: sampleAverage,
  poor: samplePoor,
  standIn: auditPeersJudged,
} as const;
const tryAudit = (file: { body?: unknown }) => {
  const r = AuditResponse.safeParse(file.body);
  // Graded as the API serves every audit (SPEC 4.7 "Wallet grade"): the saved files predate the field.
  return r.success ? withWalletGrade(r.data) : null;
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
  const standIn = "stand-in" in (await searchParams) ? tryAudit(FILES.standIn) : null;
  const index = IndexResponse.parse((indexAll7d as { body: unknown }).body);
  const samples = SAMPLE_WALLETS.map((sample, i) => ({ sample, audit: tryAudit(FILES[(["good", "average", "poor"] as const)[i]]) ?? standIn })).filter(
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
