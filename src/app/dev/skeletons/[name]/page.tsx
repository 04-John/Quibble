import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CheckSkeleton } from "@/components/CheckSkeleton";
import { IndexSkeleton } from "@/components/IndexSkeleton";
import { ReportSkeleton } from "@/components/ReportSkeleton";
import { SwapSkeleton } from "@/components/SwapSkeleton";
import { SwapsSkeleton } from "@/components/SwapsSkeleton";
import { TokensSkeleton } from "@/components/TokensSkeleton";

// Development only: each page skeleton on its own, as its route's loading.tsx shows it, until the pages
// behind them exist. Returns 404 in production.

const SKELETONS: Record<string, () => React.ReactNode> = {
  report: ReportSkeleton,
  swaps: SwapsSkeleton,
  swap: () => <SwapSkeleton />,
  index: () => <IndexSkeleton />,
  check: () => <CheckSkeleton />,
  tokens: () => <TokensSkeleton />,
};

async function Pick({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const Skeleton = SKELETONS[name];
  if (!Skeleton) notFound();
  return <Skeleton />;
}

export default function SkeletonPage(props: { params: Promise<{ name: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense fallback={null}>
      <Pick params={props.params} />
    </Suspense>
  );
}
