# Validation results

Computed 2026-12-12 17:28 UTC by `.github/workflows/phase5.yml` (`scripts/phase5.ts`, read-only), over every trade collected in the 97 tracked pools from 2026-12-05 to 2026-12-11 (UTC), costed by the index rules of SPEC 4.9, and the latest saved audit of 18 wallets. Published by `scripts/validation-publish.ts`. Pass criteria were fixed before the results were read; SPEC 10.2 states the properties without tolerances, so these are lane A's and open to the owner.

## 1. Hand-checked swaps (SPEC 10.1)

27 of 27 reproduced within 0.01 percentage points (worked by hand in `notebooks/`, from the raw trade records). A routed swap is compared on its swap cost.

| Swap | Transaction | Legs | By hand | Engine | Result |
| --- | --- | --- | --- | --- | --- |
| R1: Routed, 2 hops: USDC to SOL (Orca SOL/USDC) to ZEC (Orca ZEC/SOL), $1,356 | [p216…XtDh](https://solscan.io/tx/p216Ji6Fd7gtaqufGiaoQU2LvWiMU2Z3G9mfmDkcMrsbMcQBzGV42K23XZ5JTVmXXR4we1SJG5ax2LUUGvYXtDh) | 2 | 0.2541% | 0.2541% | Match |
| R2: Routed across DEXes: Raydium CLMM SOL/USDC then Orca ZEC/SOL, $100 | [1HG2…1Ypj](https://solscan.io/tx/1HG2HxYDfnbjexT1WYPKCn1mmyB3Nx7ah8coJxWUARpfY2VqYkgzHUcYitAjy5VdeHjaP6YbNZtLih5WvkM1Ypj) | 2 | 0.2073% | 0.2073% | Match |
| R3: Routed, 3 legs: split across two Raydium CLMM SOL/USDC pools plus Orca CASH/USDC | [5jys…GdLW](https://solscan.io/tx/5jysp6FvdQ1wwHH48zkuomGp1m6ikuumHbMjBRFXn2sAkPBEDkfmA7StT4miVEazCeyz5Ypdm3CUkTq3SzEvGdLW) | 3 | 0.0909% | 0.0909% | Match |
| R4: Routed, 2 hops: ZEC to SOL (Orca ZEC/SOL) then SOL to USDT (Raydium CLMM SOL/USDT), $9 | [3hbs…u1Cv](https://solscan.io/tx/3hbshz1nY4n4pdoPrbmwKi3cRpMHqEPMTtzs2Z8aBwjaTZ4saCShFUgL5qWiAsCSFM8pCVuT78u6N9RpSogEu1Cv) | 2 | 0.1652% | 0.1652% | Match |
| S01: Orca SOL/USDC, sell $0.42 | [3aBq…4SP4](https://solscan.io/tx/3aBqm3uMzZMeJK8cRii7yXBQKccfsSe6AZ3PtVvdSvw6cFA6eC4J4NxqopeajRzFCuBdt538uFbfb22ycwRr4SP4) | 1 | 0.0404% | 0.0404% | Match |
| S02: Orca SOL/USDC, buy $4,689 | [4RvX…W1GT](https://solscan.io/tx/4RvXyjt92rQbubsFVeHDPrR1Lg1ShWJ8hi8mSAki8x5DBELJ3YkrNEdNDbANhRpJEWxTe7BS5Rf9DHsksrfHW1GT) | 1 | 0.0607% | 0.0607% | Match |
| S03: Raydium CLMM SOL/USDC (0.04%), buy $1,091 | [3ZyZ…pZE2](https://solscan.io/tx/3ZyZzTqsRAtXovZ3TnQfapsT94NAaZaEdKJvCKw7h9HVxeYaCgWWzNGruwqysjg3bVnZKTmvRY4jMPA74nEfpZE2) | 1 | 0.0559% | 0.0559% | Match |
| S04: Raydium CLMM SOL/USDC (0.01%), buy $0.64 | [2upt…kE3i](https://solscan.io/tx/2uptkBLfoR9xBzH76BX37CVQxpjERS6RZQ5qCoo6imvvzbVXfzvv5TNEutPgDGSjM6XXdsuKkDdaQUtsVqYykE3i) | 1 | -0.0061% | -0.0061% | Match |
| S05: Raydium CLMM SOL/USDC (0.02%), sell $74 | [3TnG…QeQB](https://solscan.io/tx/3TnGen2XVUCrPKi3wW8JdDzcagRYD1YotowfzCGWCDpr9Uu62YPZpsaakEeHgv8H4LT6sJ4JVwfuL5LB59KmQeQB) | 1 | 0.0377% | 0.0377% | Match |
| S06: Raydium CLMM BIRB/USDC, sell $110 | [9LTx…w7hY](https://solscan.io/tx/9LTx2eDsFSHpVRj9oXdfcEa99rcrW7BRfjKftiA9BU3uBA4BMbqPh6WfBUYFas83n6eE163hVAN8jvmRsYkw7hY) | 1 | 0.0212% | 0.0212% | Match |
| S07: Orca ZEC/SOL (0.16%), buy $2,105 | [598N…Yfci](https://solscan.io/tx/598NmMVCh1kP7ETJ3R71SxyKUQDUEX6tpEY11YGfMB77WFnMNnDiihVqo7DDfWHsqaixyvuee5ck2thjkbMdYfci) | 1 | 0.1691% | 0.1691% | Match |
| S08: Orca WBTC/SOL, buy $824 | [5Avi…YjBY](https://solscan.io/tx/5Avi8rvoRsJgXGxaFkzgYvz6G9juTpRWKB6F2iNYxK6U4LnziochW3orkHEeK1pANMDxJcbqREcvYvtVjUrRYjBY) | 1 | 0.0628% | 0.0628% | Match |
| S09: Orca WETH/SOL, buy $1,628 | [52jq…brVd](https://solscan.io/tx/52jqtVFeU9QC4kw3KqBdM6LLMURWeeTEAjEZRyPs8fv6pngXfGajJYspafLqLTxFQdPRbK5fgVmfD2oaD4fnbrVd) | 1 | 0.0561% | 0.0561% | Match |
| S10: Orca WETH/SOL, buy $500 | [2hBd…pE7M](https://solscan.io/tx/2hBdhbfa8VGHox9aTK2X5NYJ4mTwTzZegL5JNr6fG95BZwUT9PYBrkAHcKxjApp1JAy9um7KrWmLAUbeUgSApE7M) | 1 | 0.0523% | 0.0523% | Match |
| S11: Orca CASH/USDC, sell $25 | [5CQn…mH1s](https://solscan.io/tx/5CQn4FThK54ArEn7WppxctkKwGHtBeRTsbg8Q9G5m9ej9v3uCxuN3Nvvef3bZ5sxKzPear33sNrjmubSpSoLmH1s) | 1 | 0.0099% | 0.0099% | Match |
| S12: Orca STONK/USDC, buy $9.99 | [5xZX…kzDd](https://solscan.io/tx/5xZX9se8avMCpEHj12jEGiswPZ7kqH9vTPBBDKZiFebXJzhLhsTuwDbPW2MqjZVc3pei2paZJWDsVBBHwRZgkzDd) | 1 | -0.0908% | -0.0908% | Match |
| S13: Orca STONK/USDC, buy $4.91 | [3qrh…MT6G](https://solscan.io/tx/3qrhn19zeHYhDDhoQaNYhRun3JBnwks9eSVQFSUBDsppXjEcHmWwGnnQyMH3LJLTtwkkVtCQwjf8buGefUgpMT6G) | 1 | 0.0838% | 0.0838% | Match |
| S14: Orca cbBTC/USDC, buy $707 | [o5KJ…zvFy](https://solscan.io/tx/o5KJ95vZjCWs3JGKGGeRkEV7463PdVvTkrz797NoB9aMaedKoKeLZeEAVjJWXn1DaZRCHEF2rHWS6vCtcLKzvFy) | 1 | 0.0533% | 0.0533% | Match |
| S15: Orca cbBTC/USDC, buy $373 | [4t82…6HbB](https://solscan.io/tx/4t82Yfy9GAyUW6WmnY31h9v3Sc83RaZ4bhbhUA1zRwzrJEibndR6ZRNUAWi7uMfrioqNtUj8MmvDxean6BbH6HbB) | 1 | 0.0482% | 0.0482% | Match |
| S16: Orca memecoin pool (0.25%), buy $1.45 on 20 Nov | [ubwD…91qL](https://solscan.io/tx/ubwDJCAhQLgvGNWtYxgUkZHJkGv4W9HXo1KkziDgS4U7LjTmuoy5yVERwUaN8J891UCEGGAjEyJ7YH4BhXr91qL) | 1 | 0.3243% | 0.3243% | Match |
| A1: Raydium AMM v4 SOL/USDC, buy $104 | [8TcN…EC44](https://solscan.io/tx/8TcNxaJkL2aFaKZvPbr7YcgwbymE1rgmez64is4s68rwfnL4GgEXJjib6Su42GjuYcuPwxyQnDeAVoNL3qDEC44) | 1 | 0.2529% | 0.2529% | Match |
| A2: Raydium AMM v4 TSUKI/SOL, buy $30 | [2HmR…MWH3](https://solscan.io/tx/2HmRQqTL41rCSxE6HRRQpRQFpJNvRU5m8ERcXoVz9mUrBTNk8grekgAzkxY5nKSBTatbXPgAmvcXCe9kccmxMWH3) | 1 | Not judged | Not judged | Match |
| M1: Meteora DLMM SOL/USDC, buy $526 | [3kyb…ePEv](https://solscan.io/tx/3kybxpteaxCg8XKN94dWy98YdELA9HPMhQGE9ZKnjamYgVCHYmJAJyzSWfGs3K2XibjXi9Fgw67MPi2wMT19ePEv) | 1 | 0.1000% | 0.1000% | Match |
| M2: Meteora DLMM GLDx/SOL, buy $121 | [44oJ…1Ca9](https://solscan.io/tx/44oJ3oPmtxznQEpqMabKfwcJAmkXZpj2u4VG4UCRaPu4iR3xpohEsE6UYC4DZy4ejvWhR5uGrX4426QK3wYK1Ca9) | 1 | 1.1962% | 1.1962% | Match |
| M3: Meteora DAMM v2 EXEN/USDC, buy $18 | [3B15…AmMT](https://solscan.io/tx/3B15jFnR6672DgpGbuP6XQ2eoa9QhxUaDbhKS73KFxR12LWbD2sLmC75LCtLdvBNsXApDeBWCjnWPJVWHLaxAmMT) | 1 | 1.3771% | 1.3771% | Match |
| P1: PumpSwap PIXIE / SOL, buy | [3WMc…6w4M](https://solscan.io/tx/3WMcQkS6mAfaEAaYWmyRRk69aSi6mHR2tCsPkxjcqetjxdob4J4rLNwyaw3h6wa3QxYh6q3W81dTZRyZEm3b6w4M) | 1 | -0.8530% | -0.8530% | Match |
| P2: PumpSwap QEPE / SOL, sell | [2p5s…zqx5](https://solscan.io/tx/2p5sxRJntNv2vCwSJzVvJZyWQu7e7ySmkLJ69KPfBRbyyqfV44eJR6S9kQetmWneAe7SHUSQ583GRYNgc3Qyzqx5) | 1 | -0.5537% | -0.5537% | Match |

## 2. Property checks (SPEC 10.2)

| Property | Result | Detail |
| --- | --- | --- |
| Median total cost in deep pools is close to the pool fee | Pass | 8 of 8 deep pools (tier 1, exact fee, 100+ trades under $100) have a median within 0.05 pp of the fee |
| Median unexplained cost across all trades is near zero | Pass | median -0.000000 pp over 783,478 trades (criterion: within 0.01 pp) |
| Cost rises with size within a pool | **Fail** | 44 of 75 pools show a positive rank correlation between size and cost (criterion: 90%). Investigated: in the 31 pools without a positive correlation, cost hardly moves with size (median spread between size-band medians 0.0006 pp): most are stablecoin or deep pools where every size pays the fee and nothing measurable on top, so the sign of the correlation is noise. Where cost moves by more than 0.01 pp across bands (34 pools), it rises with size in 32. |
| Buys and sells in a pool have similar median cost | Pass | 56 of 57 pools have buy and sell medians within 0.05 pp (criterion: 90%) |
| Fee + impact + unexplained equals total, for every swap | Pass | largest difference 8.5e-16 pp over 707 judged audited legs |

## 3. Second method: prior trade against the 1-second candle (SPEC 10.3)

200 audited legs with a prior-trade reference, at most 10 a pool, seeded sample. 182 had a 1-second candle ending within 60 seconds before the swap; 73 of them (40.1%) agree within 0.1%. 18 had no such candle; 0 lookups failed. Difference, percent: median 0.200401, 90th percentile 1.863738. A candle closes on a trade's fill, fee included, while a prior-trade reference has the fee removed, so pools with a fee near or above 0.1% differ by about their fee even when both are right. By fee: fee under 0.1%, 67 of 67 agree (100.0%); fee 0.1% and over, 6 of 115 agree (5.2%).

| Pool | DEX | Fee % | Legs with a candle | Agree |
| --- | --- | --- | --- | --- |
| JupUSD / USDC | orca | 0.01 | 10 | 10 |
| SOL / USDC | raydium | 0.25 | 10 | 0 |
| SOL / USDC | orca | 0.04 | 7 | 7 |
| FAUCAT / SOL | pumpswap | 1.2 | 7 | 0 |
| JupUSD / USDC | meteora | 0.01 | 7 | 7 |
| PUMP / SOL | orca | 0.16 | 5 | 0 |
| wXMR / SOL | meteora | 0.05 | 5 | 5 |
| RBLX / SOL | raydium-clmm | 0.15 | 4 | 1 |
| SOL / USDC | meteora | 0.01 | 4 | 4 |
| cbBTC / SOL | meteora | 0.01 | 4 | 4 |
| GMEx / USDC | raydium-clmm | 0.25 | 4 | 0 |
| BEAT / SOL | orca | 0.25 | 3 | 0 |
| FRONTIER / SOL | raydium-clmm | 0.6 | 3 | 0 |
| BLOXIOM / SOL | pumpswap | 1.2 | 3 | 1 |
| TA / SOL | pumpswap | 1.2 | 3 | 1 |
| BEAT / SOL | pumpswap | 0.85 | 3 | 0 |
| GOOGLx / USDC | orca | 0.05 | 3 | 3 |
| SPCXx / USDC | raydium-clmm | 0.8 | 3 | 0 |
| BEAT / SOL | meteora | 0.2 | 2 | 0 |
| HAL / SOL | pumpswap | 1.25 | 2 | 0 |
| ANT / USDC | raydium-clmm | 0.25 | 2 | 0 |
| CATE / SOL | meteora | 0.2 | 2 | 0 |
| SOL / USDC | raydium-clmm | 0.02 | 2 | 2 |
| GMEx / SOL | raydium-clmm | 0.2 | 2 | 0 |
| SOL / USDC | meteora | 0.02 | 2 | 2 |
| wXMR / USDC | meteora | 0.1 | 2 | 0 |
| SOL / USDC | raydium-clmm | 0.01 | 2 | 2 |
| ASTRA / SOL | pumpswap | 1.2 | 2 | 0 |
| GOOGLx / USDC | raydium-clmm | 0.25 | 2 | 0 |
| SPCX / USDC | raydium-clmm | 0.25 | 2 | 0 |
| Up / SOL | pumpswap | 1.15 | 2 | 0 |
| BEAT / USDC | raydium-clmm | 1 | 2 | 0 |
| SOL / USDT 0.01% | raydium-clmm | 0.01 | 2 | 2 |
| SOL / USDC 0.01% | raydium-clmm | 0.01 | 2 | 2 |
| FAUCAT / SOL | meteora | 2 | 2 | 0 |
| RBLX / USDC | orca | 0.3 | 2 | 0 |
| JUP / USDC | orca | 0.04 | 1 | 1 |
| パンチ / SOL | pumpswap | 1.25 | 1 | 0 |
| wNEAR / USDC | orca | 0.16 | 1 | 0 |
| SPYx / SOL | meteora | 0.2 | 1 | 0 |
| USDT / SOL | raydium-clmm | 0.02 | 1 | 1 |
| PENGUIN / SOL | orca | 0.25 | 1 | 0 |
| ORANMAMA / SOL | pumpswap | 1.25 | 1 | 0 |
| WETH / SOL | meteora | 0.01 | 1 | 1 |
| hyUSD / JitoSOL | orca | 0.05 | 1 | 1 |
| xZEC / USDC | meteora | 0.5 | 1 | 0 |
| Aftershock / SOL | pumpswap | 1.2 | 1 | 0 |
| FFM / SOL | pumpswap | 1.2 | 1 | 0 |
| PEPE / BEAT | meteora-damm-v2 | 0.25 | 1 | 1 |
| WEN / SOL | raydium | 0.25 | 1 | 0 |
| AppleFork / SOL | pumpswap | 1.25 | 1 | 0 |
| JOLLYFICATION / SOL | pumpswap | 1.25 | 1 | 0 |
| SPCXx / USDC | orca | 2 | 1 | 0 |
| CALYPSO / SOL | pumpswap | 1.2 | 1 | 0 |
| USVT / SOL | raydium | 0.25 | 1 | 0 |
| syrupUSDC / USDC | orca | 0.01 | 1 | 1 |
| THUS / SOL | meteora-damm-v2 | 3 | 1 | 0 |
| SPYx / SOL | raydium-clmm | 0.25 | 1 | 0 |
| SOL / USDC | raydium-clmm | 0.04 | 1 | 1 |
| Leap / SOL | pumpswap | 1.2 | 1 | 0 |
| SOL / USDC | raydium-clmm | 0.01 | 1 | 1 |
| AMZNx / USDC | raydium-clmm | 0.25 | 1 | 0 |
| USDC / JitoSOL | orca | 0.05 | 1 | 1 |
| wXMR / SOL | raydium-clmm | 0.18 | 1 | 0 |
| WEN / SOL | orca | 0.16 | 1 | 1 |
| UCA / SOL | pumpswap | 1.2 | 1 | 0 |
| coc / SOL | pumpswap | 1.25 | 1 | 0 |
| WBTC / SOL | meteora | 0.03 | 1 | 1 |
| SPCXx / USDC | orca | 0.05 | 1 | 1 |
| RAY / USDC | raydium-clmm | 0.1 | 1 | 0 |
| BEAT / SOL | meteora | 1 | 1 | 0 |
| SOL / USDC | meteora | 0.04 | 1 | 1 |
| BEAT / SOL | meteora-damm-v2 | 0.1 | 1 | 1 |
| TEST / SOL | pumpswap | 1.25 | 1 | 0 |
| 1WIN / SOL | meteora | 1 | 1 | 0 |
| cbBTC / SOL | meteora | 0.01 | 1 | 1 |
| WiSP / SOL | pumpswap | 1.2 | 1 | 0 |
| cbBTC / WBTC | raydium-clmm | 0.01 | 1 | 1 |
| GMEx / USDC | orca | 0.65 | 1 | 0 |
| GMEx / USDC | orca | 0.05 | 1 | 1 |
| SPCXx / NVDAx | raydium-clmm | 0.25 | 1 | 0 |
| TOT / SOL | pumpswap | 1.2 | 1 | 0 |
| LIANG / SOL | pumpswap | 1.15 | 1 | 0 |
| SONIC / USDC | raydium-clmm | 1 | 1 | 0 |
| PENGU / SOL | raydium-clmm | 0.05 | 1 | 1 |
| FRONTIER / CRYPTO | raydium | 1.31 | 1 | 0 |
| STONK / USDC | orca | 0.08 | 1 | 1 |
| SOL / USDC | orca | 0.01 | 1 | 1 |
| DJT / USDC | orca | 0.3 | 1 | 0 |
| USPR / SOL | meteora-damm-v2 | 4 | 1 | 0 |
| PEAQ / SOL | orca | 1 | 1 | 0 |
| MAXX / SOL | pumpswap | 1.25 | 1 | 0 |
| Robloxrot / SOL | pumpswap | 1.2 | 1 | 0 |
| CATE / SOL | meteora | 0.5 | 1 | 0 |

## 4. Confidence (SPEC 10.5)

| | Trades collected | Audited legs |
| --- | --- | --- |
| High | 56.9% | 35.3% |
| Medium | 28.7% | 24.7% |
| Low, not judged | 14.4% | 40.1% |
| Count | 915,195 | 1,180 |

Of the 473 low-confidence audited legs ("Not judged"), 328 got a peer verdict and are "Judged against peers" (SPEC 4.6): 51 cheaper than most peers, 239 in line, 38 costlier. Reasons a leg is low (a leg may have several): no_impact 436, fee_unknown 398, thin_recent_trading 34, no_recent_price 31, fee_unverified 13, candle_high_fee 7. Method versions of these audits: version 2, 18 wallets.

## 5. Fee convention (SPEC 4.2, `notebooks/fee_convention_check.py`'s method)

Every pool with an exact fee and at least 50 blocks holding a small buy and a small sell (at or under the pool-day median size): 5 pools. Removing the fee as 4.2 does should close the buy/sell gap to about zero; a pool passes when what is left is under 10% of the gap the fee alone explains. The check was run again on isolated blocks only, where the pool's only trades in the block are one small buy and one small sell, so no other trade can move the price between them; that rule, fixed before the run was read, is the same over at least 20 isolated blocks (inconclusive under 20).

| Pool | DEX | Fee % | Blocks | Raw gap | Expected from fee | After removing the fee | Result | Isolated blocks | Raw gap | After removing the fee | Result | Transfer fee | After pool and transfer fee (all / isolated) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| SOL / USDC | raydium | 0.25 | 1731 | 0.5020 pp | 0.5019 pp | 0.0001 pp | pass | 1314 | 0.5020 pp | 0.0001 pp | pass | none | – |
| GP / GLDx | raydium | 1.25 | 150 | 5.7181 pp | 2.5477 pp | 3.0917 pp | fail | 41 | 5.7211 pp | 3.0946 pp | fail | 3.00% | -0.0011 pp / 0.0017 pp |
| JLP / SOL | orca | 0.01 | 135 | 0.0203 pp | 0.0200 pp | 0.0003 pp | pass | 102 | 0.0203 pp | 0.0003 pp | pass | none | – |
| USD1 / USDC | raydium-clmm | 0.01 | 132 | 0.0203 pp | 0.0200 pp | 0.0003 pp | pass | 112 | 0.0203 pp | 0.0003 pp | pass | none | – |
| PSOL / SOL | orca | 0.01 | 115 | 0.0200 pp | 0.0200 pp | 0.0000 pp | pass | 38 | 0.0200 pp | 0.0000 pp | pass | none | – |

**GP / GLDx fails the check, all blocks and isolated (fail), and the cause is found:** one of its tokens is a Token-2022 token with a 3.00% transfer fee, which the pool fee read on chain (1.25%) leaves out. Removing the pool fee and one transfer fee a round trip leaves -0.0011 pp over all blocks and 0.0017 pp over isolated ones. The method does not model transfer fees, so since 12 Dec 2026 (owner) a pool with a transfer-fee token on either side has its fee unverified: its swaps are "Not judged: pool fee unverified" and get a peer verdict only, and it is left out of the index and of the properties above (its trades are counted as low).

Tracked pools with a transfer-fee token, all "Not judged: pool fee unverified" in this run: GP / GLDx (3.00%, 6,638 trades); PURR / HYPE (3.00%, 2,782 trades); MASK / SOL (3.00%, 2,393 trades); Jarvis / STRK (1.00%, 1,815 trades); STONK / KNOTS (3.00%, 1,294 trades); ALLINU / SOL (1.00%, 1,035 trades).

## 6. Oversize median over 1 hour against 6 hours (SPEC 4.5, fee-unknown rule)

On 3,682 fee-known trades (seeded, up to 8 per pool and day), the reference chosen with the hour's median size matched the one chosen with the 6-hour median 3,511 times (95.4%). Where they differed and both gave a price (135), the total cost moved by a median of 0.0010 pp (90th percentile 0.4004 pp, largest 1% above 2.4094 pp).

## 7. Peer gap: exact total costs against fee-cancelled ratios (SPEC 4.5)

On the same sample, each fee-known trade with a peer group got its peer gap twice: from exact total costs (fee known) and from raw-fill ratios (fee treated as unknown), with the same reference trade and peers. 1,862 trades had a verdict both ways; the largest gap difference was 2.2e-47 pp, and 1,862 (100.0%) got the same band. 1797 had no peer group of 10.

## 8. Grade cut-offs against the real distribution (SPEC 4.7, for the owner)

Unexplained cost, percent, nearest rank:

| | n | 1% | 5% | 25% | 50% | 75% | 90% | 95% | 99% |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Index trades | 783478 | -0.120391 | -0.017601 | -0.001351 | 0 | 0.001313 | 0.011107 | 0.024406 | 0.197471 |
| Audited legs (medium, high) | 707 | -4.297229 | -1.707804 | -0.011772 | -0.000001 | 0.005698 | 0.079775 | 0.338565 | 2.495796 |

Share in each current grade band: index trades A 98.1%, B 1.6%, C 0.2%, D 0.1%, F 0.0%; audited legs A 90.9%, B 5.0%, C 1.7%, D 1.4%, F 1.0%. SPEC 4.7 says to reset the cut-offs to the quartiles of the real distribution. The owner kept the fixed bands (12 Dec 2026): A up to 0.10%, B up to 0.50%, C up to 1.00%, D up to 2.50%, F above.

