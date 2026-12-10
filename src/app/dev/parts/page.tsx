import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { AVATAR_ROTATION, Avatar } from "@/components/Avatar";
import { Chip } from "@/components/Chip";
import { Confidence } from "@/components/Confidence";
import { CostBar } from "@/components/CostBar";
import { CostSplit } from "@/components/CostSplit";
import { Grade } from "@/components/Grade";
import { LegGrade } from "@/components/LegGrade";
import { HeroCard } from "@/components/HeroCard";
import { IconButton } from "@/components/IconButton";
import { Logo } from "@/components/Logo";
import { PageHeader } from "@/components/PageHeader";
import { PageTransition } from "@/components/PageTransition";
import { QuickAction } from "@/components/QuickAction";
import { SkelRow } from "@/components/SkelRow";
import { Skel } from "@/components/Skel";
import { SwapLoader } from "@/components/SwapLoader";
import { TableRow } from "@/components/TableRow";
import { fmtPct, fmtUsd } from "@/components/format";
import { PartsControls } from "./PartsControls";
import { handcheckLeg, type DemoLeg } from "./handcheck";

// Development only: every shared part on one page, inside the app shell. Returns 404 in production.
// Figures come from two real hand-checked swaps: M2 (judged) and A2 (not judged).

const COLUMNS = "44px minmax(190px, 1.5fr) 84px 80px 110px 150px 160px 92px";

function LegRow({ leg, code }: { leg: DemoLeg; code: string }) {
  const judged = leg.unexplainedPct !== null;
  return (
    <TableRow columns={COLUMNS} minWidth={900} dim={leg.confidence === "low"} className="min-h-[56px]">
      <Avatar code={code} tone={judged ? "yellow" : "soft"} />
      <span className="stack gap-0.5">
        <span className="h3">{leg.poolName}</span>
        <span className="cap ink2">
          {leg.side === "buy" ? "Buy" : "Sell"} · hand-checked swap {leg.id}
        </span>
      </span>
      <span className="stack r gap-0.5">
        <span className="font-bold">{fmtUsd(leg.sizeUsd)}</span>
        <span className="cap ink2">size</span>
      </span>
      <span className="stack r gap-0.5">
        <span className="font-bold">{leg.totalCostPct === null ? "Not judged" : fmtPct(leg.totalCostPct)}</span>
        <span className="cap ink2">total</span>
      </span>
      <span className="stack r gap-0.5">
        <span className="font-bold">{leg.unexplainedPct === null ? "Not judged" : fmtPct(leg.unexplainedPct)}</span>
        <span className="cap ink2">{leg.unexplainedUsd === null ? "unexplained" : fmtUsd(leg.unexplainedUsd)}</span>
      </span>
      <span>
        <CostSplit feePct={leg.feePct} impactPct={leg.expectedImpactPct} unexplainedPct={leg.unexplainedPct} reasons={leg.reasons} />
      </span>
      <Confidence level={leg.confidence} />
      <LegGrade grade={leg.grade} />
    </TableRow>
  );
}

export default function PartsPage() {
  if (process.env.NODE_ENV === "production") notFound();
  const m2 = handcheckLeg("M2");
  const a2 = handcheckLeg("A2");

  return (
    <AppShell>
      <PageTransition>
        <main className="wrap stack enter gap-[18px] pb16">
          <PageHeader label="Development only" title="Shared parts">
            <Chip className="desk-only">Hand-checked data</Chip>
            <IconButton icon="audit" label="Audit a wallet" href="/" />
            <IconButton icon="share" label="Share" href="#hero" />
            <Avatar code="M2" />
          </PageHeader>

          <HeroCard big label="Hero card" className="gap-[18px]">
            <div id="hero" className="row end gap-5">
              <div className="stack flex-[1_1_300px] gap-1">
                <span className="sm ink2">Total cost, hand-checked swap {m2.id}</span>
                <span className="num-xl hi">{m2.totalCostPct === null ? "Not judged" : fmtPct(m2.totalCostPct)}</span>
                <span className="sm ink2">{m2.label}</span>
              </div>
              <div className="stack gap-1.5">
                <span className="sm ink2">Grade and confidence</span>
                <span className="row g3">
                  {m2.grade && <Grade grade={m2.grade} />}
                  <Confidence level={m2.confidence} />
                </span>
              </div>
            </div>
            <CostBar size="headline" onHero feePct={m2.feePct} impactPct={m2.expectedImpactPct} unexplainedPct={m2.unexplainedPct} />
            <div className="row g2">
              <Chip>
                <span className="sw k-fee" />
                Pool fee {m2.feeIsLowerBound ? "at least " : ""}
                {fmtPct(m2.feePct)}
              </Chip>
              <Chip>
                <span className="sw k-imp" />
                Expected impact {m2.expectedImpactPct === null ? "not judged" : fmtPct(m2.expectedImpactPct)}
              </Chip>
              <Chip tone="yellow">Unexplained {m2.unexplainedPct === null ? "not judged" : fmtPct(m2.unexplainedPct)}</Chip>
              <span className="grow" />
              <Chip tone="green">{m2.feeIsLowerBound ? "Fee is a lower bound" : "Exact fee"}</Chip>
            </div>
            <div className="row gap-3.5">
              <QuickAction icon="share" label="Share" href="#hero" />
              <QuickAction icon="download" label="Export" href="#table" />
              <QuickAction icon="check" label="Pre-trade" href="/check" />
              <QuickAction icon="method" label="Method" href="/method" />
            </div>
          </HeroCard>

          <div className="grid3 g5">
            <PartsControls />
            <div className="card stack g4">
              <span className="label">Status</span>
              <div className="row g2">
                {(["A", "B", "C", "D", "F"] as const).map((g) => (
                  <Grade key={g} grade={g} />
                ))}
              </div>
              <div className="row g4">
                <Confidence level="high" label="High" />
                <Confidence level="medium" label="Medium" />
                <Confidence level="low" label="Low" />
              </div>
              <div className="row g2">
                <Chip>Soft</Chip>
                <Chip tone="green">Green wash</Chip>
                <Chip tone="yellow">Yellow</Chip>
                <Chip tone="ink">Ink</Chip>
              </div>
            </div>
            <div className="card stack g4">
              <span className="label">Logo, avatars, loader</span>
              <Logo size="lg" href={null} />
              <div className="row g2">
                {["GLD", "SOL", "ZEC", "TSK", "USD"].map((code, i) => (
                  <Avatar key={code} code={code} tone={AVATAR_ROTATION[i]} />
                ))}
              </div>
              <SwapLoader label="Loading the report" />
            </div>
          </div>

          <section id="table" className="stack g4" aria-label="Table rows">
            <h2 className="h1">Table rows</h2>
            <div className="card flush">
              <div className="scroll">
                <div className="rows">
                  <TableRow columns={COLUMNS} minWidth={900} head>
                    <span />
                    <span>Pool</span>
                    <span className="r">Size</span>
                    <span className="r">Total</span>
                    <span className="r">Unexplained</span>
                    <span>Cost split</span>
                    <span>Confidence</span>
                    <span>Grade</span>
                  </TableRow>
                  <LegRow leg={m2} code="GLD" />
                  <LegRow leg={a2} code="TSK" />
                </div>
              </div>
            </div>
          </section>

          <section className="card flush" aria-label="Skeleton">
            <div className="head row between">
              <Skel w={160} h={14} />
              <SwapLoader label="Loading the report" />
            </div>
            <SkelRow titleWidth="34%" />
            <SkelRow titleWidth="31%" />
            <SkelRow titleWidth="28%" />
          </section>
        </main>
      </PageTransition>
    </AppShell>
  );
}
