// apps/web/lib/demo/config.test.ts
import { afterEach, describe, expect, test } from "bun:test";
import {
  createDemoCheck,
  DEMO_CACHE_MS,
  DEMO_MARKER_MISSING_WARNING,
  DEMO_RETRY_MS,
} from "./demoCheck";
import {
  clearDemoCache,
  demoEnvOn,
  isDemo,
  setDemoMarkerLookupForTests,
} from "./config";
import { DemoBlockedError, isDemoBlockedError } from "./errors";
import { isDemoBlocked } from "@firstline/shared/demo";

/** A check with a clock and a marker the test controls. */
function harness(start: { env: boolean; marker: boolean | Error }) {
  const state = { ...start, time: 1_000_000, lookups: 0, warnings: [] as string[] };
  const check = createDemoCheck({
    envOn: () => state.env,
    markerExists: async () => {
      state.lookups += 1;
      if (state.marker instanceof Error) throw state.marker;
      return state.marker;
    },
    now: () => state.time,
    warn: (message) => state.warnings.push(message),
  });
  return { state, check };
}

describe("createDemoCheck (two keys)", () => {
  test("switch off: never a demo, and the database is never asked", async () => {
    const { state, check } = harness({ env: false, marker: true });
    expect(await check.isDemo()).toBe(false);
    expect(await check.isDemo()).toBe(false);
    expect(state.lookups).toBe(0);
    expect(state.warnings).toEqual([]);
  });

  test("switch on and marker present: a demo", async () => {
    const { state, check } = harness({ env: true, marker: true });
    expect(await check.isDemo()).toBe(true);
    expect(state.warnings).toEqual([]);
  });

  test("switch on, no marker: not a demo, and one warning for the whole process", async () => {
    const { state, check } = harness({ env: true, marker: false });
    expect(await check.isDemo()).toBe(false);
    expect(await check.isDemo()).toBe(false);
    state.time += DEMO_CACHE_MS + 1;
    expect(await check.isDemo()).toBe(false);
    check.clear();
    expect(await check.isDemo()).toBe(false);
    expect(state.lookups).toBe(3);
    expect(state.warnings).toEqual([DEMO_MARKER_MISSING_WARNING]);
  });

  test("the answer is reused for about a minute, then looked up again", async () => {
    const { state, check } = harness({ env: true, marker: true });
    await check.isDemo();
    state.time += DEMO_CACHE_MS - 1;
    await check.isDemo();
    expect(state.lookups).toBe(1);
    state.time += 2;
    await check.isDemo();
    expect(state.lookups).toBe(2);
  });

  test("clear() forgets the cached answer", async () => {
    const { state, check } = harness({ env: true, marker: false });
    expect(await check.isDemo()).toBe(false);
    state.marker = true;
    expect(await check.isDemo()).toBe(false); // still cached
    check.clear();
    expect(await check.isDemo()).toBe(true);
  });

  test("calls made at the same moment share one lookup", async () => {
    const { state, check } = harness({ env: true, marker: true });
    const answers = await Promise.all([check.isDemo(), check.isDemo(), check.isDemo()]);
    expect(answers).toEqual([true, true, true]);
    expect(state.lookups).toBe(1);
  });

  test("a database error never throws and means not a demo", async () => {
    const { state, check } = harness({ env: true, marker: new Error("connection refused") });
    expect(await check.isDemo()).toBe(false);
    expect(state.warnings.length).toBe(1);
    expect(state.warnings[0]).toContain("connection refused");
    // Asked again soon, not after the full cache time.
    state.time += DEMO_RETRY_MS + 1;
    state.marker = true;
    expect(await check.isDemo()).toBe(true);
  });

  test("a database error after a demo answer keeps the guards on", async () => {
    const { state, check } = harness({ env: true, marker: true });
    expect(await check.isDemo()).toBe(true);
    state.marker = new Error("timeout");
    state.time += DEMO_CACHE_MS + 1;
    expect(await check.isDemo()).toBe(true);
    // The switch still wins.
    state.env = false;
    expect(await check.isDemo()).toBe(false);
  });

  test("a switch that throws means not a demo", async () => {
    const check = createDemoCheck({
      envOn: () => {
        throw new Error("no env");
      },
      markerExists: async () => true,
    });
    expect(await check.isDemo()).toBe(false);
  });
});

describe("isDemo (wired to DEMO_MODE)", () => {
  const before = process.env.DEMO_MODE;
  afterEach(() => {
    if (before === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = before;
    setDemoMarkerLookupForTests(null);
  });

  test("only the exact value true turns the switch on", () => {
    for (const value of ["1", "TRUE", "yes", "on", " true", ""]) {
      process.env.DEMO_MODE = value;
      expect(demoEnvOn()).toBe(false);
    }
    delete process.env.DEMO_MODE;
    expect(demoEnvOn()).toBe(false);
    process.env.DEMO_MODE = "true";
    expect(demoEnvOn()).toBe(true);
  });

  test("unset: false without asking for the marker", async () => {
    delete process.env.DEMO_MODE;
    let asked = 0;
    setDemoMarkerLookupForTests(async () => {
      asked += 1;
      return true;
    });
    expect(await isDemo()).toBe(false);
    expect(asked).toBe(0);
  });

  test("true with the marker: a demo; true without it: not, with one warning", async () => {
    process.env.DEMO_MODE = "true";
    const warnings: string[] = [];
    let marker = false;
    setDemoMarkerLookupForTests(async () => marker, (m) => warnings.push(m));
    expect(await isDemo()).toBe(false);
    expect(await isDemo()).toBe(false);
    marker = true;
    clearDemoCache();
    expect(await isDemo()).toBe(true);
    expect(warnings).toEqual([DEMO_MARKER_MISSING_WARNING]);
  });
});

describe("DemoBlockedError", () => {
  test("carries the answer both clients understand", () => {
    const error = new DemoBlockedError("upload");
    expect(error.status).toBe(403);
    expect(isDemoBlocked(error.status, error.body)).toBe(true);
    expect(isDemoBlockedError(error)).toBe(true);
    expect(isDemoBlockedError(new Error("Not available in the demo"))).toBe(false);
    // The log-only detail stays out of what a client is sent.
    expect(JSON.stringify(error.body)).not.toContain("upload");
  });
});
