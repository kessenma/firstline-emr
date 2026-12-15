// apps/web/lib/demo/limits.test.ts
//
// The demo's limits (docs/features/demo-telegram-plan.md, D15), run with the
// test's own clock.
import { describe, expect, test } from "bun:test";
import { DEMO_LIMITS, DEMO_LIMIT_MESSAGE, createWindowLimit } from "./limits";

const MINUTE = 60_000;

describe("the values", () => {
  test("a form-only patient: 5 starts per 10 minutes per address, 20 unfinished at most", () => {
    expect(DEMO_LIMITS.formStart).toEqual({ max: 5, windowMs: 10 * MINUTE });
    expect(DEMO_LIMITS.unfinishedFormPatients).toBe(20);
    expect(DEMO_LIMIT_MESSAGE).toBe("Too many tries. Wait a few minutes.");
  });
});

describe("createWindowLimit", () => {
  test("the sixth start from one address is refused, and nobody else is held up", () => {
    const limit = createWindowLimit(DEMO_LIMITS.formStart);
    const t0 = 1_000_000;
    for (let i = 0; i < 5; i++) expect(limit.allow("203.0.113.7", t0 + i * 1000)).toBe(true);
    expect(limit.allow("203.0.113.7", t0 + 6000)).toBe(false);
    expect(limit.allow("203.0.113.8", t0 + 6000)).toBe(true);
  });

  test("a try is free again once it is 10 minutes old", () => {
    const limit = createWindowLimit(DEMO_LIMITS.formStart);
    const t0 = 5_000_000;
    for (let i = 0; i < 5; i++) expect(limit.allow("a", t0 + i * MINUTE)).toBe(true);
    // 9:59 after the first: still five in the window.
    expect(limit.allow("a", t0 + 10 * MINUTE - 1000)).toBe(false);
    // The first is 10 minutes old: one place is free, and only one.
    expect(limit.allow("a", t0 + 10 * MINUTE)).toBe(true);
    expect(limit.allow("a", t0 + 10 * MINUTE + 1)).toBe(false);
  });

  test("refused tries are not counted, so hammering does not lengthen the wait", () => {
    const limit = createWindowLimit({ max: 2, windowMs: MINUTE });
    expect(limit.allow("a", 0)).toBe(true);
    expect(limit.allow("a", 1)).toBe(true);
    for (let at = 2; at < 50_000; at += 500) expect(limit.allow("a", at)).toBe(false);
    expect(limit.allow("a", MINUTE)).toBe(true);
  });

  test("clear forgets everything", () => {
    const limit = createWindowLimit({ max: 1, windowMs: MINUTE });
    expect(limit.allow("a", 0)).toBe(true);
    expect(limit.allow("a", 1)).toBe(false);
    limit.clear();
    expect(limit.allow("a", 2)).toBe(true);
  });

  test("addresses that went quiet are dropped", () => {
    const limit = createWindowLimit({ max: 1, windowMs: 10 });
    for (let i = 0; i < 6000; i++) expect(limit.allow(`address-${i}`, i)).toBe(true);
    // The early ones were dropped along the way; they simply start again.
    expect(limit.allow("address-0", 6000)).toBe(true);
  });
});
