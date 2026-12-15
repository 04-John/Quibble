# quibble: submission

**Every swap comes with a receipt you never get. quibble writes it.**

Live: <https://quibble-rho.vercel.app> · CoinGecko "Long Tail" hackathon, **Trading & Financial Markets** track, on Solana · Built during the hackathon, from 1 Dec 2026 · Full write-up: [README](README.md)

Demo video: <https://youtu.be/eaH_DCjEIQA>

## Try it in 60 seconds

1. **A sample wallet's report**, saved and opened at once: [/wallet/812AJc…](https://quibble-rho.vercel.app/wallet/812AJccFiXH1hefhaiSLWfKNfeE79i8w6xpa16s3W9nC)
2. **Its costliest swap, with the evidence:** reference price, fee, fitted impact, peers, Solscan links, and the network fee and any Jito tip: [BLOXIOM / SOL, 12 Dec](https://quibble-rho.vercel.app/wallet/812AJccFiXH1hefhaiSLWfKNfeE79i8w6xpa16s3W9nC/swap/3PcDmmccCVTSFVsCf175f9ncdpCgEVuKiBaEBuxmG5PCsBFUs3F8ATgTvBa3yheXHUKucT4sSL27XgauhJUx7LSx)
3. **Its receipt:** the shareable page, with "Get your receipt": [/r/812AJc…](https://quibble-rho.vercel.app/r/812AJccFiXH1hefhaiSLWfKNfeE79i8w6xpa16s3W9nC)
4. **Before a trade, any token by name:** open [/check](https://quibble-rho.vercel.app/check) and type `WIF` (it resolves to [dogwifhat](https://quibble-rho.vercel.app/check/EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm))
5. **A tracked token:** [/check for BONK](https://quibble-rho.vercel.app/check/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263): each pool's likely cost, the largest trade under 1%, and the token's facts
6. **The execution-cost index:** [/costs](https://quibble-rho.vercel.app/costs)
7. **How the method was tested, passes and fails:** [/method/validation](https://quibble-rho.vercel.app/method/validation)
8. **From Claude Code:** `claude mcp add --transport http quibble https://quibble-rho.vercel.app/api/mcp`, then ask: *"Using quibble, what would buying $1,000 of BONK cost, and in which pool?"* ([README: Use quibble from Claude, Cursor or your agent](README.md#use-quibble-from-claude-cursor-or-your-agent))

## What judges look for

- **Usefulness:** a wallet's real cost beyond fees and impact, a grade, and a check before the next trade: [README: What you can do](README.md#what-you-can-do).
- **CoinGecko data at work:** every price, trade and pool record comes from CoinGecko's on-chain endpoints: [README: How CoinGecko API is used](README.md#how-coingecko-api-is-used).
- **Execution:** 1,299 tests, CI on every push and a [fresh-clone run](.github/workflows/fresh-clone.yml) that follows the README on a clean machine; 27 of 27 hand-checked swaps reproduced within 0.01 percentage points, and every check published, fails included: [README: Validation](README.md#validation), [docs/VALIDATION.md](docs/VALIDATION.md).
- **Solana integration:** pool fees read from pool accounts on chain, mint and freeze authority, Token-2022 transfer fees, order inside a block, and each swap's network fee and Jito tip: [README: How Solana is used](README.md#how-solana-is-used).
- **Design and demo:** one design system across every screen, a loading skeleton for every page, the receipt, and the screenshots in the [README](README.md#screenshots).

## Mainnet

quibble reads Solana mainnet data only. It is read-only: it signs nothing and needs no wallet connection, only an address.
