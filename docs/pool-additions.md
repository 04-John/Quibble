# Pool additions proposal

Proposed 2026-12-05. **Decided 2026-12-06: ten pools added** (see [Decision](#decision-6-december) at the end). The rest of this page is the proposal as it was written.

## What this is

The 87 tracked pools were chosen under per-tier trade ceilings (3,000 / 1,000 / 500 trades a day) set for the 1 GB free database. The database is now on a paid plan with a 5 GB ceiling and a 4 GB warning, so this lists the high-volume pools those ceilings left out, with what each would cost.

Candidates come from `scripts/propose-additions.ts` (megafilter, sorted by 24-hour volume, tiers 1 and 2, five pages each, no trade ceiling), saved in `data/pool-selection/additions.json` (fetched 2026-12-05T12:30:37.000Z). The tracked list's other rules still apply: at least 14 days old, a DEX with a fee path in SPEC 4.4 (PumpSwap still out), no imitation pairs, at most 20 trades per unique trader. Dropped by those rules: implausible trades per trader (16), DEX manifest (5), younger than 14 days (117), DEX byreal (2), DEX zerofi (4), DEX humidifi (3), DEX pancakeswap-v3-solana (3), DEX pumpswap (5), DEX hadron (1), DEX metadao (1), under the ceiling (already considered) (2).

## Budget today (measured 2026-12-05 22:37 UTC)

| | |
| --- | --- |
| CoinGecko calls used so far | 8,142 of 500,000 |
| Tracked pools | 87 |
| Their trades a day (measured over the last 3 days) | 64,912 |
| Their collector calls a day (measured: 1 call per pool per 15-minute pass, plus the hourly refresh) | 10,440 |
| Database size | 0.27 GB |
| Storage per trade, index included (measured) | 410 bytes |

Projected to **31 December** (the hackathon key's last day, 26 more days) with no additions:

- calls: 8,142 used + 271,440 collector = **279,582**;
- storage: **0.96 GB**.

Keeping 60,000 calls in reserve for audits, engine and validation work (Phases 3 to 5) and testing leaves **160,418 calls** for additions, backfills included. Storage room under the 4 GB warning: **3.04 GB**.

## How each pool is costed

- Calls a day: 96 passes × pages per pass (300 trades a page, so trades a day ÷ 96 ÷ 300, at least 1) + 24 hourly refreshes.
- Backfill calls: 14 days of trades ÷ 300 a page, plus one partial page per 6-hour window (56).
- Calls to 31 Dec: backfill + 26 days. Storage to 31 Dec: trades a day × (14 + 26 days) × 410 bytes.
- Trades a day is megafilter's 24-hour count at one moment, and real activity moves: ANT / USDC showed 720 in the selection snapshot but averaged about 4,500 a day over its 14 stored days. Treat every projection as ±50%.

## Candidates, by 24-hour volume

| # | In A | Pool | DEX | Tier | Trades/day | Volume/day | Trades per trader | Calls/day | Backfill calls | Calls to 31 Dec | GB to 31 Dec |
| ---: | :---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 |  | SOL / USDC ⚑ | orca | 1 | 230,326 | $235.2M | 15.84 | 792 | 10,805 | 31,397 | 3.78 |
| 2 |  | SOL / USDC ⚑ | raydium-clmm | 1 | 158,668 | $46.2M | 17.85 | 600 | 7,461 | 23,061 | 2.60 |
| 3 |  | ZEC / SOL ⚑ | orca | 1 | 78,269 | $28.3M | 10.96 | 312 | 3,709 | 11,821 | 1.28 |
| 4 |  | WBTC / SOL ⚑ | orca | 1 | 237,707 | $22.2M | 9.01 | 888 | 11,149 | 34,237 | 3.90 |
| 5 | ✓ | PYUSD / USDC | orca | 1 | 3,874 | $21.6M | 3.34 | 120 | 237 | 3,357 | 0.06 |
| 6 | ✓ | cbBTC / SOL | orca | 1 | 16,045 | $18.7M | 15.59 | 120 | 805 | 3,925 | 0.26 |
| 7 |  | cbBTC / WBTC ⚑ | orca | 1 | 91,206 | $15.3M | 6.8 | 408 | 4,313 | 14,921 | 1.50 |
| 8 | ✓ | USD1 / USDC | raydium-clmm | 1 | 20,398 | $14.9M | 8 | 120 | 1,008 | 4,128 | 0.33 |
| 9 | ✓ | SOL / USDC | raydium | 1 | 53,830 | $13.8M | 6.8 | 216 | 2,569 | 8,185 | 0.88 |
| 10 | ✓ | cbBTC / SOL | meteora | 1 | 33,645 | $12.5M | 9.22 | 216 | 1,627 | 7,243 | 0.55 |
| 11 | ✓ | EURC / USDC | orca | 1 | 15,687 | $8.9M | 8.11 | 120 | 789 | 3,909 | 0.26 |
| 12 | ✓ | USDG / USDC | orca | 1 | 3,090 | $8.6M | 4.95 | 120 | 201 | 3,321 | 0.05 |
| 13 |  | SOL / USDC | meteora | 1 | 11,036 | $7.8M | 11.68 | 120 | 572 | 3,692 | 0.18 |
| 14 |  | USDC / USDT 0.01% | raydium-clmm | 1 | 18,231 | $7.5M | 7.57 | 120 | 907 | 4,027 | 0.30 |
| 15 | ✓ | JLP / SOL | meteora | 2 | 3,818 | $1.0M | 7.02 | 120 | 235 | 3,355 | 0.06 |
| 16 |  | cbBTC / WETH | orca | 2 | 7,130 | $1.0M | 13.35 | 120 | 389 | 3,509 | 0.12 |
| 17 |  | SOL / USDC | meteora | 2 | 18,207 | $1.0M | 11.66 | 120 | 906 | 4,026 | 0.30 |
| 18 |  | SOL / USDC | meteora | 2 | 9,124 | $1.0M | 6.75 | 120 | 482 | 3,602 | 0.15 |
| 19 |  | POPCAT / SOL | raydium | 2 | 5,025 | $0.9M | 11.58 | 120 | 291 | 3,411 | 0.08 |
| 20 |  | $WIF / SOL | raydium | 2 | 6,690 | $0.9M | 13.79 | 120 | 369 | 3,489 | 0.11 |
| 21 |  | WBTC / SOL 0.05% | raydium-clmm | 2 | 26,912 | $0.9M | 3.82 | 120 | 1,312 | 4,432 | 0.44 |
| 22 |  | NVDAx / USDC | meteora | 2 | 15,846 | $0.9M | 7.33 | 120 | 796 | 3,916 | 0.26 |
| 23 | ✓ | MEW / SOL | raydium | 2 | 2,849 | $0.9M | 15.92 | 120 | 189 | 3,309 | 0.05 |
| 24 |  | SOL / USDC | meteora | 2 | 10,025 | $0.9M | 10.51 | 120 | 524 | 3,644 | 0.16 |
| 25 |  | xBTC / cbBTC | orca | 2 | 1,975 | $0.9M | 8.4 | 120 | 149 | 3,269 | 0.03 |
| 26 |  | JupUSD / USDC | meteora | 2 | 2,163 | $0.9M | 4.42 | 120 | 157 | 3,277 | 0.04 |
| 27 |  | MSTRx / SOL | raydium-clmm | 2 | 5,872 | $0.9M | 14.46 | 120 | 331 | 3,451 | 0.10 |
| 28 |  | ORE / SOL | meteora | 2 | 8,066 | $0.9M | 11.93 | 120 | 433 | 3,553 | 0.13 |
| 29 |  | mSOL / JitoSOL | orca | 2 | 2,368 | $0.9M | 8.14 | 120 | 167 | 3,287 | 0.04 |
| 30 |  | SOL / USDC | meteora | 2 | 13,812 | $0.8M | 8.17 | 120 | 701 | 3,821 | 0.23 |
| 31 |  | SOL / USDC ⚑ | orca | 2 | 107,928 | $0.8M | 6.84 | 408 | 5,093 | 15,701 | 1.77 |
| 32 | ✓ | cbBTC / SOL | meteora | 2 | 1,686 | $0.8M | 6.04 | 120 | 135 | 3,255 | 0.03 |
| 33 |  | Bonk / SOL | orca | 2 | 23,662 | $0.8M | 8.61 | 120 | 1,161 | 4,281 | 0.39 |
| 34 |  | 1WIN / SOL | meteora-damm-v2 | 2 | 1,860 | $0.8M | 1.66 | 120 | 143 | 3,263 | 0.03 |
| 35 |  | TRUMP / USDC | raydium-clmm | 2 | 14,593 | $0.8M | 14.32 | 120 | 738 | 3,858 | 0.24 |
| 36 |  | ANT / SOL | meteora | 2 | 6,434 | $0.8M | 11.91 | 120 | 357 | 3,477 | 0.11 |
| 37 |  | NVDAx / USDC | orca | 2 | 29,166 | $0.8M | 7.21 | 216 | 1,418 | 7,034 | 0.48 |
| 38 |  | SI / SOL | meteora | 2 | 1,980 | $0.8M | 2.65 | 120 | 149 | 3,269 | 0.03 |

⚑ over 60,000 trades a day. Addresses are in `data/pool-selection/additions.json`.

## Options

| Option | Pools | Trades/day | Calls/day | Backfill calls | Calls to 31 Dec | GB added by 31 Dec | Database on 31 Dec (GB) | All calls by 31 Dec |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A: by volume until the 31 Dec projection reaches 3.5 GB (recommended) | 10 | 154,922 | 1,392 | 7,795 | 43,987 | 2.54 | 3.50 | 323,569 |
| B: all but the ⚑ pools | 32 | 395,099 | 4,128 | 20,247 | 127,575 | 6.48 | 7.44 | 407,157 |
| C: all candidates | 38 | 1,299,203 | 7,536 | 62,777 | 258,713 | 21.31 | 22.27 | 538,295 |
| (the ⚑ pools alone) | 6 | 904,104 | 3,408 | 42,530 | 131,138 | 14.83 | 15.79 | 410,720 |

**Storage binds, not calls.** Big pools cost few calls for their size (300 trades a call), but every trade is stored. Options A and B stay inside the 500,000 calls; only C goes over, and it is far over every storage limit first.

- **Option A** takes candidates in volume order, skipping the ⚑ pools and any pool that would push the projection past 3.5 GB, leaving 0.5 GB under the 4 GB warning; if the additions grow 50% faster than projected, the total is still under the 5 GB ceiling (about 4.77 GB). It reaches about 3.50 GB on 31 December and 323,569 calls in all, with the 60,000-call reserve intact.
- **Option B** reaches about 7.44 GB by 31 December, over the 5 GB ceiling, and **Option C** about 22.27 GB. Either would need the 21-day pruning script run regularly (owner's approval each time), losing the oldest data, or a higher ceiling. The ⚑ pools are the busiest SOL / USDC, WBTC / SOL, ZEC / SOL and cbBTC / WBTC pools, mostly bot traffic.

## Recommendation

Add **Option A**: 10 pools (marked ✓), 154,922 trades a day by the snapshot, 7,795 backfill calls and about 1,392 calls a day after. Tier 1 grows from 13 to 20 pools. Check `/api/health` a day after adding and stop if storage grows faster than projected. A wider set (Option B or C) is possible only if pruning or a higher storage ceiling is agreed.

If agreed: add the chosen pools to `src/data/tracked-pools.json`, run `scripts/sync-pools.ts`, and the next passes backfill each one 14 days (backfill calls above).

## Decision (6 December)

The owner chose Option A with one change: at most two stablecoin-against-stablecoin pools, the two with the highest volume (PYUSD / USDC and USD1 / USDC). EURC / USDC and USDG / USDC were replaced by the next-largest candidates by volume that trade a non-stable token: SOL / USDC on Meteora (#13) and cbBTC / WETH on Orca (#16). USDC / USDT (#14) was passed over as stable against stable.

The ten are listed in `data/pool-selection/approved-additions.json`, which `scripts/select-pools.ts choose` appends to the 87 chosen by the rules, so the tracked list (97 pools) can still be rebuilt from committed files. Tier 1 grows from 13 to 19 pools, tier 2 from 29 to 33.

Projected from a baseline re-measured on 6 Dec 12:57 UTC (8,899 calls used; 87 pools at 51,303 trades a day over the last 3 days; database 0.28 GB; 410 bytes a trade), to 31 Dec (25 days), same costing as above, trades a day from the 5 Dec snapshot (±50%):

| # | Pool | DEX | Tier | Trades/day | Volume/day | Calls/day | Backfill calls | Calls to 31 Dec | GB to 31 Dec |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 5 | PYUSD / USDC | orca | 1 | 3,874 | $21.6M | 120 | 237 | 3,237 | 0.06 |
| 6 | cbBTC / SOL | orca | 1 | 16,045 | $18.7M | 120 | 805 | 3,805 | 0.26 |
| 8 | USD1 / USDC | raydium-clmm | 1 | 20,398 | $14.9M | 120 | 1,008 | 4,008 | 0.33 |
| 9 | SOL / USDC | raydium | 1 | 53,830 | $13.8M | 216 | 2,569 | 7,969 | 0.86 |
| 10 | cbBTC / SOL | meteora | 1 | 33,645 | $12.5M | 216 | 1,627 | 7,027 | 0.54 |
| 13 | SOL / USDC | meteora | 1 | 11,036 | $7.8M | 120 | 572 | 3,572 | 0.18 |
| 15 | JLP / SOL | meteora | 2 | 3,818 | $1.0M | 120 | 235 | 3,235 | 0.06 |
| 16 | cbBTC / WETH | orca | 2 | 7,130 | $1.0M | 120 | 389 | 3,389 | 0.11 |
| 23 | MEW / SOL | raydium | 2 | 2,849 | $0.9M | 120 | 189 | 3,189 | 0.05 |
| 32 | cbBTC / SOL | meteora | 2 | 1,686 | $0.8M | 120 | 135 | 3,135 | 0.03 |
| | **Ten pools** | | | **154,311** | | **1,392** | **7,766** | **42,566** | **2.47** |

- Database on 31 Dec: about **3.27 GB** (0.80 GB without the additions); **4.50 GB** if the ten trade 50% more than projected, still under the 5 GB ceiling.
- Calls by 31 Dec, all sources: about **312,465** of 500,000 (8,899 used + 261,000 for the 87 pools + 42,566 for the ten), leaving the 60,000-call reserve and about 127,000 more.
- Collector calls a day after the backfill: about 11,832 (10,440 + 1,392), under the 20,000 a day in SPEC 7.8.
