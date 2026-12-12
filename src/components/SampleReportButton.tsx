import Link from "next/link";
import { SAMPLE_WALLETS } from "@/config/samples";
import { HERO_LABEL, sampleHref } from "./home-data";

/** A quiet pill to the hero card's sample report: "Sample report" in 01's top bar, "Open a sample report" on 02, 16 and 18. */
export function SampleReportButton({ label = "Sample report", className = "btn quiet" }: { label?: string; className?: string }) {
  const sample = SAMPLE_WALLETS.find((s) => s.label === HERO_LABEL);
  if (!sample) return null;
  return (
    <Link className={className} href={sampleHref(sample.address)}>
      {label}
    </Link>
  );
}
