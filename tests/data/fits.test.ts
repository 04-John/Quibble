// SPEC 7.3 hourly job: which hour boundaries a pass fits for a pool.
import { describe, expect, it } from "vitest";
import { FIT_HOURS, hoursToFit } from "@/data/fits";

const H = 1_796_400_000; // a multiple of 3600

describe("hoursToFit", () => {
  it("takes the last 6 hour boundaries at or before now, newest first", () => {
    expect(FIT_HOURS).toBe(6);
    expect(hoursToFit({ now: H + 1234, position: H + 1200 })).toEqual([0, 1, 2, 3, 4, 5].map((i) => H - i * 3600));
  });

  it("leaves out boundaries the collector has not stored up to yet", () => {
    // Stored up to 2 h 10 min before now's boundary: the windows ending at H, H − 1 h and H − 2 h are incomplete.
    expect(hoursToFit({ now: H + 60, position: H - 7800 })).toEqual([3, 4, 5].map((i) => H - i * 3600));
    expect(hoursToFit({ now: H + 60, position: H })).toHaveLength(6); // stored exactly up to H is enough
  });

  it("a pool never collected gets none", () => {
    expect(hoursToFit({ now: H, position: null })).toEqual([]);
  });

  it("explicit hours are kept only on a boundary, stored, and not in the future", () => {
    expect(hoursToFit({ now: H + 10, position: H + 5, hours: [H - 7200, H - 7199, H, H + 3600] })).toEqual([H - 7200, H]);
  });
});
