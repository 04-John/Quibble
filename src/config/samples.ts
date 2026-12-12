/**
 * The three sample wallets (SPEC "Sample wallets", 3; owner, 12 Dec 2026): real wallets from the collected
 * data, one each with good, average and poor execution, chosen by the wallet peer rank (SPEC 4.5: the share
 * of comparable trades that executed better; lower is better) of their saved audits of 12 Dec 2026, among
 * the 12 benchmark wallets whose rank covers at least 30 legs. Their latest saved audit is always served,
 * whatever its age, so a sample opens at once with its saved time; a sample is never re-audited on request.
 * Show the figures from the saved audit itself; never label a sample beyond what its audit shows.
 */
export interface SampleWallet {
  address: string;
  execution: "good" | "average" | "poor";
}

export const SAMPLE_WALLETS: readonly SampleWallet[] = [
  // Peer rank 43.9 over 100 legs, every leg judged.
  { address: "82ureU556176nygQECrGexr1xd8HmChjRjKR4JxPXTYS", execution: "good" },
  // Peer rank 54.0 over 80 legs.
  { address: "3v7PzD9UaB6gf5KJ8JqSKk9uL5XoAYCWTFrUhASGtCz6", execution: "average" },
  // Peer rank 76.9 over 48 legs; median unexplained cost 0.145%.
  { address: "812AJccFiXH1hefhaiSLWfKNfeE79i8w6xpa16s3W9nC", execution: "poor" },
];

export const isSampleWallet = (address: string): boolean => SAMPLE_WALLETS.some((s) => s.address === address);
