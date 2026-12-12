# Build checklist

Everything agreed for this project, as one list. Tick an item only when it works end to end and its check passes. Section numbers refer to `docs/SPEC.md`. Screen numbers refer to the Screen map in `DESIGN.md`.

Order matters: finish each phase before starting the next.

## Phase 0: before any code

- [x] Analyst API key requested through the hackathon form (closes 12 Dec 2026, 23:59 UTC)
- [ ] Name is quibble; domain and X handle checked and secured (owner to do)
- [x] New public GitHub repo created, first commit dated on or after 1 Dec 2026 (github.com/04-John/Quibble; first commit 3 Dec 2026)
- [x] `.env.local` created locally; `.env.example` holds names only
- [x] Secret scanner (gitleaks) running in pre-commit

## Phase 1: verify the data (SPEC 5, 13)

- [x] Every endpoint in SPEC 5 called with the real key; one response per endpoint saved under `tests/fixtures/`
- [x] Confirmed whether wallet trades returns Solana swaps, and one row per pool leg
- [x] If not: Helius ingestion module written that returns the same shape (not needed: wallet trades returns Solana swaps, one row per leg; SPEC 13)
- [x] Confirmed how far back trades-by-range reaches for Solana pools
- [x] Answers to the open questions written into SPEC 13 (the production scheduler is chosen in Phase 8; until then the collector runs locally)
- [x] 20 real swaps hand-calculated in a notebook and saved as expected values (SPEC 10.1): `notebooks/handcheck.ipynb`, `tests/fixtures/handcheck/expected.json`; 20 swaps, 25 legs, 24 with a reference and cost, 1 not judged (no recent price)

## Phase 2: data layer (SPEC 7.2, 7.3, 7.6)

- [x] Database schema: pools, tokens, trades, pool_fits, audits, index_daily, collector_state (`src/data/schema.ts`, migration `drizzle/0000_init.sql`, applied to Neon with `npm run db:push`; two support tables, `api_calls` for the call counter and `collector_runs` for the run log; trades keyed by a pool id with tx hash and sender as bytes to fit the 1 GB tier)
- [x] Typed CoinGecko client: one function per endpoint, Zod-validated, decimal parsing (`src/data/coingecko.ts`; every saved fixture parses in `tests/data/coingecko.test.ts`)
- [x] Rate limiter under 300 requests a minute; retry on 429 and 5xx (`src/data/ratelimit.ts`: shared sliding window at 280 a minute; three attempts with backoff and Retry-After; tested with a fake clock and fake responses)
- [x] Call counter that tracks usage against the 500,000 allowance (every call counted by endpoint and status, flushed to `api_calls` by day and source; `callsOnDay`, `callsTotal` in `src/data/db.ts`)
- [x] Tracked pool list chosen (about 150, across DEXes and three liquidity tiers) and committed: **87 pools** (owner, 5 Dec), `src/data/tracked-pools.json` from `scripts/select-pools.ts` and the megafilter snapshot in `data/pool-selection/`; tiers by 24h volume, 200+ trades a day, 14+ days old, DEXes with a fee path; PumpSwap left out until its fee rules are checked (Phase 3); 5 imitation pairs and 3 pools with over 20 trades per unique trader excluded. Fewer than 150 because the per-tier trade ceilings were set for the 1 GB tier; additions are proposed in `docs/pool-additions.md`; **10 more added 6 Dec (owner): 97 pools** (Option A with at most two stable/stable pools, `data/pool-selection/approved-additions.json`, appended by `select-pools.ts choose`; projection 3.27 GB and 312,465 calls by 31 Dec; 14-day backfill running from 6 Dec, slowed by connection drops on the local uplink)
- [x] Confirmed how often `pool_fee_percentage` is empty across the tracked pools (moved from Phase 1 by the owner, 4 Dec; a 37-pool sample had it empty for 35, SPEC 13): **empty for 89 of 90 tracked pools** on 5 Dec (`scripts/fee-coverage.ts`, `data/pool-selection/fee-coverage.json`; SPEC 13)
- [x] Collector route with secret header, cursor paging, insert-ignore-on-conflict (`GET /api/collect`, timing-safe secret check; 401 without it; run 16 on 5 Dec via the route; every database call has a hard timeout since 5 Dec)
- [x] 14-day backfill run (5 Dec, 90 pools: 625,097 trades from 21 Nov, 253 MB; backfill pass 70 min with 31 pools cut short by network drops, finished by the scheduled passes; `scripts/verify-coverage.ts` found 0 missing in 4,060 API trades across the oldest and the most disrupted ranges)
- [ ] Collector scheduled and running; busy pools every 5 minutes, quiet pools every 30 (changed by the owner, 5 Dec: every pool every 15 minutes, so the database can scale to zero; local cron with flock, `scripts/collect-cron.sh`, `docs/COLLECTOR.md`. Moving off the owner's PC (owner, 5 Dec): scheduled GitHub Actions workflow `.github/workflows/collect.yml` every 15 minutes, secrets `COINGECKO_API_KEY` and `DATABASE_URL`, logs redacted; secrets added 6 Dec and manual run #3 collected (run 27: 9 pools, 45 trades, positions advanced). **Not ticked, 6 Dec 16:30 UTC: GitHub has started the 15-minute schedule only twice since the workflow was added (03:32 and 12:40 UTC, both before the secrets, both failed) and not at all since**, so no scheduled run has succeeded and the local cron stays; a reliable trigger is the owner's decision. **Owner, 8 Dec 2026:** cron-job.org starts the workflow every 15 minutes through `workflow_dispatch`, with a fine-grained token the owner creates (this repo only, Actions read and write, expiring 31 Dec); steps in `docs/COLLECTOR.md`. Tick, and remove the local cron line, once two cron-job.org runs have succeeded. Overlapping passes are safe since 6 Dec: each pool is claimed for 15 minutes, renewed per window. **Unticked 10 Dec (owner):** the box had been ticked against this note. No cron-job.org run is recorded in `collector_runs` (one manual dispatch on 8 Dec made 0 calls); the local cron stopped from 23:15 to 07:32 UTC on 9 to 10 Dec and a GitHub run caught up 42,009 trades. Tick after two cron-job.org runs succeed)
- [x] Hourly job: pool fits, pool fee and reserve refresh (fee and reserve refresh runs hourly inside the scheduled pass since 5 Dec; pool fits 8 Dec: `hourlyFit` in `src/engine/poolfit.ts` and `refreshPoolFits` in `src/data/fits.ts`, run after the refresh in every scheduled pass, tested; merged to `main`, and GitHub collect run 48111948680 (collector run 121, 8 Dec 16:55 UTC) wrote 570 rows for 95 pools, the other 2 from a manual run: 582 rows, all 97 tracked pools, hours 11:00 to 16:00 UTC. Only 233 of the 582 rows (40%) have a slope: most pools have fewer than 20 usable trades in 6 hours, so their trades fall back to the constant-product estimate or have no impact; to be measured in Phase 5. The recompute of refreshed pools had no refreshed pool in that run)
- [x] Daily job: index aggregates (needs the Phase 3 engine to compute unexplained cost) (11 Dec: `src/engine/indexday.ts`, tests first in `tests/engine/indexday.test.ts`; `scripts/index-daily.ts` run by `.github/workflows/index.yml` at 01:30 UTC and by hand; backfilled 4 to 10 Dec on GitHub Actions: all 97 tracked pools each day, 113,000 to 189,000 trades collected, about 85% medium or high in the index, overall median unexplained 0.0000%)
- [ ] Collector stays under 20,000 calls a day (SPEC 7.8); measured, not assumed (steady passes measured at 90 calls each plus 90 for the hourly refresh, a rate of 10,800 a day; about 11,830 a day with the 97 pools; tick after a full UTC day is counted in `api_calls`, earliest 7 Dec once the additions' backfill is done. Note: a pass that dies before its final flush loses its count, as the crashed backfills on 6 Dec did, so check against the CoinGecko dashboard too)

## Phase 3: cost engine (SPEC 4)

- [x] Reference price: prior trade, second candle, minute candle, in that order (4.2) (7 Dec: `src/engine/reference.ts`, tests first in `tests/engine/reference.test.ts`; all 25 hand-checked legs reproduce rule, price and age exactly, `scripts/handcheck-table.ts`)
- [x] Minute candle only when no 1-second candles are returned; low confidence, shown as a rough estimate under "Not judged"; at most one hour (4.2) (rule done 7 Dec in `referencePrice`, owner's choice: last minute candle ended at or before T, at most 3600 s old; low confidence applied 7 Dec in `confidence`)
- [x] Fee removed from the reference trade's price; oversized prior trades skipped (7 Dec, `poolPrice` and the 10 × median rule in `referencePrice`; block median, RPC block order and failed lookup unit-tested)
- [x] Total cost for buys and sells, in the pool's quote token (4.3) (7 Dec: `src/engine/cost.ts`, tests first; all 24 judged hand-checked legs reproduce total cost with 0 pp difference)
- [x] Meteora base-fee reader, built first in Phase 3 with the fee module, one-day limit (4.4) (6 Dec, inside the timebox: `src/data/meteora-fee.ts` decodes DLMM and flat-fee DAMM v2 accounts, layouts from Meteora's IDL and source; `src/data/rpc.ts`; `scripts/onchain-fees.ts` stored all 49 tracked Meteora fees as `onchain`, every DLMM one "at least"; tests against the saved accounts in `tests/fixtures/onchain/meteora-pools.json`; SPEC 13)
- [x] Raydium AMM v4 fee read from the pool's `AmmInfo.fees` (`feeSource: 'onchain'`), fixed 0.25% only if the read fails; CPMM fee read per pool (4.4) (7 Dec: `src/data/onchain-fee.ts` reads all six programs, CPMM trade + creator fee (decided 7 Dec), CLMM dynamic fee as "at least"; tested against all 97 saved tracked-pool accounts with values decoded independently in Python; stored for all 97 tracked pools with `pools.program` (migration 0002). Before this, the 23 Orca and 15 Raydium CLMM tracked pools had no stored fee)
- [x] Pool fee with fallback order: pool record, pool name, per-DEX default (4.4) (7 Dec: `src/engine/fee.ts`, tests first; on-chain reading as source 3, default only for a truly fixed-fee DEX (none tracked), confidence caps and labels; all 25 hand-checked legs reproduce fee, source and "at least" flag from the raw records and on-chain accounts)
- [x] Expected impact from a robust fit over the prior 6 hours, minimum 20 trades (4.4) (7 Dec: `src/engine/impact.ts`, tests first; owner's decisions of 7 Dec in SPEC 4.4; run end to end on real trades in six tracked pools, 0.5 to 7 s each. The hand-checked set has no expected impact values, so impact is unit-tested only until the notebook covers it)
- [x] Constant-product fallback, labelled as an estimate (4.4) (7 Dec: input USD ÷ (reserve USD ÷ 2), Raydium AMM v4 and CPMM only, snapshot within 1 hour either side, capped at medium; unit-tested)
- [x] Unexplained cost = total minus fee minus expected impact; negatives kept (7 Dec: `unexplained` in `src/engine/impact.ts`, percent and USD, null without fee or impact; unit-tested)
- [x] Peer group and rank, with the 2-hour widening and the "no peer group" case (4.5). Peers costed as for the fit, rank over costed peers strictly cheaper (decided 7 Dec 2026); the hand-check set has no expected peer ranks, so this is unit-tested only
- [x] Confidence levels; low confidence excluded from totals (4.6) (7 Dec: `src/engine/confidence.ts`, tests first; block median within 0.05% judged by age, 5-trade rule on the 4.2 window edges (decided 7 Dec 2026); hand-check legs agree with every note in the set (2 "medium at most", 1 "low"), checked with the impact taken as fitted since the set has no expected impact)
- [x] Grades on unexplained cost (4.7) (7 Dec: `legGrade` in `src/engine/grade.ts`, band edges inclusive above, negative is A, no grade for low legs; unit-tested, as the hand-check set has no expected unexplained cost. Swap-level grades for routed swaps are the next item)
- [x] Routed swaps grouped by transaction and audited leg by leg (7 Dec: `src/engine/swaps.ts`, tests first; input legs per the 4 Dec rule, swap graded on summed unexplained USD ÷ input, "Partly judged" with any low leg (decided 7 Dec 2026); hand-checked R1 to R4 reproduce input USD exactly and swap cost % with 0 pp difference)
- [ ] Priority fees and tips reported separately, never inside unexplained cost (4.10) (owner, 8 Dec 2026: built in Phase 6 with the swap evidence page, from the `park/network-fees` branch; `GET /api/swap-fees` is lane A, the display is lane B) 12 Dec: not started; next after Phase 5 and the sample wallets (owner's order).
- [x] One wallet's audit in the engine: each leg through 4.2 to 4.7 (asking the caller for a block order or candles instead of guessing), legs grouped into swaps, summary strip and DEX chart (8 Dec: `src/engine/audit.ts`, `auditLeg` and `auditWallet`; the six hand-checked impact legs A1, A2, M1, M2, R2.1, R2.2 reproduce reference, total cost, fee, fit size, expected impact, unexplained cost, recent trades, confidence and grade within 0.01 pp, and R2's swap grade; summary counting decided 7 Dec unit-tested. The fit and the peers share one costing pass, checked identical on all 144,058 costed hand-check trades; a busy pool's leg went from 45 s to 15 s on the owner's PC, about 20 times slower than CI)
- [x] Widened impact fit (owner, 9 Dec 2026, SPEC 4.4): fewer than 20 usable trades in 6 hours → fit over 24 hours, medium at most, note "impact fitted over 24 hours" (9 Dec: `expectedImpact` order 6-hour fit, 24-hour fit, constant product, none; `auditLeg` asks for trades back to T − 24 h − 60 s only when needed (`need_trades_24h`); reason `impact_fit_24h`; contract `fit_24h`; unit tests in impact, confidence and audit; the six hand-checked impact legs reproduce unchanged, A2 with its real 24-hour window saved; all 30 hand-checked legs unchanged per `scripts/fit-coverage-handcheck.ts`; measured on 8 Dec: 87.04% → 88.00% judged, tier 3 65.97% → 70.79%)
- [x] Engine has no network, database or clock access (8 Dec: `tests/engine/purity.test.ts` checks every file in `src/engine/` imports only `decimal.js` and engine modules and never reads the clock, `fetch`, `process.env` or a socket)
- [x] 5 more hand-checked swaps (3 Meteora, 2 Raydium AMM v4) added to the notebook and expected values once those fee readers work (10.1) (8 Dec: A1, A2 Raydium AMM v4; M1, M2 DLMM, M3 DAMM v2; fees decoded on-chain in the notebook's own Python. Expected impact, unexplained cost, confidence and grade added for A1, A2 (constant-product fallback), M1, M2 and both legs of routed R2, notebook Steps 8 to 11)
- [x] All 20 hand-checked swaps reproduced to within 0.01 percentage points (8 Dec: now 25 swaps, 30 legs; reference, fee, total cost, and for the six impact legs impact, unexplained cost, confidence and grade, plus R2's swap grade, all within 0.01 pp in `tests/engine/handcheck.test.ts`)
- [x] Unit tests for every engine module, running in CI (8 Dec: one test file per module in `src/engine/` (audit, confidence, cost, decimal, fee, grade, impact, peers, reference, swaps, tradecost) plus the hand-check and purity suites; CI run 48106272401 on `lane-a` ran 24 files, 545 tests, all passing, in about 5 s)

## Phase 4: API (SPEC 7.4, 7.5)

- [ ] `GET /api/audit` returning summary, DEX breakdown and legs in the SPEC 7.5 shape (10 Dec: works on the deployed site as a background job; at least 17 live audits so far, five saved as `tests/fixtures/api/` and parsed against the contract in `tests/fixtures.test.ts`. Not ticked: the optional `days` parameter of SPEC 7.4 is not read yet)
- [ ] Saved audits reused for 10 minutes; index and pre-trade responses cached 5 minutes (SPEC 7.7) (11 Dec: audits reused for 10 minutes and `/api/index` cached 5 minutes, both live; ticked with `/api/pretrade`)
- [x] `GET /api/index` with groups by DEX, liquidity tier and trade size (11 Dec: live, `?group=` and `?days=`, cached 5 minutes; `tests/app/index-route.test.ts`; real responses in `tests/fixtures/api/index-*-7d.json`)
- [ ] `GET /api/pretrade` with fee, expected impact, typical range and trade count per pool (12 Dec: first today, owner's spec: per-token liquidity, each pool's reserve with snapshot age, a 7-day series by size band)
- [x] `GET /api/health` reporting the collector's last successful run (10 Dec: live at https://quibble-rho.vercel.app/api/health: last run, freshness per tier, database size, calls and the saved-only state; `src/app/api/health/route.ts`, `tests/data/freshness.test.ts`)
- [ ] Every route validates input and returns a typed error (11 Dec: every route so far validates with Zod and answers a typed error, each with a test in `tests/app/`; ticked once `/api/pretrade` and `/api/swap-fees` exist)
- [ ] Rate limit on `/api/audit` per IP; 100-leg cap with a visible notice (10 Dec, API side done and checked live: 3 new audits a minute per connection, the 4th got 429 with Retry-After 33, a saved audit still loaded; cap with `notices.moreSwaps`; `tests/app/audit-route.test.ts`, `tests/data/start-limit.test.ts`. Ticked once the page shows the notice and screen 18, lane B)
- [ ] Saved-audits-only mode when the daily call threshold is passed (10 Dec, API side built: 25,000 calls in the UTC day, `notices.savedOnly`, 503 with nothing saved, shown in `/api/health`; route tests only, as the threshold has not been passed live. Ticked once the page shows the notice, lane B)

## Phase 5: validation (SPEC 10)

- [x] Property checks script runs over the database and prints a report (10.2) (12 Dec: next after `/api/pretrade`, run on GitHub Actions) 12 Dec: `scripts/phase5.ts` (`npm run checks`), run read-only by `.github/workflows/phase5.yml` (run 48974594215, 5 to 11 Dec, 915,195 trades), report in `docs/VALIDATION.md`.
- [ ] All five properties pass, or the failure is investigated and fixed 12 Dec: 4 of 5 pass. "Cost rises with size" fails the pre-set test (50 of 81 pools with a positive rank correlation, 90% needed); investigated, not fixed: the 31 failing pools are flat at the fee (median band spread 0.0006 pp), and where cost moves by more than 0.01 pp it rises in 36 of 38. Left unticked for the owner to decide on the test.
- [x] Cross-check of 200 legs between prior-trade and second-candle references (10.3) 12 Dec: 200 legs, 185 with a candle, 111 agree within 0.1%; 108 of 109 where the fee is under 0.1%, 3 of 76 at 0.1% and over (a candle closes on a fill with the fee in it). In `docs/VALIDATION.md` section 3.
- [ ] Fee convention check (`notebooks/fee_convention_check.py`) rerun on at least 5 pools and 50 blocks from collected data; if it fails, stop and tell the owner (SPEC 4.2) 12 Dec: rerun on the 5 exact-fee pools with 50 or more two-sided blocks (115 to 1,731 blocks each). 4 close the gap to 0.0003 pp or less; GP / GLDx (Raydium, 1.25%, thin) leaves 3.09 pp. Stopped and reported to the owner; unticked.
- [ ] Grade cut-offs reset from the real distribution 12 Dec: distribution published (`docs/VALIDATION.md` section 8: index-trade quartiles about -0.0014% and +0.0013%, 98% of trades in band A); the new bands are the owner's decision.
- [x] Share of legs at each confidence level computed 12 Dec: trades 57.0% high, 28.9% medium, 14.1% low; audited legs (18 wallets, 1,138) 32.7% high, 22.1% medium, 45.3% low.
- [x] Published in the repo: the hand-checked table with transaction links, the property results and the cross-check agreement rate, each with the date computed (10.5) 12 Dec: `docs/VALIDATION.md` (27 swaps with Solscan links, the property results, the cross-check rate, the date), `src/data/published/validation.json` for screen 15.

## Phase 6: interface, desktop (DESIGN.md, screens 01 to 19)

- [x] Tailwind theme and global stylesheet ported from `design/ui.css`
- [x] Fonts loaded: Bricolage Grotesque and Google Sans Flex, Inter fallback
- [ ] quibble logo from `design/logo/` in the top bar, side menu, mobile header, share card, favicon and app icon; bars black and green on every background
- [x] Shared parts: top bar, side menu, footer with attribution, hero card, cost bar, chips, avatars, grades, confidence marker, table rows, dialog, toast (9 Dec: `src/components/`; top bar and tab bar checked on 01, 02 and 19, side menu on `/dev/parts` until the first app page; "Not judged" rows via `LegGrade` and `CostSplit`)
- [x] 01 Home (9 Dec: address form, how it works; the sample report card, index headline and sample reports wait for real saved audits and index figures, hard rule 2)
- [x] 02 Home, invalid address (9 Dec: `/?wallet=…`; checked in the browser and without JavaScript; "Open a sample report" waits for real sample audits)
- [x] 03 Connect wallet dialog (public key only, nothing signed) (9 Dec: Wallet Standard detection; checked with a registered test wallet: connect opens `/wallet/[address]`, no sign call)
- [x] 04 Audit in progress, with a live count of swaps processed (10 Dec: `/wallet/[address]` starts the audit, polls the job each second and shows `legsDone` / `legsFound` with the four steps and the measured legs filling in; checked against lane A's saved start and job responses, which `tests/ui/audit-flow.test.ts` runs through the page's flow. The drawn "Skip to the finished report" is left out: an audit cannot be skipped)
- [ ] 05 Wallet report: hero, findings, by DEX, per-swap chart, swap list, filters, export toast (owner, 9 Dec 2026: the hero's key figure is unexplained cost, percent and dollars, with total cost underneath, as in `Main.dc.html`; a "Not judged" row has no blank cells: the grade column shows a "Not judged" chip and the cost split shows the reason, via `LegGrade` and `CostSplit`; 10 Dec: built at `/wallet/[address]` against lane A's saved audits: header, notices (some legs failed, saved-only), hero with total unexplained, peer rank with its comparable trades, the wallet cost bar from the summed fee, impact and unexplained USD when the audit records them, median, judged and high-confidence chips, quick actions; the per-swap chart and by DEX side by side (SPEC 3); the swap list newest first with All, Worst first and High confidence; Share opens 08. 11 Dec: findings built to the owner's templates ("What stands out" beside By DEX, the per-swap chart below them, as drawn; SPEC 3 "Plain-language findings"). Left unticked: the export toast waits for the CSV export flag)
- [x] 06 Swap evidence: cost split, reference and fill, peer table, verdict, next step (owner, 9 Dec 2026: the hero's key figure is unexplained cost, percent and dollars, with total cost underneath; same "Not judged" rule as 05). 11 Dec: built at /wallet/[address]/swap/[signature] from the latest saved audit, with cost split, reference and fill, verdict, next step and Previous and Next; the peer table reads `GET /api/audit/peers` when the evidence opens: the peers the verdict used, cheapest first, the swap highlighted at its position, two rows either side until "Show all", total cost or the gap to the median when the fee is unknown, with the verdict band. Checked live on a saved audit. Audits saved before 11 Dec keep the group's size, window and rank)
- [x] 08 Share report dialog (10 Dec: `ShareDialog` and `ShareCard` built and checked against the hand-check audit at `/dev/share`; copy link, open the shared view. Left unticked: Download as an image stays hidden until lane A's saved-audit read lands; then the 1200 by 630 image is built here with Next's ImageResponse (owner, 10 Dec); the dialog goes on the report with 05; 11 Dec: Download as an image is on, serving the 1200 by 630 image from `/r/[address]/card`, drawn with ImageResponse from `GET /api/audit/latest`, and the dialog opens from the report)
- [x] 09 Shared report card (10 Dec: `SharedReport` built and checked against the hand-check audit at `/dev/shared`; costliest swaps are the top 3 judged swaps by unexplained USD, ties to the most recent, and the copied link is `/r/[address]` (owner, 10 Dec). Left unticked: the wallet-wide cost bar needs fee, impact and unexplained USD summed over judged legs in the audit summary (owner, 10 Dec; a contract change for lane A), and `/r/[address]` needs a way to read a saved audit; 11 Dec: `/r/[address]` reads `GET /api/audit/latest`, with the share image as its link preview; the cost bar shows from the summary's fee, impact and unexplained USD when the audit records them, so not for audits saved before 11 Dec)
- [x ] 10 Execution index (12 Dec: built at `/costs` (moved from `/index`, which Next.js serves as the home route) from `GET /api/index`, last 7 days, as the owner set out on 11 Dec: figures in bp with one decimal, led by the latest day's median total cost, the unexplained median, p90 and share graded C or worse beside it; trades, pools and high-confidence share; DEX, liquidity tier and trade size cards; the tracked-tokens table, busiest first, 15 rows then Show all. The validation block stays hidden until Phase 5 (owner). Unticked until token rows link to 12 and "See the validation" to 15, once those screens exist; 12 Dec: the owner's title, subtitle and tab title "What swaps really cost · quibble"; token rows open 12; still unticked until the validation link to 15 exists; 12 Dec: "How these numbers were checked" card with the Phase 5 counts, the failing property named, and "See the validation" to 15)
- [x] 11 Pre-trade check, pick a token (12 Dec: `/check`, from `/api/index` tokens with liquidity and its snapshot time, busiest first, search by symbol or mint; untracked tokens are not offered, since the route answers 404 for them; skeleton `TokensSkeleton`; checked on lane A's index fixture at `/dev/check`)
- [x] 12 Pre-trade check, result (12 Dec: `/check/[mint]?size&side` from `/api/pretrade` in-process, to the owner's 12 Dec rules recorded in SPEC 4.9: cheapest pool, the four "How to read this" templates, the size-band chart; each pool's liquidity with its age; the not-tracked state; no Jupiter buttons while the flag is off; checked on lane A's five pretrade fixtures at `/dev/check/<name>`)
- [x] 14 Method, including the four known limits from SPEC 4.10 stated openly; also how many pools are tracked, how they were chosen, and which were excluded and why (owner, 5 Dec); and the judged share by liquidity tier, with its date, read from `src/data/published/fit-coverage.json` (owner, 9 Dec; never typed by hand) (10 Dec: `/method`; rule figures from the engine's constants, pools and exclusions from `src/data/tracked-pools.json` and the selection snapshot's volume bands, the worked example from hand-checked swap M2, whose two-decimal parts are checked to add up; "See the validation" joins with screen 15)
- [x] 15 Validation results, filled from the real Phase 5 output (12 Dec: `/method/validation` from lane A's published run, `validation.json` plus the raw results for the fee-convention check; every Pass and Fail as published, the failed property with its investigation, GP / GLDx's open fee-convention finding word for word, tested against `docs/VALIDATION.md`; phone layout from the desktop one; "See the validation" on the Method page and on 10)
- [x] 16 No swaps found (9 Dec: `AuditEmpty` built with M13, previewed at `/dev/states/empty` from the engine's hand-check audit; ticked once screen 04 shows it for a finished audit with no legs. "Open a sample report" waits for real sample audits; 10 Dec: the wallet page shows it for lane A's saved empty-wallet audit, saved and finished)
- [x ] 17 Data unavailable, with the last saved audit (9 Dec: `AuditUnavailable` built with its phone version, with and without a saved audit, at `/dev/states/unavailable` and `/dev/states/unavailable-none`; ticked once screen 04 shows it for an `upstream_unavailable` job error and the saved audit reaches the page; 10 Dec: the wallet page shows it, without a saved audit, for an `upstream_unavailable` or `internal` failure, a broken body or five failed polls, with Try again restarting in place. Still unticked: no response carries the wallet's last saved audit with an error, so that half cannot reach the page; it needs lane A to include it, or a saved-audit read; 12 Dec: the wallet page reads the last saved audit from `GET /api/audit/latest`, which never starts an audit, and 17 shows it with its saved time and "Open the saved report" to `/r/[address]`; checked in the browser at desktop and phone width with the audit route answering 503)
- [x] 18 Too many requests (9 Dec: `AuditLimited` built with its phone version, countdown from `retryAfter` checked with a fake clock (disabled until 00:00, then a link, announced politely), at `/dev/states/limit`; ticked once the audit route answers `rate_limited` and the wallet page shows it. "Reports you have already opened still load at once" restored (owner, 10 Dec: lane A confirmed saved audits load while new audits are rate-limited); "Open a sample report" waits for real sample audits; 10 Dec: the wallet page shows it on a 429 `rate_limited`, counts down from `retryAfter`, then restarts the audit in place)
- [x] 19 Page not found
- [x] Plain-language findings built from fixed templates and the wallet's own figures (11 Dec: `src/components/findings.ts`, the owner's templates in fixed order with the coverage line, a test per condition, recorded in SPEC 3; 12 Dec: size and routing in bp, hidden under a 1.0 bp gap, tested on real legs)
- [ ] Motion: row stagger, bar growth, dialog, toast, reduced-motion off switch
- [ ] The swap transition on every route change: old page leaves one way, new page arrives from the other, two bars cross at the top edge, logo bars trade places once
- [x] Logo bars swap on hover; two-bar loader component
- [x] 20 Wallet report skeleton (10 Dec: `src/app/wallet/[address]/loading.tsx`, `ReportSkeleton`)
- [x] 21 Swap evidence skeleton (10 Dec: `src/app/wallet/[address]/swap/[signature]/loading.tsx`, `SwapSkeleton`)
- [x] 22 Execution index skeleton (10 Dec: `src/app/index/loading.tsx`, `IndexSkeleton`; moved to `src/app/costs/` on 12 Dec)
- [x] 23 Pre-trade check skeleton (10 Dec: `src/app/check/[mint]/loading.tsx`, `CheckSkeleton`)
- [x] Every other data route has a skeleton in its own layout; no route ever shows a blank screen (12 Dec: `loading.tsx` with its own skeleton on `/costs`, `/check`, `/check/[mint]`, `/wallet/[address]` and its swap page; `/r/[address]` falls back to the report skeleton; `/method` and `/method/validation` read no data at request time)
- [x] Works at phone width: side menu collapses, tables scroll inside their card (12 Dec: every screen, state and skeleton shot at 390 and 360 px wide with the page's own width checked: no element wider than the screen outside a scrolling card; report pages with `/api/audit*` answered from a saved audit, no live audit; 15's two tables also get phone lists so their Pass, Fail and Match show without scrolling)

## Phase 7: interface, mobile (screens M1 to M13)

> Owner, 8 Dec 2026: no phase is cut. Each mobile screen is built together with its desktop screen in Phase 6, responsive from the start (lane B, `docs/LANES.md`); every item below is still required.

- [x] M1 Home (same limits as 01)
- [x] M2 Connect wallet sheet
- [x] M3 Audit in progress (10 Dec: the same route at phone width)
- [x] M4 Report (10 Dec: built with 05 at phone width, with the costliest swaps and See all; 11 Dec: the findings card below the two stat cards)
- [x] M5 Swaps (10 Dec: the report's full swap list at phone width, opened by See all or the Swaps action, with the three filters and Back; a view of the report rather than its own route, so it needs no loading state of its own)
- [x] M6 Swap evidence
- [x] M7 Share sheet (10 Dec: the same dialog as a sheet at phone width; Save as an image waits with 08's download; 11 Dec: Save as an image on, with 08)
- [x ] M8 Index (12 Dec: built with 10 at phone width, the tracked tokens as a list; unticked with 10 until a token opens M10; token rows open M10; unticked with 10; 12 Dec: ticked with 10)
- [x] M9 Pick a token (12 Dec: with 11)
- [x] M10 Pre-trade result (12 Dec: with 12; side, $100 / $1k / $10k, pool cards, "Bars run from 0% to N%")
- [x] M12 Method (with the judged share by tier, as on 14) (10 Dec: the same route at phone width, M12's four steps above the full sections)
- [x] M13 No swaps found (built with 16; ticked with it)
- [x] M14 Report skeleton (10 Dec: `ReportSkeleton` at phone width, on the 20 route)
- [x] M15 Swaps skeleton (10 Dec: `SwapsSkeleton` built and matches the drawing; not wired, because the screen map gives M5 no route yet. Add its `loading.tsx` with M5). 10 Dec: M5 is a view inside the loaded report, not a route, so nothing loads before it; owner to decide whether M15 is still wanted; 11 Dec, owner: M15 is the swaps view's loading state while its list fills. Wired in the phone audit in progress (M3): measured swaps appear as M5 rows (`PhoneLegRow`, shared with M5) and M15's skeleton rows stand for those still being measured, through a continued audit too)
- [ ] Mobile swap transition between screens and tabs
- [x ] Mobile versions of the states not yet drawn: validation, data unavailable, rate limit, not found (9 Dec: not found and the invalid address state are responsive; data unavailable and rate limit built with 17 and 18; validation comes with 15; 12 Dec: validation built responsive with phone lists for its two tables; checked at 390 and 360 px with the phone-width pass)
- [ ] Tab bar, fixed footer actions, sheets; content scrolls but no scroll bar is ever visible

## Phase 8: live site (SPEC 11)

- [x] Deployed to a public URL (10 Dec: https://quibble-rho.vercel.app on Vercel, deployed from `main`; every merge since redeploys, checked with `/api/health` and live audits)
- [ ] The five variables in `.env.example` set locally and on the host; only `NEXT_PUBLIC_SITE_URL` reaches the browser (moved from Phase 0 by the owner, 4 Dec)
- [ ] Database on a hosted Postgres; row rate measured and within the tier (11 Dec: Neon, 1.7 GB of the 5 GB ceiling, about 4.3 million trades; the row rate since 4 Dec is in `/api/health`; ticked once the rate is written down against the ceiling)
- [ ] Collector schedule confirmed running in production
- [ ] Three real sample wallets chosen from collected data, their audits saved
- [ ] Index headline figures computed from real data and shown on Home and Index
- [ ] No placeholder such as `[X.XX]` or "Illustrative" left on the live site (12 Dec: none left in the app code outside the development-only pages; confirm on the live site after the last merge)

## Phase 9: extras, each behind a flag

> Owner, 8 Dec 2026: all five are built, in this order: Jupiter hand-off, sandwich flag, CSV export, best-pool comparison, Blink. Each sits behind its flag in `src/config/features.ts`; on 13 Dec any that is not fully working and tested stays off.

In this order. One that cannot be finished cleanly by 13 Dec stays behind its flag, switched off (it is not removed from this list; write the reason beside it).

- [ ] Trade hand-off to Jupiter (screens 13 and M11); current link or widget option confirmed first
- [ ] Probable sandwich flag with block-order confirmation (SPEC 4.8; screen 07)
- [ ] CSV export
- [ ] Best-pool comparison
- [ ] Report-card Blink, or a share image if the Blink feels like a gimmick

## Phase 10: submission (SPEC 14)

- [ ] Feature freeze on 13 Dec
- [ ] README: what it is, setup steps, `.env.example`
- [ ] README section "How CoinGecko API is used", naming each endpoint
- [ ] README section "How Solana is used"
- [ ] Two to four screenshots or GIFs
- [ ] Fresh-clone test passes on a clean machine
- [ ] CoinGecko attribution on every screen that shows data
- [ ] No API key anywhere in the repo history
- [ ] Demo video, 3 minutes or less, public
- [ ] Submitted on the Trading track listing only
- [ ] Live link, repo and video opened in a private window to confirm they are public

## Never cut

- The hand-checked tests
- Confidence flags and "Not judged"
- The Method page and published validation
- Attribution
