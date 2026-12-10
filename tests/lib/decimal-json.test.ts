// Continuation jobs (owner, 10 Dec 2026): legs measured in one run are kept in the job row and
// revived in the next, so every Decimal must come back with exactly the same value and type.
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { D } from "@/engine/decimal";
import { decodeDecimals, encodeDecimals } from "@/lib/decimal-json";

describe("encodeDecimals / decodeDecimals", () => {
  it("round-trips nested Decimals exactly, as the engine's Decimal, through JSON", () => {
    const value = {
      a: new D("0.052349138355896416870231198570526179277433377180828"),
      b: [new D("-1e-40"), null, 3, "text", { c: new D("123456789012345678901234567890.5") }],
      d: new Decimal("2.5"),
      e: { kind: "prior_trade", ageSeconds: 164 },
    };
    const back = decodeDecimals(JSON.parse(JSON.stringify(encodeDecimals(value)))) as typeof value;
    expect(back.a).toBeInstanceOf(D);
    expect(back.a.eq(value.a)).toBe(true);
    expect((back.b[0] as InstanceType<typeof D>).eq("-1e-40")).toBe(true);
    expect(back.b.slice(1, 4)).toEqual([null, 3, "text"]);
    expect(((back.b[4] as { c: InstanceType<typeof D> }).c).toFixed()).toBe("123456789012345678901234567890.5");
    expect(back.d).toBeInstanceOf(D);
    expect(back.d.toFixed()).toBe("2.5");
    expect(back.e).toEqual({ kind: "prior_trade", ageSeconds: 164 });
  });

  it("leaves a plain object that merely has a $d key alone unless it is exactly the marker", () => {
    expect(decodeDecimals({ $d: "1", other: 2 })).toEqual({ $d: "1", other: 2 });
  });
});
