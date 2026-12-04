"""Build and run notebooks/handcheck.ipynb (SPEC 10.1).

The notebook is the hand calculation; this file only writes its cells and executes it, so the
saved notebook always shows the output of the code above each output.

Run:  <python with nbformat, nbclient, ipykernel> notebooks/build_handcheck.py
"""

from pathlib import Path

import nbformat
from nbclient import NotebookClient

HERE = Path(__file__).resolve().parent

INTRO = r"""
# Hand-checked swaps (SPEC 10.1)

Twenty real Solana swaps, worked out by hand from the raw CoinGecko trade records, so the owner can check every step of the arithmetic. The TypeScript engine (Phase 3) must reproduce each **expected value** below to within 0.01 percentage points. This notebook does not import the engine: it is an independent check.

**What is worked out for each leg** (SPEC 4.1 to 4.4):

1. The trade record, as the API returned it.
2. **Fill price**, in the pool's quote token: quote given ÷ base received for a buy, quote received ÷ base given for a sell.
3. **Pool fee** `f`, in the order of SPEC 4.4: CoinGecko `pool_fee_percentage`, then the tier in the pool name, then the on-chain pool account (Orca Whirlpool, Raydium CLMM).
4. **Median trade size** in USD over the 6 hours before the swap (SPEC 4.2, owner's decision 3).
5. **Reference price**, rule 1 (prior trade): the most recent trade in the same pool from an earlier block, no more than 60 seconds old. A trade over 10 × the median size is skipped and the walk steps back, while the candidate is still within 60 seconds.
6. The fee is removed from the prior trade's fill (SPEC 4.2): after a buy, pool price = `p × (1 − f)`; after a sell, `p ÷ (1 − f)`.
7. **Total cost** (SPEC 4.3): `(fill − ref) ÷ ref` for a buy, `(ref − fill) ÷ ref` for a sell, in percent.

Rules decided by the owner on 4 Dec 2026 and written into SPEC 4.2, 4.4 and 4.7 (listed again at the end):

* The 6-hour window holds trades in blocks before the swap's block with a timestamp at or after `T − 21600`; a prior trade or 1-second candle qualifies when `T − t ≤ 60`. The median of an even count is the mean of the two middle values.
* When the nearest block holds several normal-sized trades, the fee is removed from each; if the pool prices are within 0.05% of each other, the reference is their median, otherwise the block order from the Solana RPC decides.
* A candle close is used as it is, with the pool fee as its uncertainty; a 1-second candle more than 60 seconds old means "Not judged: no recent price".
* Orca adaptive-fee pools: base fee, shown as "at least", medium confidence at most.

Arithmetic uses Python's `decimal` at 50 significant digits. API amounts are strings and are parsed directly, never through floating point. Numbers are printed to 12 to 16 significant digits; the expected values file keeps more.

Data: `tests/fixtures/handcheck/` (`swaps.json` lists the swaps and why each was chosen; `raw/` holds the API responses). Fees read on chain are in `tests/fixtures/onchain/handcheck-pool-fees.json`.
"""

SETUP = r'''
import base64
import gzip
import struct
import json
import re
from collections import defaultdict
from decimal import Decimal as D, getcontext
from pathlib import Path

getcontext().prec = 50
ROOT = Path.cwd().parent if Path.cwd().name == "notebooks" else Path.cwd()
FIX = ROOT / "tests" / "fixtures"
HC = FIX / "handcheck"
RAW = HC / "raw"
SPEC = json.loads((HC / "swaps.json").read_text())
BLOCK_ORDER = {b["slot"]: b["signatures"] for b in json.loads((FIX / "onchain" / "block-order-handcheck.json").read_text())["blocks"]}
ONCHAIN = {}
for name in SPEC["onchain_fee_files"]:
    ONCHAIN.update({p["pool"]: p for p in json.loads((FIX / "onchain" / name).read_text())["pools"]})

WINDOW_6H = 21600      # seconds, SPEC 4.2 / 4.4
MAX_AGE = 60           # seconds, SPEC 4.2 rule 1
OVERSIZE = D(10)       # "more than 10 times the pool's median trade size"


def s(x, n=16):
    """Print a Decimal to n significant digits, without exponent noise."""
    if x is None:
        return "-"
    return f"{x:.{n}g}" if abs(x) >= D("1e-6") or x == 0 else f"{x:.{n}e}"


def pct(x, n=8):
    return f"{x * 100:.{n}f}%"


def unix(iso):
    from datetime import datetime
    return int(datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp())


def load_trades(pool):
    """Raw trades/range pages for the minutes around the swaps, flattened."""
    doc = json.loads((RAW / SPEC["pools"][pool]["trades"]).read_text())
    rows = []
    for page in doc["pages"]:
        for t in page["data"]:
            a = dict(t["attributes"])
            a["id"] = t["id"]
            a["unix"] = unix(a["block_timestamp"])
            rows.append(a)
    return rows


def load_sizes(pool):
    """[block, unix, kind, volume_in_usd] for every trade in the 6-hour windows."""
    doc = json.loads(gzip.decompress((RAW / SPEC["pools"][pool]["sizes"]).read_bytes()))
    return doc["rows"]


def pool_record(pool):
    return json.loads((RAW / SPEC["pools"][pool]["record"]).read_text())["response"]["data"]


def mint(rel):
    return rel["data"]["id"].split("_", 1)[1]


def fill_price(a, base, quote):
    """SPEC 4.1: quote tokens per base token."""
    fa, ta = D(a["from_token_amount"]), D(a["to_token_amount"])
    if a["kind"] == "buy":
        assert a["from_token_address"] == quote and a["to_token_address"] == base, "buy must be quote -> base"
        return fa / ta, f"buy: quote given {fa} / base received {ta}"
    assert a["from_token_address"] == base and a["to_token_address"] == quote, "sell must be base -> quote"
    return ta / fa, f"sell: quote received {ta} / base given {fa}"


def pool_fee(pool):
    """SPEC 4.4 'Pool fee source': returns (f as a fraction, source, explanation lines)."""
    attrs = pool_record(pool)["attributes"]
    lines = []
    field = attrs.get("pool_fee_percentage")
    lines.append(f"1. CoinGecko pool_fee_percentage: {field!r}")
    if field not in (None, ""):
        return D(str(field)) / 100, "pool", lines
    m = re.search(r"(\d+(?:\.\d+)?)%\s*$", attrs.get("name") or "")
    lines.append(f"2. pool name {attrs.get('name')!r}: {'tier ' + m.group(1) + '%' if m else 'no fee tier'}")
    if m:
        return D(m.group(1)) / 100, "name", lines
    oc = ONCHAIN.get(pool)
    if oc and oc.get("fee_rate_millionths") is not None:
        lines.append(f"3. on-chain {oc['program']} account (slot {oc['slot']}): fee_rate = {oc['fee_rate_millionths']} millionths")
        if oc["program"] == "orca-whirlpool":
            # Whirlpool account: tick_spacing u16 @41, fee_tier_index_seed u16 @43, fee_rate u16 @45.
            raw = base64.b64decode(oc["data_base64"])
            tick_spacing, seed, fee_rate = struct.unpack_from("<HHH", raw, 41)
            assert fee_rate == oc["fee_rate_millionths"]
            adaptive = seed != tick_spacing
            lines.append(f"   raw bytes 41..46: tick_spacing {tick_spacing}, fee_tier_index_seed {seed}, fee_rate {fee_rate}"
                         + (" -> fee tier index differs from tick spacing: ADAPTIVE-fee pool, fee_rate is the base fee only" if adaptive else " -> static fee tier"))
            if adaptive:
                return D(fee_rate) / D(1_000_000), "onchain_base_fee", lines
        return D(oc["fee_rate_millionths"]) / D(1_000_000), "onchain", lines
    lines.append("3. no on-chain reading")
    return None, "unknown", lines


def median(values):
    v = sorted(values)
    n = len(v)
    if n == 0:
        return None, "no trades"
    if n % 2:
        return v[n // 2], f"n = {n} (odd): middle value is no. {n // 2 + 1} = {s(v[n // 2])}"
    a, b = v[n // 2 - 1], v[n // 2]
    return (a + b) / 2, f"n = {n} (even): mean of no. {n // 2} = {s(a)} and no. {n // 2 + 1} = {s(b)}"
'''

LEG = r'''
TRADES = {}
SIZES = {}
RESULTS = {}


def audit_leg(leg_ref, candles=None):
    """Work one leg through SPEC 4.1 to 4.4, printing every step. Returns the expected values."""
    pool, trade_id = leg_ref["pool"], leg_ref["trade_id"]
    if pool not in TRADES:
        TRADES[pool] = load_trades(pool)
        SIZES[pool] = load_sizes(pool)
    trades = TRADES[pool]
    rec = pool_record(pool)
    base, quote = mint(rec["relationships"]["base_token"]), mint(rec["relationships"]["quote_token"])
    a = next(t for t in trades if t["id"] == trade_id)
    T, B = a["unix"], a["block_number"]
    out = {"trade_id": trade_id, "tx_hash": a["tx_hash"], "pool": pool, "pool_name": rec["attributes"]["name"],
           "side": a["kind"], "block": B, "timestamp": T, "size_usd": a["volume_in_usd"]}

    print(f"Pool {rec['attributes']['name']}  {pool}")
    print(f"Step 1  trade {trade_id}")
    print(f"        block {B}, time {a['block_timestamp']} (T = {T}), {a['kind']}, size ${s(D(a['volume_in_usd']), 10)}")
    print(f"        {a['from_token_amount']} of {a['from_token_address'][:6]}.. -> {a['to_token_amount']} of {a['to_token_address'][:6]}..")

    fill, how = fill_price(a, base, quote)
    out["fill_price"] = fill
    print(f"Step 2  fill price = {how}")
    print(f"                   = {s(fill)} quote per base")

    f, source, lines = pool_fee(pool)
    print("Step 3  pool fee, in the order of SPEC 4.4:")
    for line in lines:
        print("          " + line)
    out["fee_pct"], out["fee_source"] = (f * 100 if f is not None else None), source
    if f is None:
        print("        fee unknown: the leg is not judged (SPEC 4.4)")
        out["status"] = "not judged: pool fee unknown"
        return out
    print(f"        f = {s(f)} ({pct(f, 4)}), source '{source}'")

    window = [D(r[3]) for r in SIZES[pool] if r[0] < B and r[1] >= T - WINDOW_6H]
    med, how = median(window)
    out["median_size_usd"] = med
    print(f"Step 4  trades in blocks before {B} with time >= T - 21600 = {T - WINDOW_6H}: {len(window)}")
    print(f"        median size: {how}")
    print(f"        oversize threshold = 10 x median = ${s(OVERSIZE * med, 10)}")

    by_block = defaultdict(list)
    for t in trades:
        if t["block_number"] < B and T - t["unix"] <= MAX_AGE:
            by_block[t["block_number"]].append(t)
    print(f"Step 5  earlier-block trades no more than 60 s old: {sum(map(len, by_block.values()))} in {len(by_block)} blocks; walk from the newest block:")
    def pool_price(t):
        p, _ = fill_price(t, base, quote)
        return (p * (1 - f), p, "x (1 - f)") if t["kind"] == "buy" else (p / (1 - f), p, "/ (1 - f)")

    chosen, ref = None, None
    for blk in sorted(by_block, reverse=True):
        rows = by_block[blk]
        small = []
        for t in rows:
            p, _ = fill_price(t, base, quote)
            big = D(t["volume_in_usd"]) > OVERSIZE * med
            print(f"          block {blk}  age {T - t['unix']:>2} s  {t['kind']:<4}  size ${s(D(t['volume_in_usd']), 8):>12}  fill {s(p, 12)}  {'over 10 x median: skip' if big else 'ok'}")
            if not big:
                small.append(t)
        if len(small) == 1:
            chosen = small[0]
            note = " (the block's other trades are oversized, so the choice does not depend on order in the block)" if len(rows) > 1 else ""
            print(f"        -> prior trade: {chosen['id']}{note}")
            pp, praw, op = pool_price(chosen)
            ref = pp
            print(f"Step 6  prior trade was a {chosen['kind']}: reference = p {op} = {s(praw)} {op.replace('f', s(f))} = {s(ref)}")
            out["reference"] = {"price": ref, "source": "prior_trade", "age_seconds": T - chosen["unix"], "trade_id": chosen["id"],
                                "tx_hash": chosen["tx_hash"], "prior_fill": praw, "prior_side": chosen["kind"]}
            break
        if len(small) > 1:
            print(f"        -> block {blk} holds {len(small)} normal-sized trades; the API gives no order inside a block (SPEC 4.2, 'Several trades in the nearest block')")
            print("Step 6  remove the fee from each, then compare:")
            prices = []
            for t in small:
                pp, praw, op = pool_price(t)
                prices.append(pp)
                print(f"          {t['kind']:<4} fill {s(praw)} {op.replace('f', s(f))} = {s(pp)}   ({t['tx_hash'][:12]}..)")
            lo, hi = min(prices), max(prices)
            spread = (hi - lo) / lo
            print(f"        spread = (max - min) / min = ({s(hi)} - {s(lo)}) / {s(lo)} = {pct(spread, 6)}   limit 0.05%")
            if BLOCK_ORDER.get(blk):
                order = BLOCK_ORDER[blk]
                pos = sorted((order.index(t["tx_hash"]), t["tx_hash"][:12]) for t in small)
                print(f"        (cross-check only: RPC getBlock order of these trades in block {blk}: " + ", ".join(f"position {i} of {len(order)} {h}.." for i, h in pos) + ")")
            if spread > D("0.0005"):
                print("        -> spread over 0.05%: the block order from the RPC decides (last normal-sized trade in the block)")
                order = BLOCK_ORDER[blk]
                chosen = max(small, key=lambda t: order.index(t["tx_hash"]))
                ref, praw, _ = pool_price(chosen)
                out["reference"] = {"price": ref, "source": "prior_trade", "age_seconds": T - chosen["unix"], "trade_id": chosen["id"],
                                    "tx_hash": chosen["tx_hash"], "block_order_used": True, "spread_pct": spread * 100}
            else:
                ref, how = median(prices)
                print(f"        -> within 0.05%: reference = median of the {len(prices)} pool prices; {how}")
                print(f"           reference = {s(ref)}")
                chosen = small[0]
                out["reference"] = {"price": ref, "source": "prior_block_median", "age_seconds": T - chosen["unix"], "block": blk,
                                    "trade_ids": [t["id"] for t in small], "spread_pct": spread * 100}
            break
    if chosen is None:
        print("        -> no prior trade qualifies: rule 2, the second-level candle (SPEC 4.2)")
        c = json.loads((RAW / candles).read_text())
        sec = c["second"]["data"]["attributes"]["ohlcv_list"][0]
        age = T - sec[0]
        print(f"        last 1-second candle before T: starts {sec[0]}, T - start = {T} - {sec[0]} = {age} s, close {sec[4]}")
        if age > MAX_AGE:
            print(f"        -> {age} s > 60 s: the price is stale. Not judged: no recent price (low confidence; reference and cost are null).")
            out["reference"] = None
            out["total_cost_pct"] = None
            out["status"] = "not judged: no recent price"
            out["confidence_note"] = "low"
            return out
        ref = D(str(sec[4]))
        print(f"        -> close used as it is, with no fee adjustment; the pool fee {pct(f, 4)} is the uncertainty on this reference")
        out["reference"] = {"price": ref, "source": "second_candle", "age_seconds": age, "uncertainty_pct": f * 100}

    if a["kind"] == "buy":
        c = (fill - ref) / ref
        print(f"Step 7  buy: total cost = (fill - ref) / ref = ({s(fill)} - {s(ref)}) / {s(ref)} = {pct(c)}")
    else:
        c = (ref - fill) / ref
        print(f"Step 7  sell: total cost = (ref - fill) / ref = ({s(ref)} - {s(fill)}) / {s(ref)} = {pct(c)}")
    out["total_cost_pct"] = c * 100
    out["status"] = "computed"
    out["fee_is_lower_bound"] = source == "onchain_base_fee"
    if source == "onchain_base_fee":
        out["fee_source"] = "onchain"
        out["confidence_note"] = "medium at most: Orca adaptive-fee pool, fee shown as 'at least' (SPEC 4.4)"
        print(f"        Orca adaptive-fee pool: fee shown as 'at least {pct(f, 4)}', confidence medium at most (SPEC 4.4)")
    print(f"        reference age {out['reference']['age_seconds']} s")
    return out


def audit_swap(swap):
    print(f"=== {swap['id']}: {swap['label']}")
    print(f"    tx {swap['tx_hash']}")
    print(f"    chosen because: {swap['why']}\n")
    legs = []
    for i, leg in enumerate(swap["legs"], 1):
        if len(swap["legs"]) > 1:
            print(f"--- leg {i} of {len(swap['legs'])}")
        legs.append(audit_leg(leg, swap.get("candles")))
        print()
    RESULTS[swap["id"]] = {"id": swap["id"], "label": swap["label"], "tx_hash": swap["tx_hash"], "legs": legs}
    if len(legs) > 1:
        routed_summary(swap["id"])


def routed_summary(swap_id):
    """Proposed reading of SPEC 4.7 'Routed swaps', pending the owner's confirmation."""
    legs = RESULTS[swap_id]["legs"]
    rows = {l["trade_id"]: next(t for t in TRADES[l["pool"]] if t["id"] == l["trade_id"]) for l in legs}
    outs = {r["to_token_address"] for r in rows.values()}
    ins = {r["from_token_address"] for r in rows.values()}
    print("Routed swap (SPEC 4.7):")
    print("  leg cost in USD = total cost % x leg size in USD; the swap's input = the legs whose input token is not produced by another leg")
    total_cost_usd, input_usd, judged = D(0), D(0), True
    for l in legs:
        r = rows[l["trade_id"]]
        is_input = r["from_token_address"] not in outs
        if is_input:
            input_usd += D(r["volume_in_usd"])
        if l.get("total_cost_pct") is None:
            judged = False
            print(f"  {l['pool_name']:<14} {l['side']:<4} size ${s(D(l['size_usd']), 8):>10}  {'input leg' if is_input else 'inner leg'}  {l.get('status')}")
            continue
        cu = l["total_cost_pct"] / 100 * D(l["size_usd"])
        total_cost_usd += cu
        print(f"  {l['pool_name']:<14} {l['side']:<4} size ${s(D(l['size_usd']), 8):>10}  {'input leg' if is_input else 'inner leg'}  cost {pct(l['total_cost_pct'] / 100, 6)} = ${s(cu, 8)}")
    if not judged:
        if any(l["status"].startswith("not judged") for l in legs):
            print("  -> Partly judged: no swap percentage (SPEC 4.7)")
            RESULTS[swap_id]["swap"] = {"status": "partly judged"}
        else:
            print("  -> a leg waits on an owner decision, so no swap percentage yet")
            RESULTS[swap_id]["swap"] = {"status": "pending: a leg waits on an owner decision"}
        return
    sp = total_cost_usd / input_usd
    print(f"  swap % = ${s(total_cost_usd, 10)} / ${s(input_usd, 10)} = {pct(sp, 6)}")
    RESULTS[swap_id]["swap"] = {"status": "computed", "total_cost_usd": total_cost_usd,
                                "input_usd": input_usd, "swap_cost_pct": sp * 100}
'''

SUMMARY = r'''
def fmt(x):
    if isinstance(x, D):
        return format(x, "f") if x == x.to_integral() or abs(x.adjusted()) < 30 else str(x)
    return x


rows = []
for sw in RESULTS.values():
    for i, l in enumerate(sw["legs"], 1):
        rows.append((sw["id"] + (f".{i}" if len(sw["legs"]) > 1 else ""), l["pool_name"], l["side"], s(D(l["size_usd"]), 6),
                     ("at least " if l.get("fee_is_lower_bound") else "") + (pct(l["fee_pct"] / 100, 2) if l["fee_pct"] is not None else "-"), l["fee_source"],
                     (l.get("reference") or {}).get("source", "-"),
                     s((l.get("reference") or {}).get("price"), 10), str((l.get("reference") or {}).get("age_seconds", "-")),
                     pct(l["total_cost_pct"] / 100, 6) if l.get("total_cost_pct") is not None else "-", l["status"]))
w = [max(len(str(r[i])) for r in rows + [("swap", "pool", "side", "size $", "fee", "fee source", "reference rule", "reference", "age s", "total cost", "status")]) for i in range(11)]
head = ("swap", "pool", "side", "size $", "fee", "fee source", "reference rule", "reference", "age s", "total cost", "status")
print("  ".join(h.ljust(w[i]) for i, h in enumerate(head)))
for r in rows:
    print("  ".join(str(c).ljust(w[i]) for i, c in enumerate(r)))
computed = sum(1 for r in rows if r[-1] == "computed")
print(f"\n{len(RESULTS)} swaps, {len(rows)} legs: {computed} with a reference and total cost, {len(rows) - computed} not judged")


def clean(o):
    if isinstance(o, dict):
        return {k: clean(v) for k, v in o.items()}
    if isinstance(o, list):
        return [clean(v) for v in o]
    if isinstance(o, D):
        return str(+o)
    return o


expected = {
    "_meta": {
        "spec": "SPEC 10.1; methodology SPEC 4.1 to 4.4",
        "made_by": "notebooks/handcheck.ipynb",
        "tolerance_pct_points": "0.01",
        "units": "fill and reference prices in quote token per base token; fee_pct and total_cost_pct in percent (1.28 means 1.28%)",
        "note": "A leg with status 'not judged: ...' has null reference and cost; the engine must return the same nulls and reason.",
    },
    "swaps": clean(list(RESULTS.values())),
}
(HC / "expected.json").write_text(json.dumps(expected, indent=1) + "\n")
print("saved tests/fixtures/handcheck/expected.json")
'''


def build():
    nb = nbformat.v4.new_notebook()
    nb.metadata["kernelspec"] = {"name": "python3", "display_name": "Python 3", "language": "python"}
    cells = [nbformat.v4.new_markdown_cell(INTRO.strip()), nbformat.v4.new_code_cell(SETUP.strip()), nbformat.v4.new_code_cell(LEG.strip())]
    import json
    swaps = json.loads((HERE.parent / "tests" / "fixtures" / "handcheck" / "swaps.json").read_text())["swaps"]
    for sw in swaps:
        cells.append(nbformat.v4.new_markdown_cell(f"## {sw['id']}: {sw['label']}"))
        cells.append(nbformat.v4.new_code_cell(f"audit_swap(SPEC['swaps'][{swaps.index(sw)}])"))
    cells.append(nbformat.v4.new_markdown_cell("## Summary and expected values"))
    cells.append(nbformat.v4.new_code_cell(SUMMARY.strip()))
    cells.append(nbformat.v4.new_markdown_cell((HERE / "handcheck_decisions.md").read_text().strip()))
    nb.cells = cells
    NotebookClient(nb, timeout=600, kernel_name="python3", resources={"metadata": {"path": str(HERE)}}).execute()
    nbformat.write(nb, HERE / "handcheck.ipynb")
    print("wrote notebooks/handcheck.ipynb")


if __name__ == "__main__":
    build()
