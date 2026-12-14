# Long Tail Hackathon: Full Build Specification

Dec 2, 2026 · @John

## 1. Summary and decision

Build **quibble** (first drafted as the Execution-Quality Reporter) for the Trading & Financial Markets track. It tells a Solana trader what each swap really cost, how that compares with other traders in the same pool at the same moment, and what a trade will likely cost before they make it.

The product has three parts that share one engine:

1. **Wallet audit.** Paste or connect any Solana wallet and get a cost breakdown for each recent swap, with evidence a judge can check.
2. **Peer benchmark and public index.** Every swap is ranked against similar-sized trades in the same pool. The same data, aggregated, becomes a live index of execution cost by token, DEX, liquidity tier and trade size.
3. **Pre-trade check.** Enter a token and a size and see the expected cost in each of its top pools right now.

### Why this idea and not another

I searched for what other teams are submitting and re-read the CoinGecko docs. Three things came out of it.

- **The crowded ideas are elsewhere.** Public repos for this hackathon already include several token-safety "guard" agents, long-tail radars and screeners, and a narrative rotation tracker. I found no public entry doing realised execution cost for a wallet. That is a search result, not proof nobody is building one.
- **The data supports it better than the first spec assumed.** CoinGecko has a trades-by-time-range endpoint with sender address and block number on every trade, and a wallet trades endpoint. Both are Analyst-plan features, which is the plan the hackathon gives you.
- **It fits your background.** The track is judged on whether the numbers are right. The hard part is measurement method, not interface code.

| Idea considered | Why it lost |
| --- | --- |
| Token safety or due-diligence agent | At least four public entries already; hard to stand out |
| Long-tail screener or radar | Close to the Builder Kit recipe, which the rules exclude if only re-skinned |
| Narrative rotation tracker | Listed starter idea, already built publicly by another team |
| Launchpad survival study | Listed starter idea; strong, but a read-only dashboard with weaker Solana integration |
| Backtester without survivorship bias | Good fit for the track, but two weeks is short for a trustworthy backtest engine |

The execution-quality report is also a listed starter idea, so assume a few teams will attempt the basic version. The peer benchmark and the index are what separate this build from those.

## 2. Rules and judging that shape the design

The track's own lens is "are the numbers right, and is the risk handled?", so correctness and honest uncertainty outrank feature count. Facts below are from the [Trading track listing](https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data).

| Rule or criterion | What it means for this build |
| --- | --- |
| Usefulness: "would someone use it next week?" | The pre-trade check exists for this. An audit alone is a one-time visit. |
| CoinGecko data must drive the product | Swaps, reference prices, peer trades and pool depth all come from CoinGecko. Helius is a fallback only. |
| Execution: a judge can run it from the README | Live site, three one-click sample wallets, and a local setup that works with only an API key. |
| Meaningful Solana use | Solana onchain trade data, wallet connect, and a Blink for the report card. |
| Design and a 3-minute story | One headline number per screen. The video opens with a finding from the index. |
| Built from 1 Dec; no re-skinned Builder Kit recipe | New repo, dated commits. The kit's Trading recipe is a screener, which this is not. |
| Fabricated results disqualify | No unsourced claims. Every figure on screen traces to trades the reader can open. |
| Leaked API keys disqualify | Keys live only in server environment variables; `.env.example` holds names, not values. |
| One project, one track | Enter Trading only. Do not submit the index separately unless the organisers confirm it counts as a different project. |
| Attribution required wherever data is shown | CoinGecko attribution in the footer, on the Blink image and on exported files. |

Submission needs a live link, a public GitHub repo, a demo video of up to 3 minutes, and a README with setup steps, "How CoinGecko API is used", "How Solana is used" and two to four screenshots.

Two dates matter beyond the deadline. The form for the complimentary Analyst key closes 12 Dec, 23:59 UTC. The key stops working on 31 Dec, after winners are announced on 22 Dec.

## 3. Product

The user is an active Solana trader who swaps long-tail tokens and wants to know whether their execution is costing them money. A second audience is anyone curious about which DEXes and tokens are expensive to trade, which the index serves.

### What the user can do

| Feature | What it answers | Scope |
| --- | --- | --- |
| Wallet audit | "What did my last swaps really cost?" | Core |
| Cost breakdown per swap | "How much was fee, how much was my size, how much is unexplained?" | Core |
| Peer benchmark | "Did I do worse than others trading then?" | Core |
| Confidence flag | "How sure is this number?" | Core |
| Plain-language findings | "What is the short version?" | Core |
| Execution index | "Which tokens and DEXes are expensive to trade?" | Core |
| Pre-trade check | "What will this trade cost me now?" | Core |
| Trade hand-off to Jupiter | "Take me to the cheapest pool for this trade." | Extra 1, behind a flag |
| Probable sandwich flag | "Was I front-run?" | Extra 2, behind a flag |
| CSV export | "Give me the raw audit." | Extra 3, behind a flag |
| Best-pool comparison | "Would another pool have been cheaper?" | Extra 4, behind a flag |
| Shareable report card (Blink) | "Show others my result." | Extra 5, behind a flag |

**Extras (owner, 8 Dec 2026).** No feature is cut. All five extras are built, in the order above, each behind its own flag in `src/config/features.ts` (off by default). On 13 Dec (freeze) a flag is turned on only if its feature works end to end and its tests pass; any other stays off, so nothing half-built is visible at submission. Where this document says "stretch" it means one of these flagged extras.

### Screens

1. **Home (`/`).** A search box for a wallet address, a connect-wallet button, three sample wallets, and the headline index figure with a link to the index.
2. **Wallet report (`/wallet/[address]`).** A summary strip, a cost-over-time chart, a DEX comparison, and the swap table. Each row expands to show the evidence.
3. **Swap evidence (`/wallet/[address]/swap/[signature]`).** Its own page, per the DESIGN.md screen map. The reference trade, the fee, the expected impact, the unexplained remainder, the peer ranking, and links to the transaction on Solscan.
4. **Index (`/index`).** Median unexplained cost by DEX, by liquidity tier and by trade size, plus a table of tracked tokens.
5. **Pre-trade check (`/check` to pick a token, `/check/[mint]` for the result).** That token's top pools, recent execution cost by size, and the pre-trade check. Routes follow the DESIGN.md screen map (decided 4 Dec 2026).
6. **Method (`/method`).** How every number is calculated, in plain words, with one worked example.
7. **Docs (`/docs`; owner, 14 Dec 2026).** One static page in the Method page's voice: what quibble does (linking to `/method` and `/method/validation`), using it from AI agents over MCP (the server URL, the Claude Code command and the three tools, wording from the README), data and limits (copied from the README, each figure read from its constant or record), and links (the GitHub repository, a sample report, `/costs`). In the main menu, the tab bar, the footer and the sitemap. No new API, data or claim.

### What the summary strip shows

- Total unexplained cost in USD across the audited swaps.
- Median unexplained cost as a percentage.
- Peer rank: the share of comparable trades that executed better than this wallet.
- Coverage: how many swaps were audited at high confidence out of the total found.

**Cost bar and peer-rank counts (owner, 10 Dec 2026).** The summary also carries Σ fee USD and Σ expected-impact USD over judged legs (each leg's percent of its size), which with Σ unexplained USD make up the judged legs' total cost: screen 09's cost bar. The wallet peer rank carries the judged legs it covers and the comparable trades behind them (each covered leg's peers added up; a trade compared with two legs counts twice).

**Counting (decided 7 Dec 2026).** The median unexplained cost is over judged legs (medium or high). Coverage is the transactions whose every leg is high, out of all transactions found. The DEX chart shows the median unexplained % of judged legs per DEX.

Coverage is shown on purpose. A report that says "31 of 40 swaps audited at high confidence" is more believable than one that silently grades everything.

### Plain-language findings (owner, 11 Dec 2026)

Screen 05 and M4 show "What stands out": fixed templates filled with the audit's own fields, never AI text and never advice ("you should"). Each shows only when its condition holds. At most three, taken in this fixed order, the first three whose condition holds:

| Finding | Template | Condition |
| --- | --- | --- |
| Main driver | "Most of your extra cost came from {pool}: {n} swaps, {$x} of the extra cost." When {$x} is more than the report's total (owner, 13 Dec 2026): "{pool} cost the most: {$x} extra across {n} swaps. Swaps that cost less than expected brought the total down to {$t}." | Measured on the **extra cost**: the unexplained USD of the judged legs where it is above zero (owner, 12 Dec 2026, night; legs below zero are left out, so the share can never pass 100%). {pool} is the pool with the most extra cost, {n} its legs that cost extra and {$x} their sum. Shown when {$x} is at least 40% of the wallet's extra cost and at least $0.01, the same floor as the costliest swaps |
| Peers | "In {k} of {n} swaps compared with peers, you paid more than most traders in the same pool." | From the peer verdicts (4.5): {n} is the legs with a verdict, judged against peers included, {k} those in the "costlier" band; shown when {k} is at least 1 |
| Size | "Swaps over {$size} cost {p} extra on average; smaller ones {q}." | {$size} is the median size of the judged legs; at least 5 judged legs above it and 5 at or below it; {p} and {q} at least 1.0 bp apart |
| Routing | "Routed swaps cost {p} extra on average; direct swaps {q}." | At least 3 graded routed transactions (two legs or more) and 3 graded direct ones; {p} and {q} at least 1.0 bp apart |
| Clean result | "{n} of {m} fully measured swaps were graded A or B." | At least 70% of judged legs graded A or B |
| Fees and unexplained | "Pool fees were {$f}; the unexplained part was {$u}." | Any transaction fully judged; {$f} and {$u} are the summary's `totalFeeUsd` and `totalUnexplainedUsd`; "at least" before {$f} when any judged leg's fee is a lower bound |

**M4's second card (owner, 12 Dec 2026, night).** Beside the judged share, M4 shows the main driver as drawn: "{s}%" over "Of the extra cost is {n} {pair} swaps", from the same extra-cost measure as the Main driver row, so the card and the finding always agree; {s} is {$x} over the wallet's extra cost, in whole percent. It shows whenever any judged leg cost extra, even below the finding's 40%; a wallet with no extra cost shows "{k} of {m} audited at high confidence" instead.

**First lines (owner, 12 Dec 2026, night).** Each page answers its question in its first line, then the details:

- Wallet report, under the title (owner, 12 Dec 2026, night, exact wording): "Of your last {n} swaps, the {k} we could fully measure cost {$x} extra beyond fees and price impact." and, only when the Main driver finding holds, "Most of it came from {pool}." when that pool's extra is no more than {$x}, or "The costliest pool was {pool}." when it is more (owner, 13 Dec 2026: swaps that cost less than expected brought the total below the pool's extra; the finding then reads "{pool} cost the most: {$p} extra across {n} swaps. Swaps that cost less than expected brought the total down to {$x}.", or "…brought the total below zero: {$x} less than expected." when the total is negative). {n} is the report's swap count (`summary.totalLegs`), {k} the fully judged swaps (`summary.judgedLegs`) and {$x} their `summary.totalUnexplainedUsd`. At or below −$0.005: "…cost {$x} less than expected." Rounding to $0.00: "…cost what fees and price impact explain." When {k} equals {n} the sentence starts "Your last {n} swaps cost …". Nothing fully judged: "None of your last {n} swaps could be fully measured, so there is no extra cost to show."
- Wallet grade (4.7 "Wallet grade"), when `summary.walletGrade` is not null: large, beside the report's first line, with "Wallet grade" under it; its tooltip says what it is set on ("Wallet grade {g}: the {k} transactions whose every swap could be fully measured cost {p} extra over what went in."; graded swaps are transactions, owner, 13 Dec 2026). Also on the home hero card and each sample card (owner, 12 Dec 2026, night). With no graded swap, nothing is shown. The three home sample cards show the wallet grade and the extra cost only, with no peer rank (owner, 12 Dec 2026, late night, issue 4: side by side, "Typical swaps" at rank 68 read worse than "Costlier swaps" at 57). The hero card drops it too (owner, 12 Dec 2026, late night: "D" beside "57 / 100" read as mixed): it shows the wallet grade, the extra cost, the swap count and period, and "Open the report". Peer rank stays in the report.
- Swap evidence: "In plain words" (the verdict sentence, peer rank, confidence) opens the page under the swap's title; on phone the sentence comes before the figure.
- Pre-trade check, under the token's name: "Cheapest place to {buy|sell} ${size} of {token} right now: {pool}, likely {low}–{high}." with the headline's own pool and USD figures ("likely {value}" when there is no range, " or more" when the pool's fee is a lower bound); no line when no pool can be estimated.

**Counts say what they count (owner, 13 Dec 2026).** In the report a "swap" is a leg and the 100-swap cap counts legs; "transactions" are named as such. Labels: "{j} of {n}" over "Swaps that could be judged, of all in this report", then "{k} fully measured: fee, impact and extra cost" and "{p} judged against peers only"; peer rank's line ends "across the {r} fully measured swaps with a peer group" (`peerRankLegs`); the chip reads "{h} of {t} transactions at high confidence" (`coverage`), its tooltip saying a transaction holds several swaps when routed; M4's fallback card "Transactions audited at high confidence"; the peers finding "In {k} of {n} swaps compared with peers, …"; each DEX row "{n} fully measured swaps". Screen 17's last saved audit shows the report's first line, then wallet grade, extra cost (over the fully measured swaps) and coverage, with no peer rank.

**Shared report card, 09 `/r/[address]` (owner, 13 Dec 2026).** Shared links are what people open from X, so the card reads like the current report: the wallet grade beside the first sentence, written about "this wallet" ("Of this wallet's last {n} swaps, …"; every case of the report's sentence, same rules; approved by the owner, 13 Dec 2026), then "Extra cost, {swap count}" with its figure and cost bar, then coverage in one line ("{j} of {n} swaps could be judged: {k} fully measured, {p} judged against peers only."). No peer rank and no per-leg unexplained median in the top block; the costliest swaps follow as before.

**Get your receipt (owner, 14 Dec 2026; flag `receiptCard`, turned on by the owner on 14 Dec 2026 after reviewing the three sample receipts).** The wallet report and `/r/[address]` carry a "Get your receipt" button. It opens a thermal-paper receipt that slides out of a slot (1.2 s, transform only), with "Download PNG" and "Share on X" (text "My Solana swap receipt from quibble" plus the `/r/` link). `GET /r/[address]/receipt.png` draws the same receipt at 1080 by 1350 from the latest saved audit, for Download PNG. `GET /r/[address]/receipt-preview.png` is the 1200 by 630 link preview, `/r/`'s og:image while the flag is on (X crops portrait previews): the receipt's top half (logo, wallet, the three totals with "Extra you paid" highlighted, the grade stamp) on the left, "My Solana swap receipt" and the site address on the right (owner, 14 Dec 2026). Both are 404 while the flag is off. The portrait receipt always fits its frame (a test reads the PNG for both torn edges and the attribution clear of the bottom edge); under the costliest swaps, when they add up to more than the total, it adds the report's own sentence ("Swaps that cost less than expected brought the total down to $X.", or its below-zero wording); an amount above zero that rounds to $0.00 reads "under $0.01" (exactly zero stays $0.00); the dialog is about 640px wide on a desktop (owner, 14 Dec 2026). Everything on it is a field of the saved report, formatted as the report formats it: short wallet, the report window, swap and fully-measured counts, pool fees ("at least" as on the report), price impact and the extra cost ("Less than expected" when below zero), the costliest swaps (pair, side of the first leg, size, extra), coverage (fully measured, judged against peers, not judged), the wallet grade as a stamp, the home tagline, the site address, a QR code for `/r/[address]` (qrcode 1.5.4, pinned) and the GeckoTerminal attribution.

"Extra cost" is the plain word for the unexplained cost in headlines and hero figures (report, swap page, home cards, share card and image, shared view); "unexplained cost" stays on the Method page, in detail rows, and in the tooltip that defines the term.

Coverage is not one of the three. Whenever any leg is unjudged (neither fully judged nor judged against peers, 4.5) it is always shown as its own line under them, so the judged share stays visible: "{x} swaps couldn't be judged, mostly because {reason} on {dex}." {reason} is the commonest not-judged reason among the unjudged legs, and {dex} the DEX where that reason is commonest.

"Swap" here means a leg, a priced trade in one pool, as the report counts swaps; only the routing finding compares whole transactions. "Judged" means a leg with an unexplained cost (medium or high confidence). "On average" is dollar-weighted: the group's unexplained USD divided by its swapped USD (a transaction's input USD for routing). **Basis points and the gap rule (owner, 12 Dec 2026).** The size and routing figures {p} and {q} are in basis points with one decimal, as on the index ("2.4 bp", a true minus sign, never "−0.0 bp"). Each of the two findings is hidden when its two groups differ by less than 1.0 bp, comparing the figures as displayed (rounded to 0.1 bp, half up), so a reader never sees two near-equal figures presented as a difference. The templates and a test for each condition are in `src/components/findings.ts` and `tests/ui/findings.test.ts`.

### Scope decisions: what was left out, and what happens to each

Every item that was left out or pushed late is listed here with the reason and a decision. Two are now added, four are built last, and three stay out because adding them would weaken the entry.

| Item | Why it was left out | Decision |
| --- | --- | --- |
| Trading from inside the app | Building and signing swaps is a second product, and a failed swap in an app about execution quality would be damaging | **Added as a hand-off.** The pre-trade check gets a button that opens the cheapest pool's trade in Jupiter with the size filled in. The app builds no transactions. This closes the loop: check, trade, then audit that trade |
| Written commentary | AI-written text can state things the data does not support, which this track punishes | **Added without AI.** Each report gets two or three sentences built from fixed templates and the wallet's own figures, such as where most of the unexplained cost came from |
| Probable sandwich flag | False positives are likely until validated | **Built last**, after the core is stable |
| Best-pool comparison | Needs the same engine run across several pools per swap | **Built last** |
| Report-card Blink | Needs a transaction to sign, which is hard to make meaningful | **Built last**, and dropped if it feels like a gimmick |
| CSV export | Useful but adds nothing to the judging criteria | **Built last**; it is an hour of work |
| History older than 30 days | The API allows 30 days per request | **Stays at 30 days.** A "load older" control can come after the hackathon |
| Accounts, saved wallets and alerts | Needs sign-up, stored user data, and webhooks that the hackathon key does not include | **Stays out.** Wallet addresses are public, so nothing is lost by not storing users |
| A second entry in another track | Splits a solo build in two, and the same project in two tracks is disqualified | **Stays out** unless the organisers confirm it counts as a different project and the first entry is finished |

Nothing a judge scores is missing from the core. The five criteria are usefulness, CoinGecko data at work, execution, Solana integration and design; each maps to a core feature in section 2.

A missing extra costs little. A feature that is present but broken, or a number that is wrong, costs a great deal in a track judged on correctness. That is why the late items are gated on the core being stable, not dropped.

## 4. Methodology

Each swap's cost is measured against the pool's price just before the trade, then split into pool fee, expected price impact and an unexplained remainder. Only the remainder is reported as the cost of poor execution. This section is the heart of the project; build and test it before any interface.

### 4.1 Terms

- **Leg.** One swap in one pool. A routed swap through an aggregator can have several legs under one transaction hash. Each leg is audited on its own and the legs are summed.
- **Fill price.** What the trader actually paid: quote tokens given divided by base tokens received (inverted for a sell). It is measured in the pool's quote token, not USD.
- **Reference price.** The pool's price immediately before the trade.
- **Size.** The leg's value in USD, taken from the trade record.

Working in the pool's own quote token avoids a second source of error. USD is used only for display and for totals.

### 4.2 Reference price

Use the first rule in this list that applies.

1. **Prior trade.** The most recent trade in the same pool from an earlier block, no more than 60 seconds old. Remove the pool fee from its price, because a buy fills above the pool's mid price and a sell below it.
2. **Second-level candle.** The close of the last 1-second candle that ended before the trade's timestamp, **no more than 60 seconds old** (`T − candle start ≤ 60`).
2b. **Prior trade up to 5 minutes old (owner, 10 Dec 2026).** When rules 1 and 2 give nothing (no prior trade and no 1-second candle within 60 seconds), the most recent trade from an earlier block no more than 300 seconds old (`T − t ≤ 300`), by the same steps as rule 1: fee removed, oversized trades stepped over, several trades in its block handled as below. The leg is **medium confidence at most** ("Price from a trade 1 to 5 minutes old", reason `reference_over_60s`) and the reference's age is shown. The 1-second candles are fetched first, as a fresh candle is a better reference than an older trade. Only the audited swap's reference changes: a stored trade in the impact fit or the peer group (4.4, 4.5) still needs its own reference within 60 seconds. Measured on 10 wallets on 9 Dec 2026, before the rule: 27 more of 655 swaps judged; a stale reference differed from a fresh one by a median of 0.04% (90th percentile 0.22%). The hand-checked swap S10 has its reference under this rule (164 s, `notebooks/handcheck.ipynb`).
3. **Minute candle.** The close of the previous 1-minute candle. **(Decided 5 Dec 2026.)** Used only when the API returns no 1-second candles at all. The leg is low confidence and never enters totals or grades; the swap's evidence page shows the figure as a rough estimate under "Not judged". At most one hour of build time goes into this rule. **Which candle (decided 7 Dec 2026):** the last 1-minute candle that ended at or before the trade (`start + 60 ≤ T`), only if `T − start ≤ 3600`; if it is older, or there is none, the leg is "Not judged: no recent price" with no rough estimate.

**Removing the fee from a prior trade (decided 4 Dec 2026).** The fee is taken from the input token. With the prior trade's fill price `p` (quote per base) and the pool fee `f` as a fraction:

- after a **buy** (quote in, base out), pool price = `p × (1 − f)`;
- after a **sell** (base in, quote out), pool price = `p ÷ (1 − f)`.

This convention was checked against real trades on 4 Dec 2026 in two Orca pools (fees 0.04% and 0.16%): removing the fee this way closed the gap between small buys and sells in the same block to within 0.0005%. `notebooks/fee_convention_check.py` is kept as a permanent check. In Phase 5 it is rerun on at least 5 pools and 50 blocks from collected data; if it fails there, work stops and the owner is told.

Prefer a small prior trade. A large one has moved the price, so its average fill sits away from the price it left behind. If the nearest prior trade is more than 10 times the pool's median trade size, step back to the one before it. **The median trade size is taken over the same 6-hour window before the swap that the impact fit uses (4.4). Keep stepping back while the candidate is still within 60 seconds of the swap; if none qualifies, fall to the second-level candle (rule 2).**

**Window edges (decided 4 Dec 2026).** With `T` the swap's timestamp, the 6-hour window holds trades in blocks before the swap's block with a timestamp at or after `T − 21600`. A prior trade, or a 1-second candle, qualifies when `T − t ≤ 60`.

**Several trades in the nearest block (decided 4 Dec 2026).** The API gives no order inside a block. When the nearest earlier block holds two or more normal-sized trades (not over 10 times the median), remove the fee from each as above:

- If the resulting pool prices are within 0.05% of each other (`(max − min) ÷ min ≤ 0.0005`), the reference is their median. No RPC call is made.
- If the spread is wider, fetch the transaction order of that block from the Solana RPC (`getBlock` with `transactionDetails: "signatures"` and `rewards: false`: signatures only, no transaction bodies) and use the normal-sized trade that comes last in the block. CoinGecko's `block_number` is the slot; tested on 4 Dec 2026 on three blocks: one call per block, 0.3 to 1.3 seconds, 39 to 100 KB (`tests/fixtures/onchain/block-order-handcheck.json`).
- If the RPC lookup fails, use the median, cap the leg at medium confidence, and record the spread.

If exactly one trade in the block is normal-sized, it is the prior trade whatever the order.

**Candle closes (decided 4 Dec 2026).** A candle close is a trade's fill price with the fee still in it, and the candle does not say whether that trade was a buy or a sell. It is used as it is, with no fee adjustment, and the pool fee is recorded as the uncertainty on that reference. A second-level candle reference is medium confidence at most, and low if the pool fee is 0.1% or more (owner, 12 Dec 2026; until then "above 0.30%"): "Not judged: reference from a candle in a high-fee pool", reason `candle_high_fee`. The Phase 5 cross-check (10.3) found 7 of 100 candle closes agreeing with the prior-trade reference within 0.1% in such pools, against 80 of 80 under 0.1%, because a close is a fill with the fee in it. Saved audits made before the change keep the old reason `candle_fee_over_030`, which still reads.

**Stale price (decided 4 Dec 2026; rule 2b added 10 Dec 2026).** If no prior trade qualifies within 60 seconds, the last 1-second candle with a trade is more than 60 seconds old, and no prior trade qualifies within 5 minutes either (rule 2b), the price is stale: the leg is low confidence, shown as "Not judged: no recent price", with nulls for reference and cost.

Never use the candle that contains the trade itself. In a thin pool the trader's own swap sets that candle's high or low.

### 4.3 Total cost

```latex
c_{total} = \frac{p_{fill} - p_{ref}}{p_{ref}} \quad \text{(buy)} \qquad c_{total} = \frac{p_{ref} - p_{fill}}{p_{ref}} \quad \text{(sell)}
```

A positive value means the trader did worse than the reference price. A negative value means they did better, which happens and must be shown, not clipped to zero.

### 4.4 The three parts

```latex
c_{total} = f + i_{expected} + u
```

| Part | Meaning | How it is obtained |
| --- | --- | --- |
| f, pool fee | The fee every trader in that pool pays | In the order set out under "Pool fee source" below |
| i, expected impact | The price move this size should cause in this pool | Fitted from the pool's own recent trades (below) |
| u, unexplained | What remains after fee and expected impact | Calculated |

**Pool fee source (decided 4 Dec 2026).** On 3 Dec, `pool_fee_percentage` was empty for 35 of 37 sampled Solana pools (section 13), so the fee is found in this order:

1. `pool_fee_percentage` from the CoinGecko pool record.
2. The fee tier parsed from the pool name (for example "SOL / USDC 0.01%").
3. An on-chain read of the pool account through the Solana RPC, for **Orca Whirlpool** and **Raydium CLMM** pools.
4. A per-DEX default from a table in the repo, **only for DEXes whose fee is truly fixed** for every pool. A DEX with per-pool fee tiers never gets a default.

**Raydium (decided 4 Dec 2026).** CoinGecko's dex id `raydium` covers two programs, so one on-chain read of the pool account tells them apart by its owning program:

- **AMM v4** (`675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8`) **(decided 5 Dec 2026):** the same read that identifies the program returns the pool's `AmmInfo.fees`, so the fee is taken from the pool itself (`swap_fee_numerator ÷ swap_fee_denominator`, at bytes 176 and 184), `feeSource: 'onchain'`, no confidence penalty. Only if that read fails is the fixed 0.25% used, as `feeSource: 'program-fixed'`, also with no penalty. The 0.25% was verified 4 Dec 2026 from Raydium's documentation, https://docs.raydium.io/products/amm-v4/fees.md ("Gross trade fee on AMM-path swaps: 0.25% of input volume"; AMM v4 has no `AmmConfig` account, and fees are stored on each pool's `AmmInfo.fees` and fixed at pool creation), and from the program source, https://github.com/raydium-io/raydium-amm/blob/master/program/src/state.rs (`Fees::initialize`: `swap_fee_numerator = 25`, `swap_fee_denominator = 10000`). Three AMM v4 pools read on chain all hold 25/10000 (`tests/fixtures/onchain/raydium-amm-v4-fees.json`). Caveat from the same docs page: an admin `SetParams` instruction could in principle change a pool's fee, though Raydium states it has not done so for any live pool.
- **CPMM** (`CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C`) **(decided 7 Dec 2026):** the fee is the pool's `AmmConfig.trade_fee_rate` plus, when the pool's `enable_creator_fee` is set, `AmmConfig.creator_fee_rate` (both in millionths; layouts from github.com/raydium-io/raydium-cp-swap), `feeSource: 'onchain'`, exact. The creator fee is charged on one fixed token, so on some trades it comes off the output; the true combined fee is then 1 − (1 − f)(1 − c), smaller than the sum by f·c (0.0025 pp at 0.25% + 1%), under the 0.01 pp tolerance. All four tracked CPMM pools have it on (1.25% and 2.10% in total, 7 Dec 2026).
- **Raydium CLMM fee: fixed per pool unless dynamic fee is on (7 Dec 2026; verified from the program source 8 Dec 2026, owner's request).** In Raydium's CLMM program ([raydium-io/raydium-clmm](https://github.com/raydium-io/raydium-clmm), commit `6d7a0f8`, 27 Oct 2026), a swap starts from the pool's `AmmConfig.trade_fee_rate` (`programs/amm/src/instructions/swap.rs`, line 565, `SwapState::new(.., amm_config.trade_fee_rate, ..)`), and `get_total_fee_rate` (same file, line 456) returns that base rate alone unless the pool has dynamic fees on; `PoolState::get_dynamic_fee_info` (`programs/amm/src/states/pool_fee.rs`, line 218) treats an all-zero `dynamic_fee_info` as off. So:
  - **Dynamic fee off** (all 80 bytes of `dynamic_fee_info` zero): the fee is fixed for the pool by its `AmmConfig` and read exactly. It is **exact, with no confidence penalty**. The rate changes only if Raydium's admin updates the shared config (`update_amm_config`), which the hourly fee refresh picks up.
  - **Dynamic fee on:** the fee charged is base + a volatility term, `dynamic_fee_control × (volatility_accumulator × tick_spacing)² ÷ (100,000 × 10,000²)`, capped at 10% (`compute_dynamic_fee_rate`, swap.rs). The volatility state at the swap's moment is not stored, so `trade_fee_rate` is treated like an Orca adaptive or Meteora dynamic fee: "at least", medium confidence at most. Four of the 16 tracked CLMM pools have it on (8 Dec 2026); the other 12 are exact.
- All six programs are read by `src/data/onchain-fee.ts`; `scripts/onchain-fees.ts` stores every tracked pool's fee and program (`pools.program`).
- **CPMM** (`CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C`): the fee is set per `AmmConfig` and must be read per pool. With no reading, the leg is "Not judged: pool fee unknown".
**PumpSwap fee rule (verified 9 Dec 2026; used by the audit since 11 Dec 2026, owner's decisions below).** CoinGecko's dex id `pumpswap` is the Pump AMM program `pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA`; its id `pump-fun` is the pump.fun bonding curve (program `6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P`), a different fee not covered here. Sources: pump.fun's [fee program README](https://github.com/pump-fun/pump-public-docs/blob/main/docs/FEE_PROGRAM_README.md) (`computeFeesBps`, `getFees`, `calculateFeeTier`, `isPumpPool`), the program IDLs ([pump_amm.json](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump_amm.json), [pump_fees.json](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump_fees.json)) and [pump.fun/docs/fees](https://pump.fun/docs/fees) (last updated 7 Dec 2026).

- A **canonical** pool, one whose `pool.creator` is the Pump program's `["pool-authority", base mint]` address (the pool `migrate` creates for a graduated coin), pays the fee tier for the coin's market cap, `quote reserve × base mint supply ÷ base reserve`: below the first threshold the first tier, otherwise the highest tier whose threshold is at or below the market cap. Any other pool pays the flat fees.
- The rates live in PumpSwap's `FeeConfig` account (`5PHirr8joyTMp9JMm6nW7hNDVyEYdkzDqazxPD7RaTjx`, `["fee_config", PumpSwap program id]` under the Fee Program `pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ`). Read on 9 Dec 2026 (`tests/fixtures/onchain/pumpswap-accounts.json`): `fee_tiers`, the SOL-paired table, from 1.25% (LP 0.02, protocol 0.93, creator 0.30) below 420 SOL down to 0.30% (0.20, 0.05, 0.05) from 98,240 SOL; `stable_fee_tiers`, the USDC-paired table, the same rates from 59,000 to 20,000,000 USDC; `exotic_flat_fees`, canonical custom pairs, 0.30%; `flat_fees`, other pools, 0.30% (LP 0.25, protocol 0.05). Every threshold and rate matches the published page, except that five SOL rows the page shows in half basis points (creator 0.275%, 0.225%, 0.175%, 0.125%, 0.075%) are stored as whole basis points (28, 23, 18, 13, 8): the account is what the program charges.
- Every PumpSwap swap logs a `BuyEvent` or `SellEvent` (IDL `events`) with the rates and amounts it charged: `lp_fee_basis_points`, `protocol_fee_basis_points`, `coin_creator_fee_basis_points`, and later fields for cashback, buyback and holder rewards. Decoded from real transactions on 9 Dec 2026, a sell charged 20 + 5 + 85 bps (1.10%, the 2,460 to 3,440 SOL tier), and the fee amounts in the event are exactly those rates of the gross quote. CoinGecko's quote amount for that trade is the gross less all fees, what the trader received.
- **How the audit uses it (owner, 11 Dec 2026; `src/data/pumpswap-audit.ts`).** The audited swap's fee is read exactly from its own transaction's `BuyEvent` or `SellEvent` for that pool and side (LP + protocol + coin creator basis points; one `getTransaction` call per PumpSwap leg, transactions up to version 1). Every other trade in the windows (references, the impact fit, peers) pays the fee of its own market-cap tier, so a window that crosses a tier prices each trade at its own rate. The tiers are read from the live `FeeConfig` account at audit time, never hard-coded, in the table's own units (lamports for SOL pairs, micro-USDC for USDC pairs). A trade's market cap is its fill price × the coin's supply, the supply read from the base mint account (SPL mint layout: supply u64 at byte 36, decimals at byte 44); the program uses the pool's reserves just before the trade, which a stored trade does not carry. **A leg whose reference trade is within 2% of a tier threshold is medium at most** ("fee tier uncertain near a boundary", reason `fee_tier_boundary`). If the swap's event cannot be read, its own tier's fee is used, medium at most ("fee estimated"); a flat-fee pool's fee is exact from `FeeConfig` either way.
- **Checked on real events (11 Dec 2026).** Event fees equal the tier fee for the trade's market cap (1.20% and 1.25% tiers). Every event carries `buyback_fee_basis_points` 5000 with a buyback amount of exactly half the protocol fee: a split of a fee already counted, not an extra charge, so it is left out. `cashback` and `holder_rewards` are charged on some coins and their part in the cost is not documented: a leg whose event names either, or whose pool is a cashback or holder-reward coin, is medium at most ("fee estimated").
- **Left unknown.** A pool whose own `creator_fee_bps` is set (custom pairs) or in mayhem mode has no fee model, as the docs do not say how these enter the fee: its legs stay "fee unknown" and are judged against peers (4.5). Pools whose accounts cannot be read are treated the same way.
- **Decisions taken (owner, 11 Dec 2026)**, closing the open questions of 9 Dec: (a) the swap's fee from its own event; (b) the window trades at their own market-cap tier, with the 2% boundary rule above.
- **Hand-checked (10.1).** P1 (PIXIE / SOL, a buy) and P2 (QEPE / SOL, a sell) are worked in `notebooks/handcheck.ipynb` from raw data alone: the pool, `FeeConfig` and mint accounts and the swap's transaction (`tests/fixtures/handcheck/raw/pumpswap-*.json`), decoded in the notebook's own Python (base58, the pool-authority address with its ed25519 check, the event's IDL offsets). Each swap's event fee (1.20%) equals the tier for its market cap; the fit prices every window trade at its own tier. The engine reproduces both within 0.01 pp. The accounts were read on 11 Dec, the swaps are of 10 Dec; each swap's own event confirms its tier. Both are small swaps ($1.88 and $0.17), chosen for the fee path.

5. Otherwise the fee is unknown and the leg is low confidence (4.6).

**Effect of the fee source on confidence (decided 4 Dec 2026).**

- Fee read from CoinGecko, the pool name or the chain (sources 1 to 3): no effect on confidence.
- A DEX with a truly fixed fee, using the default (source 4): the leg is **medium at most**, shown as "fee estimated".
- A DEX where the fee varies per pool (Orca, Raydium CLMM, Meteora) and no fee could be read: the leg is **low confidence**, shown as "Not judged: pool fee unknown". A default is never applied there.
- **A transfer-fee token in the pool (owner, 12 Dec 2026).** A pool where either token is a Token-2022 mint with a `TransferFeeConfig` extension (non-zero basis points, older or newer) charges more than its pool fee, and the method does not model transfer fees. Its fee is **unverified**: not used, so the pool takes the fee-unknown path (peer verdict only, no fit), and each leg is **low confidence**, reason `fee_unverified`, shown as "Not judged: pool fee unverified". The pool stays out of the index and the pre-trade estimate. Audits read the mints on chain each run (if that fails, the values recorded in `tokens.transfer_fee_bps`); the index and Phase 5 jobs read them first with `scripts/transfer-fees.ts`. Found by the Phase 5 fee convention check: GP / GLDx (Raydium CPMM, pool fee 1.25% read on chain, GP with a 3% transfer fee) left 3.09 pp of the same-block buy/sell gap after the pool fee, over all blocks and over isolated ones; one 3% transfer a round trip accounts for it (`docs/VALIDATION.md`, section 5).

**Meteora dynamic-fee pools** use the pool's base fee, read on chain. The real fee can only be higher, so it is shown as "at least" that value, and the leg's confidence is capped at medium.

**Orca adaptive-fee pools (decided 4 Dec 2026)** follow the same rule. A Whirlpool whose `fee_tier_index_seed` (u16 at byte 43) differs from its `tick_spacing` (u16 at byte 41) has adaptive fees, and its `fee_rate` is only the base fee: shown as "at least", medium confidence at most.

The on-chain readers are timeboxed to one day of work. The Orca Whirlpool and Raydium CLMM readers were finished on 4 Dec 2026 (`scripts/probe-onchain-fee.mjs`, fixtures in `tests/fixtures/onchain/`). **The Meteora base-fee reader is built at the start of Phase 3, with the fee module, with the same one-day limit (decided 5 Dec 2026); Phase 2 comes first so the collector starts gathering data early.** Until it exists, and if it is not done within its timebox, Meteora swaps fall under "no fee could be read" above: low confidence, "Not judged: pool fee unknown". Section 13 records the outcome.

`feeSource` (7.5) gains the value `'onchain'`, and a leg carries `feeIsLowerBound: true` when its fee is a Meteora base fee.

**Fetching rule, not a method rule (owner, 10 Dec 2026).** A leg whose pool fee is unknown can never be fully judged, so its impact fit is never used. For such pools the audit does not fetch the 6-hour fit window: it fetches from one hour before the swap (the 60-minute trade count of 4.6 is shown on the leg) to 30 minutes after, and to 2 hours after when the 30-minute peer window is thin (4.5). Fee-known pools keep the full 6-hour window, and the 24-hour window when the fit needs it. No figure of any leg changes.

**Fitting expected impact.** Take the pool's trades from the 6 hours before the swap. For each, compute its own total cost against its own reference price. Fit a straight line of cost against size, with the intercept fixed at the fee:

```latex
c_j = f + k \cdot size_j
```

Use a robust fit (the median of the per-trade slopes) so a few sandwiched trades do not bend the line. The trader's expected impact is then k times their size. Require at least 20 trades for the fit; with fewer, mark the swap medium confidence and use the constant-product estimate below.

**Fit details (decided 7 Dec 2026).** Window edges are those of 4.2 (blocks before the swap's block, timestamp at or after `T − 21600`). Only window trades whose own reference comes from stored trades enter the fit: a prior trade, or a block median within 0.05%. Trades that would need a candle or an RPC block lookup are left out, so a fit costs no API or RPC calls; the 20-trade minimum counts usable trades only. Each trade's slope is `(c_j − f) ÷ size_j` with size in USD; `k` is the median slope. **If the median slope is negative, `k = 0`:** price impact cannot help a trader, so expected impact is never negative. Each fit trade's own reference uses the audited swap's 6-hour median trade size for the 10 × oversize rule, not a window of its own.

**Widened fit (decided by the owner, 9 Dec 2026).** When the 6-hour window has fewer than 20 usable trades, the fit is taken over the 24 hours before the swap instead: blocks before the swap's block, timestamp at or after `T − 86400`, each trade costed, counted and fitted exactly as above, its oversize rule still using the swap's 6-hour median. A leg whose impact comes from the 24-hour fit is **capped at medium confidence** and shows the note **"impact fitted over 24 hours"** (`impactSource: 'fit_24h'`, confidence reason `impact_fit_24h`). The order is: 6-hour fit, then 24-hour fit, then the constant-product fallback, then no estimate. An audit fetches the pool's trades back to `T − 24 h − 60 s` only when the 6-hour window falls short.
- *Measured before deciding* (`scripts/fit-coverage.ts`, every one of the 113,182 stored trades in the 97 tracked pools on 8 Dec 2026, each judged as in 4.2 to 4.6 from stored trades): judged (high or medium) **87.04% with the 6-hour fit alone, 88.00% with the widening**. By liquidity tier: tier 1 93.87% → 94.01%, tier 2 67.51% → 69.66%, **tier 3 65.97% → 70.79%**. High is unchanged at 58.20%, since the widened fit is capped at medium. The main reason a trade stays unjudged is its own reference, not the fit: 12,775 trades (11.3%) have no stored prior trade within 60 s and need a candle (an audit fetches one; the index leaves them out).
- *Hand-checked legs* (`scripts/fit-coverage-handcheck.ts`): all 30 unchanged (22 high, 5 medium, 3 low). 28 have 20 or more usable trades in 6 hours; A2 has 0 in 6 hours and 11 in 24, M3 has 1 and 1, so both keep their result (A2 the constant-product estimate, M3 none; both low on other grounds).

**Constant-product fallback.** For a standard two-token pool, the average price impact of a trade equals its input amount divided by the pool's reserve of that input token. This needs the reserve at the time of the trade, which the API gives only for the present. **It applies only to constant-product pools, and only when the reserve snapshot is under 1 hour older than the swap.** It is labelled an estimate and caps the leg at medium confidence. It is never used for concentrated-liquidity pools. **Reserve (decided 7 Dec 2026):** the collector stores CoinGecko's reserve in USD, not token reserves, so the input token's reserve is taken as half the pool's USD reserve (a constant-product pool holds equal value on each side): expected impact = input USD ÷ (reserve USD ÷ 2). It applies to Raydium AMM v4 and Raydium CPMM pools only; never to Orca, Raydium CLMM, Meteora DLMM or DAMM v2 (which can have a price range). The snapshot qualifies when it is less than 1 hour from the swap, before or after it (`|snapshot − T| < 3600`).

**No impact estimate.** When neither the 6-hour nor the 24-hour window has 20 usable trades and the constant-product fallback does not apply, the leg is low confidence. `expectedImpactPct`, `unexplainedPct` and `unexplainedUsd` are null; total cost and fee are still shown.

The fitted line is preferred because it works for every pool type, including concentrated-liquidity pools where the simple reserve formula is wrong.

### 4.5 Peer benchmark

The peer group for a leg is every other trade that matches all four conditions:

- same pool;
- same side (buy or sell);
- within 30 minutes before or after;
- size between half and double the trader's size.

Compute the total cost of each peer the same way. The trader's **peer rank** is the share of peers with a lower cost. A rank of 80 means 80% of comparable trades executed better.

**Counting peers (decided 7 Dec 2026).** A peer's cost is computed as for the impact fit (4.4): only peers whose own reference comes from stored trades (a prior trade, or a block median within 0.05%), using the audited swap's 6-hour median for the oversize rule; peers that would need a candle or an RPC lookup are left out. The 10-peer minimum counts peers with a cost. Rank = 100 × (peers with a cost strictly below the trader's) ÷ (peers with a cost). Size bounds are inclusive (½× to 2×), the time bounds too (±1800 s, then ±7200 s), and the trader's own other legs count as peers like any other trade.

Require at least 10 peers. If there are fewer, widen the window to **2 hours before or after (±2 hours)**. If there are still fewer, show "no peer group" for that swap and leave it out of the wallet's overall rank.

**Wallet peer rank.** The median of the per-leg ranks, over judged legs that have a peer group. It is always shown with the number of legs it covers.

**Peer verdict (owner, 10 and 11 Dec 2026).** Every swap with a reference trade and a peer group gets a peer verdict, whether or not its pool fee is known. It compares the swap with its peers on the ratio `R = fill ÷ reference`:

- buy gap = `R_swap ÷ median(R_peers) − 1`; sell gap = `median(R_peers) ÷ R_swap − 1`, in percent; positive means costlier than the peers' median.
- **Same reference side.** A peer counts only when its own reference trade is on the same side (buy or sell) as the swap's reference trade. A block median's side is its trades' common side; a block of both sides has none. Under 4.2's convention `fill ÷ reference = (fill ÷ reference trade's fill) × (1 − f)^(∓1)`, the sign set by the reference trade's side, so with one side the pool fee `f` divides out of the gap and the bands exactly (`tests/engine/peergap.test.ts`). With the fee known, `R` is `1 + total cost` for a buy and `1 − total cost` for a sell; with it unknown, `R` is taken against the reference trade's raw fill.
- **Peers** as for the peer rank: same pool and side, half to double the size, ±30 minutes, ±2 hours when fewer than 10, at least 10, each with a reference from stored trades only. For a swap less than 2 hours before its audit, the window after it ends at the audit's data time: later trades do not exist yet (owner, 12 Dec 2026; such a leg had failed after asking three times for them).
- **The swap's reference.** With the fee known, its 4.2 reference. With the fee unknown (a rule for fee-unknown swaps only): a prior trade within 60 seconds, else within 5 minutes (rule 2b); never a candle, which has no side; the oversize rule's median taken over the hour before the swap, the hour the audit fetches (4.4 fetching rule), for the swap's reference and its peers'; a reference block of both sides whose raw fills differ by more than 0.05% takes the block order from the RPC. To be validated in Phase 5: on fee-known swaps, how often the reference chosen with the 1-hour median matches the one chosen with the 6-hour median, and the cost difference when it does not.
- **Bands.** The peers' ratios give Tukey's hinges: the lower hinge is the median of the lower half of the sorted values, the upper hinge the median of the upper half, the median value belonging to both halves when the count is odd. "Costlier than most peers" when the swap is strictly outside the hinges on the costly side (a buy above the upper hinge, a sell below the lower) and its gap is at least +0.05 percentage points; "Cheaper than most peers" mirrored, at most −0.05; otherwise "In line with peers". A ratio exactly on a hinge is inside.
- **Fee assumed constant.** The fee must be the same across the peer window. For a fee read as "at least" (4.4, dynamic base fees) and for PumpSwap (fee tier by market cap, 4.4) the verdict says "fee may vary".
- **How it counts.** A swap that cannot be fully judged (low confidence) but has a verdict is "Judged against peers": medium at most, no grade, no unexplained cost, left out of every total. The judged share is shown as fully judged + judged against peers + their total, with the wallet's median peer gap over every swap that has a verdict. Phase 5 publishes, for fee-known swaps, the gap computed from exact total costs against the gap from fee-cancelled ratios (they must match).

### 4.6 Confidence

| Level | Conditions | Treatment |
| --- | --- | --- |
| High | Reference from a prior trade no more than 15 seconds old, and impact fitted from 20 or more trades | Counted in all totals |
| Medium | Reference up to 60 seconds old or from a second-level candle, or a prior trade 61 seconds to 5 minutes old (rule 2b, owner, 10 Dec 2026), or impact from the fallback or from the 24-hour fit (4.4, decided 9 Dec 2026), or the median of a block whose order could not be fetched (4.2) | Counted in totals, shown with a marker |
| Low | Reference from a minute candle, or a second-level candle in a pool with a fee of 0.1% or more (owner, 12 Dec 2026; was above 0.30%), or no recent price (4.2), or pool fee unknown, or no impact estimate (4.4), or fewer than 5 trades in the pool in the 60 minutes before the swap (not the clock hour) | Shown in the table, excluded from totals and grades |

**Decided 7 Dec 2026.** A block median within 0.05% (4.2, no RPC call) counts as a prior-trade reference and is judged by its age: High at 15 seconds or less, Medium up to 60. Only the median used after a failed block-order lookup is capped at Medium. The "fewer than 5 trades" rule counts every stored trade in the pool, any side or size, in blocks before the swap's block with a timestamp at or after `T − 3600`: the same edges as the 6-hour window (4.2).

Caps: a Meteora or Orca adaptive base fee ("at least"), a per-DEX default fee ("fee estimated"), the constant-product fallback and the 24-hour fit ("impact fitted over 24 hours") each cap a leg at medium. A pool whose fee varies per pool and could not be read is low ("Not judged: pool fee unknown"), and so is a pool with a transfer-fee token ("Not judged: pool fee unverified", 12 Dec 2026); see "Effect of the fee source on confidence" in 4.4.


**"Not judged": the full list of reasons (owner, 12 Dec 2026).** A low-confidence leg is shown as "Not judged" with the most fundamental of its reasons, in this order (`LOW_ORDER` in `src/components/confidence-reasons.ts`; the wording is `REASON_TEXT` there). Each reason's condition and where it is defined:

| Reason | Shown as | Condition | Section |
| --- | --- | --- | --- |
| `no_recent_price` | No recent price | No prior trade within 60 seconds, no 1-second candle with a trade within 60 seconds, and no prior trade within 5 minutes (rule 2b) | 4.2 |
| `fee_unverified` | Pool fee unverified | Either token is a Token-2022 mint with a transfer fee, which the method does not model | 4.4 |
| `fee_unknown` | Pool fee unknown | The DEX's fee varies by pool and no fee could be read from CoinGecko, the pool name or the chain | 4.4 |
| `no_impact` | No impact estimate | Neither the 6-hour nor the 24-hour window has 20 usable trades, and the constant-product fallback does not apply | 4.4 |
| `minute_candle` | Price from a minute candle | The reference is a minute candle | 4.2 |
| `candle_high_fee` | Reference from a candle in a high-fee pool | The reference is a 1-second candle and the pool fee is `CANDLE_HIGH_FEE_PCT` (0.1%) or more | 4.2, 10.3 |
| `candle_fee_over_030` | Candle price in a pool with a fee above 0.30% | The same rule before 12 Dec 2026 (method version 1); only older saved audits carry it | 4.2 |
| `thin_recent_trading` | Fewer than 5 trades in the hour before | Fewer than 5 trades in the pool in the 60 minutes before the swap | 4.6 |

A low leg keeps its total cost and fee where they are known, and has no expected impact, unexplained cost or grade. It is left out of every total. If it has a peer verdict, it is "Judged against peers" (next paragraph).

**Judged against peers (owner, 10, 11 and 12 Dec 2026).** A swap that is not fully judged can still be compared with the trades around it. Every swap with a reference trade and a peer group gets a peer verdict (4.5), whether or not its pool fee is known. When the swap is low confidence (above), the verdict is all it gets:

- **What it says.** One of "Cheaper than most peers", "In line with peers", "Costlier than most peers", with the gap to the peers' median in percent, the number of peers and the window (30 minutes, or 2 hours when fewer than 10 peers). "Fee may vary" is added for an "at least" fee or a PumpSwap pool (4.5).
- **What it does not say.** No unexplained cost, no grade, no dollars, and it enters no total and no wallet peer rank. It is medium confidence at most.
- **How it counts.** The report's judged share is fully judged + judged against peers, shown as both parts and their sum. The wallet's median peer gap is taken over every swap with a verdict.
- **Why it holds without the fee.** With the reference trade on the same side as the peers' reference trades, the pool fee divides out of the gap exactly (4.5, `tests/engine/peergap.test.ts`). Phase 5 checks this on fee-known swaps: the gap from exact total costs and from fee-cancelled ratios are identical (1,862 of 1,862 in the same band, run 49003551007). For fee-unknown swaps the oversize rule uses the hour's median size, not 6 hours; Phase 5 found the same reference chosen on 95.4% of 3,682 fee-known swaps (3,511), and where it differs and both are priced the cost moves by a median of 0.001 percentage points (90th percentile 0.40).
- **How many.** Phase 5 publishes, for the latest saved audits, the number of low-confidence legs that got a peer verdict, by band (`validation.json`, `confidence.auditedLowWithPeerVerdict`).

### 4.7 Grade

Grades are set on the unexplained remainder, so a large trade in a thin pool is not punished for costs it could not avoid.

| Grade | Unexplained cost |
| --- | --- |
| A | up to 0.10% |
| B | 0.11% to 0.50% |
| C | 0.51% to 1.00% |
| D | 1.01% to 2.50% |
| F | above 2.50% |

Read the bands as A ≤ 0.10 < B ≤ 0.50 < C ≤ 1.00 < D ≤ 2.50 < F. A negative unexplained cost is an A.

**Routed swaps.** Each leg keeps its own grade. A swap's percentage is its summed leg cost in USD divided by the swap's input value in USD. **(Decided 4 Dec 2026.)** A leg's cost in USD is its total cost % × its `volume_in_usd`. The swap's input is the sum of `volume_in_usd` over the legs whose input token is not produced by another leg of the same transaction: legs of a split route add up, and a two-hop route counts only its first hop. A swap gets a grade only when every leg is judged; otherwise it reads "Partly judged". Wallet totals are summed per leg. **(Decided 7 Dec 2026.)** The swap's grade is set, on the same bands, on its unexplained cost: Σ (leg unexplained USD) ÷ the swap's input USD; the swap's total cost % above is shown but not graded. A leg is judged when its confidence is medium or high (4.6). A swap with a low leg shows no swap-level percentage or grade, only "Partly judged". **Cycles (decided 7 Dec 2026).** When every input token is produced by another leg of the transaction (for example SOL → USDC → SOL), the swap's input is the first leg's `volume_in_usd`, in transaction order (the fourth segment of the trade id, SPEC 13), so the swap still gets its percentages and a grade.

**Wallet grade (owner, 12 Dec 2026, late night).** The audit summary carries one grade for the wallet: the same bands applied to Σ (unexplained USD) ÷ Σ (input USD) over the wallet's graded swaps, those whose every leg is judged medium or high, which is the rule a routed swap's grade uses, applied across swaps. Partly judged swaps and swaps without an input value are left out. Fields: `summary.walletGrade` (A to F, or null when no swap is graded), `summary.walletGradePct` (the percentage it is set on) and `summary.walletGradeSwaps` (how many swaps it covers). It is worked out from the audit's swaps whenever an audit is served, saved audits included, so it changes no other figure and is not a method change (`METHOD_VERSION` stays 2). Code: `walletGrade` in `src/engine/swaps.ts`, `withWalletGrade` in `src/data/audit-plan.ts`; tests in `tests/engine/wallet-grade.test.ts`.

These cut-offs are provisional until Phase 5. Once the collector has a few thousand trades, reset them to the quartiles of the real distribution and state on the Method page that this was done.

### 4.8 Probable sandwich (stretch)

Flag a leg only when all of these hold:

1. Another wallet traded the same pool in the same direction as the trader, in the same block.
2. That wallet traded the opposite direction in the same block or within the next two blocks.
3. The two amounts are within 10% of each other.

The trade record carries the block number but not the position inside the block. For flagged candidates only, fetch the block from a Solana RPC to confirm the order: other wallet first, trader second, other wallet third. Show all three transactions as evidence and use the word "probable".

### 4.9 Pre-trade check and index

Both reuse the pieces above; neither needs new maths.

- **Pre-trade check.** For a token and a size, list its top pools. For each, show fee plus fitted impact at that size from the last 24 hours, and the middle half of the unexplained cost that similar-sized trades actually paid.
- **Index.** The median unexplained cost across all collected trades, grouped by DEX, by liquidity tier and by size band. Always show the number of trades behind each figure.

**Pre-trade check (owner, 12 Dec 2026).** `GET /api/pretrade?mint&sizeUsd&side`, from the database only (no CoinGecko call), cached 5 minutes. **Built 12 Dec 2026:** `src/engine/pretrade.ts`, `src/data/pretrade-read.ts`.

- **Pools:** every tracked pool whose base token is the mint, most liquid first; 404 when there is none.
- **Each pool:** the trade is costed as a swap made now, with the audit's pieces. Its fee (4.4, the same caps); the expected impact from the robust fit over the last 24 hours (4.4's widened window; each trade's reference keeps the 6-hour median for the oversize rule) times the size asked for; the trades behind the fit; and the trades in the last 24 hours. No fee or fewer than 20 usable trades: no impact and no range. The fit does not depend on the side, so neither does the estimate.
- **Few trades this size (owner, 12 Dec 2026, late night; pre-trade only).** A pool with a fee and a 24-hour fit shows no expected impact and no range when fewer than **5** of the fit's trades were at least **half** the size asked for; it reads "Not estimated: few trades this size in the last 24 hours" (`notEstimated: "few_trades_this_size"`, `expectedImpactPct` and `typicalUnexplained` null, `impactSource` "none"). Why: the fit's slope is the median of each trade's (cost − fee) ÷ size, and a window led by small trades gives a slope that does not carry to a much larger size. On 12 Dec at 20:00 and 21:00 UTC the 0.20% Meteora SOL/USDC pool's fit was led by trades under $10 (35 of 56) and read 2.50% and 4.35% at $1,000, while its trades over $500 had paid 0.0003% to 0.20% above the fee; with 4 and 3 such trades, the rule leaves both hours not estimated (`scripts/pretrade-history.ts`, `scripts/pretrade-points.ts`). The audit's fits (4.4) are unchanged. `MIN_TRADES_AT_SIZE` and `AT_SIZE_SHARE` in `src/engine/pretrade.ts`; tests in `tests/engine/pretrade.test.ts`. Such a pool is never the "Lowest likely cost" pool, as a pool without a fit.
- **Typical unexplained range:** the nearest-rank 25th and 75th percentiles of the unexplained cost (cost − fee − fitted impact at each trade's own size) of the 24-hour fit's trades in the **same size band** as the size asked for (the index's bands), shown only with 20 or more of them (the fit's own minimum). "Similar-sized" is read as the size band; the owner may refine it.
- **Liquidity:** each pool's `reserve_in_usd` from its latest snapshot (the hourly refresh, 7.3), with the snapshot's time and age; the token's liquidity is the sum over its tracked pools that have one, dated by the **oldest** of those snapshots. `/api/index`'s tracked-tokens rows carry the same figure, read when asked (screen 11).
- **Series by size band:** for each of the last 7 UTC days (up to yesterday, as `/api/index`) and each size band, the median total cost and count of the token's index trades over all its tracked pools (the index rules above), from the daily job (`index_token_bands`). A band with fewer than 20 trades that day is left out. Shown in basis points, as the index.

**Any token (owner, 12 Dec 2026, late night; behind `anyTokenPretrade`, off unless solid by 13 Dec 18:00).** For a mint with no tracked pool, `/api/pretrade` fetches on request instead of answering 404 (`src/data/pretrade-fetch.ts`):

- **Pools:** the token's pools from CoinGecko's `tokens/{mint}/pools` where it is the base token, the 3 with the most liquidity (`reserve_in_usd`, read at the fetch). None: 404 "No pool for this token was found on Solana."
- **Fee:** as an audit reads a pool it does not track (4.4): the pool record, the tier in its name, then the on-chain readers; a PumpSwap pool's own fee tiers, each fetched trade at its own tier and a trade made now at the latest trade's; a Token-2022 transfer fee on either token, or mints that cannot be read, leaves the fee unverified. A pool with no fee shows no figure: `feePct`, `expectedImpactPct` and `typicalUnexplained` null, `feeUnknownReason` "fee_unknown" ("Fee unknown: not estimated") or "fee_unverified". Never a default.
- **Trades:** the pool's trades over the last 24 hours (and the reference look-back before them) from `trades/range`, following the cursor for at most 10 pages a pool; when the pages stop before 24 hours are covered, `tradesComplete` is false and the fit is over the most recent trades fetched.
- **Capped pools, larger trades (owner, 13 Dec 2026; no method change).** For a pool whose pages stopped before 24 hours were covered, one more `trades/range` page of trades over half the asked size (CoinGecko's documented `trade_volume_in_usd_greater_than`; docs.coingecko.com "Trades within Time Range by Pool Address", read 13 Dec 2026) from the window's start to the oldest trade fetched. The most recent 8 of them are added, each with one page of the trades in the 5 minutes before it (the reference look-back, 4.2), which serve only as references: they are not fit points and are not counted. The added trades join the same fit, and the "Few trades this size" rule counts them as any other. At most 9 calls per capped pool and size, cached with the token for 15 minutes; a page that fails leaves the pool as fetched. `largeTradesAdded` gives the number added (0 otherwise), and `tradeCount` includes them. A PumpSwap pool (per-trade fee tiers) is not extended.
- **Estimate:** the same as a tracked pool (`pretradePool`, the rules above, "Few trades this size" included). `bands` is empty (no index history); `source` is "fetched" and `fetchedAt` the fetch time, which is also each pool's liquidity time.
- **Limits:** a token's fetch is reused for 15 minutes at any size or side; a connection may start 3 new fetches a minute (the audit's limit, 429 with `Retry-After`); past the daily call threshold nothing is fetched (503); every call is counted as "pretrade". The cache and the per-connection count are kept per server instance, and the response is cached 15 minutes by the CDN. A tracked token is always read from the database.
- **Fixtures:** `tests/fixtures/api/pretrade-untracked-fee.json` and `pretrade-untracked-nofee.json`, saved by `.github/workflows/pretrade-fixture.yml`, hold the fetched inputs and the response; tests recompute the response from the inputs.

**Thin coverage (owner, 13 Dec 2026; limits added the same day; behind `anyTokenPretrade`).** For a tracked token, its top pools on CoinGecko (`tokens/{mint}/pools`, where it is the base token, by `reserve_in_usd`) are considered only among pools with at least one trade in the last 24 hours by CoinGecko's own count (a pool it reports none for counts for nothing and is never fetched; MEW's four pools of $0.6M to $3.9M had none on 13 Dec). Nothing is added, and no call made, when the tracked pools' liquidity (the response's `liquidity`) is at least $1M. Otherwise, when it is less than half the liquidity of the top 5 such pools, those pools, less any tracked one, are fetched on request as an untracked token's (fees, 24 hours of trades, the same estimate) and added after the tracked pools with `fetched: true`; `fetchedAt` is their fetch time. A fresh fetch makes at most 20 CoinGecko calls in all, the pools list included, and fetches no larger-trades pages; a pool the cap stops early has `tradesComplete: false` and shows "From its most recent trades only". `liquidity` and `bands` stay the tracked pools'. The result is kept 15 minutes per token; it shares the per-connection limit and the daily threshold, and when either stops it, or the fetch fails, the tracked response is served as it was. Calls are counted as "pretrade". On screen 12 (lane B, 13 Dec 2026): each fetched pool carries "Fetched on request" (in the table's tag line, and under the name on phone); the header counts the two apart, "{t} tracked pools and {f} fetched on request at {fetchedAt}", and its liquidity reads "… liquidity in the tracked pools at {time}", since `liquidity` stays the tracked pools' own.

**Token facts (owner, 13 Dec 2026; behind `tokenFacts`).** Every pre-trade answer carries `tokenFacts` for the checked token: facts, not a verdict or a score. From one `getAccountInfo` of the mint (jsonParsed): `mintAuthority` and `freezeAuthority`, "active" when set to an address and "renounced" when null; `transferFeeBps`, the Token-2022 transfer fee in effect at the read's epoch (the newer fee from its epoch on, else the older; epoch = slot ÷ 432,000, mainnet's schedule), 0 when the mint has none. From CoinGecko's token info (`/onchain/networks/solana/tokens/{mint}/info`): `honeypot`, its `is_honeypot` as given ("yes", "no"; anything else "unknown"). A read that fails, or a field the source does not give, is "unknown" (`transferFeeBps` null); never guessed. One read per token, kept 15 minutes (a failed read is not kept): at most 1 RPC call and 1 CoinGecko call per token per 15 minutes, counted as "pretrade". The transfer fee shown here is the one in effect; the judgement rule for transfer-fee pools ("pool fee unverified", 4.4) is unchanged. **Shown (owner, 13 Dec 2026):** a "Token facts" strip on /check/[mint] under the likely cost and above the pool table, dated by the read: "Mint authority: active. The issuer can mint more of this token." / "renounced. No one can mint more of this token."; "Freeze authority: active. The issuer can freeze token accounts." / "renounced. No one can freeze token accounts."; "Transfer fee: none." or "Transfer fee: 1%. This token takes a 1% fee on every transfer. It is not included in the likely cost above."; "Honeypot flag: yes/no" with "CoinGecko (does not) flag(s) this token as a honeypot.", the row shown only when CoinGecko says yes or no (owner, 13 Dec 2026); an unknown authority or fee reads "unknown." with nothing more.

**Largest size under 1% (owner, 13 Dec 2026).** For each pool on the pre-trade check, `largestUnder1Pct`: the largest trade size whose likely total stays under 1%, where the likely total at size S is the fee + the fitted impact at S (the same 24-hour fit, k · S) + the median unexplained cost of the last 24 hours' fit trades in S's size band (owner's choice, 13 Dec 2026: the band's median, against the same fit; a band needs 20 trades, as for the typical range). Engine: `largestSizeUnder` in `src/engine/pretrade.ts`, pure. Sizes are walked up the bands from $0. Within a band the total rises with size (k ≥ 0), so the answer is the size where it reaches 1% (`up_to`), or the band's lower edge when that band's median puts the total at 1% or more there. It never extrapolates beyond the largest trade in the pool in the last 24 hours: under 1% up to there gives `at_least` that trade's size (`largest_trade`). A band with under 20 trades has no median, so the walk stops there with `at_least` its lower edge (`band_data`; lane A's reading, since nothing is known past it). None: the fee alone is 1% or more (`fee_at_limit`), the smallest band is over 1% already (`over_at_smallest`) or has under 20 trades (`few_trades`), or the pool has no estimate (`no_estimate`). It does not depend on the size asked for, and it adds no call. Shown under each pool's name (table and phone cards; owner's wording, 13 Dec 2026): `up_to` "Under 1% up to $X."; `at_least` "Under 1% up to at least $X. Too few larger trades to say more."; a size one cent under a band edge ($99.99, $999.99, $9,999.99) is shown as the edge instead, "Under 1% for trades below $1,000." for `up_to` and `at_least` alike, with "Too few larger trades to say more." only for `at_least` (owner, 13 Dec 2026, approved for both; display only: the value sent is unchanged); `none` with `fee_at_limit` "Over 1% at any size (the pool fee alone is 1%)", any other `none` "None under 1%" with its reason as the line's title. ~~The "few trades this size" rule for the estimate is not applied to it: the cap is the largest trade seen, as the owner set.~~ **Capped at what the estimate covers (owner, 13 Dec 2026, evening):** typing the size into the check always gives an estimate whose likely total is at or under 1%. The ceiling is the smaller of the largest trade seen and the largest size the estimate covers, twice the fifth-largest fit trade (the "few trades this size" rule: 5 fit trades at half the size or more), with `at_least` reason `largest_estimate` when the latter binds. Sizes are whole cents rounded down, and shown rounded down to the dollar from $100; a band edge gives one cent under the edge (the edge itself is in the next band). Each pool also carries `likelyTotalPct`, the likely total at the asked size (null without an estimate or the band's median). Tested as a property on the real any-token inputs and on built pools (`tests/data/pretrade-largest-property.test.ts`).

**Name lookup (owner, 13 Dec 2026).** `GET /api/token-search?q=` (2 to 64 characters) turns a token's name or symbol into Solana mints with CoinGecko's on-chain search (`/onchain/search/pools`, network solana; up to 20 pools). A pasted mint answers itself with no call. The search's pools are grouped by base token; a token's liquidity is the sum of `reserve_in_usd` over its pools among the results. **Clear match** (`match`, opened at once at `/check/<mint>`): the leading token's symbol or name equals the query (case, surrounding spaces and a leading "$" ignored) and its liquidity is at least 10 times the next token's, or no other token was found. Otherwise `match` is null and `matches` lists up to 5 tokens by liquidity with symbol, name, short mint, liquidity and pool count, for a pick list (empty: nothing found). Results are kept 15 minutes per query; a connection may run 10 new searches a minute (429); past the daily call threshold no search runs (503); every call is counted as "search". The 10-times lead and the name condition are lane A's reading of "one clear match (highest liquidity, well ahead of the next)": "bonk" finds a token named Bonk with more liquidity in the results than BONK itself, so it gives a pick list. On screen 11 (lane B, 13 Dec 2026), with any-token pre-trade on: the intro adds "Any Solana token: type its name or paste its mint."; tracked tokens still match in the page as typed, with no call, and Check opens a single tracked match or a pasted mint at once; only a query of 2 to 64 characters that no tracked token matches is looked up ("Searching Solana tokens for "{q}"…"). A clear match opens its check; otherwise the pick list "Tokens matching "{q}"" sits under the search box, each row with symbol, name, short mint, pool count and liquidity; nothing found reads "No Solana token matches "{q}". Paste its mint instead."; an error shows the route's own message. With the flag off the box never looks anything up.

**Screen 12 display (owner, 12 Dec 2026).** Built in `src/components/pretrade-data.ts`, with a test per rule in `tests/ui/pretrade-data.test.ts` on real responses.

- **Lowest likely cost:** the pool with the lowest upper end (fee + expected impact + p75) among pools with a full range; when none has a range, the lowest fee + expected impact. A pool with no fee or no fit is never picked. The headline is that pool's range in USD at the size asked for.
- **"How to read this":** fixed templates, each shown only when its condition holds, at most three, in this order; the card is hidden when none holds. (1) "The deepest pool isn't the cheapest here: {pool} has the lowest likely cost at this size." when the pool with the highest liquidity is not the "Lowest likely cost" pool. (2) "Trades in {pool} have recently paid more beyond fee and impact than in the other pools." when that pool's p75 unexplained is at least 5 bp above the next-highest pool's (pools with a full range). (3) "At this size, expected impact is larger than the fee in {pool}." for the "Lowest likely cost" pool, when its expected impact exceeds its fee. (4) "Few similar trades in the last 24 hours, so these ranges are rough." when a pool with a known fee has no full range and at least one pool on screen has a full range (owner with lane A, 13 Dec 2026: with no range on screen there are no "ranges" to call rough) ("24 hours", not "7 days", because the typical range is from the last 24 hours; owner, 12 Dec 2026).
- **Cost by trade size:** one bar per size band, showing that band's most recent day within the 7 with at least 20 trades, as the median total cost in bp, labelled with its date and trade count. A band with no such day is hidden; with every band hidden, the screen says "Not enough similar trades in the last 7 days" instead of the chart.
- **Liquidity:** each pool's, with its snapshot age, on screen 12; each token's, with its snapshot time, on screen 11.
- **A pool with no estimate (owner, 12 Dec 2026, late night)** says why in the estimate's place (the bar and range column; the bar line on phone), never a figure: "Not estimated: few trades this size in the last 24 hours" (`notEstimated`), "Fee unknown: not estimated" (`feeUnknownReason` "fee_unknown" or no fee), "Fee unverified (transfer-fee token): not estimated" ("fee_unverified"). A fetched pool with `tradesComplete` false adds "From its most recent trades only: the last 24 hours held more than were fetched." and its trade count, which stops at the pages fetched, is shown as a floor rounded down to the thousand: "3,000+", also when the larger trades take it above 3,000 (owner, 13 Dec 2026). When `largeTradesAdded` is above 0, a small note under the count reads "includes {n} larger trades from earlier in the 24 hours" ("1 larger trade" for one), in the table and the phone card. A range whose two ends read the same at two decimals is shown as one figure ("0.20%", "$2.00"), never "0.20–0.20%" (from lane A's live checks, 13 Dec 2026).
- **Any token, on screen (behind `anyTokenPretrade`; with it off, screens 11 and 12 are as before).** Screen 11 restores the drawn note: "A token that is not tracked can still be checked. The first check takes longer, because its recent trades are fetched on request." While a token known to be untracked (absent from the index's tokens; nothing is claimed when the index cannot be read) is checked, the loading state says "Fetching this token's recent trades, about 10 seconds the first time". A fetched result says "Not tracked: {n} pools and their last 24 hours of trades fetched at {time}" and leaves out "Total cost by trade size" (no index history). The route's 404, 429 and 503 show the route's own sentence.

**Index rules (decided 7 Dec 2026).** Each collected trade is costed from stored trades only (a prior trade, or a block median within 0.05%; no candle or RPC calls), with its expected impact from the `pool_fits` row of the hour before it (the fit over the 6 hours up to that hour; 4.4 and 7.3), and its confidence as in 4.6. Only medium and high trades enter the index. A trade's day is its UTC date. Groups: the DEX; the liquidity tier of the tracked pool list (the three volume tiers, not reserve, which SPEC 13 found unreliable); and the size band by `volume_in_usd`, lower edge inclusive: under $100, $100 to $1,000, $1,000 to $10,000, $10,000 and over.

**Index figures (owner, 11 Dec 2026; frozen with the index rules).** Per UTC day and group (overall, DEX, liquidity tier, size band), from the same daily job:

- **Median total cost** (4.3) of the index trades: the lead figure.
- The unexplained part, whose median is about zero by construction (the expected impact is fitted to each pool's typical trade; 10.2): its **median**, its **90th percentile** by nearest rank (the ⌈0.9 × n⌉-th smallest), and the **share graded C or worse** (unexplained above 0.50%, 4.7).
- The **high-confidence share**: high-confidence trades ÷ every collected trade in the group, judged or not.
- The **number of pools** with a collected trade in the group, and the trade count behind each figure.
- A **tracked-tokens table**: per base token of the tracked pools, its main DEX (the most index trades; ties by name), pools, trades and the same figures (`index_tokens`).
- Shown in **basis points with one decimal** (1 bp = 0.01%). The Method page says: "The index leads with what trades cost in total. The unexplained part is close to zero at the median by design, because expected impact is fitted to each pool's typical trade, so the index shows how far the costly tail reaches instead: the 90th percentile of unexplained cost and the share of trades graded C or worse."
- Validation counts on screen 10 come from Phase 5 (10.5); the screen hides that block until they exist.

**Index rule for the oversize median (owner, 11 Dec 2026).** A trade's reference skips trades over 10 times the median size of its hour's `pool_fits` row (the 6 hours up to that hour), the same median that row's fit costed its own trades with. **Built 11 Dec 2026:** `src/engine/indexday.ts`, run daily at 01:30 UTC by `.github/workflows/index.yml` (`scripts/index-daily.ts`, also by hand with a date range to backfill). The job first computes the day's 24 `pool_fits` rows per tracked pool from stored trades, as the collector does (the collector misses hours when a pass is skipped; a missing row would leave that hour's trades out), and leaves out, by name, any pool the collector has not stored past the day's end. A trade whose hour's row has no slope (under 20 usable trades) has no expected impact and is low, so it is left out.

### 4.10 Known limits to state openly

- A prior trade's price is an approximation of the pool's mid price, not the mid price itself.
- The fitted impact line assumes cost grows in proportion to size, which is a simplification for concentrated-liquidity pools.
- A routed swap is judged leg by leg. The audit does not judge whether the route itself was the best one, except through the best-pool comparison.
- Priority fees and tips are reported separately and are not part of the unexplained cost. They are not fetched during the audit. When a user opens a swap's evidence page, one Solana RPC call fetches that transaction's priority fee and tip, shown on their own. The Method page states that network fees are outside the unexplained cost. **Definitions (decided 7 Dec 2026):** priority fee = `meta.fee` − 5,000 lamports × the number of signatures; tip = SOL sent in the transaction to Jito's eight published tip accounts. Both are shown in SOL and in USD, apart from the cost split. **Built in Phase 6 with the swap evidence page (owner, 8 Dec 2026)**, starting from the `park/network-fees` branch; the route is `GET /api/swap-fees`. ~~Off for the 13 Dec freeze (owner, 12 Dec 2026: only if quick).~~ **Built 13 Dec 2026 (owner, evening list, item 4; behind `networkFees`):** `GET /api/swap-fees?tx=` reads the swap's own transaction once (`getTransaction`, json, versions 0 and 1; loaded addresses follow the static keys, the order the balances follow) and the server keeps the answer: network fee = `meta.fee` = base (5,000 lamports × signatures) + priority; tip = the rise in balance of any of Jito's eight tip accounts (`src/data/network-fees.ts`, from the 7 Dec `getTipAccounts` response), with the accounts named. USD: SOL at the close of the swap's minute on the tracked Raydium SOL/USDC pool (CoinGecko 1-minute candle, `currency=usd`; lane A's choice, as the SPEC names no source); null, with SOL still shown, when that candle cannot be read or in saved-only mode. Cost: 1 RPC call and at most 1 CoinGecko call per transaction, the first time its evidence page opens; none after. A connection may look up 20 new transactions a minute (429). `outsideExtraCost: true`: shown apart from the cost split. **Shown (owner, 13 Dec 2026):** a card on the evidence page after the legs, above the attribution: "Network fee and tips: X SOL ($Y), outside the extra cost.", X the network fee plus any tip and Y their USD, the USD part only when SOL's price was read; then the parts ("Base fee … · priority fee … · tip …" or "no tip"). Read once when the page opens; nothing on a 404 (flag off), "Network fee and tips could not be read right now." on any other failure.

## 5. Data sources and endpoints

Every endpoint the design depends on exists in the CoinGecko docs, and all are covered by the Analyst plan. I read the reference pages on 2 Dec 2026; none has been called with a real key yet, so the first build day tests each one.

Base URL: `https://pro-api.coingecko.com/api/v3`. Header: `x-cg-pro-api-key`. Solana's network id is `solana`.

| Endpoint (under `/onchain`) | Used for | Plan | Key facts from the docs |
| --- | --- | --- | --- |
| [`/networks/solana/wallets/{address}/trades`](https://docs.coingecko.com/reference/wallet-trades) | A wallet's swaps | Analyst and above | `from` and `to` given together, 30-day maximum window, default last 7 days; `per_page` up to 300; cursor paging. Returns pool address, DEX, block number, timestamp, tx hash, amounts, USD prices, volume |
| [`/networks/solana/pools/{pool}/trades/range`](https://docs.coingecko.com/reference/pool-trades-contract-address-range) | Reference trade, peer group, impact fit, sandwich check | Analyst and above | `from` and `to` required, inclusive, 30-day maximum window; `per_page` up to 300; returns `tx_from_address` and `block_number` |
| [`/networks/solana/pools/{pool}/trades`](https://docs.coingecko.com/reference/pool-trades-contract-address) | Collector's rolling feed | All paid plans | Last 300 trades from the past 24 hours by default; `trading_period` of 1d, 7d or 30d on Analyst and above |
| [`/networks/solana/pools/{pool}/ohlcv/{timeframe}`](https://docs.coingecko.com/reference/pool-ohlcv-contract-address) | Fallback reference price; charts | All paid plans | Timeframes day, hour, minute, second; second aggregates 1, 15, 30; `limit` up to 1000; `before_timestamp` includes the candle containing it |
| [`/networks/solana/pools/{address}`](https://docs.coingecko.com/reference/pool-address) | Pool fee and depth | All paid plans | `pool_fee_percentage` (can be empty), `reserve_in_usd`, and token balances with `include_composition=true` |
| [`/networks/solana/tokens/{mint}/pools`](https://docs.coingecko.com/reference/top-pools-contract-address) | A token's top pools | All paid plans | Up to 20 pools a page; includes `reserve_in_usd`; no fee field |
| `/networks/solana/tokens/{mint}/info` | Symbol, image, name | All paid plans | Token metadata |
| `/pools/megafilter` | Choosing which long-tail pools to track | Analyst and above | Filters pools across networks; parameters not yet read |

Sources: the [endpoint overview](https://docs.coingecko.com/reference/endpoint-overview) and the reference pages linked in the table.

### Details that change the design

- **The 30-day window sets the audit depth.** A wallet audit covers the last 30 days by default. Older swaps need further requests, one window at a time.
- **Wallet trades may not cover Solana.** The page's examples use Ethereum and it does not list supported networks. Test this first. If Solana is not supported, ingest swaps from the Helius enhanced transactions API as in the original spec.
- **`before_timestamp` is inclusive of the candle that contains it.** To get the candle that closed before a trade, pass the trade's timestamp minus one candle length.
- **Pool fee can be empty.** The docs example shows it empty for a pump.fun pool, hence the fallback order in section 4.4.
- **No position inside a block.** Trades carry `block_number` only, which is why the sandwich check confirms order through an RPC call.
- **`is_anomalous` flag.** Trades are returned with anomalous ones excluded by default. Keep that default for fits and peers, and say so on the Method page.

### Other services

| Service | Role | Needed when |
| --- | --- | --- |
| Solana RPC (Helius free tier or similar) | Confirm transaction order inside a block; fallback swap ingestion | Sandwich flag, or if wallet trades lack Solana |
| Postgres (Neon or Supabase free tier) | Store collected trades, fits and audit results | Always |
| Solscan | Links for every transaction shown | Always, links only |

## 6. System architecture

The system is one Next.js application, one Postgres database and one scheduled collector. All cost maths lives in a single engine module that the audit, the index and the pre-trade check call.

```text
Web app (Next.js)  -->  API routes  -->  CoinGecko API
                           |                  ^
                           v                  |
                      Cost engine  -->  Solana RPC (order inside a block)
                           ^
                           v
                       Postgres  <--  Collector (scheduled) --> CoinGecko API
```

The web app talks only to the API routes. The routes call CoinGecko for a wallet's swaps and hand them to the engine, which reads and writes Postgres. The collector fills Postgres from CoinGecko on a schedule, independent of any visitor.

### What happens during a wallet audit

The audit runs as a background job (owner, 9 Dec 2026): no web request waits for a whole audit.

1. The browser requests `/api/audit?address=...`.
2. The route checks Postgres for a saved audit of that wallet newer than 10 minutes and returns it at once if found (`kind: "saved"`).
3. Otherwise it starts a job, or joins one already running for the same wallet, and answers 202 with the job's id (`kind: "job"`). The job runs in the same function after the response (Next.js `after()`, which Vercel backs with `waitUntil`), within the route's time limit.
4. The page polls `GET /api/audit/jobs/{id}` about once a second. The job reports its step (`find_swaps`, `load_trades`, `measure`, `rank`), the swaps found, the pools, and each swap as it is measured: screen 04's live count. When the status is `done` the response carries the saved audit; `failed` carries a typed error.
5. **Swaps.** The job reads the wallet's trades for the last 30 days from CoinGecko, newest first, and groups them by transaction into legs. It keeps the **100 most recent legs**, whole transactions only, and stops paging once the 100th is settled. When the wallet has more swaps in the window, the report says "100 most recent swaps" and sets `moreSwaps`.
6. **Pools.** Pool records missing or older than an hour (untracked pools) are fetched 30 to a call, with on-chain fees in one RPC batch.
7. **Trades.** For each pool, only the windows its legs need: T − 6 h − 60 s to T + 30 min when the pool fee is known (the reference, the 6-hour fit and the 30-minute peer window), T − 1 h to T + 30 min when it is not (the fetching rule in 4.4). Trades the collector stores, and ranges an earlier audit fetched and stored completely (`pool_ranges`, owner, 10 Dec 2026), are read from Postgres; only the rest is fetched from the trades-by-range endpoint, at most 3 requests per pool at a time within the shared rate limit (7.6), so a busy pool never starves the others. Each leg names its sources on its evidence (`tradeSources`: collector, earlier audit, fetched for this audit). A leg asks for more only when the engine needs it: the 24 hours before the swap when the 6-hour fit has too few trades (4.4), and trades to T + 2 h when the 30-minute peer window has fewer than 10 peers (4.5).
8. The engine computes reference price, cost split, peer rank, confidence and grade for every leg, 8 legs at a time.
9. **Runs (continuation jobs, owner, 10 Dec 2026).** A job runs in one or more runs, one per function call, so a time limit never fails a leg. A run claims the job with a 320-second lease, stops starting trade fetches 120 s after it starts and new leg requests at 170 s (loading always gets at least 30 s, so every run makes progress), saves the legs it measured in the job row (`state`) before storing what it fetched with the ranges it holds completely (a run stopped while storing loses no measured leg), and hands over: it asks `POST /api/audit/jobs/{id}/continue` (server secret) for the next run. If that request is lost or a run is stopped, the next progress poll finds the job stalled (lease expired, or released and unclaimed for 20 s) and starts the next run itself. Every run audits the same window (the job's start time), so the legs never change between runs. The page sees one job whose count keeps rising.
10. When no leg is left, the run assembles the report, saves it and marks the job done; trades fetched in that run are stored after. A leg counts as failed ("Some legs failed", section 8) only when its tokens do not match the pool, or its pool's record, its pool's trades or its own measurement fail for a reason other than time in 3 runs in a row. A run that stops waiting for a load lets it finish (no new request starts past the budget) and stores everything it fetched before handing over; each failure's reason is kept in the job's timings. A job stops after 20 runs and reads as failed rather than loop.

### Why a collector and not only on-demand calls

- The index needs trades from every tracked pool, not just pools some visitor happened to trade.
- Audits of tracked pools become fast, because the peer trades are already stored.
- It builds a history that outlives the 30-day request window, which matters if the product continues after the hackathon.

### Design rules

- **The engine has no network or database calls.** It takes trades and pool data as arguments and returns numbers. This makes it testable with fixed inputs.
- **Closed data is stored once.** A trade or a closed candle never changes, so it is written to Postgres and never fetched again.
- **The API key never reaches the browser.** Only server routes and the collector call CoinGecko.

## 7. Backend engineering

The backend is TypeScript throughout: Next.js route handlers for the API, a scheduled function for the collector, and Postgres through Drizzle or Prisma. One language keeps the engine importable by both the API and the collector.

### 7.1 Repository layout

Page routes follow the DESIGN.md screen map (decided 4 Dec 2026); screen numbers are given beside each.

```text
/src
  app/
    page.tsx                     Home (01)
    audit/page.tsx               "Audit" in the menu (owner, 13 Dec 2026): the last report this browser opened, else the connected wallet's, else a start page in the app (paste box, three samples); ?new=1 always the start page; never starts an audit
    wallet/[address]/page.tsx    Wallet report (05), with audit progress (04), empty (16) and error (17) states
    wallet/[address]/swap/[signature]/page.tsx   Swap evidence (06, 07)
    r/[address]/page.tsx         Shared report card (09)
    index/page.tsx               Execution index (10)
    check/page.tsx               Pre-trade check, pick a token (11)
    check/[mint]/page.tsx        Pre-trade check, result (12)
    method/page.tsx              Method (14)
    method/validation/page.tsx   Validation results (15)
    not-found.tsx                Page not found (19)
    api/
      audit/route.ts             Wallet audit
      pretrade/route.ts          Pre-trade check
      index/route.ts             Index aggregates
      mcp/route.ts               MCP server, Streamable HTTP, stateless (owner, 13 Dec 2026): read-only tools check_trade_cost, get_wallet_report, get_cost_index, answered through the routes above in-process with the caller's connection headers, so the per-IP limits and the daily call budget are the site's; every answer carries its links and the attribution. get_wallet_report gives the latest saved report, or with none starts the same audit job as /api/audit and returns its link ("ready in a few minutes"); when its costliest swaps come to more than the total, it adds the report's own sentence, "Swaps that cost less than expected brought the total down to $X, over the N swaps fully measured." get_cost_index names the index day first, says every breakdown (DEX, tier, size) is that day's alone with that day's trade count, that only the trade count spans the range, and that the DEXes are those of the tracked pools (the committed list's count) with trades that day (owner, 14 Dec 2026; text only). @modelcontextprotocol/sdk pinned at 1.32.2
      collect/route.ts           Collector entry point (called by cron)
      health/route.ts            Collector's last successful run
      swap-fees/route.ts         Priority fee and tip for one transaction, fetched when its evidence page opens
      actions/report/route.ts    Blink for the report card
  engine/
    reference.ts                 Reference price rules
    cost.ts                      Total cost and the three parts
    impact.ts                    Impact fit and fallback
    peers.ts                     Peer group and rank
    confidence.ts                Confidence level and grade
    sandwich.ts                  Probable sandwich check
    audit.ts                     Runs the above for one wallet
  data/
    coingecko.ts                 Typed client, retry, rate limit
    rpc.ts                       Block order lookup
    db.ts                        Database client and queries
    schema.ts                    Table definitions
  types/                         Shared types
  components/                    Interface components
/tests
  engine/                        Unit tests with fixed inputs
  fixtures/                      Saved API responses and hand-checked swaps
/notebooks                       Validation notebooks
```

### 7.2 Database tables

| Table | One row is | Main columns | Key |
| --- | --- | --- | --- |
| `pools` | A pool | address, dex, base mint, quote mint, fee percent, fee source, reserve USD, tracked flag, updated at | address |
| `tokens` | A token | mint, symbol, name, image, decimals | mint |
| `trades` | One trade in one pool | pool address, tx hash, block number, timestamp, sender, side, base amount, quote amount, price in quote, volume USD | pool address + tx hash + side + base amount |
| `pool_fits` | An impact fit for a pool and an hour | pool address, hour, slope k, trade count, median trade size | pool address + hour |
| `audits` | A saved wallet audit | wallet, created at, window start, window end, summary JSON, legs JSON | wallet + created at |
| `index_daily` | One index figure for a day and a group | date, group type, group value, median unexplained, trade count | date + group type + group value |
| `collector_state` | Paging position for a pool | pool address, last timestamp fetched, last run at | pool address |

Index `trades` on pool address plus timestamp, since nearly every query is "trades in this pool around this time". One transaction can touch the same pool more than once, so the transaction hash alone is not a safe key.

### 7.3 Collector

- **What it tracks.** A fixed list of about 150 Solana pools, chosen once with the megafilter endpoint: spread across the main DEXes and across three liquidity tiers. Keep the list in the repo so the index is reproducible.
- **How pools are chosen (decided 4 Dec 2026).** Reserve figures are unreliable (section 13), so pools are chosen by 24-hour volume and transaction count, not by reserve. A pool counts toward a liquidity tier only when it has at least a minimum number of trades; the threshold is proposed with the pool list in Phase 2.
- **How it runs.** Until the site is deployed, the collector runs locally (`npm run collect` on a local schedule). After deployment, a cron job calls `/api/collect` every 5 minutes with a secret header. Each run works through as many pools as fit in 50 seconds, oldest-fetched first.
- **What each pool run does.** Fetch trades by range from the pool's last stored timestamp to now, follow the cursor until empty, insert with "do nothing on conflict", and update `collector_state`.
- **Backfill.** On first run, fetch the previous 14 days for each pool. This gives the index real depth by submission day.
- **Hourly job.** Recompute `pool_fits` for the last 6 hours and refresh pool fee and reserve. **How it is read (8 Dec 2026; follows 4.4 and 4.9, adds no rule):** the row for hour `H` (a multiple of 3600) is the 4.4 fit over trades with a timestamp in `[H − 21600, H)`, by time alone since there is no swap block; each fit trade's 10 × oversize rule uses that window's median trade size, stored as `median_trade_size_usd`; `trade_count` is the usable fit trades, `slope_k` is null below 20. A trade at time `t` takes the row `H = ⌊t ÷ 3600⌋ × 3600`. A row is written only once the collector has stored the pool up to `H`. Each scheduled pass recomputes all 6 rows for the pools the hourly refresh has just updated (so once an hour each, picking up late-stored trades) and fills missing rows for the rest (`src/engine/poolfit.ts`, `src/data/fits.ts`). Pools with no known fee get no row. The owner's local cron skips this step (`--no-fits`).
- **Daily job.** Recompute `index_daily`.

Start the collector on day 2, before the interface exists. Every day it runs adds data the index will need.

### 7.4 API routes

| Route | Input | Output |
| --- | --- | --- |
| `GET /api/audit` | `address`, optional `days` (default 30, maximum 30) | A saved audit newer than 10 minutes (`kind: "saved"`: summary, DEX breakdown, list of audited legs), or 202 with a job id (`kind: "job"`), section 6 |
| `GET /api/audit/latest` | `address` | The wallet's latest saved audit, whatever its age (`AuditResponse`), for the shared report card `/r/[address]`; 404 when none is saved. Read only: never starts an audit, never counts against the per-IP limit (owner, 10 Dec 2026) |
| `GET /api/audit/peers` | `address`, `createdAt` (the audit's), `tx`, `order` | Screen 06's peer table for one leg of a saved audit: the peers its peer verdict used (4.5), cheapest first, each with time, shortened trader, size, total cost (fee known) and gap to the peers' median, and the swap's own position (`AuditPeersResponse`). Stored apart from the audit (`audit_peers`), read on demand, never in a progress poll (owner, 11 Dec 2026); 404 when the leg has no verdict |
| `GET /api/audit/jobs/{id}` | job id | The job's status, step, counts and the legs measured so far; the audit when done, a typed error when failed. 404 for an unknown id |
| `GET /api/pretrade` | `mint`, `sizeUsd`, `side` | Per pool: fee, expected impact, typical unexplained range, trade count, liquidity with snapshot age; the token's liquidity; its 7-day median total cost by size band (4.9, owner 12 Dec 2026) |
| `GET /api/index` | optional `group` (all, dex, tier or size; default every group), optional `days` (1 to 30, default 7) | Median unexplained cost and trade count per group and UTC day up to yesterday, plus the date range covered (`IndexResponse`); cached 5 minutes |
| `GET /api/collect` | secret header | Count of trades inserted |
| `GET` and `POST /api/actions/report` | `address` | Blink metadata and transaction (section 9) |

Every route validates its input with Zod and returns a typed error body. An invalid address returns 400 with a plain message, not a stack trace.

### 7.5 Shape of an audited leg

```ts
interface AuditedLeg {
  txHash: string;
  blockNumber: number;
  timestamp: number;
  poolAddress: string;
  dex: string;
  side: 'buy' | 'sell';
  baseMint: string;
  quoteMint: string;
  sizeUsd: number;
  fillPrice: number;            // in quote token
  reference: {
    price: number;              // in quote token
    source: 'prior_trade' | 'prior_block_median' | 'second_candle' | 'minute_candle';
    spreadPct?: number;         // the block's spread, when the median of several trades is used
    uncertaintyPct?: number;    // for a candle close: the pool fee (4.2)
    ageSeconds: number;
    txHash?: string;            // the prior trade, when used
  };
  totalCostPct: number;
  feePct: number | null;
  feeSource: 'pool' | 'name' | 'onchain' | 'program-fixed' | 'default' | 'unknown';
  feeIsLowerBound: boolean;     // true for a Meteora dynamic-fee or Orca adaptive-fee pool's base fee ("at least")
  expectedImpactPct: number | null;
  impactSource: 'fit' | 'fit_24h' | 'constant_product' | 'none';
  unexplainedPct: number | null;
  unexplainedUsd: number | null;
  peers: { count: number; rank: number | null; windowMinutes: number };
  confidence: 'high' | 'medium' | 'low';
  grade: 'A' | 'B' | 'C' | 'D' | 'F' | null;
  sandwich: { probable: boolean; frontTx?: string; backTx?: string };
}
```

Nulls are intentional. A leg the engine cannot judge carries nulls and a low confidence level; it never carries a guessed number.

The audit response also carries `notices: { legsFailed, legCap, moreSwaps }`: the legs that could not be fetched or finished in time, the cap (100), and whether the wallet had more swaps in the window than the 100 most recent (owner, 9 Dec 2026). The full types are in `src/types/api.ts`.

### 7.6 CoinGecko client

- One function per endpoint, each returning parsed and validated data. Amounts and prices arrive as strings; convert them with a decimal library, not floating-point parsing, before any division.
- A shared limiter holds the app at **420 requests a minute** and the collector, in its own process, at **80** (owner, 9 Dec 2026; earlier under 300): together within the key's 500, with retries on 429 as before.
- Retry on 429 and 5xx with backoff, three attempts. Fail the single leg, not the whole audit.
- Log every call's endpoint and status to a counter, so usage against the 500,000-call allowance is visible.

### 7.7 Caching

| Data | Where | Lifetime |
| --- | --- | --- |
| Trades and closed candles | Postgres | Permanent |
| Pool fee, reserve, token metadata | Postgres | Refreshed hourly |
| A wallet's audit | Postgres | 10 minutes, then recomputed on request. Stamped with the method version (`METHOD_VERSION`, owner, 12 Dec 2026): one made with an earlier version is recomputed whenever a new audit may start, and otherwise (rate limit, saved-only mode, a shared link) shown with "Made with an earlier version of the method". The three sample wallets are served saved at any age unless their audit is from an earlier version; the benchmark workflow re-audits them right after a version change. Version 1: unstamped audits before 12 Dec; version 2: transfer-fee pools unverified (4.4) and the 0.1% candle rule (4.2) |
| A running audit job | Postgres (`audit_jobs`) | Until done or failed; a stalled job is resumed by the next progress poll, up to 20 runs (6, step 9) |
| Trade ranges fetched by audits | Postgres (`pool_ranges`) | Permanent, with the trades; read by later audits instead of fetching again |
| Index and pre-trade responses | Next.js route cache | 5 minutes |

Postgres replaces the Redis layer in the original spec. One store is simpler to run and the data needs to persist anyway.

### 7.8 Call budget

A wallet audit of 40 legs across 15 pools needs roughly 1 wallet call, 15 to 45 trade-range calls and 15 pool calls: under 100 calls when nothing is cached. The collector at 150 pools every 5 minutes uses about 43,000 calls a day if each pool needs one page. That is about 560,000 over 13 days, which would exceed the 500,000 allowance on its own.

So budget the collector deliberately: poll busy pools every 5 minutes and quiet pools every 30. Aim for under 20,000 collector calls a day, leaving room for audits and testing.

## 8. Frontend and design

The interface is a dense, flat data product: Next.js App Router, TypeScript, Tailwind, and Recharts for charts. The look is set out in the Design direction part of this section and drawn in the screen designs.

**Navigation (owner, 13 Dec 2026).** The logo goes to "/" on every page, and nothing else does. The home page stays public and never redirects. The menu's "Audit" goes to `/audit`, which opens the last `/wallet/<address>` this browser opened (kept in localStorage under `quibble:last-wallet`; empty, blocked or junk storage reads as none), else the connected wallet's report, else a start page inside the app (paste box, connect, the three sample wallets). "Audit another wallet" and the like go to `/audit?new=1`, always the start page. "Audit" is lit on `/audit`, `/wallet/...` and swap pages. `/audit` only navigates: a report opens the normal way and `/audit` never starts an audit itself.

### Stack

| Concern | Choice |
| --- | --- |
| Framework | Next.js (App Router) with TypeScript |
| Styling | Tailwind CSS |
| Charts | Recharts; TradingView Lightweight Charts only if a candle view is added |
| Data fetching | Server components for first load; SWR for the audit while it runs |
| Wallet | `@solana/wallet-adapter-react` with Phantom and Solflare |
| Fonts | Bricolage Grotesque for titles, Google Sans Flex for text, tabular figures |

### Wallet report layout

1. **Header.** Shortened address, date range audited, export button, share button.
2. **Summary strip.** Four figures: total unexplained cost, median unexplained cost, peer rank, coverage.
3. **Two charts side by side.** Left: unexplained cost per swap over time, as bars about zero. Right: median unexplained cost by DEX.
4. **Swap table.** Time, pair, DEX, size, total cost, fee, expected impact, unexplained, peer rank, confidence, grade.
5. **Swap evidence page** (a row opens `/wallet/[address]/swap/[signature]`, per DESIGN.md; it was first drawn as an expanded row). A small stacked bar of the three cost parts, the reference trade with its age and Solscan link, the peer group size and window, and the sandwich evidence if flagged.

### Rules for showing numbers

- Percentages to two decimals; USD to the cent below 100 dollars and to the dollar above.
- A negative unexplained cost is shown in green with a minus sign. It is a real result.
- Low-confidence rows are greyed and carry no grade. A tooltip says why.
- Every figure that came from a fallback carries a small marker that names the fallback.
- Colour never carries meaning alone; grades also show their letter and confidence shows its word.

### States every screen must handle

| State | What the user sees |
| --- | --- |
| Loading | The summary skeleton, then rows filling in, with a count of swaps processed, from the job's progress (section 6) |
| No swaps in 30 days | A plain message and the three sample wallets |
| Invalid address | An inline error under the search box |
| Some legs failed | The report, plus a line stating how many legs could not be fetched or measured (`notices.legsFailed`). Never for lack of time (6, step 9) |
| CoinGecko unavailable | The last saved audit if one exists, labelled with its time; otherwise a retry message |

### Palette

Superseded by the Design direction below. The original green, amber and red set is replaced, for the reasons given there.

### Sample wallets

Pick three real wallets from the collected data, one each with good, average and poor execution. Save their audits so they load instantly, and show the saved time. Do not invent wallets or label them with names you cannot support, such as "MEV victim", unless the audit shows it.

**Chosen (owner, 12 Dec 2026, night), by what the report measures**, in `src/config/samples.ts`, from the latest saved audits of every wallet with one (19, all method version 2; figures from `scripts/sample-stats.ts`, which reads each audit as the site does). Labels describe the swaps, never the person. "Mostly low-cost swaps": the lowest unexplained USD relative to the judged legs' volume. "Costlier swaps": a clearly positive unexplained total, at least 2 swaps graded C or worse, and the highest share of graded swaps at C or worse; had no saved wallet qualified, up to 10 more real active wallets would have been audited through the live site. "Mixed costs": in between, the middle of the wallets with judged swaps ranked by unexplained USD over judged volume; of the two middle wallets, the one with more judged legs. Chosen: "Mostly low-cost swaps" Hv6fAz… (−$95.09 over $2,558.43 judged, −371.7 bp), "Mixed costs" CGMeSH… (−$0.03 over $872.59, −0.3 bp; 7th and 8th of 14 with CoJqTC…, 43 judged legs to 20), "Costlier swaps" 812AJc… (+$1.05 over $581.10, +18.1 bp; 7 of 19 graded swaps at C or worse). Figures are never adjusted. Replaced: 82ureU… and 3v7PzD… (chosen earlier on 12 Dec by wallet peer rank). **Owner's change (12 Dec 2026, late night):** "Mostly low-cost swaps" is 82ureU… (every one of its 100 swaps judged and graded A; +$0.00003 over $1.29), not the rule's pick Hv6fAz…, whose −$95.09 came from 22 of 98 swaps judged. **Owner's change (12 Dec 2026, late night):** "Mixed costs" is renamed "Typical swaps", since its wallet grade (4.7) is an A; each sample card shows the wallet grade. On the saved audits: 82ureU… A (0.0024%, 100 graded swaps), CGMeSH… A (−0.0121%, 28), 812AJc… D (1.2935%, 19). `/api/audit` serves a sample's latest saved audit at any age.

### Design direction

The screens are drawn in [Execution-Quality Reporter: Screens](https://claude.ai/artifact/MmRjvCquuVyWe9U5qD2ZPX): 23 desktop screens and 15 mobile screens in an iPhone frame (including the loading skeletons), and a design system board. Where this section and `DESIGN.md` differ on a design detail, `DESIGN.md` is the newer of the two and wins. The numbers in them are illustrative. The repo file `DESIGN.md` holds the same rules as tokens for Claude Code.

Version 3 of the screens carries over the look of your Trade Pools project (the agri-investment app screens): friendly, heavy and round. It replaces the black-and-green draft.

- **One dark hero card per screen.** Near-black with a 28px radius, holding the figure the user came for, a pill cost bar, chips and round quick actions.
- **Everything is a pill.** Buttons, chips, filters, inputs, bar segments and chart columns have fully round ends.
- **White cards on a soft grey ground,** with no borders and no shadows.
- **Green is the one action; yellow is the highlight.** Cost is drawn in black, or in yellow on the hero card. There is no red.
- **App pages use a side menu** with pill items; public pages use a top bar.
- **What was adapted:** where Trade Pools shows funding slots, this shows the three parts of a cost; where it shows a deal, this shows a wallet or a swap.

| Token | Value | Use |
| --- | --- | --- |
| Ground | `#F4F5F6` | Page |
| Card | `#FFFFFF` | Cards, side menu, sheets |
| Soft | `#EBEDEF` | Secondary buttons, filters, chips |
| Line | `#E5E7EB` | Row dividers, bar tracks |
| Ink | `#0C110E` | Text, hero card, selected state |
| Muted | `#5F6673` | Supporting text (`#A3ABA6` on the hero card) |
| Green | `#16B35A` | Primary button; text `#0E7F3F` on wash `#E3F6EA` |
| Yellow | `#FFCD36` | Key figure, avatars, sticker; wash `#FFF4CF` |

**Type.** Bricolage Grotesque for titles and the few large figures; Google Sans Flex for everything else, with tabular figures and Inter as the fallback. The scale is compact: 14 body, 13 tables, 12 captions, headings at 14, 15 and 17, a 26 page title, and one 40 figure per screen. The landing headline, at 46, is the only larger text. No weight above 700.

**Shape and spacing.** Radius 22 for the hero card and dialogs, 18 for cards, 16 for mobile cards, fully round for every control. 18 between sections on app pages, 56 on the landing page, 16 between cards, 20 inside a card. Buttons are 40 tall on desktop and 48 on mobile. The side menu is 212 wide.

**Primary action.** One green pill per screen, with black text. Everything else is a soft grey pill or a text link.

**Motion.** One easing curve, `cubic-bezier(.16, 1, .3, 1)`, and three durations: 140 ms for hover and press, 280 ms for rows and dialogs, 520 ms for page entry, bars and mobile sheets. Numbers never count up and nothing loops except loading.

### CoinGecko attribution

The [attribution guide](https://brand.coingecko.com/resources/attribution-guide) gives fixed wording. Use these two lines in the footer of every screen that shows data, each as a link:

- "On-chain data provided by GeckoTerminal", linking to `https://www.geckoterminal.com`
- "Powered by CoinGecko API", linking to `https://www.coingecko.com/en/api/`

The guide also asks for the credit "close to where the data is displayed, i.e. above or below the data set" (owner, 12 Dec 2026, night). So the wallet report, swap evidence, `/costs` and `/check/[mint]` each carry one small line, "On-chain data provided by GeckoTerminal" linking to `https://www.geckoterminal.com`, directly under the page's main data block: the report's summary card, the end of the evidence column, the three group cards on `/costs`, and the pool table on `/check/[mint]`. One line per page; the footer stays as it is.

Put the same line under any chart or table that is exported or shared as an image. If you add their logo, download it from their brand kit and do not recolour or redraw it. Do not write that CoinGecko partners with or endorses the product.

## 9. Solana integration

The eligibility rule is met by two core features: the product runs entirely on Solana onchain trade data, and a user can connect a Solana wallet. The Blink is an optional third use that adds a signed transaction.

| Use | What it does | Scope |
| --- | --- | --- |
| Solana onchain data | Every audited swap, peer trade and pool is Solana DEX activity | Core |
| Wallet connect | Reads the connected wallet's public address and runs the audit on it; nothing is signed | Core |
| Transaction evidence | Each swap and each reference trade links to its Solana transaction | Core |
| Block order check | Reads a block from an RPC to confirm a probable sandwich | Stretch |
| Report-card Blink | A shareable link that shows the wallet's result and lets the viewer audit their own wallet | Stretch |

### Wallet connect

- Use the standard wallet adapter with auto-connect off.
- Request only the public key. Say on the button that nothing is signed and no funds can move.
- Pasting an address must work as well as connecting, since judges may not want to connect a wallet.

### Report-card Blink

A Blink needs an Action: an endpoint that describes itself on GET and returns a transaction to sign on POST. The outline below is from my knowledge of the Actions specification, not from a fresh read, so check it against the [current Solana Actions docs](https://solana.com/docs/advanced/actions) before building.

1. `GET /api/actions/report?address=...` returns a title, a description with the wallet's headline figures, an image of the report card, and a button label.
2. `POST` receives the viewer's account and returns a small transaction for them to sign.
3. An `actions.json` file at the site root maps the report URL to the Action, and the routes send the required cross-origin headers.

The transaction has to do something honest. The simplest option is a memo transaction that records the hash of the viewer's own audit onchain, described plainly as "stamp my report". If that feels like a gimmick once built, drop the Blink and share an ordinary link with a preview image instead. The rule is already met without it.

### Trade hand-off to Jupiter

The pre-trade check ends with a button that opens Jupiter with the token pair and size already filled in. The user reviews and signs there, in their own wallet.

- The app never builds, holds or signs a transaction, so it carries none of the risk of a failed swap.
- After the trade, the wallet report picks the swap up and audits it, which shows the full loop in the demo: check, trade, audit.
- Jupiter has offered both link parameters and an embeddable swap widget. I have not checked the current options, so confirm which one exists before building. A plain link is enough.
- Label the button clearly as leaving the site, and state that the estimate is not a quote.

## 10. Testing and validating the numbers

The numbers are validated in three ways before any interface is built: by hand, by known properties, and against a second method. Publish the results on the Method page; showing your checking is itself a differentiator in this track.

### 10.1 Hand-checked set

- Pick 20 real swaps: a mix of DEXes, sizes, and liquid and thin pools, including at least three routed swaps.
- For each, work out the reference price and total cost by hand in a Python/Jupyter notebook under `notebooks/`, from the raw trade records, with every step shown so the owner can check the arithmetic. The notebook is separate from the TypeScript engine, so it is an independent check.
- Save the raw API responses as fixtures and the hand results as expected values.
- The engine must reproduce every expected value to within 0.01 percentage points. These become permanent unit tests.
- **Added 5 Dec 2026:** the first 20 swaps are all on Orca and Raydium CLMM. Once the Meteora and Raydium AMM v4 fee readers work (Phase 3), 5 more swaps are hand-checked the same way, 3 on Meteora and 2 on Raydium AMM v4, so those fee paths are tested too.

### 10.2 Property checks

These hold for any correct implementation and are run across the whole collected dataset.

| Property | Why it should hold |
| --- | --- |
| Median total cost in a liquid pool is close to that pool's fee | Small trades in deep pools pay little more than the fee |
| Median unexplained cost across all trades is near zero | The fit is centred on typical trades by construction |
| Cost rises with size within a pool | Larger trades move the price more |
| Buys and sells in the same pool have similar median cost | A systematic gap means the fee adjustment or the direction logic is wrong |
| Fee plus impact plus unexplained equals total cost for every leg | The split is an identity |

A failed property is a bug in the method, not a finding. Investigate before trusting any output.

### 10.3 Cross-check against a second method

For a sample of 200 legs, compute the reference price both from the prior trade and from the second-level candle. Report how often the two agree within 0.1%. Large disagreement on a pool means that pool's legs should be low confidence. **Applied (owner, 12 Dec 2026):** with 7 of 100 agreeing where the fee is 0.1% or more, a candle reference in such a pool is now low (4.2).

### 10.4 Software tests

- **Unit tests** for each engine module, using the fixtures. Run on every commit in GitHub Actions.
- **Client tests** that parse saved responses from each CoinGecko endpoint, so a changed field name fails loudly.
- **One end-to-end test** that audits a saved wallet from fixtures and compares the full output to a stored result.
- **Edge cases to cover:** a wallet with no swaps, a pool with one trade, a leg with an empty pool fee, a transaction with three legs, two legs in the same pool in one transaction, and string amounts with 18 or more digits.

**The execution index (owner, 11 Dec 2026).** The index rules, figures and their display are recorded in 4.9 ("Index rules", "Index figures", "Index rule for the oversize median") and frozen on 11 Dec 2026. The property "median unexplained cost across all trades is near zero" (above) holds on the index: about 10⁻⁶ percentage points overall per day, 4 to 10 Dec 2026.

**Phase 5 results (12 Dec 2026).** Published in `docs/VALIDATION.md` (screen 15 reads `src/data/published/validation.json`); raw results in `docs/validation/phase5-2026-12-12.json`, from `.github/workflows/phase5.yml` run 48974594215 over 5 to 11 Dec. Pass criteria were committed (cbdc545) before the run was read; SPEC 10.2 gives no tolerances, so they are lane A's and open to the owner. Hand-checked set 27 of 27; properties 4 of 5 (cost rising with size fails on the stated test, investigated: the failing pools are flat at the fee); cross-check 111 of 185 within 0.1% (108 of 109 where the fee is under 0.1%, 3 of 76 at 0.1% and over: a candle's close includes the fee); fee convention open on one thin pool (GP / GLDx), reported to the owner; peer gap from exact costs and from fee-cancelled ratios identical on 1,868 trades; 1-hour and 6-hour oversize medians choose the same reference on 95.2% of 3,925 trades.

**Phase 5 rerun after the transfer-fee fix (12 Dec 2026, evening).** The GP / GLDx fee convention finding was rerun on isolated blocks (the pool's only trades in the block are one small buy and one small sell; rule committed in 89c2311 before the run, in `scripts/phase5.ts`'s header: within 10% of the fee-only gap over at least 20 blocks). It failed again (41 blocks, 3.09 pp after the pool fee), and the root cause was found: GP is a Token-2022 token with a 3% transfer fee, and the pool fee plus one transfer fee a round trip leaves −0.0011 pp (all blocks) and 0.0017 pp (isolated). Fix (owner): a pool with a transfer-fee token is "Not judged: pool fee unverified" (4.4); six tracked pools are affected. Pass criteria unchanged. The published results now come from run 48985080056 (`docs/validation/phase5-2026-12-12-transfer-fee.json`; the first run's raw results stay in `phase5-2026-12-12.json`): hand-checked 27 of 27; properties 4 of 5, cost rising with size still a Fail (44 of 75 pools; owner: stays a published Fail with its explanation; where cost moves by more than 0.01 pp it rises in 32 of 34); cross-check 87 of 180 within 0.1% (80 of 80 where the fee is under 0.1%, 7 of 100 at 0.1% and over; the 200 legs are drawn from the latest saved audits, which the benchmark renewed); fee convention 4 of 5 pass on all and on isolated blocks, GP / GLDx fails with its cause shown; peer gap identical both ways on 1,810 trades; 1-hour and 6-hour medians agree on 96.0% of 3,682. Grade cut-offs (owner, 12 Dec): keep the fixed bands. Benchmark on the deployed fix (run 48983465108, the 11 Dec set of 12 wallets, `docs/validation/benchmark-2026-12-12.json`): 982 legs found, 540 fully judged (55.0%), 311 judged against peers (31.7%), 86.7% together, 1 failed; 17 legs in 3 wallets are "Not judged: pool fee unverified".

**Phase 5 rerun on method version 2 (12 Dec 2026, night).** After the candle rule (4.2) and the method version (7.7), every saved audit was re-run on the deployed site: the 12 benchmark wallets by `benchmark.yml` (run 48999964339, and 49001378157 for the one saved minutes before), the other 6 by `refresh-audits.yml` (run 49003190166), so all 18 latest audits are version 2. Phase 5 rerun 49003551007 (`docs/validation/phase5-2026-12-12-v2.json`) is what `validation.json` and `docs/VALIDATION.md` now publish. Pass criteria unchanged. Hand-checked 27 of 27; properties 4 of 5 (cost with size 44 of 75, unchanged; the index trades do not depend on saved audits); fee convention 4 of 5, GP / GLDx failing with its cause shown; peer gap identical both ways on 1,862; same reference with the 1-hour and 6-hour medians on 95.4% of 3,682. Cross-check 73 of 182 within 0.1%: 67 of 67 where the fee is under 0.1%, 6 of 115 at 0.1% and over (a new seeded sample of 200 from the renewed audits; the split is `CANDLE_HIGH_FEE_PCT`). Of 1,180 audited legs, 473 are low; 328 of them got a peer verdict ("Judged against peers": 51 cheaper, 239 in line, 38 costlier). Reasons for the low legs, a leg may have several: no impact estimate 436, pool fee unknown 398, fewer than 5 trades in the hour before 34, no recent price 31, pool fee unverified 13, candle in a high-fee pool 7. Grade shares of the 707 judged audited legs: A 90.9%, B 5.0%, C 1.7%, D 1.4%, F 1.0%.

### 10.5 What to publish

- The hand-checked set as a table in the repo, with transaction links.
- The property results and the agreement rate from the cross-check, with the date computed.
- The share of legs at each confidence level across the dataset.

## 11. Deployment, cost and operations

The whole system can run on free tiers for the hackathon period. I have not checked each provider's current limits, so confirm them on day 1, especially for scheduled jobs.

| Part | Suggested host | To confirm |
| --- | --- | --- |
| Web app and API routes | Vercel | Function time limit; an audit of an uncached wallet may need 30 to 60 seconds |
| Collector schedule | GitHub Actions scheduled workflow or an external cron service calling `/api/collect` | Vercel's free plan may not allow 5-minute cron jobs |
| Database | Neon or Supabase Postgres | Storage limit; estimate below |
| Solana RPC | Helius free tier | Request allowance for block lookups |
| Error tracking | Sentry free tier, or structured logs only | Optional |

### Storage estimate

A trade row is roughly 200 bytes with indexes. If 150 pools average 2,000 trades a day, that is 300,000 rows and about 60 MB a day, or roughly 1.6 GB over a 14-day backfill plus 13 days of collection. That may exceed a free database tier. If it does, track fewer pools or keep only the columns the engine needs. Measure the real row rate on day 2 before committing to the pool list.

### Environment variables

```text
COINGECKO_API_KEY=
DATABASE_URL=
SOLANA_RPC_URL=
COLLECT_SECRET=
NEXT_PUBLIC_SITE_URL=
```

Only `NEXT_PUBLIC_SITE_URL` may reach the browser. Add a pre-commit secret scanner such as gitleaks; a leaked key disqualifies the entry.

### Protecting the live site

- Limit `/api/audit` to a few requests a minute per IP address, since each uncached audit spends API calls. **Built 10 Dec 2026 (owner's plan):** a connection may start 3 new audits a minute (`AUDIT_STARTS_PER_MINUTE` in `src/data/jobs.ts`); a saved audit and joining a wallet's running audit do not count, so reports already opened still load. Over the limit: 429 `rate_limited` with `retryAfter` and a `Retry-After` header (screen 18). The connection is keyed by an HMAC of its IP address under a server secret (`src/lib/client-key.ts`, `audit_jobs.client`); the address itself is never stored.
- Cap an audit at the 100 most recent legs (owner, 9 Dec 2026). The page says "100 most recent swaps" and flags when the wallet has more in the window (`notices.moreSwaps`).
- If the day's call counter passes a set threshold, serve saved audits only and show a notice. **Built 10 Dec 2026:** the threshold is 25,000 recorded calls in the UTC day, all sources (`DAILY_CALL_THRESHOLD`; about 458,000 calls were left for 21 days, some 21,800 a day, and the collector uses about 5,000). Past it no audit starts: the wallet's last saved audit, whatever its age, is served with `notices.savedOnly: true` (the page names its date), or 503 `upstream_unavailable` when none is saved (screen 17). `/api/health` reports `calls.savedOnly` and warns.
- **Screen 17's wording by cause (owner, 13 Dec 2026).** The data provider failed (a job poll answers status "failed" with `error.error` "upstream_unavailable", set only on a CoinGecko error): "Live trade data is not reachable right now", as before. Our own request failed (`/api/audit` answered anything but a valid 200 or 202, a job failed with "internal", a poll answered non-200, or polls kept failing): "We couldn't load new trades just now." as the heading, then "Nothing is wrong with your wallet. You're seeing the last saved audit."; the last sentence only when a saved audit is shown (approved by the owner, 13 Dec 2026). The start route's 503 in saved-only mode shows its own message ("New audits are paused until midnight UTC …"). 429 is still screen 18.
- A `/api/health` route reports the collector's last successful run, so a stalled collector is noticed the same day.

### After the hackathon

The complimentary key ends on 31 Dec 2026. The 4th and 5th place prize is a one-year Analyst plan, which this design runs on. The 1st to 3rd place prize is a one-year Lite plan, which the CoinGecko docs list among the plans that include the Analyst-and-above endpoints. Without a prize, continuing means paying for a plan or reducing the product to what a lower plan allows.

## 12. Build schedule

The plan puts the maths first, the interface second and the extras last, and it submits a day early. The deadline is 15 Dec 2026, 23:59 UTC (confirmed by the owner).

| Dates (Dec 2026) | Phase |
| --- | --- |
| 2 to 3 | Verify data, start collector |
| 4 to 7 | Cost engine and tests |
| 8 to 12 | Two lanes in parallel: API, jobs and validation (lane A); interface, desktop and mobile together (lane B); then the five flagged extras |
| 13 | Freeze, flags set, README |
| 14 | Video and submit |
| 15 | Spare day; deadline 23:59 UTC |

The first two days decide whether the method works. Nothing after them should start until the hand-checked swaps pass.

**Owner's decisions, 8 Dec 2026.**

- **No phase is cut.** Everything in `docs/BUILD_CHECKLIST.md` is built; nothing half-built may be visible at submission.
- **Desktop and mobile together.** Each desktop screen is built with its mobile version in Phase 6, responsive from the start. Mobile screens M1 to M15 and the mobile versions of the undrawn states are still required.
- **Extras behind flags**, in the order Jupiter hand-off, probable sandwich flag, CSV export, best-pool comparison, Blink (section 3). On 13 Dec any that is not fully working and tested stays off.
- **Priority fee and Jito tip** are built in Phase 6 with the swap evidence page, from the `park/network-fees` branch (section 4.10).
- **Two lanes** in git worktrees on separate branches: lane A (`lane-a`, `~/quibble-api`) closes Phase 3 (`audit.ts`, the engine-import test, unit tests confirmed in CI, the hourly pool-fit job) and does Phase 4 (API) and Phase 5 (validation); lane B (`lane-b`, `~/quibble-ui`) does Phases 6 and 7 against the response shapes in section 7.5 (`src/types/api.ts`), using lane A's real saved responses until its routes land. Both merge to `main` once a day, only with every check passing. The day-by-day plan, file ownership and merge rules are in `docs/LANES.md`.
- **Collector trigger.** An Upstash QStash schedule starts the `collect` workflow every 15 minutes (corrected 13 Dec 2026 by the owner: this line said cron-job.org, the trigger planned on 8 Dec) through GitHub's `workflow_dispatch` API, with a fine-grained token the owner creates and keeps (this repository only, Actions read and write, expiring 31 Dec 2026). Steps in `docs/COLLECTOR.md`.

### 2 to 3 Dec: verify data and start the collector

- [ ] Submit the Analyst key form (closes Dec 12, 2026)
- [ ] Call every endpoint in section 5 with the real key and save the responses as fixtures
- [ ] Confirm wallet trades works for Solana; if not, switch ingestion to Helius
- [ ] Hand-check 20 swaps in a notebook (section 10.1)
- [ ] Create the repo, database and schema
- [ ] Choose the tracked pools and start the collector with its backfill
- [ ] Ask in the builders Telegram whether a separate index entry in Analytics would count as a different project

### 4 to 7 Dec: cost engine and tests

- [ ] Reference price, total cost and fee logic, passing the hand-checked set
- [ ] Impact fit and the hourly fit job
- [ ] Peer group, rank, confidence and grade
- [ ] `/api/audit` returning a full report for a real wallet
- [ ] Property checks run on the collected data (section 10.2)
- [ ] Unit tests running in GitHub Actions

### 8 to 15 Dec: two lanes, freeze, submit

The day-by-day plan for both lanes is in `docs/LANES.md` (rewritten 8 Dec 2026 to fit every phase). In short:

- **8 Dec.** Lane A: `audit.ts`, engine-import test, unit tests in CI, hourly pool-fit job, first real audit responses saved for lane B. Lane B: theme, fonts, logo, shared parts, loader, the swap transition.
- **9 Dec.** Lane A: `/api/audit` with caching, typed errors, the 100-leg cap and rate limit; daily index job and backfill; `/api/index`, `/api/pretrade`. Lane B: home, connect wallet, audit in progress, wallet report and their mobile versions and skeletons.
- **10 Dec.** Lane A: `/api/swap-fees`; Phase 5 property checks and validation; first deploy. Lane B: swap evidence with priority fee and tip, share dialog and card, states 16 to 19, all with mobile versions.
- **11 Dec.** Lane A: API side of the five extras, in order, behind flags; grade cut-off study for the owner; sample-wallet candidates. Lane B: index, pre-trade check, Jupiter hand-off and CSV button behind flags, with mobile versions.
- **12 Dec.** Lane A: published validation (10.5), three sample wallets saved, index headline figures, production checks. Lane B: method and validation pages, plain-language findings, sandwich evidence, best-pool and Blink behind flags, motion, phone-width pass.
- **13 Dec: freeze.** No new features. Each flag on only if its feature works and its tests pass. README with setup, the two required sections and screenshots; fresh-clone test; attribution and placeholder sweep; every route checked for a skeleton.
- **14 Dec.** Record the 3-minute video, submit on Superteam Earn, open the live link, repo and video in a private window to confirm all three are public.
- **15 Dec.** Spare day. Deadline 23:59 UTC.

### If behind

Nothing is cut (owner, 8 Dec 2026). An extra that is not fully working and tested on 13 Dec stays behind its flag, switched off. The hand-checked tests, the confidence flags and the Method page are never dropped.

## 13. Risks and open questions

The largest risk is that the reference price is too noisy in thin pools to support a per-swap verdict. The confidence flags are the answer: the product reports fewer swaps honestly instead of all swaps doubtfully.

| Risk | Likelihood | What to do |
| --- | --- | --- |
| Reference price too noisy for thin pools | High for the thinnest pools | Low-confidence flag; exclude from totals; publish the coverage rate |
| Wallet trades endpoint does not cover Solana | Unknown until tested | Helius ingestion as in the original spec; CoinGecko still supplies all pricing and peer data |
| Call allowance of 500,000 runs out | Medium if the collector is not budgeted | Tiered polling, a daily counter, and saved audits when near the limit |
| Database free tier too small | Medium | Measure row rate on day 2; reduce pools or columns |
| Another team ships the same idea with a nicer interface | Medium | Compete on verified numbers, the peer benchmark and the index, which are hard to copy in two weeks |
| Pool fee missing for many pools | Medium | Fallback order in 4.4; legs with unknown fee are low confidence |
| Sandwich flag gives false positives | Medium | Three strict conditions, order confirmed by RPC, wording "probable"; drop the feature if it cannot be validated |
| Solo build alongside a job | High | The cut order in section 12; freeze on 13 Dec |
| Pre-trade check resembles another entry | Low | A public entry in the AI Agents track checks a quote before a trade. This build differs by using realised costs from past trades, and it is a secondary feature here |

### Open questions

Answers below were checked with real calls on 3 Dec 2026; the saved responses are in `tests/fixtures/coingecko/`.

- [x] Does wallet trades return Solana swaps, and one row per pool leg for routed swaps?
  **Yes to both.** `/networks/solana/wallets/{address}/trades` returns Solana swaps (`wallet-trades.json`: 195 rows, 138 transactions). Each row carries `pool_address` and `pool_dex`. A routed swap appears as one row per pool leg under the same `tx_hash`: 48 of the 138 transactions have two or three rows, each in a different pool. The fourth segment of the trade `id` (`solana_{block}_{tx}_{n}_{unix}`) is an index inside the transaction and gives leg order. Each row has `is_anomalous`. No Helius ingestion module is needed.
- [x] Does trades-by-range return trades in a stable order, and how are several trades in one transaction represented?
  **Newest first, by descending block number** in every sample, with cursor paging (`meta.next_cursor`, `null` on the last page). `from` and `to` accept UNIX seconds. Over the same 70-second window, 292 of the 300 trades from the rolling feed also came back from the range endpoint, which returned a further page by cursor; the other eight fall at the window edge. Several trades in one transaction are separate rows with the same `tx_hash` and a different index in the `id`; the pair key in SPEC 7.2 still holds. Rows inside one block carry no position in the block.
- [x] How far back does trades-by-range reach for Solana pools?
  **At least 120 days** for the Orca SOL/USDC pool (`pool-trades-range-120d.json`; that pool was created 1 May 2026). Each request is still limited to a 30-day window.
- [x] How often is `pool_fee_percentage` empty across the tracked pools?
  The tracked list is not chosen yet (Phase 2), so this was measured on a sample: the 20 busiest Solana pools from megafilter plus the 20 top SOL pools, 37 distinct (`pool-fee-sample.json`). **The fee was empty for 35 of 37.** The two that had it were Raydium CLMM pools whose name also carries the tier ("SOL / USDC 0.01%"). Every Orca, Meteora, PumpSwap, Raydium AMM and PancakeSwap pool in the sample had no fee. Megafilter and top-pools have no fee field at all. Re-measure on the tracked list in Phase 2.
  **Re-measured on the tracked list, 5 Dec 2026** (`data/pool-selection/fee-coverage.json`, one pool record per tracked pool): **the fee was empty for 89 of 90 tracked pools.** The one exception, a Raydium CLMM pool ("VCHF / USDC 0.05%"), also carries its tier in the name. By DEX: Orca 20 of 20 empty, Meteora 45 of 45, Meteora DAMM v2 3 of 3, Raydium 7 of 7, Raydium CLMM 14 of 15. So in practice every fee comes from the on-chain readers (4.4 source 3, and the Raydium AMM v4 and CPMM reads), and the Meteora base-fee reader covers half the tracked list.
- Further finding: several "top pools" for SOL report reserves above USD 2 billion with fewer than 300 traders a day (for example `8cMgHPCdGTUxRgxtbBWss47dVK7Qeqi6F6Y4sPmDkatZ`). Reserve alone cannot be used to choose tracked pools or liquidity tiers.
- Further finding (4 Dec 2026): CoinGecko's dex id `raydium` covers two programs. Of five `raydium` pools read on chain, three are AMM v4 (`675kPX9…`, swap fee 25/10000 in the pool account) and two are CPMM (`CPMMoo8…`, fee set per config). A per-DEX default keyed on the dex id alone would be wrong for CPMM pools (`tests/fixtures/onchain/raydium-amm-v4-fees.json`).
- Further finding (6 Dec 2026): **the Meteora base-fee reader works** (`src/data/meteora-fee.ts`, `scripts/onchain-fees.ts`, raw accounts in `tests/fixtures/onchain/meteora-pools.json`), finished inside its one-day timebox. All 47 tracked `meteora` pools are DLMM (`LBUZKhR…`): base fee = base_factor × bin_step × 10 × 10^base_fee_power_factor ÷ 1e9, from Meteora's IDL and SDK; every one has the variable fee switched on, so every DLMM fee is stored as "at least". Both `meteora-damm-v2` pools (`cpamdpZ…`) have a flat base fee (1% and 2%, period frequency 0); one has the dynamic fee on ("at least"). DAMM v2 pools with a running fee schedule or a market-cap scheduler are not read and stay "pool fee unknown". All 49 tracked Meteora fees were stored on 6 Dec with `feeSource: 'onchain'`.
- Further finding (4 Dec 2026): some Orca Whirlpools use adaptive fees. In those, `fee_tier_index_seed` differs from `tick_spacing` and the stored `fee_rate` is only the base fee (2 of 13 Orca pools read so far). The hand-check notebook flags them.
- [x] What is the exact submission deadline hour on 15 Dec? **15 Dec 2026, 23:59 UTC** (owner, 4 Dec 2026).
- [x] Would the organisers treat a separate index entry in the Analytics track as a different project? **Not pursued.** One entry only, in the Trading track (owner, 4 Dec 2026).
- [ ] Which scheduler will run the collector every 5 minutes on a free tier? **Until deployment the collector runs locally;** the production scheduler is chosen in Phase 8.

### A note on expectations

This design gives a strong entry, not a guaranteed prize. Only three places in the track pay cash, and the field is unknown. The part within your control is that every number shown can be checked by a judge in under a minute.

## 14. Submission checklist

The entry is complete when each item below is true and has been checked in a private browser window.

- [ ] Live site loads, and each sample wallet opens a full report in one click
- [ ] A pasted wallet address that is not a sample returns a report
- [ ] Public GitHub repo, with commit history starting on or after 1 Dec 2026
- [ ] README: what it is, setup steps, `.env.example` with names only
- [ ] README section "How CoinGecko API is used", naming each endpoint and what it feeds
- [ ] README section "How Solana is used"
- [ ] Two to four screenshots or GIFs in the README
- [ ] Demo video of 3 minutes or less, public on YouTube, Loom or X
- [ ] CoinGecko attribution wherever data is shown, following their attribution guide
- [ ] No API key anywhere in the repo history
- [ ] Method page and validation results published
- [ ] Submitted on the Trading track listing, and in no other track

### Video outline

| Time | Content |
| --- | --- |
| 0:00 to 0:25 | One finding from the index, with its trade count. Then the question: what did your swaps really cost? |
| 0:25 to 1:30 | Audit a sample wallet. Open one swap and walk through fee, expected impact, unexplained cost and peer rank. Click through to the reference trade |
| 1:30 to 2:10 | The index, then the pre-trade check on a long-tail token |
| 2:10 to 2:40 | How the numbers were validated: hand-checked swaps, property checks, coverage rate |
| 2:40 to 3:00 | Which CoinGecko endpoints power it, how Solana is used, and the live link |

## Sources

Read on 2 Dec 2026.

- [Long Tail: Trading & Financial Markets listing](https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data)
- [Long Tail: Analytics, Data & Media listing](https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data)
- [CoinGecko API endpoint overview](https://docs.coingecko.com/reference/endpoint-overview)
- [Trades by wallet address](https://docs.coingecko.com/reference/wallet-trades)
- [Pool trades by time range](https://docs.coingecko.com/reference/pool-trades-contract-address-range)
- [Pool trades](https://docs.coingecko.com/reference/pool-trades-contract-address)
- [Pool OHLCV](https://docs.coingecko.com/reference/pool-ohlcv-contract-address)
- [Specific pool data](https://docs.coingecko.com/reference/pool-address)
- [Top pools by token address](https://docs.coingecko.com/reference/top-pools-contract-address)
- [QuoteGuard, a public entry in the AI Agents track](https://glama.ai/mcp/servers/GBMRAFLI/quoteguard-solana)
- [Original specification: Solana Execution-Quality Reporter](https://docs.google.com/document/d/1xML4e0msVNAgVE33GOiCY7UjPZQbBNxEbIgKZR6qM44/edit)

The list of other public entries in section 1 comes from search result titles only; I did not open those repositories.

Design sources, read on 3 Dec 2026: the [CoinGecko brand guidelines](https://brand.coingecko.com/llms-full.txt), the [CoinGecko attribution guide](https://brand.coingecko.com/resources/attribution-guide), the [DESIGN.md format specification](https://raw.githubusercontent.com/google-labs-code/design.md/main/docs/spec.md), and a [third-party description of Linear's interface](https://cdn.jsdelivr.net/npm/oh-my-opencode@4.18.2/dist/skills/frontend/references/design/linear.app.md), which is not Linear's own guide.
