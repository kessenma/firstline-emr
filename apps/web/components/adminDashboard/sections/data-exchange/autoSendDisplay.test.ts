// Wording of the automatic sending card (autoSendDisplay.ts) and the client's "widens" rule.
import { describe, expect, test } from "bun:test";
import type { AutoSendStatus } from "@/lib/fhir/autosend/api";
import { widensScope } from "@/lib/fhir/autosend/admin";
import {
  countFor,
  dueText,
  minutesText,
  promptText,
  shortDuration,
  stateLine,
  tickerLine,
  timingLine,
} from "./autoSendDisplay";
import { draftWidens } from "./useAutoSendViewModel";

const NOW = new Date("2026-12-14T12:00:00Z");
const counts = { waiting: 0, sent: 0, needs_attention: 0, not_ready: 0, from_file: 0, failed: 0 };
const base = {
  state: "on",
  pausedReason: null,
  retryAt: null,
  counts,
  oldestWaitingSince: null,
  connected: true,
} as unknown as AutoSendStatus;

describe("autoSendDisplay", () => {
  test("durations and the Q113 line", () => {
    expect(shortDuration(20_000)).toBe("20 s");
    expect(shortDuration(4 * 60_000)).toBe("4 min");
    expect(shortDuration(3 * 3600_000)).toBe("3 h");
    expect(minutesText(15)).toBe("15 minutes");
    expect(minutesText(60)).toBe("1 hour");
    expect(timingLine({ quietMinutes: 15, maxWaitMinutes: 60 })).toBe(
      "A changed patient is sent once nobody has changed them for 15 minutes, and at most 1 hour after the first change.",
    );
  });

  test("one line of state", () => {
    expect(stateLine({ ...base, state: "off" }, NOW).text).toBe("Off");
    expect(stateLine(base, NOW).text).toBe("On: nothing waiting");
    expect(
      stateLine({ ...base, counts: { ...counts, waiting: 3 }, oldestWaitingSince: "2026-12-14T11:56:00Z" }, NOW).text,
    ).toBe("On: 3 waiting, oldest 4 min");
    expect(stateLine({ ...base, state: "paused", pausedReason: "sign_in" }, NOW).text).toBe("Paused: sign in to OpenEMR again");
    expect(stateLine({ ...base, state: "paused", pausedReason: "restore" }, NOW).text).toBe("Paused after a backup was restored");
    expect(stateLine({ ...base, state: "backing_off", retryAt: "2026-12-14T12:05:00Z" }, NOW).text).toBe(
      "Waiting for OpenEMR, next try in 5:00",
    );
    // How long it has been stuck, ticking, when the server says (older servers don't).
    expect(
      stateLine({ ...base, state: "backing_off", retryAt: "2026-12-14T12:00:45Z", stuckSince: "2026-12-14T09:56:30Z" }, NOW).text,
    ).toBe("Waiting for OpenEMR for 2 h 03 min, next try in 0:45");
    expect(stateLine({ ...base, state: "backing_off", retryAt: "2026-12-14T11:59:00Z", stuckSince: null }, NOW).text).toBe(
      "Waiting for OpenEMR, trying again now",
    );
    expect(stateLine({ ...base, state: "backing_off", retryAt: null, stuckSince: "2026-12-14T11:56:00Z" }, NOW).text).toBe(
      "Waiting for OpenEMR for 4 min 00 s",
    );
    expect(stateLine({ ...base, state: "backing_off", retryAt: null, stuckSince: null }, NOW).text).toBe("Waiting for OpenEMR");
    expect(stateLine({ ...base, state: "not_signed_in" }, NOW).tone).toBe("attention");
  });

  test("the background sender line", () => {
    expect(tickerLine({ mode: "off", tickerSeenAt: null, tickerSilent: true }, NOW)).toBeNull();
    expect(tickerLine({ mode: "all", tickerSeenAt: "2026-12-14T11:59:40Z", tickerSilent: false }, NOW)?.text).toBe(
      "Background sender last seen 20 s ago",
    );
    const silent = tickerLine({ mode: "all", tickerSeenAt: null, tickerSilent: true }, NOW)!;
    expect(silent.warn).toBe(true);
    expect(silent.text).toContain("Sending moves only while this page is open");
  });

  test("Q112 wording and counts", () => {
    expect(promptText({ neverSent: 5, notReady: 2, fromFile: 1 })).toEqual({
      sendLabel: "Send the 5 patients now",
      leftOut: "Left out: 2 not ready, 1 came from a file.",
      none: false,
    });
    expect(promptText({ neverSent: 0, notReady: 0, fromFile: 0 }).none).toBe(true);
    expect(countFor({ counts: { ...counts, sent: 40 }, sentLast24h: 3 }, "sent")).toBe(3);
    expect(dueText("2026-12-14T12:13:00Z", NOW)).toBe("sends in 13:00");
    expect(dueText("2026-12-14T12:00:00.400Z", NOW)).toBe("sends in 0:01");
    expect(dueText("2026-12-14T11:59:00Z", NOW)).toBe("due now");
    expect(dueText(null, NOW)).toBeNull();
  });

  test("the client's widens rule matches the server's", () => {
    const A = "a";
    const B = "b";
    const cases = [
      [{ mode: "off", missionIds: [] }, { mode: "all", missionIds: [] }],
      [{ mode: "all", missionIds: [] }, { mode: "missions", missionIds: [A] }],
      [{ mode: "missions", missionIds: [A] }, { mode: "missions", missionIds: [A, B] }],
      [{ mode: "missions", missionIds: [A, B] }, { mode: "missions", missionIds: [B] }],
      [{ mode: "missions", missionIds: [A] }, { mode: "all", missionIds: [] }],
      [{ mode: "all", missionIds: [] }, { mode: "off", missionIds: [] }],
    ] as const;
    for (const [a, b] of cases) {
      const x = { mode: a.mode, missionIds: [...a.missionIds] };
      const y = { mode: b.mode, missionIds: [...b.missionIds] };
      expect(draftWidens(x, y)).toBe(widensScope(x, y));
    }
  });
});
