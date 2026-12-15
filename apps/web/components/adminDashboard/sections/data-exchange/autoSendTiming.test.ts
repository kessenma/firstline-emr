// Progress and timer helpers of the automatic sending card (autoSendTiming.ts).
import { describe, expect, test } from "bun:test";
import type { StartRun } from "@/lib/fhir/autosend/api";
import {
  backgroundStartRun,
  catchUpProgress,
  clockOffsetMs,
  countdownText,
  elapsedText,
  msSince,
  msUntil,
  nextSendText,
  nextTryText,
  progressOf,
  progressText,
  quietCountdownText,
  sentLastHourText,
  START_RUN_SHOWN_MS,
  startRunText,
  startRunView,
} from "./autoSendTiming";

const NOW = new Date("2026-12-14T12:00:00Z");
const at = (s: number) => new Date(NOW.getTime() + s * 1000).toISOString();

describe("progressOf", () => {
  test("done / total with a percentage rounded down", () => {
    expect(progressOf(12, 40)).toEqual({ done: 12, total: 40, remaining: 28, percent: 30 });
    expect(progressOf(199, 200).percent).toBe(99);
    expect(progressOf(40, 40)).toEqual({ done: 40, total: 40, remaining: 0, percent: 100 });
    expect(progressText(progressOf(12, 40))).toBe("12 of 40 · 30%");
  });

  test("0 total is 0 %, never a division by zero", () => {
    expect(progressOf(0, 0)).toEqual({ done: 0, total: 0, remaining: 0, percent: 0 });
    expect(progressOf(3, 0)).toEqual({ done: 0, total: 0, remaining: 0, percent: 0 });
  });

  test("done above total is held at total; negatives and junk read 0", () => {
    expect(progressOf(45, 40)).toEqual({ done: 40, total: 40, remaining: 0, percent: 100 });
    expect(progressOf(-2, 10)).toEqual({ done: 0, total: 10, remaining: 10, percent: 0 });
    expect(progressOf(2, -10)).toEqual({ done: 0, total: 0, remaining: 0, percent: 0 });
    expect(progressOf(Number.NaN, 10).done).toBe(0);
    expect(progressOf(2.7, 10.2)).toEqual({ done: 2, total: 10, remaining: 8, percent: 20 });
  });
});

describe("countdowns and durations", () => {
  test("countdown: m:ss, h:mm:ss, rounded up, never negative", () => {
    expect(countdownText(272_000)).toBe("4:32");
    expect(countdownText(45_000)).toBe("0:45");
    expect(countdownText(44_100)).toBe("0:45");
    expect(countdownText(3_725_000)).toBe("1:02:05");
    expect(countdownText(0)).toBe("0:00");
    expect(countdownText(-5_000)).toBe("0:00");
    expect(countdownText(Number.NaN)).toBe("0:00");
  });

  test("elapsed: seconds, then min + s, then h + min, then days", () => {
    expect(elapsedText(45_000)).toBe("45 s");
    expect(elapsedText(12 * 60_000 + 5_000)).toBe("12 min 05 s");
    expect(elapsedText(2 * 3600_000 + 3 * 60_000 + 59_000)).toBe("2 h 03 min");
    expect(elapsedText(47 * 3600_000)).toBe("47 h 00 min");
    expect(elapsedText(76 * 3600_000)).toBe("3 days 4 h");
    // A browser clock a little ahead of the server's.
    expect(elapsedText(-3_000)).toBe("0 s");
  });

  test("ms until / since an ISO time; none or junk is null", () => {
    expect(msUntil(at(90), NOW)).toBe(90_000);
    expect(msUntil(at(-30), NOW)).toBe(-30_000);
    expect(msSince(at(-30), NOW)).toBe(30_000);
    expect(msUntil(null, NOW)).toBeNull();
    expect(msUntil("not a time", NOW)).toBeNull();
  });

  test("the browser's clock offset from the server time", () => {
    const received = NOW.getTime();
    expect(clockOffsetMs(at(120), received)).toBe(120_000);
    expect(clockOffsetMs(at(-90), received)).toBe(-90_000);
    expect(clockOffsetMs(at(0.4), received)).toBe(0);
    expect(clockOffsetMs(undefined, received)).toBe(0);
    expect(clockOffsetMs("junk", received)).toBe(0);
  });

  test("the card's timer lines", () => {
    expect(nextSendText(at(272), NOW)).toBe("Next send in 4:32");
    expect(nextSendText(at(-3), NOW)).toBe("Sending now");
    expect(nextSendText(null, NOW)).toBeNull();
    expect(nextTryText(at(45), NOW)).toBe("next try in 0:45");
    expect(nextTryText(at(0), NOW)).toBe("trying again now");
    expect(nextTryText(undefined, NOW)).toBeNull();
    expect(quietCountdownText(at(767), NOW)).toBe("sends in 12:47");
    expect(quietCountdownText(at(-1), NOW)).toBe("due now");
    expect(sentLastHourText(5)).toBe("5 sent in the last hour");
    expect(sentLastHourText(1)).toBe("1 sent in the last hour");
    expect(sentLastHourText(0)).toBeNull();
    expect(sentLastHourText(undefined)).toBeNull();
  });
});

describe("catch-up bar", () => {
  const cu = (done: number, due: number) => ({ done, due, since: at(-300) });
  test("bounded work while on or waiting for OpenEMR, two patients or more", () => {
    expect(catchUpProgress({ state: "on", catchUp: cu(3, 5) })).toEqual({ done: 3, total: 8, remaining: 5, percent: 37 });
    expect(catchUpProgress({ state: "backing_off", catchUp: cu(0, 12) })?.total).toBe(12);
  });
  test("no bar: nothing due, one patient, paused or off, or an older server", () => {
    expect(catchUpProgress({ state: "on", catchUp: null })).toBeNull();
    expect(catchUpProgress({ state: "on", catchUp: undefined })).toBeNull();
    expect(catchUpProgress({ state: "on", catchUp: cu(0, 1) })).toBeNull();
    expect(catchUpProgress({ state: "paused", catchUp: cu(2, 6) })).toBeNull();
    expect(catchUpProgress({ state: "off", catchUp: cu(2, 6) })).toBeNull();
    expect(catchUpProgress({ state: "on", catchUp: cu(-4, 0) })).toBeNull();
  });
});

describe("send existing patients run", () => {
  const run: StartRun = { jobId: "j1", status: "running", done: 12, total: 40, startedAt: at(-83), finishedAt: null };

  test("running: done / total, % and time so far", () => {
    const v = startRunView(run, null, NOW)!;
    expect(v.running).toBe(true);
    expect(v.progress.percent).toBe(30);
    expect(startRunText(v, NOW)).toBe("12 of 40 · 30% · 1 min 23 s so far");
  });

  test("the page's fresher copy of the same job wins; another job's doesn't", () => {
    const live = { id: "j1", status: "running" as const, done: 20, total: 40, finishedAt: null };
    expect(startRunView(run, live, NOW)!.progress.done).toBe(20);
    expect(startRunView(run, { ...live, id: "other" }, NOW)!.progress.done).toBe(12);
    // Not stepped yet: the page's copy has no counts, the server's total stays.
    expect(startRunView(run, { ...live, status: "queued", done: 0, total: 0 }, NOW)!.progress).toMatchObject({ done: 12, total: 40 });
    // Why it is retrying: the page's copy first, else the server's.
    expect(startRunView({ ...run, error: "old" }, { ...live, error: "OpenEMR didn't answer" }, NOW)!.error).toBe("OpenEMR didn't answer");
    expect(startRunView({ ...run, error: "From the server" }, null, NOW)!.error).toBe("From the server");
    expect(startRunView(run, null, NOW)!.error).toBeNull();
    // A live copy that finished.
    const done = startRunView(run, { ...live, status: "done", done: 40, finishedAt: at(-1) }, NOW)!;
    expect(done.running).toBe(false);
    expect(startRunText(done, NOW)).toBe("40 of 40 sent · took 1 min 22 s");
  });

  test("finished: shown for a day, then gone; stopped runs say where", () => {
    const finished = { ...run, status: "done" as const, done: 40, finishedAt: at(-3600) };
    expect(startRunView(finished, null, NOW)).not.toBeNull();
    expect(startRunView({ ...finished, finishedAt: new Date(NOW.getTime() - START_RUN_SHOWN_MS - 1000).toISOString() }, null, NOW)).toBeNull();
    expect(startRunView({ ...finished, finishedAt: null }, null, NOW)).toBeNull();
    const failed = startRunView({ ...run, status: "failed", finishedAt: at(-10) }, null, NOW)!;
    expect(startRunText(failed, NOW)).toBe("Stopped at 12 of 40 · took 1 min 13 s");
    expect(startRunView(null, null, NOW)).toBeNull();
    expect(startRunView(undefined, null, NOW)).toBeNull();
  });

  test("an empty run reads 0 of 0 · 0%", () => {
    const v = startRunView({ ...run, done: 0, total: 0 }, null, NOW)!;
    expect(startRunText(v, NOW)).toBe("0 of 0 · 0% · 1 min 23 s so far");
  });
});

describe("backgroundStartRun (P6P-PANEL)", () => {
  const run: StartRun = { jobId: "job-1", status: "running", done: 5, total: 40, startedAt: at(-60), finishedAt: null };
  const sendJob = (over: Record<string, unknown> = {}) =>
    ({ id: "job-1", kind: "send", status: "running", counts: {}, ...over }) as Parameters<typeof backgroundStartRun>[0];
  const status = (over: Record<string, unknown> = {}) => ({ tickerSilent: false, startRun: run, ...over });

  test("the run while the background sender runs: the card's numbers", () => {
    // No counts on the page's copy yet: the status route's numbers.
    expect(backgroundStartRun(sendJob(), status())).toEqual(progressOf(5, 40));
    // The page's fresher copy once it has counts.
    expect(backgroundStartRun(sendJob({ counts: { patients: 40, patientsDone: 12 } }), status())).toEqual(progressOf(12, 40));
    expect(progressText(backgroundStartRun(sendJob({ counts: { patients: 40, patientsDone: 12 } }), status())!)).toBe("12 of 40 · 30%");
  });

  test("none while the background sender is silent, for another job or kind, or once it ended", () => {
    expect(backgroundStartRun(sendJob(), status({ tickerSilent: true }))).toBeNull();
    expect(backgroundStartRun(sendJob({ id: "job-2" }), status())).toBeNull();
    expect(backgroundStartRun(sendJob({ kind: "export_all" }), status())).toBeNull();
    expect(backgroundStartRun(sendJob({ status: "done" }), status())).toBeNull();
    expect(backgroundStartRun(sendJob(), status({ startRun: null }))).toBeNull();
    expect(backgroundStartRun(sendJob(), null)).toBeNull();
  });
});
