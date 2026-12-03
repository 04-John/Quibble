# Prompts for Claude Code, phase by phase

Paste one prompt at a time. Each matches a phase in `docs/BUILD_CHECKLIST.md` and names the spec sections that govern it. Do not skip ahead: the backend (phases 1 to 5) is finished and tested before any screen is built.

End every session with the check prompt at the bottom.

## Phase 0: scaffold

```text
Read CLAUDE.md, docs/SPEC.md, docs/BUILD_CHECKLIST.md and DESIGN.md in full.
Do Phase 0 of the checklist: scaffold the Next.js app as CLAUDE.md "Stack" and "Layout" describe, with TypeScript strict, Tailwind, Vitest, ESLint, gitleaks in pre-commit, the CI workflow and the package.json scripts under "Commands". Keep .env.example as it is. Ask me for nothing yet. Tick and commit each item.
```

## Phase 1: verify the data (SPEC 5 and 13)

```text
Do Phase 1. I will put COINGECKO_API_KEY in .env.local now; never print it or commit it.
Call every endpoint in SPEC section 5 once with real Solana inputs and save each response under tests/fixtures/. Then answer every open question in SPEC 13 from what came back, and write the answers into SPEC 13. In particular tell me plainly: does the wallet trades endpoint return Solana swaps, and is it one row per pool leg? If it does not, stop and show me the plan for the Helius module before writing it.
Then pick 20 real swaps from the fixtures and prepare the hand-calculation notebook in SPEC 10.1, with every step shown so I can check the arithmetic myself.
```

## Phase 2: database and collector (SPEC 7.2, 7.3, 7.6, 7.7, 7.8)

```text
Do Phase 2. Build the schema in SPEC 7.2, the typed CoinGecko client in 7.6 (Zod on every response, decimal parsing, shared rate limiter, retry, call counter), and the collector in 7.3. Propose the list of about 150 tracked pools with your reasoning and wait for my yes before committing it. Run the 14-day backfill, then show me the row counts per pool and the calls used. Schedule the collector and show me proof it ran twice on its own. Keep it under 20,000 calls a day and show the measured figure.
```

## Phase 3: cost engine (SPEC 4)

```text
Do Phase 3. Build src/engine one module at a time in the order of SPEC 4.2 to 4.7, each with unit tests written first. The engine must not import a network client, a database client or the clock. Use decimal.js throughout. After each module, run the 20 hand-checked swaps and show me a table of expected against actual. Do not move on while any differs by more than 0.01 percentage points. If SPEC 4 is silent or ambiguous on any case, stop and ask me; do not invent a rule.
```

## Phase 4: API routes (SPEC 6, 7.4, 7.5, 11)

```text
Do Phase 4. Build /api/audit, /api/index, /api/pretrade and /api/health to SPEC 7.4, with the audit output exactly in the SPEC 7.5 shape. Validate every input, return typed errors, add the per-IP rate limit, the 100-leg cap, the caching in 7.7 and the saved-audits-only mode from SPEC 11. Then audit three real wallets through the route and show me the JSON.
```

## Phase 5: validation (SPEC 10)

```text
Do Phase 5. Write the property-check script in SPEC 10.2 and run it over the database. Run the 200-leg cross-check in 10.3. Show me the full report. If a property fails, investigate and explain the cause before changing anything. Then reset the grade cut-offs in SPEC 4.7 from the real distribution, show me the old and new values, and publish the results in the repo as SPEC 10.5 lists.
```

## Phase 6: desktop interface (DESIGN.md)

```text
Do Phase 6. First port design/ui.css into the Tailwind theme and one global stylesheet, load the fonts, and build the shared parts, the quibble logo from design/logo/, the swap transition and the skeleton components as DESIGN.md "Logo", "The swap" and "Skeletons" describe. Show me a screenshot of the shell.
Then build the screens in this order: 05, 06, 10, 11, 12, 01, 02, 03, 04, 08, 09, 14, 15, 16, 17, 18, 19, with skeletons 20 to 23. For each, read its file in design/screens/, match it, wire it to the real API, and show me a screenshot beside the design. No made-up numbers anywhere.
```

## Phase 7: mobile interface

```text
Do Phase 7. Build M1 to M15 from design/screens/, plus the mobile states that were not drawn (listed at the end of DESIGN.md). Test at 390px wide. Content must scroll with no visible scroll bar. Show me a screenshot of each.
```

## Phase 8: live site (SPEC 11)

```text
Do Phase 8. Walk me through deploying: hosted Postgres, environment variables on the host, the production collector schedule. After deploy, confirm /api/health shows a recent collector run. Choose three real sample wallets from collected data, save their audits, and compute the headline index figures from real data. Then search the whole site and repo for any placeholder, "Illustrative" tag or sample figure and remove every one.
```

## Phase 9: stretch (SPEC 4.8, 9)

```text
Only if every item in phases 0 to 8 is ticked: do Phase 9 in the order listed, one item at a time. Before the Jupiter hand-off, check Jupiter's current documentation for the supported link or widget and show me what you found. Stop after each item and ask whether to continue. If an item cannot be finished cleanly, remove it completely rather than leaving it half done.
```

## Phase 10: submission (SPEC 14)

```text
Do Phase 10. Write the README with setup steps and the two sections "How CoinGecko API is used" (naming every endpoint) and "How Solana is used". Run the fresh-clone test in a clean directory. Scan the full git history for secrets. Check the CoinGecko attribution is on every screen that shows data. Draft the 3-minute video outline from SPEC 14. List anything on the checklist still unticked.
```

## The check prompt: run at the end of every session

```text
Go through docs/BUILD_CHECKLIST.md item by item. For each ticked item, name the file or test that proves it. For each unticked item, say whether it is not started, partly done or blocked, and by what. Then compare docs/SPEC.md section by section against the code and list anything in the spec that is not built and not on the checklist.
```
