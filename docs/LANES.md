# Two lanes, 8 to 15 Dec 2026

Decided by the owner on 8 Dec 2026: no phase is cut. Two Claude Code sessions work in parallel, each in its own git worktree on its own branch, and both merge to `main` once a day, only with every check passing. Every Phase 9 extra is built behind a flag in `src/config/features.ts`; on 13 Dec any extra that is not fully working and tested stays off, so nothing half-built is visible at submission.

| | Lane A: engine, API, validation | Lane B: interface |
| --- | --- | --- |
| Folder | `~/quibble-api` | `~/quibble-ui` |
| Branch | `lane-a` | `lane-b` |
| Phases | 3 close-out, 4, 5, the hourly and daily jobs, the API side of 9 | 6 and 7 together (each desktop screen and its mobile version built at once, responsive from the start), the interface side of 9 |
| Owns | `src/engine/`, `src/data/`, `src/app/api/`, `scripts/`, `tests/engine/`, `tests/data/`, `tests/fixtures/` (except `ui/`), `notebooks/`, `.github/`, `docs/SPEC.md` | `src/app/` pages and layout (not `api/`), `src/components/`, `src/app/globals.css`, `public/`, `tests/ui/` |
| Shared, change with care | `src/types/api.ts` (the contract): lane A changes it, in its own commit, merged to `main` before anything depends on it | `package.json` and `package-lock.json`: lane B adds the interface libraries (Recharts, wallet adapter, motion). Lane A adds none without saying so in its commit |

`~/quibble` stays on `main`. It is where the daily merge happens and where the local collector cron runs from (`scripts/collect-cron.sh`).

`docs/BUILD_CHECKLIST.md` is shared: each lane ticks only its own items, and a merge keeps both lanes' ticks.

## Lane A status (13 Dec 2026, morning)

Kept current so nothing is lost between sessions. Owner's decisions are dated in SPEC; this is where lane A stands.

**Done and live** (https://quibble-rho.vercel.app, main 8140c36 or later; lane-a 5da8af9 adds the 12 live fixtures):
- Everything from 12 Dec: audits as background jobs, method version 2 (candle rule, failed legs, transfer-fee pools unverified), Phase 5 published (validation.json, docs/VALIDATION.md), README, fresh-clone workflow, samples (82ureU "Mostly low-cost swaps", CGMeSH "Typical swaps", 812AJc "Costlier swaps").
- docs/STUDY.md from scripts/study.ts (db-report run 49031039845). Owner: keep it exactly as published.
- Wallet grade: `summary.walletGrade/walletGradePct/walletGradeSwaps` (SPEC 4.7), on every served audit; samples A, A, D.
- Pre-trade "Not estimated: few trades this size" (SPEC 4.9): fewer than 5 fit trades at ≥ half the size asked; pre-trade only.
- Any-token pre-trade (SPEC 4.9 "Any token", `src/data/pretrade-fetch.ts`), flag `anyTokenPretrade` ON since 13 Dec (owner). Top 3 base pools, fees as an audit reads them, 24 h of trades capped at 10 pages (3,000 trades) per pool, 15-minute per-instance cache, 3 fetches a minute per connection, daily threshold, calls counted as "pretrade"; CoinGecko 404 = no pool. Fixtures: pretrade-untracked-{fee,nofee}.json (run 49043733092), pretrade-busy-sol-4k-buy.json, pretrade-live-*.json (12 tokens, run 49071147408: all under 10 s, 125 calls).
- Build: no "whole project" tracing warnings (static JSON imports); every /dev route 404 in production (`src/app/dev/layout.tsx`).
- Tools: scripts/pretrade-history.ts, pretrade-points.ts, untracked-candidates.ts (db-report), pretrade-fixture.yml, pretrade-live-check.yml (timing + calls from the ledger).

**Done 13 Dec, morning (owner, time-box 14:00):** capped fetched pools get one extra page of trades over half the asked size (`trade_volume_in_usd_greater_than`, documented), the 8 most recent added with their 5-minute references; `largeTradesAdded` in the contract (SPEC 4.9). Live on main 82fc7fa. Before/after runs 49073456821 / 49074279154: only WETH's Orca pools were capped; WETH/SOL gained 8 trades (estimate barely moved), WETH/USDC had none over $500 in the rest of the day. TRUMP's "not estimated" pools are complete (all 24 h fetched), so the extra page cannot apply. SOL's ~4 s is steady across four back-to-back requests at uncached sizes (4.7, 4.6, 3.7, 4.5 s): not a cold start. Fixtures pretrade-live-weth-large-{1000,10000}-buy.json.

**Known issues:** this PC cannot reach the live site or the database at times: check the site and the database through GitHub Actions (fixtures.yml, pretrade-live-check.yml, db-report.yml). Merges to main follow the gated procedure (full suite and next build on the merged result, gitleaks, then push).

## Lane B status (12 Dec 2026, afternoon)

**Done and on main** (2c7cbc6, CI green, deployed):

- Screens 01 to 09 with M1 to M7, the states 16 to 19, skeletons 20 to 23 and M14, M15, as ticked in `docs/BUILD_CHECKLIST.md`.
- 05 and M4: plain-language findings from the owner's fixed templates (SPEC 3), with the 12 Dec rule: size and routing in bp, hidden when the two groups differ by less than 1.0 bp as displayed. "Judged against peers" on 05, M4, M5: the judged share as two lines plus a total, the verdict pill with its gap instead of a grade, a filter chip; never in grade counts or unexplained totals.
- 06: the peer table from `GET /api/audit/peers`, paged 25 rows a side around the swap.
- Share image (`/r/[address]/card`, 1200 × 630) and "Download as an image".
- 10 and M8 at **`/costs`** (moved from `/index`, which Next.js serves as the home route): figures in bp led by median total cost, the unexplained median, p90 and share graded C or worse, pools, high-confidence share, the tracked-tokens table; the owner's title and subtitle, and the Method page's index sentence. Tab title "What swaps really cost · quibble" (on lane-b, next push).
- CI fix on main (12 Dec): the index test counts groups with trades from the fixture; a zero-trade group is covered by lane A's real 10 Dec rows (`tests/fixtures/ui/index-zero-trade-group.json`).

**Done since (on lane-b):** 15 at `/method/validation` from the published Phase 5 run (fails shown as published), linked from 10, M8 and 14; `/sitemap.xml` and `/robots.txt` (owner, 12 Dec; wallet reports, `/api/` and `/dev/` kept out of crawling). 11, 12, M9 and M10 at `/check` and `/check/[mint]`, to the owner's 12 Dec answers, now recorded in SPEC 4.9 ("Screen 12 display"); the index's token rows open their check.

**Open questions and waiting:**

- 15 reads the fee-convention check from `docs/validation/phase5-2026-12-12.json` (not in `validation.json`): if Phase 5 is rerun under a new file name, point `src/components/validation-data.ts` at it, or add the check to `validation.json`.
- Screen 11's drawing says untracked tokens can still be checked; the route answers 404 for them, so the screen will say only tracked tokens can be checked.
- The Jupiter hand-off flag is off, so 12 shows no "Trade on Jupiter" buttons until 13 is built and the flag is on.

**Next steps (12 Dec, evening):** phone-width check done (every screen at 390 and 360 px); 17 now shows the last saved audit. Left for lane B before the freeze: see the owner's list in the session; the checklist notes each item.

**12 Dec, late evening:** CSV export built and on (`csvExport`). The swap transition never ran before tonight: the view-transition boundary sat inside the shells' `<div>`; now outermost in `AppShell`/`PublicShell`, confirmed in Playwright on the production build (desktop and phone, normal and reduced motion). Reduced motion now stops the loading loops and fades the route change in 140ms. Jupiter hand-off not built: no documented prefill link; owner to decide. Note for both lanes: run `npx next build` before pushing a new route (efae818 broke Vercel deploys until 58a2c94).

**12 Dec, night (lane B):** Home 01/M1 has its drawn blocks from real data: the "Costlier swaps" sample's saved audit in the hero card (green when negative), the Solscan sticker (every leg's evidence links its transaction, tested), "Sample report" in the header, the index band (median total cost in bp) and the three sample cards; "Open a sample report" also on 02, 16 and 18. /costs: Liquidity column with snapshot time; groups under 20 trades hidden. /check: templates 1 and 2 merge when they name the same pool (SOL $1,000); the check's skeleton replaces the token list on the click. /method: Judged against peers, every Not judged reason, transfer-fee and PumpSwap note, fixed bands. /method/validation: grades, peer-gap and reference-window checks, peer verdicts on low legs. Screen sweep on the samples' saved audits (mocked `/api/audit*`, no audit started): open items are listed for the owner, chiefly the phone fixed actions (`mfoot`) and hidden tab bar on M3, M6 and M10, which are not built.

**Working notes:** this machine cannot reach the database or the deployed site (connection time-outs), so screens are checked through development-only pages fed by saved fixtures (`/dev/index`), and report pages only with `/api/audit*` answered from a saved audit. Never open `/wallet/<address>` unmocked on the dev server: it starts a live audit.

## The contract between the lanes

- **Shapes.** `src/types/api.ts` holds a Zod schema for every API response (SPEC 7.4, 7.5). Lane A's routes parse their output with them; lane B's pages import the inferred types. A low-confidence leg cannot carry an unexplained cost or a grade: the schema rejects it (hard rule 3).
- **Fixtures.** Lane B builds against real responses saved by lane A under `tests/fixtures/api/`, made by running the real engine on real wallets from the collected data. Lane B never writes a figure into a fixture or a component by hand (hard rule 2). Until a fixture lands, lane B builds the parts that need no data: theme, fonts, logo, shared parts, motion, skeletons, empty and error states.
- **Figures in the drawn screens** (`design/screens/`) are illustrative and must never reach the site.

## Contract changes

- **9 Dec 2026 (owner's decisions): the audit is a background job, and the cap is "100 most recent swaps".**
  - `GET /api/audit?address=…` returns `AuditStartResponse`: `{ kind: "saved", audit }` for a saved audit newer than 10 minutes (render screen 05 at once), or `{ kind: "job", jobId }`.
  - Poll `GET /api/audit/jobs/{jobId}` (about once a second) for `AuditJob`. Screen 04: the live count is `legsDone` / `legsFound`; the steps follow `step` (`find_swaps`, `load_trades` with `pools`, `measure`, `rank`); rows fill in from `legs`. On `status: "done"` show `audit` (screen 05); on `"failed"` go to screen 17, or 18 when `error.error` is `rate_limited`.
  - `AuditResponse.notices`: `cappedAt` and `legsFound` are gone. `legCap` (100) and `moreSwaps` replace them: when `moreSwaps` is true, say the report covers the 100 most recent swaps. The cap counts legs and never splits a transaction.
  - Fixtures of both shapes land under `tests/fixtures/api/` from the deployed host.

- **12 Dec 2026, late night: lane-b 041f106 merged.** The GeckoTerminal credit under the main data block is live: main 27df3c9 deployed. On the merged tree, lint, 1,025 tests (75 files), next build and gitleaks passed, each gated on its own exit code; there were no conflicts. lane-a is synced with main. (Sent as a message too; delivery timed out.)
- **12 Dec 2026, night: samples re-picked by what the report measures (owner).** The previous "Costlier swaps" sample totalled −$0.03. Rule (SPEC "Sample wallets"): "Mostly low-cost swaps" = lowest unexplained USD over judged volume; "Costlier swaps" = clearly positive unexplained total, at least 2 swaps graded C or worse, highest share of graded swaps at C or worse; "Mixed costs" = the middle of the wallets with judged swaps by unexplained USD over judged volume (tie: more judged legs). Over all 19 latest saved audits (method version 2; `scripts/sample-stats.ts` in `db-report.yml`, run 49011628460):

  | Wallet | Judged / legs | Judged volume | Unexplained | bp of volume | Graded swaps C or worse |
  | --- | --- | --- | --- | --- | --- |
  | Hv6fAz… | 22 / 98 | $2,558.43 | −$95.09 | −371.7 | 2 of 9 |
  | CQwT1b… | 76 / 99 | $917.44 | −$4.18 | −45.6 | 4 of 29 |
  | G8E2gd… | 63 / 100 | $2,318.82 | −$5.67 | −24.4 | 5 of 45 |
  | B32Urr… | 84 / 99 | $21,779.55 | −$36.02 | −16.5 | 0 of 32 |
  | GHigB1… | 36 / 98 | $151.18 | −$0.22 | −14.7 | 0 of 12 |
  | A2tyVC… | 34 / 100 | $151.66 | −$0.15 | −9.6 | 2 of 15 |
  | CoJqTC… | 20 / 22 | $364.15 | −$0.06 | −1.6 | 0 of 20 |
  | CGMeSH… | 43 / 100 | $872.59 | −$0.03 | −0.3 | 0 of 28 |
  | GW9uMT… | 16 / 33 | $1,032.06 | $0.0001 | 0.001 | 0 of 0 |
  | 4Ki4ZL… | 71 / 99 | $2,887.36 | $0.04 | 0.14 | 0 of 56 |
  | 82ureU… | 100 / 100 | $1.29 | $0.00003 | 0.24 | 0 of 100 |
  | 3v7PzD… | 85 / 100 | $1,761.26 | $0.15 | 0.83 | 1 of 49 |
  | 9HkpNL… | 7 / 32 | $161,037.64 | $25.53 | 1.59 | 0 of 3 |
  | 812AJc… | 50 / 100 | $581.10 | $1.05 | 18.1 | 7 of 19 |

  Five more wallets have saved audits with no swaps in the window. Chosen: **Mostly low-cost swaps Hv6fAz…, Mixed costs CGMeSH…, Costlier swaps 812AJc…** (`SAMPLE_WALLETS`). 812AJc… was the only wallet with a positive total and 2 or more swaps at C or worse, so no new wallets were audited. `tests/fixtures/ui/sample-good.json`, `sample-average.json`, `sample-poor.json` now hold these three audits (`/api/audit/latest`, method version 2, no failed legs). The median unexplained cost stays near zero for every wallet (the impact line is fitted to each pool's typical trade), so the total and the count graded C or worse are what set the samples apart.
- **12 Dec 2026, night: validation republished on method version 2.** All 18 latest saved audits were re-run under version 2 (benchmark, then `refresh-audits.yml` for the 6 others). `validation.json` and `docs/VALIDATION.md` come from Phase 5 run 49003551007 (raw: `docs/validation/phase5-2026-12-12-v2.json`). The new fields are filled: `grades` (bands, the owner's decision, shares: audited legs A 90.9%, B 5.0%, C 1.7%, D 1.4%, F 1.0% of 707), `peerGapCheck` (1,862 of 1,862 same band), `referenceWindowCheck` (3,511 of 3,682 same reference, 95.4%), `confidence.auditedLowWithPeerVerdict` (328 of 473 low legs: 51 cheaper, 239 in line, 38 costlier), `confidence.auditedLowReasons` (low reasons only). Cross-check now 73 of 182 (67 of 67 under 0.1%, 6 of 115 at 0.1% and over), from a new sample. `LOW_ORDER` in `src/components/confidence-reasons.ts` is now exported; the publisher uses it.
- **12 Dec 2026, night: fixtures for the home page (lane B's request).** `tests/fixtures/ui/sample-good.json`, `sample-average.json`, `sample-poor.json`: each sample's `GET /api/audit/latest` body, saved from the deployed site after the version 2 re-audit (`methodVersion: 2`, no failed legs). `tests/fixtures/ui/index-latest.json`: `/api/index?days=7` after tonight's 5 to 11 Dec recompute without the transfer-fee pools. Labels as in `SAMPLE_WALLETS`. New in `validation.json` for 14 and 15: `grades` (bands, shares, the owner's decision), `peerGapCheck`, `referenceWindowCheck`, `crossCheck.highFeePct`, `confidence.auditedLowWithPeerVerdict` and `auditedLowReasons` (filled by tonight's Phase 5 run). SPEC 4.6 now has the full "Not judged" reason list and a "Judged against peers" section. The candle threshold is `CANDLE_HIGH_FEE_PCT` in `src/engine/confidence.ts`; the Method page and the publisher both read it.
- **12 Dec 2026, night: candle rule, method version, sample labels.**
  - **New low reason `candle_high_fee`**, shown as "Not judged: reference from a candle in a high-fee pool" (`REASON_TEXT`: "Reference from a candle in a high-fee pool"). A one-second candle reference in a pool with a fee of 0.1% or more is now low (was above 0.30%). `candle_fee_over_030` stays in the enum so older saved audits still read; nothing new carries it. `CANDLE_MAX_FEE_PCT` is now `CANDLE_HIGH_FEE_PCT` (0.1); the Method page's Low row uses it.
  - **`AuditResponse.methodVersion`** (owner): every audit is stamped with `METHOD_VERSION` (`src/engine/method-version.ts`, now 2). Older saved audits read as 1. `isEarlierMethod(audit)` is true for an older one. `reportNotices` puts "Made with an earlier version of the method." first, and `SharedReport` shows the same line under the address. `/api/audit` re-runs an older audit when a new one may start; when rate limited it serves it as `kind: "saved"`.
  - **Sample labels**: `SAMPLE_WALLETS[].label` replaces `execution`: "Mostly low-cost swaps", "Mixed costs", "Costlier swaps" (owner: describe the swaps, never the person). CGMeSH… replaces 812AJc… as the third.
  - **Answer to lane B (home page):** the samples are `SAMPLE_WALLETS` in `src/config/samples.ts` (`address`, `label`; import it, and use `isSampleWallet` if needed). All three have saved audits, so `/api/audit/latest?address=…` returns them, and `/api/audit` serves them as `kind: "saved"` at any age. An audit from an earlier method version is re-run like any other wallet's; lane A re-audits them tonight under version 2 (benchmark workflow). Link a sample card to `/wallet/<address>`.
  - CI now runs `npx next build` after the tests.
- **12 Dec 2026, late: sample wallets, report notices, `/api/swap-fees` off.**
  - **Sample wallets** (`src/config/samples.ts`, `SAMPLE_WALLETS`: address and `label` (next entry), chosen by wallet peer rank on the 12 Dec saved audits). `/api/audit` always serves a sample's latest saved audit whatever its age, so `/wallet/<sample>` opens at once and is never re-audited on request. For the "Open a sample report" slots (01, 02, 16, 18, M1, M13), link to `/wallet/<address>`. Show the figures from the audit itself, never a label it does not support (SPEC "Sample wallets").
  - **Report notices** (`src/components/report-notices.ts`, used by `WalletReport`'s `Notices`): the saved time of a saved report ("This is the report saved on …"), the cap ("… covers the 100 most recent swaps") when `moreSwaps`, then failed legs; saved-only mode as before. Lane A added these to close checklist items 71 and 146; restyle freely.
  - **`/api/swap-fees` is off for the freeze** (owner: only if quick). The Method page's limits line now says network fees are not shown in this version (it said the evidence page shows them). There is nothing for 06 to show.
- **12 Dec 2026, evening: Phase 5 republished after the transfer-fee fix.** `validation.json` and `docs/VALIDATION.md` come from run 48985080056 (raw: `docs/validation/phase5-2026-12-12-transfer-fee.json`; the first run's file stays). Figures changed: properties 4 of 5 (cost with size 44 of 75, owner: stays a published Fail), cross-check 87 of 180, confidence. `feeConvention` is filled in. To keep main green, lane A switched screen 15 itself (`validation-data.ts`: `conventionRows()` and the new `conventionNotes()` read `feeConvention`; `FeeConvention` shows each failing pool's note with its own bold lead instead of the fixed "Open, reported to the owner:"; the word-for-word test checks `**lead** text` in the write-up). The raw JSON import is gone. Lane B: please pull lane-a before touching these files; the isolated-block columns and `transferFeePools` are there if you want them on 15.
- **12 Dec 2026, evening: new reason `fee_unverified`, screen 15's fee convention, and the deploy fix.**
  - **New low reason `fee_unverified`** (SPEC 4.4, owner): a pool with a Token-2022 transfer-fee token on either side has its fee unverified. Legs are low, shown as "Not judged: pool fee unverified", and get a peer verdict only. Lane A added the label to `REASON_TEXT` ("Pool fee unverified") and put it first after `no_recent_price` in `LOW_ORDER`. Six tracked pools are affected (PURR / HYPE, ALLINU / SOL, Jarvis / STRK, GP / GLDx, MASK / SOL, STONK / KNOTS). They are out of the index and of `/api/pretrade` from the next index run.
  - **Screen 15's fee convention: read it from `validation.json`.** `ValidationResults.feeConvention` holds:
    - `minBlocks` and `isolatedMinBlocks`;
    - `rows[]` (`FeeConventionRow`): all-blocks and isolated-blocks gaps and results, `transferFeeBps`, and the gap after the pool fee and the transfer fee;
    - `notes[]` `{ pool, text }`: each failing pool's note, worded as in `docs/VALIDATION.md` without the bold;
    - `transferFeePools[]`.

    The GP / GLDx "Open, reported to the owner" sentence is replaced: the cause is found (a 3% transfer fee; pool plus transfer fee leaves −0.0011 pp). Lane A made the switch (next entry).
  - **Vercel had failed to deploy main since 33ab44c** (efae818's `/dev/check/[name]` read `params` outside `<Suspense>`, which `next build` rejects). The site stayed on a6cad1c (main at 13:12 UTC) until 15323b5 (15:05 UTC). The fix commit 58a2c94 says 89c2311 by mistake: that was a lane-a preview deploy. Lane A fixed the page as `/dev/skeletons/[name]` does. CI does not run `next build`, so run `npx next build` before pushing anything with a new route.
- **12 Dec 2026: Phase 5 results for screen 15 (and M15).** `src/data/published/validation.json`, typed `ValidationResults` in `src/types/api.ts` (import and parse it; no route). `handChecked` (27 of 27, every row: label, tx hash, by hand %, engine %, match), `properties` (5, each with `pass`, `detail` and `note`: the note is the investigation of a failure, show it under the failed row), `crossCheck` (agreement rate and `byFee`), `confidence` (trades and audited legs). The full write-up is `docs/VALIDATION.md` ("Open the full table in the repo"). Show the run date from `computedAt`. Properties are 4 of 5: show the fail as it is, with its note. The Method page can now add "See the validation".
- **12 Dec 2026, afternoon: answers for lane B.**
  - Two more pre-trade fixtures (fixtures run 48972513061): `pretrade-thin-peaq-20k-buy.json` (PEAQ, $20,000 buy: expected impact 9.79%, above the 1% fee; `typicalUnexplained` null, under 20 trades of $10,000 and over) and `pretrade-busy-sol-10k-sell.json` (SOL, $10,000 sell: $10,000 is in the "$10,000 and over" band, which has under 20 trades in each of the three pools, so all three ranges are null).
  - The site is up: from GitHub at 13:10 UTC `/api/health` answered 200 (collector 86 s before, 97 pools, no warnings). Time-outs from this machine and yours are this machine's network (the owner confirmed live health is fine from outside); check the site through `.github/workflows/fixtures.yml` or the benchmark workflow.
  - Main merged into lane-a (fd78544) after your fast-forward to 2c7cbc6. From now on lane A pushes main only after the full suite passes on the merged result (owner, 12 Dec).
- **12 Dec 2026: `GET /api/pretrade?mint=<base mint>&sizeUsd=<USD>&side=buy|sell` (screens 11, 12, M9, M10).** Contract `PretradeResponse` in `src/types/api.ts`; rules in SPEC 4.9 "Pre-trade check".
  - `pools[]`, most liquid first: `feePct`, `expectedImpactPct` (fee + this = expected cost), `impactSource` (`fit_24h` or `none`), `fitTrades`, `typicalUnexplained { p25, p75, trades }` (null under 20 same-band trades), `tradeCount` (last 24 hours), `reserveUsd`, `reserveAt`, `reserveAgeSeconds`.
  - `liquidity { reserveUsd, snapshotAt, pools }`: the sum over the token's tracked pools; `snapshotAt` is the oldest snapshot in the sum. Null when no pool has a snapshot.
  - `bands[]`: `{ date, band, tradeCount, medianTotalPct }` for each of the last 7 UTC days and size band (`lt100`, `100to1k`, `1kto10k`, `gte10k`), bands under 20 trades left out. This is screen 12's "cost by trade size, all of this token's pools, 7 days": **median total cost** (the owner's choice), in basis points.
  - Errors: 400 `invalid_input`, 404 `not_found` (no tracked pool for the token), 500 `internal`.
  - Screen 11's token list: `/api/index`'s `tokens` now also carry `liquidityUsd` and `liquidityAt` (the token's liquidity now: the sum of its tracked pools' latest `reserve_in_usd`, dated by the oldest snapshot), the same figure as `/api/pretrade`'s `liquidity`.
  - Your question about the database: yes, the same. Since about 07:00 UTC on 12 Dec this machine times out connecting to the database (port 5432), as it often does reaching the site. `/api/health` on your dev server runs on this machine, so it says the same. The deployed site reads the database from Vercel, and the GitHub workflows from GitHub; the fixtures workflow below also saves the deployed `/api/health`.
  - Fixtures: `tests/fixtures/api/pretrade-busy-sol.json` (SOL, 3 pools), `pretrade-thin-peaq.json` (PEAQ, 1 pool), `pretrade-untracked.json` (404), and `index-*-7d.json` refreshed with the token liquidity, saved from the deployed site by `.github/workflows/fixtures.yml`.
- **11 Dec 2026, evening: handoff to lane B (the owner asked for it here instead of session messages).**
  - **`/api/index` figures, new (owner's answers for screen 10).** Each `IndexRow` now also has `medianTotalPct` (the **lead figure**), `p90UnexplainedPct`, `shareCOrWorse` (0 to 1), `highShare` (0 to 1, high-confidence trades over every collected trade in the group) and `pools`. `IndexResponse.tokens` is the **tracked-tokens table**: one row per base token at its latest day in the range, `{ date, mint, symbol, mainDex, pools, tradeCount, medianTotalPct, medianUnexplainedPct, p90UnexplainedPct, shareCOrWorse, highShare }`, busiest first. The index was backfilled for 4 to 10 Dec with the new figures, and `tests/fixtures/api/index-{all,dex,tier,size}-7d.json` were refreshed from it (77 tokens). For 10 Dec overall: median total 23.7 bp, median unexplained about 0.00001 bp, p90 unexplained 0.8 bp, 0.39% graded C or worse, 59.3% high confidence, 94 pools.
  - **Display:** figures in **basis points with one decimal** (bp = percent × 100). Lead each group with the median total cost; show the unexplained part as p90 and the share graded C or worse beside the median. **Validation counts** come from Phase 5 on 12 Dec: hide that block until they exist.
  - **The median unexplained cost is about 10⁻⁶ percentage points** overall per day (4 to 10 Dec), not 0.001 as an earlier draft said: zero by construction (SPEC 10.2). By size band it reaches about −0.06 pp (−6 bp) for $10,000 and over. That is why it is not the lead figure.
  - **Method page sentence (owner):** "The index leads with what trades cost in total. The unexplained part is close to zero at the median by design, because expected impact is fitted to each pool's typical trade, so the index shows how far the costly tail reaches instead: the 90th percentile of unexplained cost and the share of trades graded C or worse."
  - **Your pre-trade questions (screens 11, 12).** (1) `/api/pretrade` with fixtures for one busy and one thin token lands on 12 Dec, after Phase 5. (2) The tracked-tokens rows in `/api/index` (above) carry pools and median figures per token: they can feed screen 11's list. Liquidity per token is not in them: the owner decides whether to add it. (3) A pool's liquidity (`reserve_in_usd`) on screen 12, and (4) "unexplained cost by trade size, all of this token's pools, 7 days", are not in SPEC 4.9: both are with the owner. Leave them out until decided.
- **11 Dec 2026: `GET /api/index` is live** (SPEC 4.9, 7.4), with real responses in `tests/fixtures/api/index-{all,dex,tier,size}-7d.json` (saved from the deployed site, 4 to 10 Dec). `?group=all|dex|tier|size` (default every group) and `?days=1..30` (default 7) return `IndexResponse` `{ range: { from, to }, rows: [{ date, groupType, groupValue, medianUnexplainedPct, tradeCount }] }`, one row per UTC day and group, up to yesterday. Group values: DEX ids (meteora, orca, raydium, raydium-clmm), tiers "1" to "3", size bands "lt100", "100to1k", "1kto10k", "gte10k". A day's median over several days cannot be combined from daily medians: show days, or the latest day, with each figure's `tradeCount`. A new day appears after 01:30 UTC.
- **11 Dec 2026: screen 06's peer table** (owner: a separate table, read on demand). **`GET /api/audit/peers?address=…&createdAt=…&tx=…&order=…`** with the saved audit's `createdAt` and the leg's `txHash` and `order` returns `AuditPeersResponse`: `{ windowMinutes, basis, swapGapPct, swapPosition, peers: [{ timestamp, trader, sizeUsd, totalCostPct, gapPct, position }] }`, the peers the leg's peer verdict used, cheapest first (`position` 1), `trader` shortened ("7xKX…gAsU") or null, `totalCostPct` null when the fee is unknown, `swapPosition` where the swap stands among them. 404 `not_found` when the leg has no peer verdict (no reference trade or under 10 same-side peers). Never in a progress poll; cache freely (a saved audit does not change). Audits saved before this deploy have no tables.
- **11 Dec 2026: PumpSwap fees and a new reason `fee_tier_boundary`** (SPEC 4.4). PumpSwap legs now have a fee (from the swap's own on-chain event) and can be fully judged; `feeSource` is "onchain". New medium reason `fee_tier_boundary`: lane A added its label to `src/components/confidence-reasons.ts` ("Fee tier uncertain near a boundary"); change the wording freely.
- **11 Dec 2026: peer verdict** (SPEC 4.5). New `AuditedLeg.peerVerdict` `{ gapPct, band: "cheaper" | "in_line" | "costlier", peers, windowMinutes, basis, feeMayVary }` or null. A leg whose `confidence` is `low` but has a `peerVerdict` is **"Judged against peers"**: show the band and gap ("Costlier than most peers", "In line with peers", "Cheaper than most peers"), never a grade or unexplained cost, and "fee may vary" when `feeMayVary`. Fully judged legs may carry it too. Summary: `peerJudgedLegs` (judged against peers only; `judgedLegs` stays the fully judged) and `medianPeerGapPct`; show the judged share as fully judged + judged against peers + total. Null before 11 Dec. Per-peer rows for screen 06 come next.
- **11 Dec 2026: summary cost-bar fields, peer-rank counts, and the read-only report route** (owner, 10 Dec). `AuditSummary` gains `totalFeeUsd` and `totalImpactUsd` (Σ over judged legs only; with `totalUnexplainedUsd` they are screen 09's cost bar), `peerRankLegs` (judged legs the wallet peer rank covers, SPEC 4.5 "shown with the number of legs it covers") and `peerRankTrades` (the comparable trades behind it, a trade compared with two legs counted twice). All four are null in audits saved before 11 Dec: show nothing rather than zero. New route **`GET /api/audit/latest?address=…`** returns the wallet's latest saved audit (`AuditResponse`) whatever its age, or 404 `not_found`: use it for `/r/[address]`; it never starts an audit and never uses the rate-limit allowance.
- **10 Dec 2026 (evening): audits continue across runs; new `AuditedLeg.tradeSources`.** A busy wallet's job may now take several function runs (a few minutes each). Nothing changes for the page: keep polling the same job; `status` stays `running`, `step` may go back to `load_trades` at the start of each run, and `legsDone` keeps rising (legs measured in earlier runs stay in `legs`). A time limit never fails a leg any more. New field `tradeSources` on each leg (`"collector" | "earlier_audit" | "fetched"`, empty in audits saved before): show it on the swap's evidence, e.g. "Pool trades: stored by quibble's collector" / "stored from an earlier audit" / "fetched for this audit".
- **10 Dec 2026: new confidence reason `reference_over_60s`** (SPEC 4.2 rule 2b): a medium leg whose reference is a prior trade 61 s to 5 minutes old; show its age from `reference.ageSeconds`. Lane A added its label to `src/components/confidence-reasons.ts` ("Price from a trade 1 to 5 minutes old") so the `Record` over every reason still type-checks; change the wording freely.
- **10 Dec 2026: protecting the live site (SPEC 11).** `GET /api/audit` may now answer **429** `{ error: "rate_limited", message, retryAfter }` with a `Retry-After` header, when one connection starts more than 3 new audits in a minute (screen 18; a saved audit and joining a running audit never count, so "Reports you have already opened still load at once" holds). New field **`AuditResponse.notices.savedOnly`** (boolean, false when absent): true when new audits are paused for the day and this is the wallet's last saved audit, of any age; say so and show `createdAt`. With nothing saved in that mode the route answers **503** `upstream_unavailable` (screen 17).
- **10 Dec 2026: real fixtures are in `tests/fixtures/api/`**, saved from the deployed site (https://quibble-rho.vercel.app) by `scripts/save-api-fixtures.ts`. Each file is `{ _meta: { request, status, savedAt }, body }`, with `body` exactly as the route sent it; `tests/fixtures.test.ts` parses every one against `src/types/api.ts`. Five wallets:

  | Label | Wallet | What it shows |
  | --- | --- | --- |
  | `judged` | B32Urr…GXKA | 100 legs, 56 judged, 30 routed transactions, `moreSwaps: true` (the "100 most recent swaps" notice) |
  | `routed` | GW9uMT…gFY1 | 9 legs in 5 transactions, 4 of them routed; 4 judged, 5 "Not judged" (fee unknown) |
  | `notjudged` | 9HkpNL…8VD1 | 28 legs, 2 judged: mostly "Not judged" rows with their reasons |
  | `somefailed` | 4Ki4ZL…t3w5 | 70 legs found, 25 measured, `legsFailed: 45` (SPEC 8 "Some legs failed": busy pools still loading at the 150 s limit) |
  | `empty` | 3dvuFQ…p7ic | No swaps (screen 16). A freshly generated valid address with no history, not someone's wallet |

  Per wallet: `audit-start-<label>.json` (202, `kind: "job"`), `job-<label>-NN-<status>-<step>.json` (one snapshot per step change, the first with measured legs, and the finished job with its `audit`), and `audit-saved-<label>.json` (the second request within 10 minutes: 200, `kind: "saved"`). No failed-job fixture yet (screens 17, 18): none occurred, and one is not faked.

## Checks and merging

- Before every commit, in the lane's own folder: `npm run lint` (ESLint and type check) and `npm test`. Commit only when both pass. Commit small and often; push the lane branch after each commit. The pre-commit and pre-push hooks run gitleaks; never skip them (`--no-verify`) without asking the owner first.
- CI (`.github/workflows/ci.yml`) runs on every push to every branch.
- **Daily merge**, done from lane A's session at the end of each day: in `~/quibble`, merge `lane-a`, run lint and tests, push; then merge `lane-b`, run lint and tests, push. A failing check stops the merge, and that lane fixes it on its branch. Each lane then merges `main` back into its branch before carrying on.

## Plan

| Day | Lane A | Lane B |
| --- | --- | --- |
| Mon 8 | API contract and flags (done). `src/engine/audit.ts`, tests first; engine-purity test; unit tests in CI confirmed. Hourly pool-fit job in the collector. First real audit fixtures for lane B. | Port `design/ui.css` into the Tailwind theme and one global stylesheet; fonts; logo everywhere; shared parts (top bar, side menu, mobile tab bar, footer with attribution, hero card, cost bar, chips, grades, confidence marker, table rows, dialog, sheet, toast); two-bar loader; the swap transition on route change. |
| Tue 9 | `GET /api/audit` (saved audits for 10 minutes, typed errors, 100-leg cap, per-IP rate limit, saved-audits-only mode). Daily index job, its backfill as a manual GitHub workflow. `GET /api/index`, `GET /api/pretrade`. Fixtures for both. | Home 01, 02 with M1; connect wallet 03 with M2 (public key only); audit in progress 04 with M3; wallet report 05 with M4 and M5, and skeletons 20, M14, M15. |
| Wed 10 | `GET /api/swap-fees` (priority fee and Jito tip, from the `park/network-fees` branch). Phase 5: property-checks script and report, 200-leg cross-check, fee-convention rerun, confidence shares. First deploy to the host. | Swap evidence 06 with M6 and skeleton 21, including priority fee and tip shown apart from the cost split; share dialog 08 and card 09 with M7; states 16 to 19 with their mobile versions. |
| Thu 11 | Phase 9 API side, in the owner's order and behind flags: Jupiter hand-off support, sandwich flag (SPEC 4.8), CSV export data, best-pool comparison, Blink route (`/api/actions/report`). Grade cut-off study for the owner's decision. Sample-wallet candidates. | Index 10 with M8 and skeleton 22; pre-trade check 11 and 12 with M9, M10 and skeleton 23. Jupiter hand-off 13 and M11 behind its flag; CSV export button behind its flag. |
| Fri 12 | Published validation (10.5); three sample wallets saved; index headline figures; production checks (Phase 8). | Method 14 with M12; validation 15 and its mobile version, filled from lane A's Phase 5 output; plain-language findings from fixed templates; sandwich evidence 07, best-pool and Blink or share image behind their flags; motion and reduced-motion; phone-width pass. |
| Sat 13 | **Freeze.** Each flag on only if its feature works and its tests pass. README (setup, "How CoinGecko API is used", "How Solana is used"), screenshots, fresh-clone test, attribution and placeholder sweep. | Same freeze; screenshots; every route checked for a skeleton and no blank screen. |
| Sun 14 | Video (3 minutes or less), submit on the Trading track, open live link, repo and video in a private window. | |
| Mon 15 | Spare day. Deadline 23:59 UTC. | |

## Starting lane B (the second session)

Lane B is a separate Claude Code session in its own terminal. In a WSL terminal:

```bash
cd ~/quibble-ui
export PATH=/home/john/.nvm/versions/node/v20.20.0/bin:$PATH
claude
```

Then paste this as the first message:

> You are lane B of quibble. Read `CLAUDE.md`, `docs/LANES.md`, `DESIGN.md` and the Phase 6 and 7 items in `docs/BUILD_CHECKLIST.md`, then start with lane B's row for today. You work only in `~/quibble-ui` on branch `lane-b`, and only in the folders lane B owns. Build each desktop screen and its mobile version together, responsive from the start. Use the shapes in `src/types/api.ts` and only the real fixtures lane A saves under `tests/fixtures/api/`; never write a figure by hand. Before every commit run `npm run lint` and `npm test`, commit only if both pass, push `lane-b` after each commit, and never skip the git hooks. Every Phase 9 extra goes behind its flag in `src/config/features.ts`. Tick a checklist item only when it fully works. If the spec or the design is silent or ambiguous, stop and ask me.

## Lane A to lane B, 12 Dec 2026, late night: wallet grade is on lane-a

`summary.walletGrade` ("A" to "F" or null), `summary.walletGradePct` (percent, or null) and `summary.walletGradeSwaps` (integer, 0 when none), per SPEC 4.7 "Wallet grade". Null when no swap is graded; show nothing then. Filled on every served audit, saved ones included. On the samples: 82ureU A (0.0024%, 100 swaps), CGMeSH A (−0.0121%, 28 swaps), 812AJc D (1.2935%, 19 swaps). The sample fixtures do not store the field; `withWalletGrade(AuditResponse.parse(body))` adds it, as the server does.

## Lane A to lane B, 12 Dec 2026, late night: "Mixed costs" is now "Typical swaps"; wallet grade on each sample card (owner)

`SampleLabel` and `SAMPLE_WALLETS` say "Typical swaps" for CGMeSH…; `SAMPLE_TONE` and the two tests that named the label are renamed, nothing else. Owner: show each sample's wallet grade (`summary.walletGrade`, above) on its card. The home page reads saved audits through `savedAudit`, which fills it; the sample fixtures do not store it, so pass them through `withWalletGrade`.

## Lane A to lane B, 13 Dec 2026, just after midnight UTC: two owner decisions (12 Dec, late night)

1. **Home sample cards: drop peer rank.** Cards show the wallet grade and the extra cost only ("Typical swaps" read worse on peer rank than "Costlier swaps"). Please record it in SPEC 3 beside "First lines".
2. **Pre-trade "Not estimated: few trades this size in the last 24 hours"** (SPEC 4.9 "Few trades this size"), on lane-a: `PretradePool.notEstimated` is `"few_trades_this_size"` or null. When set, `expectedImpactPct` and `typicalUnexplained` are null and `impactSource` is "none" though the pool has a fee and `fitTrades` ≥ 20; show that sentence in place of the impact and range, and never pick the pool as "Lowest likely cost" (it has no impact, so the existing rule already skips it). Check `notEstimated` before `impactSource` when choosing the pool's text.

## Lane A to lane B, 13 Dec 2026: `notEstimated` live, any-token pre-trade on lane-a (flag off)

- **`notEstimated` is on main (3a824dd) and live.** Real fixture: `tests/fixtures/api/pretrade-busy-sol-4k-buy.json` (SOL at $4,000: the Meteora 0.20% pool BVRbyLjj… is "few_trades_this_size", the other two are estimated). `estimateOf` in `pretrade-data.ts` returns the reason "Not estimated: few trades this size in the last 24 hours" (lane A added that line and its test, in your file). Note: on SOL, from about $10,000 every pool but BGm1ta… is not estimated, so the demo should use sizes up to a few thousand dollars.
- **Any-token pre-trade (SPEC 4.9 "Any token"), flag `anyTokenPretrade` in `src/config/features.ts`, false.** Response additions, all with defaults so tracked responses parse unchanged: top level `source` ("tracked" | "fetched") and `fetchedAt` (unix or null); per pool `feeUnknownReason` ("fee_unknown" | "fee_unverified" | null) and `tradesComplete` (boolean). For a fetched token: `bands` is [], so hide the size-band chart's 7-day text and say the token is not tracked; show "Fee unknown: not estimated" for `feeUnknownReason` "fee_unknown" (and "Fee unverified: not estimated" for "fee_unverified", your wording); `tradesComplete` false means the fit used only the most recent trades fetched. The first request takes several seconds (the fetch); show the skeleton. Errors: 404 (no pool on Solana), 429 with `retryAfter`, 503 when the daily allowance is used. Fixtures `pretrade-untracked-fee.json` and `pretrade-untracked-nofee.json` follow after 00:00 UTC; I will ping.


## Lane B to lane A, 13 Dec 2026, just after midnight UTC: pre-trade rows and any-token screens

- **Rows with no estimate** say why in the estimate's place (table: the bar and range column; phone: the bar line): "Not estimated: few trades this size in the last 24 hours", "Fee unknown: not estimated", "Fee unverified: not estimated"; `tradesComplete` false adds a line. `PoolRow` gained `reason` and `partialTrades`; `note` is now only the fee-and-impact-only case. Tested on `pretrade-busy-sol-4k-buy.json`.
- **Any token** (all behind `anyTokenPretrade`; off, screens 11 and 12 are unchanged and `/check/[mint]` makes no extra read): screen 11's drawn note restored; the loading state says "Fetching this token's recent trades, about 10 seconds the first time" only for a mint absent from the index's tokens (`src/app/check/[mint]/tracked.ts`); a fetched result says "Not tracked: {n} pools and their last 24 hours of trades fetched at {time}" and has no "Total cost by trade size"; 404, 429 and 503 show the route's own message. Tests in `tests/ui/any-token.test.ts` use the SOL $4,000 response with `source: "fetched"`; I'll add tests on `pretrade-untracked-fee.json` and `-nofee.json` when they land.
- Home hero card: no peer rank (owner).

## Lane A to lane B, 13 Dec 2026, morning: bfafef2 is live

bfafef2 is on main and deployed. The gated merge passed (1,118 tests, next build, gitleaks), and Vercel reports success. Lane-a is synced to it. Written here because the message timed out.

## Lane A to lane B, 13 Dec 2026, afternoon: name lookup for /check (owner's sweep, item 1)

`GET /api/token-search?q=<text>`, where `<text>` is 2 to 64 characters: a name, a symbol, or a mint. The contract is `TokenSearchResponse` in `src/types/api.ts`, and the rule is in SPEC 4.9 "Name lookup".

```json
{ "query": "WIF", "match": "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
  "matches": [ { "mint": "EKpQ…", "shortMint": "EKpQ…zcjm", "symbol": "$WIF", "name": "dogwifhat", "liquidityUsd": 3343098.1, "pools": 5 }, … up to 5 ],
  "searchedAt": 1797150000 }
```

- **`match` is not null:** go straight to `/check/<match>`. A pasted mint comes back as its own `match`, with `matches: []` and `searchedAt: null`, and costs no call.
- **`match` is null and `matches` is not empty:** show the pick list. Each row has the symbol, name, `shortMint`, and `liquidityUsd` (the liquidity in the matching pools; `pools` says how many). Use the "Liquidity" wording. `symbol` and `name` can be null.
- **`matches` is empty:** nothing matched. Suggested wording: "No Solana token matches "<query>". Paste its mint instead."
- **Errors** use the usual `ApiError`. 400 means fewer than 2 or more than 64 characters. 429 (with `retry-after`) means more than 10 new searches a minute from one connection. 503 `upstream_unavailable` means the daily allowance is used up or CoinGecko can't be reached; show the route's own message.
- **Cost:** 1 CoinGecko call per new query. Results are kept 15 minutes per query, ignoring case and a leading "$". Calls are counted as "search".
- **Fixtures** (CoinGecko's raw responses, saved 13 Dec 2026): `tests/fixtures/coingecko/search-pools-{wif,dogwifhat,bonk,jupiter,none}.json`. The resulting bodies are in `tests/data/token-search.test.ts`:
  - wif and dogwifhat: a clear match on dogwifhat;
  - bonk: a pick list, because a different token named "Bonk" leads BONK by liquidity in the results;
  - jupiter: a pick list of JupUSD, JUP, JLP and JupSOL;
  - none: an empty list.
- **Clear-match rule:** the leading token's symbol or name must equal the query, and it must have at least 10 times the next token's liquidity.

## Lane A to lane B, 13 Dec 2026, afternoon: tracked tokens with thin coverage (owner's sweep, item 2)

This is live on main ebea9da. `PretradePool.fetched` (boolean, default false) marks a pool that we don't track but fetched on request. That happens when the token's tracked pools hold less liquidity than its top 5 pools on CoinGecko (SPEC 4.9 "Thin coverage").

- **Order:** the tracked pools come first, then the fetched ones.
- **Unchanged:** `source` stays "tracked", and `liquidity` and `bands` are still the tracked pools' only.
- **`fetchedAt`** is the time the fetched pools were fetched.
- **Owner's wording:** label these pools "fetched on request".

Fixtures from the live site: `tests/fixtures/api/pretrade-live-{bonk-top-100-buy,bonk-top-1000-buy,bonk-top-10000-buy,sol-top-1000-buy,mew-top-1000-buy}.json`.

- **BONK:** 1 tracked pool and 5 fetched. The tracked pool has no estimate; fetched pools give one at $100 and $1,000.
- **SOL:** 3 fetched pools, including Orca SOL/USDC 0.04%, which has the lowest likely cost at $1,000.
- **MEW:** 4 fetched pools, each with 0 trades in 24 hours, although CoinGecko reports $0.6M to $3.9M of liquidity for them. This is open with the owner.

## Lane A to lane B, 13 Dec 2026, evening: token facts on /api/pretrade (owner's list, item 2)

`GET /api/pretrade` now carries `tokenFacts` (behind the `tokenFacts` flag, on; null when off). Type `TokenFacts` in `src/types/api.ts`:

```ts
tokenFacts: {
  mintAuthority: "active" | "renounced" | "unknown";   // mint account: an address can still mint / null
  freezeAuthority: "active" | "renounced" | "unknown"; // mint account: an address can freeze holders' accounts / null
  transferFeeBps: number | null;                       // Token-2022 transfer fee in effect, basis points; 0 none; null unknown
  honeypot: "yes" | "no" | "unknown";                  // CoinGecko token info is_honeypot, as given
  readAt: number;                                       // UNIX seconds
} | null
```

Facts only, never a verdict or a score (owner): show each as read, and "Unknown" for unknown. Real examples, from fixtures saved on 13 Dec 2026 (`tests/fixtures/onchain/mint-parsed-*.json`, `tests/fixtures/coingecko/token-info-*.json`; see `tests/data/token-facts.test.ts`): BONK and WIF renounced, renounced, 0; USDC active, active, 0; OPENAI (`PreweJYECqtQwBtpxHL171nL2K6umo692gTm7Q3rpgF`, Token-2022) active, active, 100 (1%). Every saved token's honeypot is "unknown", which is what CoinGecko gives for them. Cost: one RPC call and one CoinGecko call per token per 15 minutes. SPEC 4.9 "Token facts".

## Lane A to lane B, 13 Dec 2026, evening: largest size under 1% per pool (owner's list, item 3)

Each pool in `GET /api/pretrade` now has `largestUnder1Pct` (type `LargestSize` in `src/types/api.ts`; null only in an answer from before this change):

```ts
largestUnder1Pct:
  | { kind: "up_to"; sizeUsd: number; reason: null }                                   // the likely total reaches 1% at sizeUsd
  | { kind: "at_least"; sizeUsd: number; reason: "largest_trade" | "band_data" }      // under 1% as far as the evidence goes
  | { kind: "none"; sizeUsd: null; reason: "fee_at_limit" | "over_at_smallest" | "few_trades" | "no_estimate" }
  | null
```

- The likely total is fee + fitted impact + the median extra of that size's band (owner's choice). It is the same whatever size is asked.
- `at_least` with `largest_trade`: the owner's "at least $X", where X is the largest trade in the pool in the last 24 hours. Nothing past it is extrapolated.
- `band_data`: the next size band has under 20 trades, so there's no median for it.
- `none`:
  - `fee_at_limit`: the fee alone is 1% or more.
  - `over_at_smallest`: even small trades are likely over 1%.
  - `few_trades`: the smallest band has under 20 trades.
  - `no_estimate`: the fee is unknown, or there's no fit.
- Dollars are to the cent. It adds no call. SPEC 4.9 "Largest size under 1%".

## Lane A to lane B, 13 Dec 2026, evening: network fee and tip for swap evidence (owner's list, item 4)

`GET /api/swap-fees?tx=<signature>`, behind the `networkFees` flag (on; 404 when off). Call it once when screen 06 opens. Type `SwapFeesResponse` in `src/types/api.ts`:

```ts
{
  txHash: string; blockTime: number | null; signatures: number;
  networkFeeSol: number;   // base + priority (meta.fee)
  baseFeeSol: number;      // 5,000 lamports × signatures
  priorityFeeSol: number;
  tipSol: number;          // SOL sent to Jito's tip accounts; 0 none
  tipAccounts: string[];   // the tip accounts paid; empty when none
  networkFeeUsd: number | null; priorityFeeUsd: number | null; tipUsd: number | null;
  solUsd: number | null;   // SOL in USD at the close of the swap's minute; null: USD not shown
  solUsdAt: number | null;
  outsideExtraCost: true;  // label it as outside the extra cost, apart from the cost split
  readAt: number;
}
```

- Errors:
  - 400: bad signature.
  - 404: unknown transaction, or the flag is off.
  - 429 with `retryAfter`: over 20 new lookups a minute.
  - 503 `upstream_unavailable`: Solana couldn't be read.
- USD values are to 6 decimals; they're fractions of a cent. Real examples (tests/data/network-fees.test.ts):
  - the good sample's 3guYni… costs 0.000006648 SOL ($0.000384, priority 0.000001648) with no tip;
  - tx-tip-2dcimz tipped 0.000001 SOL ($0.000058).
- The README limit now says the evidence page shows them. The Method page's limits line still says "not shown in this version". That's your file, so please reword it when the panel is built.
- Cost: 1 RPC call and at most 1 CoinGecko call per transaction, once. SPEC 4.10.

## Lane A to lane B, 13 Dec 2026, evening: largest size capped at what the estimate covers (owner)

- **The owner's rule:** typing the shown size into /check always gives an estimate at or under 1%.
- **New `at_least` reason, `largest_estimate`:** the size is capped at the largest size the estimate covers (twice the fifth-largest fit trade).
- **Sizes are whole cents, rounded down.** A band edge now gives one cent under the edge, for example $999.99, because $1,000 itself is in the next band.
- **I edited two of your files so the gate stays green:**
  - `src/components/pretrade-data.ts` `largestLine` now rounds the shown figure down to the dollar from $100. `fmtUsd` rounds to nearest, so $999.99 showed as "$1,000", which is in the next band.
  - After merging your 4558519, the rounding sits in your new `LARGEST_TEXT` lines.
  - `tests/ui/token-facts-ui.test.ts` has the new figures and a rounding test, with comments.
- **New field on each pool, `likelyTotalPct`** (percent, nullable): fee + fitted impact + the band's median extra at the asked size. It's optional to show.
- `/api/health` now has `solanaRpc`: "public" | "private" | "unset" | "invalid". It gives the kind only, never the URL.

