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

Twenty-five real Solana swaps (twenty chosen on 4 Dec, plus three Meteora and two Raydium AMM v4 swaps added on 7 Dec, SPEC 10.1), worked out by hand from the raw CoinGecko trade records, so the owner can check every step of the arithmetic. The TypeScript engine (Phase 3) must reproduce each **expected value** below to within 0.01 percentage points. This notebook does not import the engine: it is an independent check.

**What is worked out for each leg** (SPEC 4.1 to 4.4):

1. The trade record, as the API returned it.
2. **Fill price**, in the pool's quote token: quote given ÷ base received for a buy, quote received ÷ base given for a sell.
3. **Pool fee** `f`, in the order of SPEC 4.4: CoinGecko `pool_fee_percentage`, then the tier in the pool name, then the on-chain pool account (Orca Whirlpool, Raydium CLMM).
4. **Median trade size** in USD over the 6 hours before the swap (SPEC 4.2, owner's decision 3).
5. **Reference price**, rule 1 (prior trade): the most recent trade in the same pool from an earlier block, no more than 60 seconds old. A trade over 10 × the median size is skipped and the walk steps back, while the candidate is still within 60 seconds.
6. The fee is removed from the prior trade's fill (SPEC 4.2): after a buy, pool price = `p × (1 − f)`; after a sell, `p ÷ (1 − f)`.
7. **Total cost** (SPEC 4.3): `(fill − ref) ÷ ref` for a buy, `(ref − fill) ÷ ref` for a sell, in percent.

**Added 7 Dec 2026, for six legs (A1, A2, M1, M2 and both legs of R2)** (SPEC 4.4 to 4.7):

8. **Expected impact.** Every trade in the pool's 6-hour window is costed against its own reference, taken from stored trades only (a prior trade, or a block median within 0.05%; the swap's median for the oversize rule); its slope is (cost − fee) ÷ size in USD. With 20 or more, `k` = the median slope, floored at zero, and impact = `k` × size. With fewer, the constant-product estimate (input ÷ (reserve ÷ 2)) applies to a Raydium AMM v4 or CPMM pool whose reserve was saved less than an hour from the swap.
9. **Unexplained** = total − fee − impact, in percent and USD.
10. **Confidence** (SPEC 4.6), every condition, including the 5 trades in the hour before.
11. **Grade** on the unexplained cost (SPEC 4.7); for the routed swap R2, on the summed unexplained USD over its input.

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
MAX_AGE_2B = 300       # seconds, SPEC 4.2 rule 2b (owner, 10 Dec 2026)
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
    entry = SPEC["pools"][pool]
    if "sizes" not in entry:
        return [[r[0], r[1], r[2], r[5]] for r in load_window(pool)]
    doc = json.loads(gzip.decompress((RAW / entry["sizes"]).read_bytes()))
    return doc["rows"]


def load_window(pool):
    """[block, unix, kind, from_token_amount, to_token_amount, volume_in_usd] for every trade in the 6-hour window (impact fit, SPEC 4.4)."""
    doc = json.loads(gzip.decompress((RAW / SPEC["pools"][pool]["window"]).read_bytes()))
    return doc["rows"]


# Raw accounts of the tracked pools (7 Dec 2026), for pools outside the Phase 1 fee files.
ACCOUNTS = {a["address"]: a for a in json.loads((FIX / "onchain" / "tracked-pool-accounts.json").read_text())["accounts"]}
AMM_V4 = "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8"
CPMM = "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C"
DLMM = "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo"
DAMM_V2 = "cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG"
PROGRAM_NAME = {AMM_V4: "raydium-amm-v4", CPMM: "raydium-cpmm", DLMM: "meteora-dlmm", DAMM_V2: "meteora-damm-v2"}


def account_fee(pool):
    """SPEC 4.4 source 3 for the 7 Dec pools: decode the saved account bytes. Returns (f, lower_bound, lines) or None."""
    acc = ACCOUNTS.get(pool)
    if not acc or acc["owner"] not in PROGRAM_NAME:
        return None
    raw = base64.b64decode(acc["data_base64"])
    owner = acc["owner"]
    if owner == AMM_V4:
        num, den = struct.unpack_from("<QQ", raw, 176)
        return D(num) / D(den), False, [f"3. on-chain Raydium AMM v4 AmmInfo: swap_fee_numerator {num} / swap_fee_denominator {den} (bytes 176, 184)"]
    if owner == CPMM:
        cfg = base64.b64decode(acc["config"]["data_base64"])
        trade, = struct.unpack_from("<Q", cfg, 12)
        creator, = struct.unpack_from("<Q", cfg, 108)
        on = raw[390] != 0
        total = trade + (creator if on else 0)
        return D(total) / D(1_000_000), False, [f"3. on-chain Raydium CPMM: trade_fee_rate {trade}" + (f" + creator_fee_rate {creator}" if on else "") + " millionths (decided 7 Dec 2026)"]
    if owner == DLMM:
        base_factor, = struct.unpack_from("<H", raw, 8)
        variable, = struct.unpack_from("<I", raw, 16)
        power = raw[34]
        bin_step, = struct.unpack_from("<H", raw, 80)
        f = D(base_factor) * D(bin_step) * 10 * D(10) ** power / D(10) ** 9
        return f, variable > 0, [f"3. on-chain Meteora DLMM LbPair: base_factor {base_factor} (byte 8) x bin_step {bin_step} (byte 80) x 10 x 10^{power} (byte 34) / 1e9 = {s(f)}"
                                 + (f"; variable_fee_control {variable} > 0 (byte 16): base fee only" if variable > 0 else "")]
    cliff, = struct.unpack_from("<Q", raw, 8)
    mode = raw[16]
    period, = struct.unpack_from("<Q", raw, 24)
    dynamic = raw[56] != 0
    assert mode == 2 or period == 0, "time-varying DAMM v2 schedule: not a flat fee"
    f = D(cliff) / D(10) ** 9
    return f, dynamic, [f"3. on-chain Meteora DAMM v2 pool: cliff_fee_numerator {cliff} (byte 8) / 1e9 = {s(f)}, base_fee_mode {mode}, period_frequency {period}"
                        + ("; dynamic fee initialised (byte 56): base fee only" if dynamic else "; no dynamic fee")]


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
    got = account_fee(pool)
    if got:
        f, lower, more = got
        lines.extend(more)
        return f, ("onchain_base_fee" if lower else "onchain"), lines
    lines.append("3. no on-chain reading")
    return None, "unknown", lines


# --- PumpSwap (owner, 11 Dec 2026; SPEC 4.4 "PumpSwap fee rule"), worked independently of the app's code ---
# The swap pays the fee its own BuyEvent/SellEvent names; every other trade pays the market-cap tier it
# traded in, read from PumpSwap's FeeConfig account; market cap = fill price x the coin's supply (mint).
import hashlib

B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def b58decode(text):
    n = 0
    for ch in text:
        n = n * 58 + B58.index(ch)
    raw = n.to_bytes((n.bit_length() + 7) // 8, "big") if n else b""
    return b"\0" * (len(text) - len(text.lstrip("1"))) + raw


def b58encode(raw):
    n = int.from_bytes(raw, "big")
    out = ""
    while n:
        n, r = divmod(n, 58)
        out = B58[r] + out
    return "1" * (len(raw) - len(raw.lstrip(b"\0"))) + out


# ed25519: a program-derived address must NOT be a point on the curve (RFC 8032 point decoding).
_P = 2**255 - 19
_D = (-121665 * pow(121666, _P - 2, _P)) % _P


def on_curve(raw):
    y = int.from_bytes(raw, "little") & ((1 << 255) - 1)
    if y >= _P:
        return False
    u, v = (y * y - 1) % _P, (_D * y * y + 1) % _P
    x2 = u * pow(v, _P - 2, _P) % _P
    x = pow(x2, (_P + 3) // 8, _P)
    if (x * x - x2) % _P != 0:
        x = x * pow(2, (_P - 1) // 4, _P) % _P
    if (x * x - x2) % _P != 0:
        return False
    return not (x == 0 and (raw[31] >> 7) == 1)


def pda(seeds, program):
    prog = b58decode(program)
    for bump in range(255, -1, -1):
        h = hashlib.sha256(b"".join(seeds) + bytes([bump]) + prog + b"ProgramDerivedAddress").digest()
        if not on_curve(h):
            return b58encode(h)
    raise ValueError("no PDA")


PUMP_PROGRAM = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P"
WSOL, USDC = "So11111111111111111111111111111111111111112", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"


def pump_fee_config(raw):
    # pump_fees IDL FeeConfig: discriminator 8, bump u8, admin 32, flat_fees (3 x u64),
    # fee_tiers vec<{u128 threshold, 3 x u64}>, stable_fee_tiers (same), exotic_flat_fees (3 x u64).
    o = 8 + 1 + 32
    fees = lambda o: (struct.unpack_from("<QQQ", raw, o), o + 24)
    flat, o = fees(o)
    def tiers(o):
        n = struct.unpack_from("<I", raw, o)[0]; o += 4; out = []
        for _ in range(n):
            lo, hi = struct.unpack_from("<QQ", raw, o)
            f, o = fees(o + 16)
            out.append((lo + (hi << 64), f))
        return out, o
    sol, o = tiers(o)
    stable, o = tiers(o)
    exotic, o = fees(o)
    return {"flat": flat, "sol": sol, "stable": stable, "exotic": exotic}


def pump_pool(raw):
    # pump_amm IDL Pool: discriminator 8, bump u8, index u16, creator, base_mint, quote_mint, lp_mint,
    # pool base/quote token accounts, lp_supply u64, coin_creator, is_mayhem_mode, is_cashback_coin,
    # virtual_quote_reserves i128, creator_fee_bps u64, can_edit_creator_fee, is_holder_reward.
    key = lambda o: b58encode(raw[o:o + 32])
    o = 8 + 1 + 2
    creator, base, quote = key(o), key(o + 32), key(o + 64)
    o += 32 * 6 + 8 + 32
    mayhem, cashback = raw[o] if len(raw) > o else 0, raw[o + 1] if len(raw) > o + 1 else 0
    creator_fee_bps = struct.unpack_from("<Q", raw, o + 2 + 16)[0] if len(raw) >= o + 2 + 16 + 8 else 0
    holder = raw[o + 2 + 16 + 8 + 1] if len(raw) > o + 2 + 16 + 8 + 1 else 0
    return {"creator": creator, "base": base, "quote": quote, "mayhem": mayhem, "cashback": cashback, "creator_fee_bps": creator_fee_bps, "holder": holder}


PUMP = {}
for _addr, _p in SPEC["pools"].items():
    if not _p.get("pumpswap"):
        continue
    doc = json.loads((RAW / _p["pumpswap"]).read_text())
    pool_raw = base64.b64decode(doc["pool"]["data_base64"])
    cfg = pump_fee_config(base64.b64decode(doc["fee_config"]["data_base64"]))
    pl = pump_pool(pool_raw)
    mint_raw = base64.b64decode(doc["mint"]["data_base64"])
    supply_raw, decimals = struct.unpack_from("<Q", mint_raw, 36)[0], mint_raw[44]
    canonical = pda([b"pool-authority", b58decode(pl["base"])], PUMP_PROGRAM) == pl["creator"]
    assert canonical and pl["quote"] == WSOL and not pl["mayhem"] and pl["creator_fee_bps"] == 0 and not pl["cashback"] and not pl["holder"]
    PUMP[_addr] = {"tiers": cfg["sol"], "supply": D(supply_raw) / D(10) ** decimals, "units": D(10) ** 9, "tx": doc["transaction"]["result"], "pool": pl}


def pump_tier(pool, fill):
    """(fee as a fraction, market cap in lamports, threshold within 2% or None) for a trade at `fill` SOL per token."""
    m = PUMP[pool]
    cap = int(fill * m["supply"] * m["units"])          # rounded down, the table's own units
    tiers = m["tiers"]
    chosen = tiers[0][1]                                 # below the first threshold: the first tier
    for thr, f in tiers:
        if cap >= thr:
            chosen = f
    near = next((thr for thr, _ in tiers if thr > 0 and abs(D(cap) - D(thr)) <= D("0.02") * D(thr)), None)
    return D(sum(chosen)) / D(10000), cap, near


def pump_event_fee(pool, side):
    """The swap's own fee from its BuyEvent/SellEvent (pump_amm IDL offsets): (fee fraction, bps parts)."""
    want = [103, 244, 82, 31, 44, 245, 119, 119] if side == "buy" else [62, 47, 55, 10, 165, 3, 220, 42]
    found = []
    for group in PUMP[pool]["tx"]["meta"]["innerInstructions"]:
        for ix in group["instructions"]:
            raw = b58decode(ix["data"])
            ev = raw[8:]
            if len(ev) >= 360 and list(ev[:8]) == want and b58encode(ev[120:152]) == pool:
                lp, pr, cr = struct.unpack_from("<Q", ev, 72)[0], struct.unpack_from("<Q", ev, 88)[0], struct.unpack_from("<Q", ev, 344)[0]
                found.append((lp, pr, cr))
    assert len(set(found)) == 1, found
    lp, pr, cr = found[0]
    return D(lp + pr + cr) / D(10000), (lp, pr, cr)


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
    if pool in PUMP:
        # PumpSwap (owner, 11 Dec 2026): the swap's own fee from its event; other trades pay their tiers.
        f, parts = pump_event_fee(pool, a["kind"])
        source = "onchain"
        own_fee, own_cap, _ = pump_tier(pool, fill)
        lines = [f"PumpSwap: the swap's {a['kind'].capitalize()}Event in its transaction: LP {parts[0]} + protocol {parts[1]} + creator {parts[2]} bps = {pct(f, 2)}",
                 f"cross-check: its market cap {own_cap} lamports (fill x supply {s(PUMP[pool]['supply'], 12)}) is in the {pct(own_fee, 2)} tier of FeeConfig"]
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

    def pool_price(t):
        p, _ = fill_price(t, base, quote)
        ff = pump_tier(pool, p)[0] if pool in PUMP else f   # PumpSwap: the reference trade's own tier
        return (p * (1 - ff), p, "x (1 - f)") if t["kind"] == "buy" else (p / (1 - ff), p, "/ (1 - f)")

    def walk(max_age, step):
        by_block = defaultdict(list)
        for t in trades:
            if t["block_number"] < B and T - t["unix"] <= max_age:
                by_block[t["block_number"]].append(t)
        print(f"Step {step}  earlier-block trades no more than {max_age} s old: {sum(map(len, by_block.values()))} in {len(by_block)} blocks; walk from the newest block:")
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
                print(f"Step {step}b prior trade was a {chosen['kind']}: reference = p {op} = {s(praw)} {op.replace('f', s(f))} = {s(ref)}")
                out["reference"] = {"price": ref, "source": "prior_trade", "age_seconds": T - chosen["unix"], "trade_id": chosen["id"],
                                    "tx_hash": chosen["tx_hash"], "prior_fill": praw, "prior_side": chosen["kind"]}
                break
            if len(small) > 1:
                print(f"        -> block {blk} holds {len(small)} normal-sized trades; the API gives no order inside a block (SPEC 4.2, 'Several trades in the nearest block')")
                print(f"Step {step}b remove the fee from each, then compare:")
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
        return chosen, ref

    chosen, ref = walk(MAX_AGE, 5)
    if chosen is None:
        print("        -> no prior trade qualifies: rule 2, the second-level candle (SPEC 4.2)")
        c = json.loads((RAW / candles).read_text())
        sec = c["second"]["data"]["attributes"]["ohlcv_list"][0]
        age = T - sec[0]
        print(f"        last 1-second candle before T: starts {sec[0]}, T - start = {T} - {sec[0]} = {age} s, close {sec[4]}")
        if age > MAX_AGE:
            print(f"        -> {age} s > 60 s: the 1-second candle is stale. Rule 2b (owner, 10 Dec 2026): a prior trade up to {MAX_AGE_2B} s old, medium at most")
            chosen, ref = walk(MAX_AGE_2B, "5")
            if chosen is not None:
                out["confidence_note"] = "medium at most: reference 61 s to 5 minutes old (SPEC 4.2 rule 2b)"
        if age > MAX_AGE and chosen is None:
            print(f"        -> none within {MAX_AGE_2B} s: the price is stale. Not judged: no recent price (low confidence; reference and cost are null).")
            out["reference"] = None
            out["total_cost_pct"] = None
            out["status"] = "not judged: no recent price"
            out["confidence_note"] = "low"
            return out
    if chosen is None:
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
        kind = "Meteora dynamic-fee pool" if pool in ACCOUNTS and ACCOUNTS[pool]["owner"] in (DLMM, DAMM_V2) else "Orca adaptive-fee pool"
        out["confidence_note"] = f"medium at most: {kind}, fee shown as 'at least' (SPEC 4.4)"
        print(f"        {kind}: fee shown as 'at least {pct(f, 4)}', confidence medium at most (SPEC 4.4)")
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
        out = audit_leg(leg, swap.get("candles"))
        if leg.get("impact"):
            print()
            impact_leg(out, leg)
        legs.append(out)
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
    if all("impact" in l for l in legs):
        routed_unexplained(swap_id, input_usd)
'''

IMPACT = r'''
CP_PROGRAMS = {"raydium-amm-v4", "raydium-cpmm"}      # SPEC 4.4, decided 7 Dec 2026
MIN_FIT = 20                                          # SPEC 4.4
GRADES = [("A", D("0.10")), ("B", D("0.50")), ("C", D("1.00")), ("D", D("2.50"))]   # SPEC 4.7, percent


def window_fill(r):
    # window rows: [block, unix, kind, from_amount, to_amount, usd]; a buy gives quote for base, a sell base for quote
    fa, ta = D(r[3]), D(r[4])
    return fa / ta if r[2] == "buy" else ta / fa


def own_reference(rows, j, f, med, fee_of=None):
    # SPEC 4.2 rule 1 for window trade j, from stored trades only (decided 7 Dec 2026):
    # the nearest earlier block within 60 s; oversized trades (> 10 x the swap's median) skipped;
    # several normal trades in that block: their median if within 0.05%, else the leg would need the RPC: left out.
    # Returns (reference, how) or (None, reason).
    t = rows[j]
    by_block = defaultdict(list)
    for r in rows:
        if r[0] < t[0] and 0 <= t[1] - r[1] <= MAX_AGE:
            by_block[r[0]].append(r)
    for blk in sorted(by_block, reverse=True):
        small = [r for r in by_block[blk] if D(r[5]) <= OVERSIZE * med]
        ff = [fee_of(window_fill(r)) if fee_of else f for r in small]
        prices = [window_fill(r) * (1 - x) if r[2] == "buy" else window_fill(r) / (1 - x) for r, x in zip(small, ff)]
        if len(small) == 1:
            return prices[0], "prior trade"
        if len(small) > 1:
            lo, hi = min(prices), max(prices)
            if (hi - lo) / lo <= D("0.0005"):
                return median(prices)[0], "block median"
            return None, "block spread over 0.05%: would need the RPC"
    return None, "no stored trade within 60 s: would need a candle"


def grade_of(u):
    for g, hi in GRADES:
        if u <= hi:
            return g
    return "F"


def impact_leg(out, leg_ref):
    # SPEC 4.4 expected impact, 4.4 unexplained, 4.6 confidence and 4.7 grade for one leg, every step shown.
    pool = leg_ref["pool"]
    T, B, size = out["timestamp"], out["block"], D(out["size_usd"])
    f = out["fee_pct"] / 100
    fee_pct = out["fee_pct"]
    med = out["median_size_usd"]
    rows = sorted(load_window(pool), key=lambda r: (r[1], r[0]))
    print("Step 8  expected impact (SPEC 4.4), from the pool's own trades over the 6 hours before the swap")
    win = [j for j, r in enumerate(rows) if r[0] < B and r[1] >= T - WINDOW_6H]
    print(f"        window: blocks before {B}, time >= {T - WINDOW_6H}: {len(win)} trades")
    # Index trades by time so each one's 60-second look-back is cheap.
    times = [r[1] for r in rows]
    import bisect
    slopes, used, left = [], 0, defaultdict(int)
    shown = 0
    for j in win:
        t = rows[j]
        lo = bisect.bisect_left(times, t[1] - MAX_AGE)
        hi = bisect.bisect_right(times, t[1])
        sub = rows[lo:hi]
        k = sub.index(t)
        fee_of = (lambda p: pump_tier(pool, p)[0]) if pool in PUMP else None
        ref, how = own_reference(sub, k, f, med, fee_of)
        if ref is None:
            left[how] += 1
            continue
        fill = window_fill(t)
        c = ((fill - ref) / ref if t[2] == "buy" else (ref - fill) / ref) * 100
        sz = D(t[5])
        used += 1
        if sz > 0:
            own_pct = fee_of(fill) * 100 if fee_of else fee_pct   # PumpSwap: each trade against its own tier's fee
            slopes.append((c - own_pct) / sz)
            if shown < 3:
                print(f"          e.g. block {t[0]} {t[2]} ${s(sz, 8)}: fill {s(fill, 12)}, {how} ref {s(ref, 12)} -> cost {s(c, 10)}%, slope (cost - fee) / size = {s(slopes[-1], 10)}")
                shown += 1
    for why, n in left.items():
        print(f"        left out: {n} ({why})")
    print(f"        usable trades with a size above zero: {len(slopes)}")
    res = {"fit_trades": len(slopes)}
    if len(slopes) >= MIN_FIT:
        m, how = median(slopes)
        k = max(m, D(0))
        print(f"        median slope: {how}")
        print(f"        k = max(median slope, 0) = {s(k)} % per USD")
        imp = k * size
        print(f"        expected impact = k x size = {s(k)} x {s(size, 10)} = {s(imp)}%")
        res.update({"impact_source": "fit", "median_slope": m, "k": k, "expected_impact_pct": imp})
    else:
        rec = json.loads((RAW / SPEC["pools"][pool]["record"]).read_text())
        attrs = rec["response"]["data"]["attributes"]
        reserve, at = D(attrs["reserve_in_usd"]), unix(rec["_meta"]["fetched_at"].replace(".000Z", "Z").split(".")[0] + "Z")
        program = PROGRAM_NAME.get(ACCOUNTS.get(pool, {}).get("owner"))
        print(f"        fewer than {MIN_FIT}: no fit. Constant-product fallback? program {program}, reserve ${s(reserve, 10)} saved at {at}, |{at} - {T}| = {abs(at - T)} s")
        if program in CP_PROGRAMS and abs(at - T) < 3600 and reserve > 0:
            imp = size / (reserve / 2) * 100
            print(f"        -> constant-product estimate: input ÷ (reserve ÷ 2) = {s(size, 10)} / ({s(reserve, 10)} / 2) = {s(imp)}%  (an estimate: medium at most)")
            res.update({"impact_source": "constant_product", "expected_impact_pct": imp, "reserve_usd": reserve, "reserve_at": at})
        else:
            print("        -> no impact estimate: the leg is low confidence (SPEC 4.4)")
            res.update({"impact_source": "none", "expected_impact_pct": None})

    total = out.get("total_cost_pct")
    imp = res["expected_impact_pct"]
    if total is not None and imp is not None:
        u = total - fee_pct - imp
        res["unexplained_pct"], res["unexplained_usd"] = u, u / 100 * size
        print(f"Step 9  unexplained = total - fee - impact = {s(total, 12)} - {s(fee_pct, 6)} - {s(imp, 12)} = {s(u, 12)}%  = ${s(u / 100 * size, 10)}")
    else:
        res["unexplained_pct"] = res["unexplained_usd"] = None
        print("Step 9  unexplained: not computed (no total cost or no impact)")

    # SPEC 4.6, every condition
    recent = sum(1 for r in SIZES[pool] if r[0] < B and r[1] >= T - 3600)
    reasons = []
    ref = out.get("reference")
    if ref is None:
        reasons.append(("low", "no recent price"))
    elif ref["source"] == "second_candle":
        reasons.append(("low", "candle in a pool with fee above 0.30%") if fee_pct > D("0.30") else ("medium", "second-level candle"))
    elif ref["age_seconds"] > 15:
        reasons.append(("medium", "reference over 15 s old"))
    if out.get("fee_is_lower_bound"):
        reasons.append(("medium", "fee 'at least'"))
    if pool in PUMP and ref is not None and ref.get("trade_id"):
        rt = next(t for t in TRADES[pool] if t["id"] == ref["trade_id"])
        rfill, _ = fill_price(rt, mint(pool_record(pool)["relationships"]["base_token"]), mint(pool_record(pool)["relationships"]["quote_token"]))
        near = pump_tier(pool, rfill)[2]
        print(f"        PumpSwap: reference trade's market cap {pump_tier(pool, rfill)[1]} lamports; " + (f"within 2% of the {near} threshold" if near else "not within 2% of a tier threshold"))
        if near:
            reasons.append(("medium", "fee tier near a boundary"))
    if res["impact_source"] == "none":
        reasons.append(("low", "no impact estimate"))
    elif res["impact_source"] == "constant_product":
        reasons.append(("medium", "constant-product estimate"))
    if recent < 5:
        reasons.append(("low", "fewer than 5 trades in the hour before"))
    level = "low" if any(l == "low" for l, _ in reasons) else "medium" if reasons else "high"
    res["recent_trades"], res["confidence"] = recent, level
    print(f"Step 10 confidence (SPEC 4.6): {recent} trades in the hour before; " + (", ".join(f"{w} ({l})" for l, w in reasons) if reasons else "prior trade within 15 s and a fitted impact") + f" -> {level}")
    if level != "low" and res["unexplained_pct"] is not None:
        res["grade"] = grade_of(res["unexplained_pct"])
        print(f"Step 11 grade on unexplained {s(res['unexplained_pct'], 6)}% (A <= 0.10 < B <= 0.50 < C <= 1.00 < D <= 2.50 < F): {res['grade']}")
    else:
        res["grade"] = None
        print("Step 11 no grade (low confidence)")
    out["impact"] = res


def routed_unexplained(swap_id, input_usd):
    # SPEC 4.7 (decided 7 Dec 2026): graded on the summed unexplained USD over the input, only when every leg is medium or high.
    legs = RESULTS[swap_id]["legs"]
    if any(l["impact"]["confidence"] == "low" for l in legs):
        print("  -> a leg is low confidence: Partly judged, no swap grade")
        RESULTS[swap_id]["swap"]["grade"] = None
        return
    uu = sum(l["impact"]["unexplained_usd"] for l in legs)
    up = uu / input_usd * 100
    g = grade_of(up)
    print(f"  swap unexplained = ${s(uu, 10)} / ${s(input_usd, 10)} = {s(up, 10)}% -> grade {g}")
    RESULTS[swap_id]["swap"].update({"unexplained_usd": uu, "unexplained_pct": up, "grade": g})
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
    cells = [nbformat.v4.new_markdown_cell(INTRO.strip()), nbformat.v4.new_code_cell(SETUP.strip()), nbformat.v4.new_code_cell(LEG.strip()), nbformat.v4.new_code_cell(IMPACT.strip())]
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
