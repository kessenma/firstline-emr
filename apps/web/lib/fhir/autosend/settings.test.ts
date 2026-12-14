import { describe, expect, test } from "bun:test";
import { settingsFromRow } from "./settings";
import { MAX_WAIT_DEFAULT_S, QUIET_DEFAULT_S } from "./types";

const CONN = "00000000-0000-4000-8000-0000000000aa";

describe("settingsFromRow", () => {
  test("no row: off, 15 minutes and an hour (Q113), nothing running", () => {
    const s = settingsFromRow(undefined, CONN);
    expect(s).toMatchObject({
      connectionId: CONN,
      mode: "off",
      missionIds: [],
      onSince: null,
      startChoice: null,
      pausedReason: null,
      quietSeconds: QUIET_DEFAULT_S,
      maxWaitSeconds: MAX_WAIT_DEFAULT_S,
      failures: 0,
      scannedUntil: null,
      leaseUntil: null,
      tickerSeenAt: null,
    });
    expect(QUIET_DEFAULT_S).toBe(900);
    expect(MAX_WAIT_DEFAULT_S).toBe(3600);
  });

  test("a stored row reads as is", () => {
    const onSince = new Date("2026-12-14T09:00:00Z");
    const s = settingsFromRow(
      {
        mode: "missions",
        missionIds: ["m1", "m2"],
        onSince,
        startChoice: "changes_only",
        pausedReason: "restore",
        quietSeconds: 5,
        maxWaitSeconds: 20,
        failures: 3,
      },
      CONN,
    );
    expect(s).toMatchObject({
      mode: "missions",
      missionIds: ["m1", "m2"],
      onSince,
      startChoice: "changes_only",
      pausedReason: "restore",
      quietSeconds: 5,
      maxWaitSeconds: 20,
      failures: 3,
    });
  });

  test("values this release doesn't know: off, no answer, still paused", () => {
    const s = settingsFromRow(
      { mode: "every_hour" as never, startChoice: "later" as never, pausedReason: "maintenance" as never },
      CONN,
    );
    expect(s.mode).toBe("off");
    expect(s.startChoice).toBeNull();
    expect(s.pausedReason).toBe("admin");
  });

  test("the cap is never shorter than the quiet period; bad numbers fall back", () => {
    expect(settingsFromRow({ quietSeconds: 600, maxWaitSeconds: 60 }, CONN).maxWaitSeconds).toBe(600);
    expect(settingsFromRow({ quietSeconds: 0, maxWaitSeconds: -1 }, CONN)).toMatchObject({
      quietSeconds: QUIET_DEFAULT_S,
      maxWaitSeconds: MAX_WAIT_DEFAULT_S,
    });
  });
});
