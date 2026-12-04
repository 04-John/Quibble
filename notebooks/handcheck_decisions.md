## Decisions applied (owner, 4 Dec 2026; SPEC 4.2, 4.4, 4.6, 4.7)

1. **Several trades in the nearest block.** Remove the fee from each normal-sized trade. Within 0.05% of each other: use their median. Wider: the transaction order from the Solana RPC (`getBlock`, signatures only) decides, and the last normal-sized trade before ours is used. If that lookup fails: median, medium at most, spread recorded. In this set all three such blocks were within 0.05%; the RPC order is shown beside them as a cross-check only.
2. **Candle close.** Used as it is, with no fee adjustment; the pool fee is recorded as the uncertainty. Medium at most; low if the pool fee is above 0.30%.
3. **Stale price.** The 1-second candle has the same 60-second limit. Older: "Not judged: no recent price", low confidence, null reference and cost.
4. **Orca adaptive-fee pools.** Base fee, shown as "at least", medium at most.
5. **Routed swap percentage.** Leg cost in USD = total cost % × leg `volume_in_usd`; input = legs whose input token is not produced by another leg. Split legs add up; a two-hop route counts its first hop only.
6. **Window edges.** 6-hour window from `T − 21600`, earlier blocks only; reference limit `T − t ≤ 60`.
7. **Raydium.** AMM v4 pools (by owning program) carry a fixed 0.25%, `feeSource: 'program-fixed'`; CPMM fees are read per pool. No Raydium AMM v4 or CPMM pool is in this set.
