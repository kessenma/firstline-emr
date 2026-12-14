// The pure parts of the admin side of automatic sending (admin.ts): body and query checks, the
// "widens the scope" rule (confirm step and Q112 again) and the reasons a queue row shows. The
// database part is in admin.db.test.ts.
import { describe, expect, test } from "bun:test";
import { JobApiError } from "../jobs/confirm";
import {
  encodeCursor,
  FROM_FILE_REASON,
  parseQueueQuery,
  parseRetryRequest,
  parseSettingsRequest,
  parseStartChoice,
  belowSendVersion,
  rowReasons,
  startRunFrom,
  widensScope,
} from "./admin";

const M1 = "00000000-0000-4000-8000-0000000000a1";
const M2 = "00000000-0000-4000-8000-0000000000a2";

function status400(fn: () => unknown): string {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(JobApiError);
    expect((err as JobApiError).status).toBe(400);
    return (err as JobApiError).message;
  }
  throw new Error("expected a 400");
}

describe("parseSettingsRequest", () => {
  test("takes off and all without missions; drops missionIds outside missions mode", () => {
    expect(parseSettingsRequest({ mode: "off" })).toEqual({ mode: "off", missionIds: [], confirmServer: undefined });
    expect(parseSettingsRequest({ mode: "all", missionIds: [M1], confirmServer: "https://a.test" })).toEqual({
      mode: "all",
      missionIds: [],
      confirmServer: "https://a.test",
    });
  });

  test("missions mode needs at least one known-shaped id; repeats and case fold", () => {
    expect(parseSettingsRequest({ mode: "missions", missionIds: [M1, M1.toUpperCase(), M2] }).missionIds).toEqual([M1, M2]);
    expect(status400(() => parseSettingsRequest({ mode: "missions" }))).toBe("Choose at least one mission");
    expect(status400(() => parseSettingsRequest({ mode: "missions", missionIds: [] }))).toBe("Choose at least one mission");
    expect(status400(() => parseSettingsRequest({ mode: "missions", missionIds: ["x"] }))).toBe("Unknown mission");
  });

  test("refuses unknown modes, non-objects and a non-text server", () => {
    status400(() => parseSettingsRequest(null));
    status400(() => parseSettingsRequest("all"));
    status400(() => parseSettingsRequest({ mode: "sometimes" }));
    status400(() => parseSettingsRequest({ mode: "all", confirmServer: 42 }));
  });
});

describe("parseStartChoice / parseRetryRequest", () => {
  test("the two Q112 answers only", () => {
    expect(parseStartChoice({ choice: "send_existing" })).toEqual({ choice: "send_existing" });
    expect(parseStartChoice({ choice: "changes_only" })).toEqual({ choice: "changes_only" });
    status400(() => parseStartChoice({ choice: "all" }));
    status400(() => parseStartChoice(undefined));
  });

  test("retry: no body or no id = every row; an id must look like one", () => {
    expect(parseRetryRequest(undefined)).toEqual({});
    expect(parseRetryRequest({})).toEqual({});
    expect(parseRetryRequest({ patientId: M1.toUpperCase() })).toEqual({ patientId: M1 });
    status400(() => parseRetryRequest({ patientId: "nope" }));
    status400(() => parseRetryRequest("x"));
  });
});

describe("parseQueueQuery", () => {
  test("a known state and an opaque cursor", () => {
    expect(parseQueueQuery("http://x/p?state=waiting")).toEqual({ state: "waiting", offset: 0 });
    expect(parseQueueQuery(`http://x/p?state=failed&cursor=${encodeCursor(100)}`)).toEqual({ state: "failed", offset: 100 });
  });

  test("400 for no state, an unknown state or a made-up cursor", () => {
    status400(() => parseQueueQuery("http://x/p"));
    status400(() => parseQueueQuery("http://x/p?state=all"));
    status400(() => parseQueueQuery("http://x/p?state=sent&cursor=abc"));
    status400(() => parseQueueQuery(`http://x/p?state=sent&cursor=${encodeCursor(9_999_999)}`));
  });
});

describe("widensScope", () => {
  const off = { mode: "off" as const, missionIds: [] };
  const all = { mode: "all" as const, missionIds: [] };
  const m1 = { mode: "missions" as const, missionIds: [M1] };
  const m12 = { mode: "missions" as const, missionIds: [M1, M2] };

  test("turning on and taking in more patients widen", () => {
    expect(widensScope(off, all)).toBe(true);
    expect(widensScope(off, m1)).toBe(true);
    expect(widensScope(m1, all)).toBe(true);
    expect(widensScope(m1, m12)).toBe(true);
  });

  test("off, the same scope and a narrower one don't", () => {
    expect(widensScope(all, off)).toBe(false);
    expect(widensScope(all, all)).toBe(false);
    expect(widensScope(all, m1)).toBe(false);
    expect(widensScope(m12, m1)).toBe(false);
  });
});

describe("rowReasons", () => {
  const report = {
    patientId: M1,
    ready: true,
    reasons: [],
    externalId: "x",
    items: [
      { kind: "allergy", localId: "a", outcome: "changed_there", reason: "Changed in OpenEMR since Firstline sent it" },
      { kind: "problem", localId: "b", outcome: "updated", reason: null },
      { kind: "note", localId: "c", outcome: "refused", reason: "OpenEMR refused it (400)" },
    ],
  };

  test("needs attention: the item reasons, once each", () => {
    expect(rowReasons({ state: "needs_attention", lastResult: report, lastError: null, liveReadinessReasons: [] })).toEqual([
      "Changed in OpenEMR since Firstline sent it",
      "OpenEMR refused it (400)",
    ]);
  });

  test("from a file says what to do; not ready falls back to today's readiness", () => {
    expect(rowReasons({ state: "from_file", lastResult: null, lastError: null, liveReadinessReasons: [] })).toEqual([FROM_FILE_REASON]);
    expect(rowReasons({ state: "not_ready", lastResult: null, lastError: null, liveReadinessReasons: ["No gender"] })).toEqual([
      "No gender",
    ]);
    expect(
      rowReasons({
        state: "not_ready",
        lastResult: { ...report, ready: false, reasons: ["No date of birth"], items: [] },
        lastError: null,
        liveReadinessReasons: ["No date of birth"],
      }),
    ).toEqual(["No date of birth"]);
  });

  test("failed and retrying rows show the stored error class; a broken stored report is ignored", () => {
    expect(rowReasons({ state: "failed", lastResult: { nope: 1 }, lastError: "TypeError", liveReadinessReasons: [] })).toEqual([
      "TypeError",
    ]);
    expect(rowReasons({ state: "waiting", lastResult: null, lastError: "remote transient", liveReadinessReasons: [] })).toEqual([
      "remote transient",
    ]);
    expect(rowReasons({ state: "sent", lastResult: report, lastError: null, liveReadinessReasons: [] })).toEqual([]);
  });
});

describe("belowSendVersion", () => {
  test("8.5.0 and newer, or unknown, may send; older may not", () => {
    expect(belowSendVersion("8.4.9")).toBe(true);
    expect(belowSendVersion("7.0.3")).toBe(true);
    expect(belowSendVersion("8.5.0")).toBe(false);
    expect(belowSendVersion("8.6")).toBe(false);
    expect(belowSendVersion("10.0.0")).toBe(false);
    expect(belowSendVersion(null)).toBe(false);
  });
});

describe("startRunFrom", () => {
  const job = (counts: Record<string, number> | null, extra: Partial<Parameters<typeof startRunFrom>[0]> = {}) =>
    startRunFrom({
      id: "j1",
      status: "running",
      counts,
      createdAt: new Date("2026-12-14T10:00:00Z"),
      startedAt: new Date("2026-12-14T10:00:05Z"),
      finishedAt: null,
      ...extra,
    });

  test("done / total of the ready patients; started when the first step ran", () => {
    expect(job({ patients: 40, patientsDone: 12 })).toEqual({
      jobId: "j1",
      status: "running",
      done: 12,
      total: 40,
      startedAt: "2026-12-14T10:00:05.000Z",
      finishedAt: null,
      error: null,
    });
    // Patients found not ready are left out of both numbers (as the send panel shows them).
    expect(job({ patients: 40, patientsDone: 12, notReady: 2 })).toMatchObject({ done: 10, total: 38 });
  });

  test("no counts, 0 total, done above total and negatives are held in range", () => {
    expect(job(null)).toMatchObject({ done: 0, total: 0 });
    expect(job({ patients: 0, patientsDone: 3 })).toMatchObject({ done: 0, total: 0 });
    expect(job({ patients: 5, patientsDone: 9 })).toMatchObject({ done: 5, total: 5 });
    expect(job({ patients: 5, patientsDone: -1, notReady: -3 })).toMatchObject({ done: 0, total: 5 });
    expect(job({ patients: 2, patientsDone: 2, notReady: 7 })).toMatchObject({ done: 0, total: 0 });
  });

  test("a queued run counts from its creation; before its first step the total is the patients it was given", () => {
    expect(job({ patients: 3 }, { status: "queued", startedAt: null }).startedAt).toBe("2026-12-14T10:00:00.000Z");
    expect(job(null, { status: "queued", startedAt: null, options: { patientIds: ["a", "b"] } })).toMatchObject({ done: 0, total: 2 });
    expect(job(null, { options: { patientIds: "junk" } })).toMatchObject({ done: 0, total: 0 });
  });
});
