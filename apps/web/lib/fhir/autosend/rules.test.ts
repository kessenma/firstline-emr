import { describe, expect, test } from "bun:test";
import {
  attentionReasons,
  autoSendState,
  canAdminResume,
  clampNextInMs,
  connectionBackoffMs,
  inScope,
  isStuck,
  isTickerSilent,
  mayAutoSend,
  mergeChange,
  nextSendAt,
  outcomeState,
  patientSendKind,
  pauseClearedBy,
  rowRetryDelayMs,
  scanFrom,
  type OutboxRowState,
} from "./rules";
import { PAUSE_REASONS, TICK_EVERY_MS, TICK_MAX_MS, TICK_MIN_MS } from "./types";

const T0 = Date.parse("2026-12-14T09:00:00Z");
const at = (min: number) => new Date(T0 + min * 60_000);
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;

describe("nextSendAt (Q113: 15 quiet minutes, at most 1 hour)", () => {
  test("one change: 15 minutes later", () => {
    expect(iso(nextSendAt(at(0), at(0), at(0)))).toBe(iso(at(15)));
  });
  test("a later change moves it", () => {
    expect(iso(nextSendAt(at(0), at(10), at(10)))).toBe(iso(at(25)));
  });
  test("never later than an hour after the first change", () => {
    expect(iso(nextSendAt(at(0), at(50), at(50)))).toBe(iso(at(60)));
    expect(iso(nextSendAt(at(0), at(59), at(59)))).toBe(iso(at(60)));
  });
  test("never earlier than now (a change found late is due at once)", () => {
    expect(iso(nextSendAt(at(0), at(0), at(90)))).toBe(iso(at(90)));
  });
  test("follows the stored numbers (the end-to-end test shortens them)", () => {
    const s = { quietSeconds: 5, maxWaitSeconds: 20 };
    expect(iso(nextSendAt(at(0), at(0), at(0), s))).toBe(iso(new Date(T0 + 5_000)));
    expect(nextSendAt(at(0), new Date(T0 + 18_000), new Date(T0 + 18_000), s).getTime()).toBe(T0 + 20_000);
  });
});

function row(over: Partial<OutboxRowState> = {}): OutboxRowState {
  return {
    state: "waiting",
    firstChangedAt: at(0),
    changedAt: at(0),
    dueAt: at(15),
    attempts: 0,
    sentThrough: null,
    ...over,
  };
}

describe("mergeChange", () => {
  test("no row: a new round of waiting from the change", () => {
    const m = mergeChange(null, { firstAt: at(0), lastAt: at(2) }, at(2));
    expect(m).toEqual({ state: "waiting", firstChangedAt: at(0), changedAt: at(2), dueAt: at(17), attempts: 0 });
  });
  test("edited twice: one row, the due time moves, the first change stays", () => {
    const m = mergeChange(row(), { firstAt: at(5), lastAt: at(5) }, at(5));
    expect(m).toEqual({ state: "waiting", firstChangedAt: at(0), changedAt: at(5), dueAt: at(20), attempts: 0 });
  });
  test("edited without a break: still sent an hour after the first change", () => {
    const m = mergeChange(row({ changedAt: at(55), dueAt: at(60) }), { firstAt: at(58), lastAt: at(58) }, at(58));
    expect(iso(m?.dueAt)).toBe(iso(at(60)));
  });
  test("the scan's overlap finds a change it already knows: nothing to do", () => {
    expect(mergeChange(row({ changedAt: at(3) }), { firstAt: at(1), lastAt: at(3) }, at(4))).toBeNull();
  });
  test("a change already sent: nothing to do", () => {
    const sent = row({ state: "sent", sentThrough: at(20), changedAt: at(18) });
    expect(mergeChange(sent, { firstAt: at(18), lastAt: at(20) }, at(25))).toBeNull();
  });
  test("a change after the last send starts a new round", () => {
    const sent = row({ state: "sent", sentThrough: at(20), changedAt: at(18), attempts: 0 });
    const m = mergeChange(sent, { firstAt: at(30), lastAt: at(31) }, at(31));
    expect(m).toEqual({ state: "waiting", firstChangedAt: at(30), changedAt: at(31), dueAt: at(46), attempts: 0 });
  });
  test("a window holding sent and unsent changes counts from the sent mark (cap never late)", () => {
    const sent = row({ state: "sent", sentThrough: at(20), changedAt: at(18) });
    const m = mergeChange(sent, { firstAt: at(15), lastAt: at(22) }, at(22));
    expect(iso(m?.firstChangedAt)).toBe(iso(at(20)));
  });
  test("changed during a send (row still waiting, locked): latest wins, new quiet period", () => {
    const m = mergeChange(row({ changedAt: at(16), dueAt: at(16) }), { firstAt: at(17), lastAt: at(17) }, at(17));
    expect(iso(m?.dueAt)).toBe(iso(at(32)));
  });
  test("needs attention, not ready, from a file and failed rows start over on a new change", () => {
    for (const state of ["needs_attention", "not_ready", "from_file", "failed"] as const) {
      const m = mergeChange(row({ state, attempts: 4, sentThrough: at(10) }), { firstAt: at(40), lastAt: at(40) }, at(40));
      expect(m).toEqual({ state: "waiting", firstChangedAt: at(40), changedAt: at(40), dueAt: at(55), attempts: 0 });
    }
  });
  test("a row waiting for a retry keeps its later retry time", () => {
    const retrying = row({ changedAt: at(1), dueAt: at(80), attempts: 2 });
    const m = mergeChange(retrying, { firstAt: at(30), lastAt: at(30) }, at(30));
    expect(iso(m?.dueAt)).toBe(iso(at(80)));
    expect(m?.attempts).toBe(2);
  });
});

describe("scanFrom", () => {
  test("off: no scan", () => {
    expect(scanFrom(at(10), null)).toBeNull();
  });
  test("first scan starts when it was turned on", () => {
    expect(iso(scanFrom(null, at(0)))).toBe(iso(at(0)));
  });
  test("re-reads 10 minutes before the mark", () => {
    expect(iso(scanFrom(at(30), at(0)))).toBe(iso(at(20)));
  });
  test("never before it was turned on (changes from now on)", () => {
    expect(iso(scanFrom(at(5), at(0)))).toBe(iso(at(0)));
  });
});

describe("backoff (AD7)", () => {
  test("connection: 30 s doubling to an hour", () => {
    expect([0, 1, 2, 3, 7, 8, 30].map(connectionBackoffMs)).toEqual([
      0, 30_000, 60_000, 120_000, 1_920_000, 3_600_000, 3_600_000,
    ]);
  });
  test("one patient: 5 min, 15 min, 1 h, 1 h, then failed", () => {
    expect([1, 2, 3, 4].map(rowRetryDelayMs)).toEqual([300_000, 900_000, 3_600_000, 3_600_000]);
    expect(rowRetryDelayMs(5)).toBeNull();
  });
});

describe("outcomeState and attentionReasons", () => {
  const item = (outcome: string, reason?: string) =>
    ({ kind: "allergy", localId: "x", outcome, reason }) as never;
  test("not ready", () => {
    const r = { ready: false, reasons: ["No date of birth"], items: [] };
    expect(outcomeState(r)).toBe("not_ready");
    expect(attentionReasons(r)).toEqual(["No date of birth"]);
  });
  test("created, updated, unchanged and not-sent-by-design items: sent", () => {
    expect(outcomeState({ ready: true, items: ["created", "updated", "unchanged", "not_sent"].map((o) => item(o)) })).toBe("sent");
  });
  test("changed in OpenEMR, refused or failed: needs attention (Q114), reasons once each", () => {
    for (const o of ["changed_there", "refused", "failed"]) {
      expect(outcomeState({ ready: true, items: [item("created"), item(o)] })).toBe("needs_attention");
    }
    const r = { ready: true, reasons: [], items: [item("changed_there", "Changed in OpenEMR"), item("changed_there", "Changed in OpenEMR"), item("not_sent", "By design")] };
    expect(attentionReasons(r)).toEqual(["Changed in OpenEMR"]);
  });
});

describe("patientSendKind (AD9, Q111)", () => {
  const here = "https://emr.example.org/apis/default/fhir";
  test("never linked: created when ready", () => {
    expect(patientSendKind([], here)).toBe("never_sent");
    expect(mayAutoSend("never_sent")).toBe(true);
  });
  test("sent here before", () => {
    expect(patientSendKind([{ system: here, fromSend: true }], here)).toBe("sent");
  });
  test("pulled from this server", () => {
    expect(patientSendKind([{ system: here, fromSend: false }], here)).toBe("pulled");
    expect(mayAutoSend("pulled")).toBe(true);
  });
  test("imported from a file only: never created automatically", () => {
    const kind = patientSendKind([{ system: "urn:firstline:file:made-up", fromSend: false }], here);
    expect(kind).toBe("from_file");
    expect(mayAutoSend(kind)).toBe(false);
  });
  test("from a file, later sent here by hand: sent", () => {
    expect(patientSendKind([{ system: "urn:x", fromSend: false }, { system: here, fromSend: true }], here)).toBe("sent");
  });
});

describe("inScope", () => {
  test("all, chosen missions, off", () => {
    expect(inScope({ mode: "all", missionIds: [] }, { missionId: null })).toBe(true);
    expect(inScope({ mode: "missions", missionIds: ["m1"] }, { missionId: "m1" })).toBe(true);
    expect(inScope({ mode: "missions", missionIds: ["m1"] }, { missionId: "m2" })).toBe(false);
    expect(inScope({ mode: "missions", missionIds: ["m1"] }, { missionId: null })).toBe(false);
    expect(inScope({ mode: "off", missionIds: ["m1"] }, { missionId: "m1" })).toBe(false);
  });
});

describe("pauses (AD8, Q117)", () => {
  test("only an admin lifts an admin or restore pause", () => {
    expect(PAUSE_REASONS.filter(canAdminResume)).toEqual(["admin", "restore"]);
    expect(canAdminResume(null)).toBe(false);
  });
  test("each cause lifts only its own pause", () => {
    expect(pauseClearedBy("signed_in", "sign_in")).toBe(true);
    expect(pauseClearedBy("signed_in", "restore")).toBe(false);
    expect(pauseClearedBy("certificate_ok", "certificate")).toBe(true);
    expect(pauseClearedBy("version_ok", "version")).toBe(true);
    expect(pauseClearedBy("version_ok", "admin")).toBe(false);
    expect(pauseClearedBy("admin_resume", "sign_in")).toBe(false);
  });
});

describe("autoSendState", () => {
  const on = { mode: "all" as const, pausedReason: null, retryAt: null };
  test("in order: off, not signed in, paused, backing off, on", () => {
    expect(autoSendState(null, { signedIn: true }, at(0))).toBe("off");
    expect(autoSendState({ ...on, mode: "off" }, { signedIn: true }, at(0))).toBe("off");
    expect(autoSendState(on, null, at(0))).toBe("not_signed_in");
    expect(autoSendState(on, { signedIn: false }, at(0))).toBe("not_signed_in");
    expect(autoSendState({ ...on, pausedReason: "restore", retryAt: at(5) }, { signedIn: true }, at(0))).toBe("paused");
    expect(autoSendState({ ...on, retryAt: at(5) }, { signedIn: true }, at(0))).toBe("backing_off");
    expect(autoSendState({ ...on, retryAt: at(5) }, { signedIn: true }, at(6))).toBe("on");
  });
});

describe("ticker, stuck notice, tick hints", () => {
  test("ticker silent after 2 minutes, or never seen", () => {
    expect(isTickerSilent(null, at(0))).toBe(true);
    expect(isTickerSilent(at(0), at(2))).toBe(false);
    expect(isTickerSilent(at(0), new Date(T0 + 120_001))).toBe(true);
  });
  test("stuck after 24 hours (Q118)", () => {
    expect(isStuck(null, at(10_000))).toBe(false);
    expect(isStuck(at(0), at(24 * 60 - 1))).toBe(false);
    expect(isStuck(at(0), at(24 * 60))).toBe(true);
  });
  test("hints are clamped to 1 s … 5 min; none means 15 s", () => {
    expect(clampNextInMs(0)).toBe(TICK_MIN_MS);
    expect(clampNextInMs(4_200)).toBe(4_200);
    expect(clampNextInMs(60 * 60_000)).toBe(TICK_MAX_MS);
    expect(clampNextInMs(undefined)).toBe(TICK_EVERY_MS);
    expect(clampNextInMs(Number.NaN)).toBe(TICK_EVERY_MS);
  });
});
