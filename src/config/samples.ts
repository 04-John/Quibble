/**
 * The three sample wallets (SPEC "Sample wallets", 3; owner, 12 Dec 2026, night): real wallets, chosen by
 * what the report measures on their method-version-2 saved audits, among every wallet with a saved audit:
 * - "Mostly low-cost swaps": the lowest unexplained USD relative to the judged legs' volume;
 * - "Costlier swaps": a clearly positive unexplained total and the highest share of graded swaps at C or worse
 *   (at least 2 such swaps);
 * - "Mixed costs": in between, the middle of the wallets with judged swaps ranked by unexplained USD over judged
 *   volume; of the two middle wallets, the one with more judged legs.
 * The figures behind the choice are in docs/LANES.md (12 Dec 2026, night), from `scripts/sample-stats.ts`.
 * Their latest saved audit is served whatever its age, so a sample opens at once with its saved time; only an
 * audit from an earlier method version is re-run, and the benchmark workflow does that right after a version
 * change.
 *
 * Labels describe the swaps, never the person (owner, 12 Dec 2026). Show the figures from the saved audit itself.
 */
export type SampleLabel = "Mostly low-cost swaps" | "Mixed costs" | "Costlier swaps";

export interface SampleWallet {
  address: string;
  label: SampleLabel;
}

export const SAMPLE_WALLETS: readonly SampleWallet[] = [
  { address: "Hv6fAzEffrKYSzsMhy1xtb3MiBjb5TTaGfH7tZAkbuzk", label: "Mostly low-cost swaps" },
  { address: "CGMeSHY3DK3pHXkeYNd9L28sWrFo72siak9fz6WR4D33", label: "Mixed costs" },
  { address: "812AJccFiXH1hefhaiSLWfKNfeE79i8w6xpa16s3W9nC", label: "Costlier swaps" },
];

export const isSampleWallet = (address: string): boolean => SAMPLE_WALLETS.some((s) => s.address === address);
