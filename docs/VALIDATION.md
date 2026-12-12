# Validation results

Computed 2026-12-12 12:37 UTC by `.github/workflows/phase5.yml` (`scripts/phase5.ts`, read-only), over every trade collected in the 97 tracked pools from 2026-12-05 to 2026-12-11 (UTC), costed by the index rules of SPEC 4.9, and the latest saved audit of 18 wallets. Published by `scripts/validation-publish.ts`. Pass criteria were fixed before the results were read; SPEC 10.2 states the properties without tolerances, so these are lane A's and open to the owner.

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
| Median unexplained cost across all trades is near zero | Pass | median -0.000000 pp over 786,339 trades (criterion: within 0.01 pp) |
| Cost rises with size within a pool | **Fail** | 50 of 81 pools show a positive rank correlation between size and cost (criterion: 90%). Investigated: in the 31 pools without a positive correlation, cost hardly moves with size (median spread between size-band medians 0.0006 pp): most are stablecoin or deep pools where every size pays the fee and nothing measurable on top, so the sign of the correlation is noise. Where cost moves by more than 0.01 pp across bands (38 pools), it rises with size in 36. |
| Buys and sells in a pool have similar median cost | Pass | 59 of 61 pools have buy and sell medians within 0.05 pp (criterion: 90%) |
| Fee + impact + unexplained equals total, for every swap | Pass | largest difference 1e-15 pp over 623 judged audited legs |

## 3. Second method: prior trade against the 1-second candle (SPEC 10.3)

200 audited legs with a prior-trade reference, at most 10 a pool, seeded sample. 185 had a 1-second candle ending within 60 seconds before the swap; 111 of them (60.0%) agree within 0.1%. 15 had no such candle; 0 lookups failed. Difference, percent: median 0.050025, 90th percentile 1.228152. A candle closes on a trade's fill, fee included, while a prior-trade reference has the fee removed, so pools with a fee near or above 0.1% differ by about their fee even when both are right. By fee: fee under 0.1%, 108 of 109 agree (99.1%); fee 0.1% and over, 3 of 76 agree (3.9%).

| Pool | DEX | Fee % | Legs with a candle | Agree |
| --- | --- | --- | --- | --- |
| JupUSD / USDC | orca | 0.01 | 10 | 10 |
| SOL / USDC | raydium | 0.25 | 10 | 0 |
| GOOGLx / USDC | orca | 0.05 | 10 | 10 |
| wXMR / SOL | meteora | 0.05 | 9 | 8 |
| WBTC / SOL | meteora | 0.03 | 8 | 8 |
| JupUSD / USDC | meteora | 0.01 | 6 | 6 |
| SOL / USDC | meteora | 0.01 | 6 | 6 |
| SOL / USDC | orca | 0.02 | 5 | 5 |
| SOL / USDC | orca | 0.04 | 5 | 5 |
| WBTC / SOL | orca | 0.05 | 4 | 4 |
| RUMORS / SOL | pumpswap | 1.1 | 3 | 0 |
| ERIC / SOL | pumpswap | 0.95 | 3 | 0 |
| PUMP / SOL | orca | 0.16 | 3 | 0 |
| GMEx / USDC | orca | 0.65 | 3 | 0 |
| GOOGL / GOOGLx | orca | 0.01 | 3 | 3 |
| SOL / USDC | orca | 0.01 | 3 | 3 |
| SOL / USDT 0.01% | raydium-clmm | 0.01 | 3 | 3 |
| POPPY / SOL | pumpswap | 1.2 | 2 | 0 |
| Bonk / USDC | meteora | 0.2 | 2 | 0 |
| GOOGLx / USDC | raydium-clmm | 0.25 | 2 | 0 |
| GTR / SOL | raydium-clmm | 0.01 | 2 | 2 |
| GMEx / SOL | raydium-clmm | 0.2 | 2 | 0 |
| GOOGL / USDC | raydium-clmm | 0.25 | 2 | 0 |
| SFNC / SOL | pumpswap | 1.25 | 2 | 0 |
| SOL / USDC 0.01% | raydium-clmm | 0.01 | 2 | 2 |
| JOHNNY / SOL | pumpswap | 1.2 | 2 | 0 |
| syrupUSDC / USDC | orca | 0.01 | 2 | 2 |
| SOL / USDC | raydium-clmm | 0.01 | 2 | 2 |
| DonateGG / SOL | pumpswap | 1.2 | 2 | 0 |
| wXMR / USDC | meteora | 0.1 | 2 | 1 |
| GTA6 / SOL | meteora | 0.2 | 2 | 0 |
| SOL / USDC | meteora | 0.03 | 2 | 2 |
| MINAJ / SOL | pumpswap | 1.2 | 2 | 0 |
| SOL / USDC | orca | 0.05 | 2 | 2 |
| cbBTC / SOL | meteora | 0.03 | 2 | 2 |
| TYRION / SOL | pumpswap | 1.2 | 2 | 0 |
| GTA6 / SOL | orca | 0.08 | 1 | 1 |
| SPCX / USDC | orca | 0.02 | 1 | 1 |
| QPANIC / SOL | pumpswap | 1.2 | 1 | 0 |
| SAH / SOL | pumpswap | 1.2 | 1 | 0 |
| PIXIE / SOL | pumpswap | 1.2 | 1 | 0 |
| SOL / USDC | raydium-clmm | 0.01 | 1 | 1 |
| CASH / SOL | orca | 0.04 | 1 | 1 |
| PONKE / SOL | orca | 0.3 | 1 | 0 |
| cbBTC / WBTC | raydium-clmm | 0.01 | 1 | 1 |
| ANT / SOL | meteora | 0.15 | 1 | 0 |
| Charity / SOL | pumpswap | 1.2 | 1 | 0 |
| GOOGLx / SOL | meteora | 0.2 | 1 | 0 |
| AMD / USDC | orca | 0.08 | 1 | 1 |
| RAY / USDT | raydium | 0.25 | 1 | 0 |
| SOL / USDC | raydium-clmm | 0.04 | 1 | 1 |
| PONKE / SOL | raydium | 0.25 | 1 | 0 |
| BWBF / SOL | pumpswap | 0.3 | 1 | 0 |
| TSLAx / USDC | raydium-clmm | 0.1 | 1 | 1 |
| wXMR / USDC | orca | 0.16 | 1 | 0 |
| URKO / USDT | raydium-clmm | 0.01 | 1 | 1 |
| BWBF / SOL | meteora-damm-v2 | 0.1 | 1 | 1 |
| SOL / USDC 0.05% | raydium-clmm | 0.05 | 1 | 1 |
| JOSE / SOL | pumpswap | 1.25 | 1 | 0 |
| Gilbert / SOL | pumpswap | 1.25 | 1 | 0 |
| JUP / USDC | orca | 0.04 | 1 | 1 |
| PYTH / SOL | orca | 0.3 | 1 | 0 |
| WETH / SOL | orca | 0.05 | 1 | 1 |
| mSOL / USDC | orca | 0.05 | 1 | 1 |
| SOLO / SOL | raydium-clmm | 0.2 | 1 | 0 |
| STONK / USDC | orca | 0.08 | 1 | 1 |
| USDS / USDC | orca | 0.01 | 1 | 1 |
| GTR / USDC | raydium-clmm | 0.25 | 1 | 0 |
| Wobbling / SOL | pumpswap | 1.2 | 1 | 0 |
| ANSEM / SOL | meteora | 2 | 1 | 0 |
| NOVA / SOL | pumpswap | 1.1 | 1 | 0 |
| SOL / USDC | meteora | 0.04 | 1 | 1 |
| lilpump / SOL | raydium | 0.25 | 1 | 0 |
| MET / SOL | meteora | 0.04 | 1 | 1 |
| WBTC / SOL 0.05% | raydium-clmm | 0.05 | 1 | 1 |
| GOOGL / USDC | meteora | 0.25 | 1 | 0 |
| PYUSD / USDC | orca | 0.01 | 1 | 1 |
| SOL / USDC | raydium-clmm | 0.02 | 1 | 1 |
| cbBTC / SOL | meteora | 0.01 | 1 | 1 |
| wXMR / SOL | raydium-clmm | 0.18 | 1 | 0 |
| LARPCOIN / SOL | pumpswap | 1.2 | 1 | 0 |
| ZEC / USDC | meteora | 0.15 | 1 | 0 |
| AMZNx / USDC | raydium-clmm | 0.25 | 1 | 0 |
| SOL / USDC | meteora | 0.02 | 1 | 1 |
| CATE / SOL | meteora | 0.5 | 1 | 0 |
| SPCX / USD1 | raydium-clmm | 0.25 | 1 | 0 |
| ZEC / Zpepe | raydium | 1.25 | 1 | 0 |
| RAY / SOL 0.05% | raydium-clmm | 0.05 | 1 | 1 |
| EURC / SOL | orca | 0.05 | 1 | 1 |

## 4. Confidence (SPEC 10.5)

| | Trades collected | Audited legs |
| --- | --- | --- |
| High | 57.0% | 32.7% |
| Medium | 28.9% | 22.1% |
| Low, not judged | 14.1% | 45.3% |
| Count | 915,195 | 1,138 |

## 5. Fee convention (SPEC 4.2, `notebooks/fee_convention_check.py`'s method)

Every pool with an exact fee and at least 50 blocks holding a small buy and a small sell (at or under the pool-day median size): 5 pools. Removing the fee as 4.2 does should close the buy/sell gap to about zero.

| Pool | DEX | Fee % | Blocks | Raw gap | Expected from fee | After removing the fee |
| --- | --- | --- | --- | --- | --- | --- |
| SOL / USDC | raydium | 0.25 | 1731 | 0.5020 pp | 0.5019 pp | 0.0001 pp |
| GP / GLDx | raydium | 1.25 | 150 | 5.7181 pp | 2.5477 pp | 3.0917 pp |
| JLP / SOL | orca | 0.01 | 135 | 0.0203 pp | 0.0200 pp | 0.0003 pp |
| USD1 / USDC | raydium-clmm | 0.01 | 132 | 0.0203 pp | 0.0200 pp | 0.0003 pp |
| PSOL / SOL | orca | 0.01 | 115 | 0.0200 pp | 0.0200 pp | 0.0000 pp |

**Open, reported to the owner:** GP / GLDx (raydium, fee 1.25%, 6,638 trades in the period): removing the fee leaves 3.0917 pp of gap, so the check does not pass there. Its buy and sell medians and its median unexplained cost are consistent with the fee read on chain; the likely cause, other trades in the same block moving a thin pool's price between the small buy and sell, is not yet shown.

## 6. Oversize median over 1 hour against 6 hours (SPEC 4.5, fee-unknown rule)

On 3,925 fee-known trades (seeded, up to 8 per pool and day), the reference chosen with the hour's median size matched the one chosen with the 6-hour median 3,736 times (95.2%). Where they differed and both gave a price (151), the total cost moved by a median of 0.0040 pp (90th percentile 1.0081 pp, largest 1% above 10.8216 pp).

## 7. Peer gap: exact total costs against fee-cancelled ratios (SPEC 4.5)

On the same sample, each fee-known trade with a peer group got its peer gap twice: from exact total costs (fee known) and from raw-fill ratios (fee treated as unknown), with the same reference trade and peers. 1,868 trades had a verdict both ways; the largest gap difference was 2e-47 pp, and 1,868 (100.0%) got the same band. 2027 had no peer group of 10.

## 8. Grade cut-offs against the real distribution (SPEC 4.7, for the owner)

Unexplained cost, percent, nearest rank:

| | n | 1% | 5% | 25% | 50% | 75% | 90% | 95% | 99% |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Index trades | 786339 | -0.141691 | -0.018088 | -0.001365 | 0 | 0.001326 | 0.011253 | 0.02508 | 0.199591 |
| Audited legs (medium, high) | 623 | -2.752079 | -0.612132 | -0.002044 | 0.000002 | 0.004611 | 0.047041 | 0.213617 | 3.003604 |

Share in each current grade band: index trades A 98.0%, B 1.6%, C 0.2%, D 0.1%, F 0.1%; audited legs A 92.9%, B 3.0%, C 1.4%, D 1.4%, F 1.1%. SPEC 4.7 says to reset the cut-offs to the quartiles of the real distribution; the owner decides the new bands.

