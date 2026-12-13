# quibble

quibble shows what your Solana swaps really cost. Paste a wallet address and it measures each swap against the pool's price just before it, splits the cost into the pool fee, the price impact expected for that size, and whatever is left over, then ranks the swap against similar trades in the same pool. It also publishes a daily execution-cost index for the pools it tracks, and estimates what a trade would cost before you make it.

**Live site: <https://quibble-rho.vercel.app>**

Built for the CoinGecko "Long Tail" hackathon, Solana, Trading & Financial Markets track. Nothing is signed and no wallet connection is needed: an address is enough.

## Screenshots

![Home: paste a wallet; the "Costlier swaps" sample wallet's saved audit beside it](docs/screenshots/home.png)

![Wallet report for the "Costlier swaps" sample: unexplained cost, judged share, peer rank, findings and cost by DEX](docs/screenshots/wallet-report.png)

![One swap's evidence: where the cost went, the reference price and fill, and its peer group](docs/screenshots/swap-evidence.png)

![The execution-cost index (/costs): median total cost per trade by DEX, liquidity tier and trade size](docs/screenshots/costs.png)

## What you can do

| Page | Route | What it shows |
| --- | --- | --- |
| Home | `/` | Paste an address, or open one of three sample wallets with saved reports |
| Audit | `/audit` | The last report you opened, else your connected wallet's, else a start page with a paste box and the three sample wallets |
| Wallet report | `/wallet/<address>` | The last 30 days of swaps (up to 100 pool legs): the cost of each, its grade, its rank among peers, and the totals |
| Swap evidence | `/wallet/<address>/swap/<signature>` | How one swap was judged: the reference trade, the fee, the fitted impact, the peers, with Solscan links |
| Shared report | `/r/<address>` | A read-only copy of a saved report, with a share image |
| Execution-cost index | `/costs` | Daily median cost in the tracked pools, by DEX, liquidity tier and trade size, in basis points |
| Pre-trade check | `/check`, `/check/<mint>` | For a token and a size: each tracked pool's fee plus expected impact, and what similar trades paid on top |
| Method | `/method` | Every rule, in plain language |
| Validation | `/method/validation` | The checks the method was put through, with the results, passes and fails |

## Use quibble from Claude, Cursor or your agent

quibble is also an MCP server, at **`https://quibble-rho.vercel.app/api/mcp`** (Streamable HTTP, no key, read-only). It has three tools:

| Tool | Arguments | What it returns |
| --- | --- | --- |
| `check_trade_cost` | `token` (name, symbol or mint), `size_usd`, `side` (`buy` or `sell`) | Each pool's likely cost, the pool with the lowest likely cost, the notes the page shows, and a link to `/check/<mint>`. A name that matches several tokens returns the list, to call again with a mint |
| `get_wallet_report` | `address` | The saved report: wallet grade, its first sentence, extra cost, coverage and costliest swaps, with links. With no saved report it starts the same audit the site starts and returns its link, ready in a few minutes |
| `get_cost_index` | none | The latest day of the execution-cost index, with a link to `/costs` |

Every answer carries its links and the GeckoTerminal and CoinGecko attribution. The tools answer through the site's own routes, so they share its per-connection limits and its daily data allowance.

Claude Code:

```bash
claude mcp add --transport http quibble https://quibble-rho.vercel.app/api/mcp
```

Claude (desktop or web): Settings, Connectors, "Add custom connector", with the URL above.

Cursor (`~/.cursor/mcp.json`), and most other agents that read an `mcpServers` file:

```json
{
  "mcpServers": {
    "quibble": { "url": "https://quibble-rho.vercel.app/api/mcp" }
  }
}
```

## How it works

For every swap in a wallet, split into one leg per pool:

1. **Reference price.** The price of the pool's last trade before the swap, if it is at most 60 seconds old. Failing that, in order: a 1-second candle from that minute, a trade up to 5 minutes old, or a 1-minute candle, each at lower confidence. The reference trade's own fee is taken out, so the reference is the pool's price, not a fill.
2. **Total cost.** How much worse the swap's fill was than the reference, in percent.
3. **The three parts.** Total cost = pool fee + expected impact + unexplained cost. The fee comes from CoinGecko's pool record, the pool's name, or the pool account on chain. The expected impact is a straight line of cost against size, fitted to the pool's own trades over the 6 hours before the swap (24 hours when there are too few). What is left over is the unexplained cost, which is what the grade is based on.
4. **Peers.** Trades in the same pool, on the same side, within 30 minutes (2 hours if needed), between half and double the size. The swap's rank is the share of peers that did better.
5. **Confidence.** Every leg is high, medium or low confidence. A low-confidence leg is never given a guessed value: it is shown as "Not judged" with the reason, and left out of every total. If it has a reference trade and a peer group, it can still be "Judged against peers", because the pool fee cancels out of that comparison.
6. **Grades.** A to F from the unexplained cost: A up to 0.10%, B up to 0.50%, C up to 1.00%, D up to 2.50%, F above.

All the maths is in `src/engine/`, a pure module with no network or database access, tested against swaps worked out by hand. The full method is in [`docs/SPEC.md`](docs/SPEC.md), section 4, and on the [Method page](https://quibble-rho.vercel.app/method).

A collector stores every trade in the 97 tracked pools every 15 minutes (GitHub Actions, started by an outside scheduler). The index and the pre-trade check are built from those stored trades; an audit fetches what it needs for the wallet's own pools when it runs.

## How CoinGecko API is used

All market data comes from the CoinGecko API's on-chain (GeckoTerminal) endpoints, called only from the server (`src/data/coingecko.ts`). Every response is checked with a schema before it is used, every amount is read as an exact decimal, and requests share a rate limiter with retry on 429 and 5xx.

| Endpoint | What it feeds |
| --- | --- |
| `/onchain/networks/solana/wallets/{address}/trades` | The wallet report: finds the wallet's swaps over the last 30 days, one row per pool leg |
| `/onchain/networks/solana/pools/{pool}/trades/range` | The collector (every trade in the tracked pools, stored in Postgres), and each audit: the trades around a swap give its reference price, its peers and the impact fit |
| `/onchain/networks/solana/pools/{pool}/ohlcv/second` and `/minute` | The reference price when no prior trade is close enough: the 1-second candle, then the 1-minute candle (always low confidence) |
| `/onchain/networks/solana/pools/multi/{addresses}` | Each audit: the pool records for the wallet's pools (DEX, tokens, fee when given, reserves) |
| `/onchain/networks/solana/pools/{address}` | The hourly refresh of each tracked pool: fee when given, reserve in USD (the liquidity on the index and pre-trade pages) and token details |
| `/onchain/pools/megafilter` | Choosing the long-tail pools to track (`scripts/select-pools.ts`, run when the list was built) |

## How Solana is used

- **The swaps themselves.** Every swap audited is a Solana transaction, and every one on screen links to it on [Solscan](https://solscan.io).
- **Pool fees read on chain.** CoinGecko leaves the fee empty for most Solana pools, so quibble reads it from the pool's own account through a Solana RPC (`getMultipleAccounts`): Orca Whirlpool, Raydium CLMM, AMM v4 and CPMM, Meteora, and PumpSwap's fee configuration (`src/data/onchain-fee.ts`).
- **Token-2022 transfer fees.** The same read checks both tokens of a pool for a Token-2022 transfer fee. The method does not model transfer fees, so those pools' swaps are shown as "Not judged: pool fee unverified" rather than with a wrong cost.
- **Order inside a block.** CoinGecko gives a trade's block but not its position within the block. When that order matters for the reference price, quibble reads it with `getBlock`.
- **PumpSwap fees from the swap's own event.** A PumpSwap fee depends on the coin's market cap, so the audited swap's fee is read from its own transaction's event with `getTransaction`.

## Validation

The method was checked before it was trusted, and the results are published whether they pass or fail: on the [Validation page](https://quibble-rho.vercel.app/method/validation), and in full in [`docs/VALIDATION.md`](docs/VALIDATION.md) with the raw results in [`docs/validation/`](docs/validation/). The published run covers the 915,195 trades collected in the 97 tracked pools from 5 to 11 Dec 2026, and the latest saved audits of 18 wallets:

- **Hand-checked swaps:** 27 of 27 reproduced by the engine within 0.01 percentage points of the figure worked out by hand (`notebooks/`).
- **Property checks:** 4 of 5 pass. **Fail: cost rises with size within a pool** (44 of 75 pools, 90% required). The pools without a rise are mostly deep or stablecoin pools where cost hardly moves with size, so the direction is noise; where cost moves by more than 0.01 pp, it rises in 32 of 34.
- **Fee convention:** 4 of 5 pools pass. **Fail: GP / GLDx.** GP is a Token-2022 token with a 3% transfer fee; with the pool fee and one transfer fee removed, the gap closes to under 0.002 percentage points. Every pool with a transfer-fee token is now "Not judged: pool fee unverified".
- **Second method:** where the pool fee is under 0.1%, the 1-second candle and the prior trade agree within 0.1% in 67 of 67 sampled swaps; at 0.1% and over, in 6 of 115, because a candle closes on a fill with the fee in it. Candle references in those pools are therefore low confidence.
- **Peer check:** the peer gap worked out from exact costs and from ratios with the fee cancelled lands in the same band for 1,862 of 1,862 swaps.
- **Confidence:** of 1,180 audited legs, 35.3% are high, 24.7% medium and 40.1% "Not judged"; 328 of those 473 were still judged against peers.

## Limits

- A prior trade's price stands in for the pool's mid price. It is close to it, not the same.
- The fitted impact line assumes cost grows in proportion to size, which simplifies pools with concentrated liquidity.
- A routed swap is judged leg by leg. Whether the route itself was the best one is not judged.
- Priority fees and tips are network fees, outside the unexplained cost. This version does not show them.
- A report covers the last 30 days and at most 100 pool legs. Pools whose fee cannot be read or verified, and swaps with too few trades around them, are "Not judged" rather than guessed.
- The index and the pre-trade check cover the 97 tracked pools only.
- Estimates from public on-chain trades. Not financial advice.

## Run it locally

You need Node.js 20, a Postgres database, a CoinGecko API key on a plan that includes the wallet-trades and trades-by-range endpoints (Analyst or above), and a Solana RPC URL.

1. Clone and install:

   ```bash
   git clone https://github.com/04-John/Quibble.git quibble
   cd quibble
   npm ci
   ```

2. Start a database if you don't have one, for example with Docker:

   ```bash
   docker run -d --name quibble-db -e POSTGRES_PASSWORD=quibble -p 5433:5432 postgres:18
   ```

3. Copy `.env.example` to `.env.local` and fill it in. `.env.local` is never committed.

   | Variable | What to put |
   | --- | --- |
   | `COINGECKO_API_KEY` | Your CoinGecko API key (server only) |
   | `DATABASE_URL` | Your Postgres URL, e.g. `postgres://postgres:quibble@localhost:5433/postgres` for the container above |
   | `SOLANA_RPC_URL` | A Solana mainnet RPC URL; `https://api.mainnet-beta.solana.com` works for light use |
   | `COLLECT_SECRET` | Any long random string; it guards the collector and audit continuation routes |
   | `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` |

4. Create the tables, load the tracked pools (with their fees read on chain), and run one collector pass:

   ```bash
   npm run db:push
   npm run db:pools
   npm run collect
   ```

   For a quick first try, collect just two quiet pools for two minutes instead of the full pass:

   ```bash
   npm run collect -- --backfill --only AT2TVoJHLrT2N8c7bvEPp1km8tpjNdtSmeXZPPLBVSGQ,BqCfmajD8Z67KrVE8i4XN43vyPS9hppFAt5dPZFFaMfu --budget-minutes 2
   ```

5. Start the app and open <http://localhost:3000>:

   ```bash
   npm run dev
   ```

   An audit fetches its own data, so the wallet report works straight away. A collector pass stops after 10 minutes; on an empty database it backfills the last 14 days pool by pool, so run `npm run collect` again (or every 15 minutes, as the live site does) until every pool has caught up. `GET /api/health` lists the pools still behind. The index fills once a full day has been collected and the daily job has built it (`scripts/index-daily.ts`).

Other commands: `npm test` (unit tests), `npm run lint` (lint and type-check), `npm run checks` (the validation run over the database).

## Data and attribution

On-chain data provided by [GeckoTerminal](https://www.geckoterminal.com). Powered by [CoinGecko API](https://www.coingecko.com/en/api/). Every page that shows data carries both lines. Transaction links go to [Solscan](https://solscan.io).

## Licence

[MIT](LICENSE).
