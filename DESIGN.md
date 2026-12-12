---
version: alpha
name: "quibble (execution audit)"
description: Friendly, compact and round. Bricolage Grotesque titles over Google Sans Flex text at 14px, white cards on a soft grey ground, one near-black hero card with the key figure in yellow, pills for every control, green for the one action. The look is carried over from the owner's Trade Pools screens.
colors:
  ground: "#F4F5F6"
  card: "#FFFFFF"
  soft: "#F1F2F4"
  soft-strong: "#EBEDEF"
  line: "#E5E7EB"
  line-strong: "#C9CED6"
  ink: "#0C110E"
  muted: "#5F6673"
  mid: "#8C949C"
  primary: "#16B35A"
  on-primary: "#0C110E"
  primary-ink: "#0E7F3F"
  primary-wash: "#E3F6EA"
  highlight: "#FFCD36"
  highlight-wash: "#FFF4CF"
  hero: "#0C110E"
  on-hero: "#FFFFFF"
  on-hero-muted: "#A3ABA6"
  on-hero-green: "#4ADE80"
typography:
  display:
    fontFamily: Bricolage Grotesque
    fontSize: 46px
    fontWeight: 700
    lineHeight: 1.06
    letterSpacing: -0.025em
  title:
    fontFamily: Bricolage Grotesque
    fontSize: 26px
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: -0.02em
  heading:
    fontFamily: Google Sans Flex
    fontSize: 17px
    fontWeight: 700
    lineHeight: 1.3
  card-title:
    fontFamily: Google Sans Flex
    fontSize: 15px
    fontWeight: 700
    lineHeight: 1.35
  row-title:
    fontFamily: Google Sans Flex
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.35
  body:
    fontFamily: Google Sans Flex
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
  small:
    fontFamily: Google Sans Flex
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.45
  caption:
    fontFamily: Google Sans Flex
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.4
  figure-xl:
    fontFamily: Bricolage Grotesque
    fontSize: 40px
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: -0.025em
  figure-lg:
    fontFamily: Bricolage Grotesque
    fontSize: 24px
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: -0.02em
rounded:
  logo: 9px
  card-sm: 16px
  card: 18px
  hero: 22px
  full: 9999px
spacing:
  "1": 4px
  "2": 8px
  "3": 12px
  "4": 16px
  "5": 20px
  "6": 24px
  "7": 28px
  "8": 32px
  "16": 64px
  "24": 96px
  container: 1120px
  sidebar: 212px
motion:
  state-change:
    duration: 140ms
    timingFunction: cubic-bezier(0.16, 1, 0.3, 1)
  surface-enter:
    duration: 280ms
    timingFunction: cubic-bezier(0.16, 1, 0.3, 1)
  page-enter:
    duration: 520ms
    timingFunction: cubic-bezier(0.16, 1, 0.3, 1)
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    height: 40px
    padding: 0 16px
  button-secondary:
    backgroundColor: "{colors.soft-strong}"
    textColor: "{colors.ink}"
    rounded: "{rounded.full}"
    height: 40px
    padding: 0 16px
  card:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.card}"
    padding: 20px
  hero-card:
    backgroundColor: "{colors.hero}"
    textColor: "{colors.on-hero}"
    rounded: "{rounded.hero}"
    padding: 26px
  input:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.full}"
    height: 46px
---

# Design system

The drawn screens are the layout reference: 19 desktop screens, 13 mobile screens and a design system board. `design/ui.css` is the exact source for every class and keyframe; port it instead of re-deriving values. This file states the rules.

The look is carried over from the owner's Trade Pools project (the agri-investment app screens), adapted to this product. Where that project showed a deal, this one shows a wallet or a swap; where it showed funding slots, this one shows the three parts of a cost.

## Overview

Consumer-fintech friendly, not a trading terminal. Compact type, round shapes, and one dark card per screen that holds the figure the user came for.

- **One hero card per screen.** Near-black, 22px radius, white text, one 40px figure.
- **Everything is a pill.** Buttons, chips, filters, inputs, bar segments and chart columns all have fully round ends.
- **Cards float on grey.** White cards with no border and no shadow on a soft grey ground.
- **Evidence one click away.** Any figure opens to the trades behind it.
- **Honest about uncertainty.** Confidence and coverage sit beside every result.

## Colors

- **Ground `#F4F5F6`, cards `#FFFFFF`.** The landing page is the exception: a white ground with grey cards.
- **Ink `#0C110E`** for text, the hero card, the selected filter and the active menu item.
- **Green `#16B35A`** is the one action: the primary button on each screen. Its text is ink, not white. Green also marks a result that beat expectations (text `#0E7F3F` on wash `#E3F6EA`, or `#4ADE80` on the hero card).
- **Yellow `#FFCD36`** is the highlight: the key figure on the hero card, avatars, the tilted sticker, and the unexplained segment of a cost bar on the hero card.
- **Muted text `#5F6673`**, or `#A3ABA6` on the hero card.
- Token avatars rotate through yellow, green, beige `#E9E1CF`, ink and soft grey.

Cost is drawn in ink (or yellow on the hero card). There is no red anywhere.

A dark theme exists in `ui.css` under `[data-theme="dark"]`. Light is the default and the one to ship first.

## Typography

Two families, both free on Google Fonts.

- **Bricolage Grotesque** for the landing headline, page titles and the few large figures. It has character, so it is used sparingly and never below 20px.
- **Google Sans Flex** for everything else: body, labels, buttons, tables. It has tabular figures, which are switched on for the whole app. Inter is the fallback if it fails to load.

The scale is deliberately small. Body is 14px, tables and supporting text 13px, captions 12px. Headings step up gently: 14, 15, 17, then a 26px page title. One 40px figure per screen (34px on mobile) is the largest thing on any app page; the landing headline is the only text above that, at 46px. Nothing uses a weight above 700.

If a screen looks loud, the fix is to remove size, not add it: at most one title, one large figure, and everything else at 12 to 15px.

## Layout

- **Public pages** (landing, shared report, not found): a top bar 64px high with the logo, text links, and a green pill on the trailing side. Content is centred at 1120px.
- **App pages** (report, swap, index, pre-trade, method, states): a 212px white side menu with the logo, four pill menu items (the active one is an ink pill with white text) and "Connect wallet" pinned to the bottom. Content fills the rest on grey, with 22px top padding and fluid side padding `clamp(16px, 3vw, 32px)`. Below 860px the side menu becomes a top row.
- **Page header:** a small muted line, a 26px title, then round 38px icon buttons and a yellow avatar on the trailing side.
- **Rhythm:** 18px between sections on app pages, 56px on the landing page, 16px between cards. Cards have 20px padding.
- **Lists** are rows inside one white card: a round avatar, a bold title with a muted line under it, right-aligned figures each with a small muted caption, then a chip or grade.

## Elevation & Depth

Flat. Cards have no border and no shadow; they separate by colour from the ground. A shadow appears only on hover lift (`0 14px 32px rgba(12,17,14,.1)`), on dialogs (`0 24px 60px rgba(12,17,14,.28)`) and under a hovered green button.

## Shapes

Radius 22px for the hero card, dialogs and mobile sheets; 18px for cards; 16px for mobile cards and the sticker; fully round for everything else. Rows inside a card are divided by a 1px `#E5E7EB` line.

## Motion & Micro-interaction

One easing curve: `cubic-bezier(0.16, 1, 0.3, 1)`. Three durations.

| What moves | Duration | How |
| --- | --- | --- |
| Hover and press | 140ms | Colour changes; a pressed pill scales to 0.97 |
| Text link hover | 280ms | Turns green and its arrow moves 4px |
| Card and quick-action hover | 280ms | Lifts 2 to 3px; cards gain a soft shadow |
| Page change (the swap) | 800ms | See "The swap" below |
| List rows | 280ms | Rise in, 40ms apart, first seven only |
| Cost bar segments | 520ms | Grow from the leading edge, 80ms apart |
| Bars and chart columns | 520ms | Grow from zero, starting 180ms after the page |
| Active menu item | 280ms | The ink pill pops in from 0.96 scale |
| Sticker | 520ms | Drops in and settles at a 3 degree tilt, 400ms after the page |
| Dialog | 280ms | Scrim fades; panel pops from 0.96 scale |
| Toast | 280ms | A black pill drops in from the top; leaves after 2.6s |
| Mobile: next screen | 520ms | Content slides in 24px from the side, 50ms apart |
| Mobile: sheet | 520ms | Slides up from the bottom over a fading scrim |
| Mobile: active tab | 280ms | A green dot pops in under the label |
| Loading | loop | Skeleton of the coming page with a 1.4s shimmer; two bars keep crossing at the top edge; two-bar loader beside the label |

Use the View Transitions API or Framer Motion for route changes. Numbers never count up, charts never bounce, nothing loops except loading, and `prefers-reduced-motion` turns all movement off.

### Logo

The logo is two swap bars and the wordmark. The bars stand for the two sides of a trade.

- Files: `design/logo/quibble-logo-light.svg`, `quibble-logo-dark.svg`, `quibble-mark-light.svg`, `quibble-mark-dark.svg`. The mark files are the app icon and favicon.
- The wordmark is outlines, not live text. Never set "quibble" in a font in place of the logo.
- Colours: bars black `#0C110E` and green `#16B35A` on light; white and `#4ADE80` on dark. The bars are never one colour.
- In the interface, build the bars as two elements so they can move (see `.qb` in `design/ui.css`); the wordmark can be the SVG.
- Hover: the bars trade places (each moves 31.6% of its own length toward the other), 520ms.

### The swap

Moving through the product should feel like the logo: two things trading places.

| Moment | What happens |
| --- | --- |
| Route change starts | Two 3px bars appear at the top edge: green enters from the right, black from the left 90ms later. They cross and leave, 800ms in all |
| Old page | Slides 18px toward the leading side and fades out, 280ms |
| New page | Sections arrive from alternate sides (odd from the leading side, even from the trailing side), 18px, 520ms, 60ms apart |
| Logo | The bars start swapped and settle into place, green first, black 90ms later, 700ms |
| Mobile | Same idea: rows arrive from alternate sides, 20px; forward navigation leads from the trailing side, back from the leading side |
| Data still loading | The top bars keep crossing back and forth and the skeleton shows; when data arrives the skeleton cross-fades to content in 280ms, with no layout shift |

Build it with the View Transitions API (or Framer Motion). Keep it quick and quiet; it must never delay input. With `prefers-reduced-motion`, replace all of it with a plain 140ms fade.

### Skeletons

No route ever shows a blank screen or a lone spinner.

- Each data page has a skeleton in the exact layout of the finished page: same cards, same row heights, so nothing jumps when data arrives.
- Shapes are pills and rounded blocks in `--bg3` with a 1.4s shimmer; on the dark hero card they use the dark shimmer in `ui.css`.
- The menu, logo and footer are real, never skeletons.
- A small two-bar loader (`.swapl`) sits beside a short label such as "Loading the report".
- Use Next.js `loading.tsx` per route so the skeleton shows instantly on navigation.
- Drawn examples: screens 20 to 23 and M14, M15. Build the same for every other data route.
- The audit itself (screen 04) keeps its own progress screen with the live count; skeletons are for page loads.

## Voice & Content Strategy

- Plain and direct, like the Trade Pools copy: "See what your swaps really cost."
- One short muted line under each figure says what it means.
- Evidence over reassurance: "21 of 24 similar trades did better".
- Say "probable" for anything inferred and "estimate, not a quote" on every forward-looking figure.
- Buttons are verb first: "Audit wallet", "Share report", "Continue to Jupiter".
- A swap that cannot be judged reads "Not judged" with the reason.
- No emoji, no promises of savings, no advice on what to buy or sell.

Formats: percentages to two decimals; USD to the cent below $100 and to the dollar above; addresses as first four and last four characters.

## Components

- **Logo.** Two offset pill bars (black above, green below and ahead) followed by the wordmark "quibble" in Gabarito 800 outlines with a curved q and l. 30px high in the top bar and side menu. Files in `design/logo/`.
- **Hero card.** Muted label, the figure at 40px (white, or yellow when it is the single headline), a cost bar, a row of chips, then a row of quick actions.
- **Quick action.** A 44px translucent circle with an 18px icon and a 12.5px label under it. Four at most.
- **Cost bar.** Three pill segments with 4px gaps: fee, expected impact, unexplained. 22px tall on a hero card, 8px inside a list card. Always paired with labels or chips that name the parts.
- **Chip.** 24px pill, 12px weight 600. Variants: soft grey, green wash, yellow, ink.
- **Avatar.** A 36px circle with a three-letter code at 10px weight 700.
- **Grade.** A 26px circle. A and B on green wash, C on soft grey, D and F inverted to ink.
- **Segmented filter.** Pills inside a soft grey pill; the selected one is ink with white text.
- **Stat card.** A small white card with a 17px bold figure and a muted line.
- **Timeline step.** A 28px circle joined by a 2px line: green with a tick when done, ink with a yellow dot when current, outlined when waiting.
- **Sticker.** A yellow 16px-radius card tilted 3 degrees, overlapping the hero card on the landing page.
- **Dialog.** 430px wide, 22px radius, a title row with a round close button, at most two pill actions.
- **Mobile.** The header is a muted line over a 21px title with round icon buttons. Body text is 14.5px and buttons are 48px tall. The tab bar is 76px with four items; the active one is ink with a green dot under it. Screens with one main action use a fixed footer button instead. Sheets replace dialogs. No scroll bars are shown.

## Do's and Don'ts

- Do keep one hero card and one green button per screen.
- Do give every control fully round ends. Desktop buttons are 40px tall; on mobile nothing tappable is under 44px.
- Do show coverage beside every total and repeat every charted value as text.
- Do use real `button`, `a`, `input` and `label` elements.
- Don't add borders or shadows to resting cards.
- Don't use red, gradients, glows or emoji.
- Don't use a monospace face or uppercase labels.
- Don't exceed the type scale. No text above 26px on an app page except the one 40px figure.
- Don't hide low-confidence rows; fade them and explain them.
- Don't use CoinGecko's logo or mascot as part of the brand, or write that they partner with or endorse the product.

## Lead lines and wording

Each data page opens with one plain sentence that answers its question (20px semibold, 17px on phone; `LeadLine`), then the details (owner, 12 Dec 2026). Headlines and hero figures say "Extra cost"; the term "unexplained cost" appears on the Method page and in the label's tooltip. Home: "Every swap comes with a receipt you never get." Footer tagline: "quibble. Because small costs add up."

## Attribution

Required on every screen that shows data, as linked text in the footer (on mobile, at the foot of the Method screen and on any shared image):

- "On-chain data provided by GeckoTerminal" linking to `https://www.geckoterminal.com`
- "Powered by CoinGecko API" linking to `https://www.coingecko.com/en/api/`

Also one quiet line, "On-chain data provided by GeckoTerminal" (caption size, muted, underlined link), directly under the main data block of the wallet report, swap evidence, `/costs` and `/check/[mint]`, as the attribution guide asks for the credit close to the data (owner, 12 Dec 2026). One per page.

## Screen map

Every screen and where each control leads. Routes are suggestions for the Next.js app.

### Desktop

| # | Screen | Route | Controls and where they go |
| --- | --- | --- | --- |
| 01 | Home | `/` | Audit wallet → 04. Connect wallet → 03. Sample cards → 05. Open the index → 10. Read the method → 14 |
| 02 | Home, invalid address | `/` (error state) | Clear → 01. Connect wallet instead → 03. Open a sample → 05 |
| 03 | Connect wallet (dialog) | over current page | A wallet → 04. Paste an address instead, or Close → 01 |
| 04 | Audit in progress | `/wallet/[address]` (loading) | Cancel → 01. Finishes → 05. No swaps → 16. Data error → 17. Too many requests → 18 |
| 05 | Wallet report | `/wallet/[address]` | A swap row → 06 (or 07 if flagged). Share report → 08. Export CSV → toast, stays. Filters re-sort in place. Audit another wallet → 01 |
| 06 | Swap evidence | `/wallet/[address]/swap/[signature]` | Back → 05. Previous and Next step through swaps. Check the token before trading → 12. Solscan links open a new tab. How these numbers are calculated → 14 |
| 07 | Probable sandwich | same route, flagged swap | As 06, plus a Solscan link on each of the three trades |
| 08 | Share report (dialog) | over 05 | Copy link → button reads "Copied". Open the shared view → 09. Download as an image → file. Close → 05 |
| 09 | Shared report card | `/r/[address]` | Audit your own wallet → 01. How this is calculated → 14 |
| 10 | Execution index | `/costs` | A token row → 12. See the validation → 15 |
| 11 | Pre-trade check, pick a token | `/check` | Check, or a token card → 12. See every tracked token → 10 |
| 12 | Pre-trade check, result | `/check/[mint]` | Side, size and presets update in place. Trade on Jupiter → 13. All tokens → 11. Audit a wallet → 01 |
| 13 | Leaving for Jupiter (dialog) | over 12 | Continue to Jupiter → new tab. Stay here, or Close → 12 |
| 14 | Method | `/method` | Contents links scroll within the page. See the validation → 15 |
| 15 | Validation results | `/method/validation` | Back → 14. Open the full table → the repo |
| 16 | No swaps found | `/wallet/[address]` (empty) | Try another wallet → 01. Open a sample → 05. Check a trade → 11 |
| 17 | Data unavailable | `/wallet/[address]` (error) | Try again → 04. Open the saved report → 05. Audit another wallet → 01 |
| 18 | Too many requests | any audit route | Button stays disabled until the timer ends. Open a sample → 05. Browse the index → 10 |
| 19 | Page not found | any unknown route | Audit a wallet → 01. Open the index → 10. Check a trade → 11 |
| 20 | Wallet report, loading | `/wallet/[address]` (loading) | Menu only; becomes 05 |
| 21 | Swap evidence, loading | `/wallet/[address]/swap/[signature]` (loading) | Menu only; becomes 06 |
| 22 | Execution index, loading | `/costs` (loading) | Menu only; becomes 10 |
| 23 | Pre-trade check, loading | `/check/[mint]` (loading) | Menu only; becomes 12 |

The menu on every desktop screen (top bar on public pages, side menu on app pages): logo → 01, Audit → 01 or 05, Index → 10, Pre-trade check → 11, Method → 14, Connect wallet → 03.

### Mobile

| # | Screen | Controls and where they go |
| --- | --- | --- |
| M1 | Home | Audit wallet → M3. Connect wallet → M2. Sample card → M4 |
| M2 | Connect wallet (sheet) | A wallet → M3. Paste an address instead, or tap the scrim → M1 |
| M3 | Audit in progress | Cancel → M1. Finishes → M4. No swaps → M13 |
| M4 | Report | Share icon → M7. See all swaps → M5 |
| M5 | Swaps | A swap → M6. Back → M4. Filters re-sort in place |
| M6 | Swap evidence | Back → M5. Check the token before trading → M10. Solscan opens the browser |
| M7 | Share (sheet) | Copy link → button reads "Link copied". Save as an image → file. Close → M4 |
| M8 | Index | A token → M10 |
| M9 | Pick a token | A token → M10 |
| M10 | Pre-trade result | Side and size update in place. Trade on Jupiter → M11. Back → M9 |
| M11 | Leaving for Jupiter (sheet) | Continue → Jupiter. Stay here → M10 |
| M12 | Method | Read-only |
| M13 | No swaps found | Try another wallet → M1. Open a sample → M4 |
| M14 | Report, loading | Tab bar only; becomes M4 |
| M15 | Swaps, loading | Tab bar only; becomes M5 |

The tab bar: Audit → M1, Index → M8, Check → M9, Method → M12. It is hidden on screens with a fixed primary action (M3, M6, M10) and under sheets.

On M4 the hero card has four quick actions: Swaps → M5, Share → M7, Check → M9, Method → M12.

Not yet drawn for mobile: the probable-sandwich view, validation results, and the data-unavailable, rate-limit and not-found states. Build them from the desktop versions using the mobile header, body and footer pattern.

On mobile, content scrolls but a scroll bar is never visible. The drawn phone screens have scrolling turned off so the canvas shows a clean frame; the real app must scroll.
