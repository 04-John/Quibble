# Calculator check: S02, S12 and R1

Three of the hand-checked swaps from `notebooks/handcheck.ipynb`, written out so each step can be typed into a calculator. The raw amounts are copied exactly from the CoinGecko trade records in `tests/fixtures/handcheck/raw/`. Every other number is a result, shown to 12 decimal places (15 for STONK, whose price is small). A calculator that keeps fewer digits may differ in the last place or two; it will not differ in the total cost to 6 decimal places.

The rules used (SPEC 4.2 and 4.3):

- **Fill price** is in the pool's quote token per base token. For a buy it is quote paid ÷ base received; for a sell it is quote received ÷ base given.
- **Removing the fee from the earlier trade** (f is the pool fee as a fraction, so 0.04% is 0.0004): after a buy, pool price = price × (1 − f); after a sell, pool price = price ÷ (1 − f).
- **Total cost** for a buy = (fill − reference) ÷ reference × 100, in percent. For a sell it is (reference − fill) ÷ reference × 100.

---

## S02: Orca SOL/USDC, a buy of about $4,689

**1. Raw amounts**
- In: 4689.557802 USDC
- Out: 72.568655533 SOL
- Block 477438040, 2026-12-04 16:17:52 UTC

**2. Fill price**
- 4689.557802 ÷ 72.568655533 = **64.622360267753** USDC per SOL

**3. Earlier trade used as the reference**
- Block 477438039, 1 second earlier, a **buy**
- In: 1212.59588 USDC; out: 18.768227921 SOL
- Its price: 1212.59588 ÷ 18.768227921 = **64.608970282336**
- Pool fee: **0.04%**, so f = 0.0004 and 1 − f = 0.9996 (read from the pool account on chain)

**4. Reference price after removing the fee** (the earlier trade was a buy, so multiply)
- 64.608970282336 × 0.9996 = **64.583126694223**

**5. Total cost** (a buy)
- 64.622360267753 − 64.583126694223 = 0.039233573530
- 0.039233573530 ÷ 64.583126694223 = 0.000607489534
- × 100 = **0.06074895%**

**6. Transaction:** https://solscan.io/tx/4RvXyjt92rQbubsFVeHDPrR1Lg1ShWJ8hi8mSAki8x5DBELJ3YkrNEdNDbANhRpJEWxTe7BS5Rf9DHsksrfHW1GT
- Reference trade: https://solscan.io/tx/2YMbcen2KQ15ztM1cFHCMDJkXZYAf185iZq4c8JwGsw9eYaiLPBvvQpY6yqUD8M34PgXNpRosoeRk2sGAH2hRCqy

---

## S12: Orca STONK/USDC, a buy of about $9.99

**1. Raw amounts**
- In: 9.98 USDC
- Out: 207.854421649 STONK
- Block 477437631, 2026-12-04 16:16:23 UTC

**2. Fill price**
- 9.98 ÷ 207.854421649 = **0.048014374295357** USDC per STONK

**3. Earlier trade used as the reference**
- The pool's median trade over the previous 6 hours was $4.926; 10 times that is $49.26. Trades larger than that are skipped (SPEC 4.2).
- Nearest earlier trade: block 477437603, a $50.12 sell. Over $49.26, so skipped.
- Next block, 477437598, holds two trades: a $107.43 buy (over $49.26, skipped) and a $0.90 sell. The sell is the only normal-sized trade in that block, so it is used, whatever their order in the block.
- That trade: block 477437598, 8 seconds earlier, a **sell**
- In: 18.792530009 STONK; out: 0.902409 USDC
- Its price: 0.902409 ÷ 18.792530009 = **0.048019558812349**
- Pool fee: **0.08%**, so f = 0.0008 and 1 − f = 0.9992 (read from the pool account on chain)

**4. Reference price after removing the fee** (the earlier trade was a sell, so divide)
- 0.048019558812349 ÷ 0.9992 = **0.048058005216522**

**5. Total cost** (a buy)
- 0.048014374295357 − 0.048058005216522 = −0.000043630921165
- −0.000043630921165 ÷ 0.048058005216522 = −0.000907880403
- × 100 = **−0.09078804%**
- Negative: this buy filled below the reference price, so the trader did better than the pool price just before. It is shown as negative, not set to zero.

**6. Transaction:** https://solscan.io/tx/5xZX9se8avMCpEHj12jEGiswPZ7kqH9vTPBBDKZiFebXJzhLhsTuwDbPW2MqjZVc3pei2paZJWDsVBBHwRZgkzDd
- Reference trade: https://solscan.io/tx/3U7SjNoGGqh3dwBDnFJ5Rbq6n2ULQMRCMwz8KA6N3tDzkUz3f7vZfpwo6SfhKmUy9qZrZ4K4ahRoEFhcvbbTqPRX

---

## R1: routed swap, USDC to SOL to ZEC, about $1,356

One transaction with two legs: first USDC → SOL in the Orca SOL/USDC pool, then that SOL → ZEC in the Orca ZEC/SOL pool. Each leg is worked out on its own, then combined. Block 477438043, 2026-12-04 16:17:52 UTC.

### Leg 1: Orca SOL/USDC, a buy

**1. Raw amounts**
- In: 1357.132543 USDC
- Out: 20.994484757 SOL

**2. Fill price**
- 1357.132543 ÷ 20.994484757 = **64.642336247261** USDC per SOL

**3. Earlier trade used as the reference**
- Block 477438042, the block before (same second), a **buy**
- In: 1385.278307 USDC; out: 21.430968921 SOL
- Its price: 1385.278307 ÷ 21.430968921 = **64.639088979434**
- Pool fee: **0.04%**, so 1 − f = 0.9996

**4. Reference price after removing the fee** (buy, so multiply)
- 64.639088979434 × 0.9996 = **64.613233343842**

**5. Total cost** (a buy)
- 64.642336247261 − 64.613233343842 = 0.029102903419
- 0.029102903419 ÷ 64.613233343842 = 0.000450417073
- × 100 = **0.04504171%**

### Leg 2: Orca ZEC/SOL, a buy

**1. Raw amounts**
- In: 20.994484757 SOL (the SOL from leg 1)
- Out: 1.49092495 ZEC

**2. Fill price**
- 20.994484757 ÷ 1.49092495 = **14.081516817463** SOL per ZEC

**3. Earlier trades used as the reference**
- The nearest earlier block, 477438029 (3 seconds earlier), holds two normal-sized trades, both **buys**. The API gives no order inside a block, so the rule is to remove the fee from each and take their median if they agree within 0.05% (SPEC 4.2).
- Trade A: in 11.655745203 SOL, out 0.82817116 ZEC. Price: 11.655745203 ÷ 0.82817116 = **14.074077637526**
- Trade B: in 19.000712634 SOL, out 1.34993924 ZEC. Price: 19.000712634 ÷ 1.34993924 = **14.075235440967**
- Pool fee: **0.16%**, so f = 0.0016 and 1 − f = 0.9984

**4. Reference price after removing the fee** (both buys, so multiply)
- A: 14.074077637526 × 0.9984 = 14.051559113306
- B: 14.075235440967 × 0.9984 = 14.052715064261
- Spread: (14.052715064261 − 14.051559113306) ÷ 14.051559113306 = 0.000082264960, which is 0.00822650%. That is within 0.05%, so the median is used.
- Median of two values = their average: (14.051559113306 + 14.052715064261) ÷ 2 = 28.104274177567 ÷ 2 = **14.052137088784**

**5. Total cost** (a buy)
- 14.081516817463 − 14.052137088784 = 0.029379728679
- 0.029379728679 ÷ 14.052137088784 = 0.002090765874
- × 100 = **0.20907659%**

### The whole swap

- The swap's input is leg 1 only, because leg 2 spends the SOL that leg 1 produced. Its size from the trade record: **$1356.40989287**. Both legs carry this size.
- Leg 1 cost in dollars: 0.04504171% of $1356.40989287 = 0.0004504171 × 1356.40989287 = **$0.6109501733**
- Leg 2 cost in dollars: 0.20907659% of $1356.40989287 = 0.0020907659 × 1356.40989287 = **$2.8359355149**
- Total: 0.6109501733 + 2.8359355149 = **$3.4468856882**
- As a share of the input: 3.4468856882 ÷ 1356.40989287 × 100 = **0.25411829%**

(If you use the rounded percentages 0.0004504171 and 0.0020907659, the dollar amounts agree to the cent.)

**6. Transaction:** https://solscan.io/tx/p216Ji6Fd7gtaqufGiaoQU2LvWiMU2Z3G9mfmDkcMrsbMcQBzGV42K23XZ5JTVmXXR4we1SJG5ax2LUUGvYXtDh
- Leg 1 reference trade: https://solscan.io/tx/3v8DN6ChRrT92fk53jxciPkPHPdNZWbecUuDH5qxVSy3wpAdReggL6rc14f5LbkcAruRPxciHCCtz7juqifGqHL6
- Leg 2 reference trades: https://solscan.io/tx/4ZD8kfj67dFaU4ezwCRZdqcJGEUNWZ79Yfcqia8VTtuv7GuwJ4mSiU8RZmduH3baf7vLNPtD8Sbv2hXWYez7Qctz and https://solscan.io/tx/4rLU8ZDUYuPATgYqCCjpho3KGiNE9HbzwxEs2dHbMQQwwLmu4hrofzPHFTuHCJySCoXj7GJt9K69uh4Ksq3r1Gew
