# Start here

This folder is the complete handoff for building **quibble**, the Solana swap-cost audit, with Claude Code.

## What is in it

| File | What it is |
| --- | --- |
| `CLAUDE.md` | Rules, stack and build order. Claude Code reads this automatically. |
| `docs/SPEC.md` | The full specification. Section 4 is the source of truth for every calculation. |
| `docs/BUILD_CHECKLIST.md` | Every agreed item as a tick list, in build order. |
| `docs/PROMPTS.md` | One ready-to-paste prompt for each phase, backend first, plus the end-of-session check. |
| `.env.example` | The five environment variable names. Real values go in `.env.local`, never in git. |
| `DESIGN.md` | The design system and the screen map: every screen, its route, and where each control leads. |
| `design/ui.css` | The exact stylesheet behind the drawn screens. |
| `design/screens/` | The 39 drawn screens as markup, plus `canvas.json`. Reference only; see the note below. |
| `design/logo/` | The final quibble logo and app icon as SVG, for light and dark backgrounds. |

## Set up

1. Create an empty folder for the project and copy everything in this folder into it.
2. Run `git init` and make the first commit.
3. Open the folder in Claude Code.
4. Paste the first prompt below.

## First prompt

```text
Read CLAUDE.md, docs/SPEC.md, docs/BUILD_CHECKLIST.md and DESIGN.md in full before doing anything.

Then:
1. Tell me in a short list what you understand we are building and the order you will build it in.
2. List anything in those files that is unclear or contradictory. Do not guess; ask me.
3. Start Phase 0 and Phase 1 of docs/BUILD_CHECKLIST.md. Stop and ask me for the CoinGecko API key and the database URL when you need them; never write a key into a file that is committed.

Work through docs/BUILD_CHECKLIST.md in order. Tick an item in that file only when it works and its check passes, and commit after each ticked item. Do not start a phase until the one before it is done. Do not build any page until the hand-checked swap tests pass.
```

After the first prompt, use `docs/PROMPTS.md`: it has one prompt for each phase, in order.

## Prompts for later

Resuming a session:

```text
Read docs/BUILD_CHECKLIST.md and git log. Tell me what is done, what is next, and continue from the first unticked item.
```

Building a screen:

```text
Build screen 05 from the Screen map in DESIGN.md. Use design/screens/Main.dc.html for layout and copy, and design/ui.css for every value. Wire it to the real API. Show me a screenshot when done.
```

Checking nothing was missed:

```text
Go through docs/BUILD_CHECKLIST.md item by item. For each ticked item, show me the file or test that proves it. For each unticked item, say whether it is not started, partly done, or blocked, and by what.
```

## About the screen files

The files in `design/screens/` were drawn in a design tool. They are plain HTML that uses the classes in `design/ui.css`, with a small script block at the end of each for sample data. They will not open correctly in a browser on their own, because the tool's runtime is not included. Claude Code should read them as the reference for layout, wording and class names, then rebuild each one as a React component.

Every number in them is made up for illustration. Token and DEX names are placeholders. None of it may reach the live site.

Screen file names map to the Screen map like this: `Home` 01, `HomeError` 02, `Connect` 03, `Loading` 04, `Main` 05, `SwapDetail` 06, `Sandwich` 07, `Share` 08, `Shared` 09, `Index` 10, `Tokens` 11, `Token` 12, `Handoff` 13, `Method` 14, `Validation` 15, `Empty` 16, `Unavailable` 17, `Limit` 18, `NotFound` 19, and `MHome` to `MEmpty` for M1 to M13. The loading skeletons are `ReportSkeleton` 20, `SwapSkeleton` 21, `IndexSkeleton` 22, `TokenSkeleton` 23, `MReportSkeleton` M14 and `MSwapsSkeleton` M15. `System` is the design system board.

## Before you start

- The name is quibble. Domain, X handle and trademark have not been checked; do that before you buy anything or submit.
- Request the Analyst API key now; the form closes 12 Dec 2026.
- Nothing in the spec has been run against the real API yet. Phase 1 exists to find out what holds.
