// The any-token pre-trade's real fixtures (SPEC 4.9 "Any token"; owner, 12 Dec 2026, late night), fetched on
// 13 Dec 2026 by .github/workflows/pretrade-fixture.yml run 49043733092: the saved response is exactly what the
// saved inputs give, and one token has readable fees while the other has a pool whose fee no source gives.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fetchedPretradeBody, type FetchedInputs } from "@/data/pretrade-fetch";
import { PretradeResponse } from "@/types/api";

const load = (name: string) => JSON.parse(readFileSync(`tests/fixtures/api/pretrade-untracked-${name}.json`, "utf8")) as { inputs: FetchedInputs; body: unknown };

describe("any-token pre-trade fixtures", () => {
  for (const name of ["fee", "nofee"]) {
    it(`${name}: the saved response is the saved inputs' response, and passes the contract`, () => {
      const f = load(name);
      const body = PretradeResponse.parse(f.body);
      expect(body.source).toBe("fetched");
      const now = fetchedPretradeBody({ inputs: f.inputs, sizeUsd: body.sizeUsd, side: body.side, now: body.asOf });
      // The saved response predates `largeTradesAdded` (13 Dec 2026, default 0) and `largestUnder1Pct` and `likelyTotalPct` (13 Dec 2026,
      // evening, default null): every other field must match exactly; the new field is new and must pass the contract.
      expect({ ...now, pools: now.pools.map((p) => ({ ...p, largestUnder1Pct: null, likelyTotalPct: null })) }).toEqual(body);
      expect(PretradeResponse.parse(now).pools.every((p) => p.largestUnder1Pct !== null)).toBe(true);
    });
  }

  it("fee (USELESS): every pool's fee was read, and estimated pools have an impact from their fit", () => {
    const body = PretradeResponse.parse(load("fee").body);
    expect(body.symbol).toBe("USELESS");
    expect(body.pools.every((p) => p.feePct !== null && p.feeUnknownReason === null)).toBe(true);
    expect(body.pools.filter((p) => p.notEstimated === null).every((p) => p.expectedImpactPct !== null && p.fitTrades >= 20)).toBe(true);
  });

  it("nofee (SOLO): the MetaDAO pool's fee is unknown, so it shows no figure, never a guess", () => {
    const body = PretradeResponse.parse(load("nofee").body);
    const p = body.pools.find((x) => x.dex === "metadao")!;
    expect(p).toMatchObject({ feePct: null, expectedImpactPct: null, typicalUnexplained: null, feeUnknownReason: "fee_unknown" });
  });
});
