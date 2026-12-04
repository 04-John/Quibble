"""Check the fee convention in SPEC 4.2 against real trades (owner's decision 2, 4 Dec 2026).

Convention under test: the fee is taken from the input token, so
  after a buy  (quote in, base out): pool price = p * (1 - f)
  after a sell (base in, quote out): pool price = p / (1 - f)

If that holds, a small buy fills at mid / (1 - f) and a small sell at mid * (1 - f).
Small buys and sells in the same block then show a buy/sell gap of about
1/(1-f)^2 - 1 (roughly 2f), and removing the fee as above closes the gap to
about zero (what remains is price impact and price moves inside the block).

Run: python3 -I notebooks/fee_convention_check.py   (stdlib only)
"""

import json
import statistics
from collections import defaultdict
from decimal import Decimal, getcontext
from pathlib import Path

getcontext().prec = 50
ROOT = Path(__file__).resolve().parent.parent
FIX = ROOT / "tests" / "fixtures"

onchain = {p["pool"]: p for p in json.loads((FIX / "onchain" / "pool-fees.json").read_text())["pools"]}

CASES = [
    ("Orca SOL/USDC", "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE", "pool.json", "pool-trades.json"),
    ("Orca ZEC/SOL", "2TAgfogn8JRwwTnsGKUa6WUT5Xdv1iMEzfEDMor68X9C", "pool-zec-sol-orca.json", "pool-trades-zec-sol-orca.json"),
]


def mint(rel):
    return rel["data"]["id"].split("_", 1)[1]


def pct(x):
    return f"{x * 100:.4f}%"


for label, pool, pool_file, trades_file in CASES:
    p = json.loads((FIX / "coingecko" / pool_file).read_text())["response"]["data"]
    base, quote = mint(p["relationships"]["base_token"]), mint(p["relationships"]["quote_token"])
    f = Decimal(onchain[pool]["fee_rate_millionths"]) / Decimal(1_000_000)
    trades = [t["attributes"] for t in json.loads((FIX / "coingecko" / trades_file).read_text())["response"]["data"]]

    rows = []
    for a in trades:
        fa, ta = Decimal(a["from_token_amount"]), Decimal(a["to_token_amount"])
        if a["kind"] == "buy":
            assert a["from_token_address"] == quote and a["to_token_address"] == base, "buy is not quote -> base"
            fill = fa / ta  # quote paid per base received
        else:
            assert a["from_token_address"] == base and a["to_token_address"] == quote, "sell is not base -> quote"
            fill = ta / fa  # quote received per base given
        rows.append({"block": a["block_number"], "kind": a["kind"], "fill": fill, "usd": Decimal(a["volume_in_usd"]), "tx": a["tx_hash"]})

    median_usd = statistics.median([r["usd"] for r in rows])
    small = [r for r in rows if r["usd"] <= median_usd]
    by_block = defaultdict(lambda: {"buy": [], "sell": []})
    for r in small:
        by_block[r["block"]][r["kind"]].append(r)

    raw_gaps, adj_gaps, examples = [], [], []
    for blk, s in sorted(by_block.items()):
        if not s["buy"] or not s["sell"]:
            continue
        b = statistics.median([r["fill"] for r in s["buy"]])
        q = statistics.median([r["fill"] for r in s["sell"]])
        raw = b / q - 1
        adj = (b * (1 - f)) / (q / (1 - f)) - 1
        raw_gaps.append(raw)
        adj_gaps.append(adj)
        if len(examples) < 2 and len(s["buy"]) == 1 and len(s["sell"]) == 1:
            examples.append((blk, s["buy"][0], s["sell"][0]))

    expected = 1 / (1 - f) ** 2 - 1
    print(f"\n=== {label}  ({pool})")
    print(f"fee from on-chain account: {pct(f)}   trades: {len(rows)}   small (<= median ${median_usd:.2f}): {len(small)}")
    print(f"blocks with a small buy and a small sell: {len(raw_gaps)}")
    if raw_gaps:
        print(f"median buy/sell gap, raw fills:          {pct(statistics.median(raw_gaps))}")
        print(f"expected gap from fee alone, 1/(1-f)^2-1: {pct(expected)}")
        print(f"median gap after removing the fee:       {pct(statistics.median(adj_gaps))}")
        print(f"blocks where raw buy fill > sell fill:   {sum(g > 0 for g in raw_gaps)} of {len(raw_gaps)}")
    for blk, b, s in examples:
        bm, sm = b["fill"] * (1 - f), s["fill"] / (1 - f)
        print(f"  example block {blk}:")
        print(f"    buy  {b['tx'][:12]}..  fill {b['fill']:.10f}  x (1 - f) = {bm:.10f}")
        print(f"    sell {s['tx'][:12]}..  fill {s['fill']:.10f}  / (1 - f) = {sm:.10f}")
        print(f"    raw gap {pct(b['fill'] / s['fill'] - 1)}  ->  after fee removal {pct(bm / sm - 1)}")
    print(f"second-order difference between p*(1-f) and p/(1+f): {pct(f * f / (1 + f))} of price")
