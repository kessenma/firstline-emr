// Run now for some patients (the demo's sample intake) waits with the batch when it pauses:
// the patients go back with a time before which the runner does not take them again
// (docs/features/medgemma, Builds and the model). No database.
import { afterEach, describe, expect, test } from "bun:test";
import { hasScopedWaiting, putBackScopedRun, takeScopedRun } from "./runNow";

afterEach(() => {
  takeScopedRun(Number.MAX_SAFE_INTEGER);
});

describe("patients asked for by id", () => {
  test("put back with no time: taken at once", () => {
    putBackScopedRun(["a", "b"]);
    expect(hasScopedWaiting(1000)).toBe(true);
    expect(takeScopedRun(1000)).toEqual(["a", "b"]);
    expect(takeScopedRun(1000)).toBeNull();
  });

  test("put back after a pause: not taken before the next try", () => {
    putBackScopedRun(["a"], 61_000);
    expect(hasScopedWaiting(1000)).toBe(false);
    expect(takeScopedRun(1000)).toBeNull();
    expect(hasScopedWaiting(61_000)).toBe(true);
    expect(takeScopedRun(61_000)).toEqual(["a"]);
  });

  test("a new ask while paused waits with them", () => {
    putBackScopedRun(["a"], 61_000);
    putBackScopedRun(["c"]);
    expect(takeScopedRun(2000)).toBeNull();
    expect(takeScopedRun(61_000)).toEqual(["a", "c"]);
  });
});
