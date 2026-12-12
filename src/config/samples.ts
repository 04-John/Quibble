/**
 * The three sample wallets (SPEC "Sample wallets", 3; owner, 12 Dec 2026, night): real wallets, chosen by
 * what the report measures on their method-version-2 saved audits, among every wallet with a saved audit:
 * - "Mostly low-cost swaps": the owner's choice (12 Dec 2026, late night) of 82ureU…, every swap judged and graded A;
 *   the rule's pick (the lowest unexplained USD relative to judged volume) was Hv6fAz…, a −$95 gain from 22 of 98 swaps judged;
 * - "Costlier swaps": a clearly positive unexplained total and the highest share of graded swaps at C or worse
 *   (at least 2 such swaps);
 * - "Typical swaps" (renamed from "Mixed costs" by the owner, 12 Dec 2026, late night, when its wallet grade came out
 *   an A): in between, the middle of the wallets with judged swaps ranked by unexplained USD over judged volume; of
 *   the two middle wallets, the one with more judged legs.
 * The figures behind the choice are in docs/LANES.md (12 Dec 2026, night), from `scripts/sample-stats.ts`.
 * Their latest saved audit is served whatever its age, so a sample opens at once with its saved time; only an
 * audit from an earlier method version is re-run, and the benchmark workflow does that right after a version
 * change.
 *
 * Labels describe the swaps, never the person (owner, 12 Dec 2026). Show the figures from the saved audit itself.
 */
export type SampleLabel = "Mostly low-cost swaps" | "Typical swaps" | "Costlier swaps";

export interface SampleWallet {
  address: string;
  label: SampleLabel;
}

export const SAMPLE_WALLETS: readonly SampleWallet[] = [
  { address: "82ureU556176nygQECrGexr1xd8HmChjRjKR4JxPXTYS", label: "Mostly low-cost swaps" },
  { address: "CGMeSHY3DK3pHXkeYNd9L28sWrFo72siak9fz6WR4D33", label: "Typical swaps" },
  { address: "812AJccFiXH1hefhaiSLWfKNfeE79i8w6xpa16s3W9nC", label: "Costlier swaps" },
];

export const isSampleWallet = (address: string): boolean => SAMPLE_WALLETS.some((s) => s.address === address);
