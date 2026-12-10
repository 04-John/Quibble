// SPEC 11 (owner, 10 Dec 2026): a connection may start AUDIT_STARTS_PER_MINUTE new audits a minute.
import { describe, expect, it } from "vitest";
import { AUDIT_STARTS_PER_MINUTE, startLimit } from "@/data/jobs";

describe("startLimit", () => {
  const now = 10_000;

  it("allows three new audits a minute", () => {
    expect(AUDIT_STARTS_PER_MINUTE).toBe(3);
    expect(startLimit({ recentStarts: [], now }).ok).toBe(true);
    expect(startLimit({ recentStarts: [now - 5, now - 2], now }).ok).toBe(true);
  });

  it("refuses the fourth, until the oldest of the last three is a minute old", () => {
    expect(startLimit({ recentStarts: [now - 20, now - 10, now - 1], now })).toEqual({ ok: false, retryAfter: 40 });
    // Four in the minute: two must leave before a new one fits under three; the second leaves in 30 s.
    expect(startLimit({ recentStarts: [now - 1, now - 50, now - 10, now - 30], now })).toEqual({ ok: false, retryAfter: 30 });
  });

  it("ignores starts more than a minute ago and never asks for less than a second", () => {
    expect(startLimit({ recentStarts: [now - 60, now - 61, now - 10, now - 1], now }).ok).toBe(true);
    expect(startLimit({ recentStarts: [now - 59.5, now - 1, now], now })).toEqual({ ok: false, retryAfter: 1 });
  });
});
