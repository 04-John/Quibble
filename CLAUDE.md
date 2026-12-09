# Project guide for Claude Code

This repo is an entry for the CoinGecko "Long Tail" hackathon on Solana, Trading & Financial Markets track. The product is called **quibble**, always lowercase. It audits what a Solana wallet's swaps really cost, ranks them against peers, publishes an execution-cost index, and estimates the cost of a trade before it is made.

Read these before writing code:

- `docs/SPEC.md` is the full specification. Section 4 (methodology) is the source of truth for every calculation.
- `DESIGN.md` is the design system. Follow its tokens and rules for all interface work.
- `design/ui.css` is the stylesheet behind the drawn screens. Port its tokens, classes and keyframes into the Tailwind theme and one global stylesheet; do not re-derive values.
- The "Screen map" at the end of `DESIGN.md` lists every screen, its route, and where each control leads. Build every screen and state in it.
- `design/screens/` holds the 39 drawn screens as markup (`*.dc.html`) plus `canvas.json`. They are the reference for layout, wording and class names. Rebuild each as a React component; do not copy the design tool's script blocks or `support.js` reference. Every figure, token name and DEX name in them is illustrative and must not reach the live site.
- `docs/BUILD_CHECKLIST.md` is the full list of what was agreed, in build order. It is the record of progress: tick an item only when it works and its check passes, and commit after each ticked item. At the start of every session, read it and continue from the first unticked item. Never tick an item that is partly done, and never remove an item; if one cannot be done, leave it unticked and write the reason beside it.
- `START_HERE.md` and `docs/PROMPTS.md` have the setup steps and the phase-by-phase prompts the owner uses.

Brand and movement, all specified in `DESIGN.md`:

- **Logo.** `design/logo/` holds the final SVG files (full logo for light and dark, app icon for light and dark). Use them as they are; never retype the wordmark in a font or redraw the bars. The two bars are always black (white on dark) and green.
- **The swap.** Every route change plays the swap transition, and the logo bars trade places once. See "The swap" in `DESIGN.md`.
- **Skeletons.** Every data page has a loading skeleton in the shape of the page that is coming. No route may ever show a blank screen or a bare spinner.

Keep the name in a single constant.

If the spec and this file disagree, the spec wins. If the spec is silent or ambiguous on a calculation, stop and ask; do not invent a rule.

## Hard rules

1. **Never commit a secret.** API keys live only in `.env.local` and host environment variables. `.env.example` holds names only. A leaked key disqualifies the entry.
2. **Never fabricate a number.** No hard-coded or made-up figures in the app, the README or the tests. Sample wallets must be real wallets with real saved audits.
3. **Never show a guessed value.** When the engine cannot judge a swap, it returns nulls and `confidence: 'low'`. The interface shows "Not judged" and the reason.
4. **The engine is pure.** Nothing under `src/engine/` may import a network client, a database client or `Date.now()`. It takes data as arguments and returns values.
5. **The CoinGecko key stays on the server.** Only route handlers and the collector call CoinGecko. Nothing under `app/` client components may read it.
6. **Decimal maths for money and prices.** API amounts arrive as strings. Parse them with a decimal library (decimal.js). Do not use `parseFloat` before dividing.
7. **Attribution on every data screen**, as written in `DESIGN.md`.
8. **Tests before interface.** No page is built until the hand-checked swap tests in `tests/engine/` pass.

## Stack

- Next.js (App Router) and TypeScript, strict mode
- Tailwind CSS, with the `DESIGN.md` tokens defined once in the Tailwind theme
- Postgres with Drizzle ORM
- Zod for validating every API input and every external API response
- decimal.js for arithmetic on prices and amounts
- Recharts for charts
- Bricolage Grotesque (titles, large figures) and Google Sans Flex (everything else) via `next/font/google`, with Inter as the fallback
- View Transitions (or Framer Motion) for route changes, per the motion table in `DESIGN.md`
- `@solana/wallet-adapter-react` for wallet connect (public key only; nothing is signed)
- Vitest for tests; GitHub Actions runs them on every push

## Layout

```text
src/
  app/                 pages and API routes (see docs/SPEC.md 7.1)
  engine/              reference.ts cost.ts impact.ts peers.ts confidence.ts sandwich.ts audit.ts
  data/                coingecko.ts rpc.ts db.ts schema.ts
  types/
  components/
tests/
  engine/              unit tests with fixed inputs
  fixtures/            saved API responses and hand-checked swaps
notebooks/             validation notebooks
docs/SPEC.md
DESIGN.md
```

## Build order

Work through these in order. Do not start a step until the one before it is done and its checks pass. Section numbers refer to `docs/SPEC.md`.

1. **Scaffold.** Next.js app, TypeScript strict, Tailwind with the design tokens, Vitest, ESLint, a secret scanner in pre-commit, `.env.example`, CI workflow.
2. **CoinGecko client (`src/data/coingecko.ts`).** One typed function per endpoint in section 5, with Zod parsing, a shared rate limiter (420 requests a minute for the app, 80 for the collector; owner, 9 Dec 2026), and retry on 429 and 5xx. Save one real response per endpoint under `tests/fixtures/`.
3. **Confirm the open questions in section 13** with real calls, and write the answers into `docs/SPEC.md`. In particular: whether wallet trades returns Solana swaps. If it does not, build a Helius ingestion module that returns the same shape.
4. **Schema and database (`src/data/schema.ts`, `db.ts`).** Tables in section 7.2.
5. **Collector (`/api/collect`).** Section 7.3. Start it running as soon as it works.
6. **Engine.** Sections 4.2 to 4.7, one module at a time, each with unit tests. The hand-checked swaps in `tests/fixtures/` must pass to within 0.01 percentage points.
7. **Audit route (`/api/audit`).** Section 6 flow and section 7.5 output shape.
8. **Property checks.** Section 10.2, as a script that runs over the database and prints a report.
9. **Pages.** Wallet report first, then index, token and pre-trade check, home, method. Match the drawn screens.
10. **Index job and pre-trade route.** Section 4.9.
11. **Hardening.** Rate limit on `/api/audit`, the 100-leg cap, `/api/health`, error states in section 8.
12. **Extras, each behind a flag in `src/config/features.ts`, in this order (owner, 8 Dec 2026):** Jupiter hand-off, sandwich flag, CSV export, best-pool comparison, Blink. On 13 Dec any that is not fully working and tested stays off.
13. **README** with setup, "How CoinGecko API is used", "How Solana is used", and screenshots.

## Conventions

- Functions in the engine take a single typed argument object and return a typed result. No classes.
- Percentages inside the engine are plain numbers in percent units (1.28 means 1.28%). Convert for display only at the edge.
- Times are UNIX seconds in the engine and database; format for display in components.
- Every exported engine function has a doc comment naming the spec section it implements.
- One component per file. No inline hex colours in components; use the Tailwind tokens.
- Commit small and often, with messages that say what changed. The commit history is evidence the project was built during the hackathon.

## Commands

```text
npm run dev          start the app
npm test             run unit tests
npm run lint         lint and type-check
npm run db:push      apply the schema
npm run collect      run one collector pass locally
npm run checks       run the property checks and print the report
```

Create these scripts in `package.json` during the scaffold step.

## When unsure

- A CoinGecko field or parameter is not in the fixtures: call the endpoint, save the response as a fixture, then code against it. Do not code against a guessed shape.
- A calculation gives a surprising result: write a failing test with the real inputs first, then investigate.
- A feature is not in the spec: ask before adding it.
