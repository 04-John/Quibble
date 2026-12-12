# A short study of what Solana swaps cost

Every figure below is printed by `scripts/study.ts` from the database: each wallet's latest saved audit, read as the site reads it, and the daily index (`index_daily`). No figure was typed by hand or adjusted. Run 2026-12-12 21:54 UTC by `.github/workflows/db-report.yml` (run 49031039845). Rerun it to reproduce: the audits do not change unless a wallet is audited again, and the index days are fixed.

## The sample

- **Wallets:** every wallet with a saved audit, 19 in all; 14 had swaps in their window and 5 had none. They are the wallets audited on the live site so far (benchmark wallets chosen from active traders in the tracked pools, the samples, and visitors' audits), not a random sample of Solana wallets.
- **Method version:** 2. **Audits made:** on 2026-12-12 UTC, each covering up to the 100 most recent swaps in the 30 days before it (swaps from 2026-11-12 to 2026-12-12).
- **Index:** the tracked pools' daily index for 2026-12-05 to 2026-12-11 (UTC), as published on /costs.

## Wallet audits

| | Count | Share |
| --- | --- | --- |
| Swaps audited (one per pool leg) | 1,180 in 854 transactions | |
| Fully judged | 707 | 59.9% |
| Judged against peers only | 328 | 27.8% |
| Judged, either way | 1,035 | 87.7% |
| Not judged | 145 | 12.3% |

0 swaps could not be measured and are not counted above.

**Against peers in the same pool.** Of the 917 judged swaps with a peer verdict (same pool and side, half to double the size, within 30 minutes or 2 hours), 86 (9.4%) paid more than most of their peers and 90 (9.8%) paid less; the rest were in line.

**Grades.** Of 707 graded swaps, 29 (4.1%) were graded C or worse (more than 0.50% beyond the fee and expected impact).

**Cost beyond fees and impact.** Over the 707 fully judged swaps, the unexplained cost sums to −$114.64 net. The swaps that cost extra add up to $62.23, from 338 swaps; the costliest 10% of fully judged swaps (71) account for $62.03 of it, 99.7%.

**The costliest single swap** beyond fees and impact: a sell of $499.81 in Up / SOL (pumpswap) on 2026-12-11, $15.00 unexplained (3.00% of its size; fee 1.10%, expected impact 0.00%), graded F, transaction `2o96o6bB…`.

## The index: how far the costly tail reaches, by liquidity tier

Index trades are the tracked pools' trades judged medium or high (SPEC 4.9). Tier 1 is the busiest pools, tier 3 the quietest. The 90th percentile is of the unexplained cost, in basis points (1 bp = 0.01%).

| Tier | Index trades | Graded C or worse, pooled | 90th percentile by day |
| --- | --- | --- | --- |
| 1 | 618,765 | 0.09% | 1.9 bp, 1.4 bp, 1.2 bp, 0.7 bp, 0.8 bp, 0.7 bp, 0.6 bp |
| 2 | 86,993 | 1.16% | 1.5 bp, 0.8 bp, 1.5 bp, 0.9 bp, 1.0 bp, 0.7 bp, 0.5 bp |
| 3 | 77,720 | 1.17% | 2.9 bp, 0.7 bp, 0.8 bp, 2.2 bp, 0.9 bp, 2.1 bp, 1.7 bp |

Days, in order: 2026-12-05, 2026-12-06, 2026-12-07, 2026-12-08, 2026-12-09, 2026-12-10, 2026-12-11.

## Checked by hand

**The costliest swap's extra cost is a trading tool's fee, not slippage.** Read on chain on 12 Dec 2026: the token has no transfer fee, and the swap's own PumpSwap event charged exactly the pool fee the audit used. The transaction went through a third-party program (`FLASHX8DrLbgeR8FcfNV1F5krxYcYMUdBkrP1EPBtxB9`) that made a SOL transfer right after the swap, as a trading bot taking its own fee would. The wallet paid that cost, so the report counts it as unexplained; the method does not attribute it to a cause.
