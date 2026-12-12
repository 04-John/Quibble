/**
 * The three sample wallets (SPEC "Sample wallets", 3; owner, 12 Dec 2026): real wallets from the collected
 * data, chosen by the wallet peer rank (SPEC 4.5: the share of comparable trades that executed better; lower
 * is better) of their saved audits of 12 Dec 2026, among the 12 benchmark wallets whose rank covers at least
 * 30 legs. Their latest saved audit is served whatever its age, so a sample opens at once with its saved
 * time; only an audit from an earlier method version is re-run, and the benchmark workflow does that
 * right after a version change.
 *
 * Labels describe the swaps, never the person (owner, 12 Dec 2026). Show the figures from the saved audit itself.
 */
export type SampleLabel = "Mostly low-cost swaps" | "Mixed costs" | "Costlier swaps";

export interface SampleWallet {
  address: string;
  label: SampleLabel;
}

export const SAMPLE_WALLETS: readonly SampleWallet[] = [
  // Peer rank 43.9 over 100 legs, every leg judged.
  { address: "82ureU556176nygQECrGexr1xd8HmChjRjKR4JxPXTYS", label: "Mostly low-cost swaps" },
  // Peer rank 54.0 over 80 legs.
  { address: "3v7PzD9UaB6gf5KJ8JqSKk9uL5XoAYCWTFrUhASGtCz6", label: "Mixed costs" },
  // Peer rank 68.3 over 43 legs (owner, 12 Dec 2026: in place of 812AJc…, whose audit had a failed leg).
  { address: "CGMeSHY3DK3pHXkeYNd9L28sWrFo72siak9fz6WR4D33", label: "Costlier swaps" },
];

export const isSampleWallet = (address: string): boolean => SAMPLE_WALLETS.some((s) => s.address === address);
