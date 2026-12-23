// apps/web/lib/portal/notices/rules.test.ts
//
// The doorbell rules (README → Flows → "Doorbell (D9), precisely"), one row per rule, on a fixed
// clock. Pure: no database, no network.
import { describe, expect, test } from "bun:test";
import { memoryNoticeStore, memoryPatient } from "./memoryStore";
import {
  afterSend,
  backoffMs,
  decideDoorbell,
  decideInvite,
  decideModeChanged,
  GATHER_MS,
  MAX_ATTEMPTS,
  nextInMs,
  type NoticeDecision,
  type NoticeFacts,
} from "./rules";

const NOW = new Date("2026-12-23T12:00:00.000Z");
const min = (n: number) => new Date(NOW.getTime() + n * 60_000);
const hours = (n: number) => min(n * 60);

const facts = (over: Partial<NoticeFacts> = {}): NoticeFacts => ({
  chatId: "900000500",
  channel: "portal",
  mayUsePortal: true,
  doorbellState: "ok",
  newestStaffMessageAt: min(-3),
  readThrough: null,
  lastVisibleAt: null,
  lastOpenedAt: null,
  lastDoorbellAt: null,
  sentLast24h: [],
  ...over,
});

const SEND: NoticeDecision = { kind: "send" };

describe("the doorbell, row by row", () => {
  const rows: Array<[string, Partial<NoticeFacts>, NoticeDecision]> = [
    ["nothing stands in the way: send", {}, SEND],
    ["read already: skip", { readThrough: min(-2) }, { kind: "skip", why: "read" }],
    ["read up to exactly the newest message: skip", { readThrough: min(-3) }, { kind: "skip", why: "read" }],
    ["read, but an older message only: send", { readThrough: min(-10) }, SEND],
    ["portal visible 1 minute ago: wait one recheck", { lastVisibleAt: min(-1) }, { kind: "wait", until: min(1), why: "visible" }],
    ["portal visible exactly 2 minutes ago: still waits", { lastVisibleAt: min(-2) }, { kind: "wait", until: min(1), why: "visible" }],
    ["portal last visible 3 minutes ago: send", { lastVisibleAt: min(-3) }, SEND],
    [
      "rung 1 h ago, not opened since: wait until 6 h after the ring",
      { lastDoorbellAt: hours(-1), lastOpenedAt: hours(-2) },
      { kind: "wait", until: hours(5), why: "remind_window" },
    ],
    ["rung 1 h ago, never opened: wait", { lastDoorbellAt: hours(-1) }, { kind: "wait", until: hours(5), why: "remind_window" }],
    ["rung 6 h ago, not opened since: the reminder goes", { lastDoorbellAt: hours(-6), lastOpenedAt: hours(-7) }, SEND],
    ["rung 1 h ago, opened after it: a new doorbell goes", { lastDoorbellAt: hours(-1), lastOpenedAt: min(-30) }, SEND],
    [
      "four sent in the last day: wait until the oldest is a day old",
      { sentLast24h: [hours(-20), hours(-14), hours(-8), hours(-7)], lastOpenedAt: min(-10), lastDoorbellAt: hours(-7) },
      { kind: "wait", until: hours(4), why: "daily_cap" },
    ],
    [
      "three in the last day: send",
      { sentLast24h: [hours(-20), hours(-14), hours(-8)], lastOpenedAt: min(-10), lastDoorbellAt: hours(-8) },
      SEND,
    ],
    [
      "four, but one is older than a day: send",
      { sentLast24h: [hours(-25), hours(-14), hours(-8), hours(-7)], lastOpenedAt: min(-10), lastDoorbellAt: hours(-7) },
      SEND,
    ],
    ["notices blocked (403 before): skip", { doorbellState: "blocked" }, { kind: "skip", why: "blocked" }],
    ["replies go to Telegram now: skip", { channel: "telegram" }, { kind: "skip", why: "left_portal" }],
    ["no chat any more: skip", { chatId: null }, { kind: "skip", why: "no_chat" }],
    ["no staff message found (meta missing): send rather than stay silent", { newestStaffMessageAt: null, readThrough: min(-1) }, SEND],
    // The rules go in the README's order: read wins over visible, visible over the reminder.
    ["read and visible: skip (read first)", { readThrough: min(-1), lastVisibleAt: min(-1) }, { kind: "skip", why: "read" }],
    [
      "visible and in the reminder window: wait one recheck (visible first)",
      { lastVisibleAt: min(-1), lastDoorbellAt: hours(-1) },
      { kind: "wait", until: min(1), why: "visible" },
    ],
  ];
  for (const [name, over, expected] of rows) {
    test(name, () => {
      expect(decideDoorbell(facts(over), NOW)).toEqual(expected);
    });
  }
});

describe("gather: one pending doorbell per patient, due 2 minutes after the first message", () => {
  test("five staff messages in a minute make one doorbell with five events, due unchanged", async () => {
    const store = memoryNoticeStore([memoryPatient("p1")]);
    for (let i = 0; i < 5; i++) await store.queueDoorbell("p1", new Date(NOW.getTime() + i * 10_000));
    expect(store.notices.length).toBe(1);
    expect(store.notices[0]).toMatchObject({ kind: "doorbell", status: "pending", eventCount: 5 });
    expect(store.notices[0]!.dueAt.getTime()).toBe(NOW.getTime() + GATHER_MS);
    expect(GATHER_MS).toBe(2 * 60_000);
  });

  test("a patient without a chat gets none", async () => {
    const store = memoryNoticeStore([memoryPatient("p1", { chatId: null })]);
    expect(await store.queueDoorbell("p1", NOW)).toBe("no_chat");
    expect(store.notices).toEqual([]);
  });
});

describe("invites and mode-change notices", () => {
  test("an invite goes to a patient who may use the portal, else it is skipped", () => {
    expect(decideInvite(facts())).toEqual(SEND);
    expect(decideInvite(facts({ channel: "telegram", mayUsePortal: true }))).toEqual(SEND); // chooser, not picked yet
    expect(decideInvite(facts({ mayUsePortal: false, channel: "telegram" }))).toEqual({ kind: "skip", why: "not_in_portal" });
    expect(decideInvite(facts({ doorbellState: "blocked" }))).toEqual({ kind: "skip", why: "blocked" });
  });

  test("\"Telegram again\" only while replies really go to Telegram", () => {
    expect(decideModeChanged(facts({ channel: "telegram", mayUsePortal: false }))).toEqual(SEND);
    expect(decideModeChanged(facts({ channel: "portal" }))).toEqual({ kind: "skip", why: "back_in_portal" });
    expect(decideModeChanged(facts({ channel: "telegram", chatId: null }))).toEqual({ kind: "skip", why: "no_chat" });
  });

  test("neither waits for presence or the daily cap", () => {
    const busy = facts({ lastVisibleAt: min(-1), sentLast24h: [hours(-1), hours(-2), hours(-3), hours(-4)] });
    expect(decideInvite(busy)).toEqual(SEND);
    expect(decideModeChanged({ ...busy, channel: "telegram" })).toEqual(SEND);
  });
});

describe("after a send", () => {
  const fail = (status: number | null, code: string, retryAfterSec: number | null = null) =>
    ({ ok: false, status, retryAfterSec, code }) as const;

  test("ok: sent, with Telegram's message id", () => {
    expect(afterSend({ ok: true, messageId: 77 }, 1, NOW)).toEqual({ status: "sent", messageId: 77 });
  });

  test("403: failed, the patient's notices are blocked", () => {
    expect(afterSend(fail(403, "http_403"), 1, NOW)).toEqual({ status: "failed", code: "blocked", blocked: true });
  });

  test("429: again after Telegram's retry_after", () => {
    expect(afterSend(fail(429, "http_429", 37), 1, NOW)).toEqual({ status: "pending", dueAt: new Date(NOW.getTime() + 37_000), code: "http_429" });
  });

  test("429 without retry_after, 5xx, network, timeout: the backoff", () => {
    for (const [status, code] of [[429, "http_429"], [502, "http_502"], [null, "network"], [null, "timeout"]] as const) {
      expect(afterSend(fail(status, code), 2, NOW)).toEqual({ status: "pending", dueAt: new Date(NOW.getTime() + backoffMs(2)), code });
    }
    expect([1, 2, 3, 4, 5, 10].map(backoffMs)).toEqual([30_000, 60_000, 120_000, 240_000, 480_000, 900_000]);
  });

  test(`failed for good after ${MAX_ATTEMPTS} attempts`, () => {
    expect(afterSend(fail(500, "http_500"), MAX_ATTEMPTS, NOW)).toEqual({ status: "failed", code: "http_500", blocked: false });
  });

  test("other refusals (chat not found): failed at once", () => {
    expect(afterSend(fail(400, "http_400"), 1, NOW)).toEqual({ status: "failed", code: "http_400", blocked: false });
  });

  test("no bot token: again in 5 minutes", () => {
    expect(afterSend(fail(null, "not_configured"), 1, NOW)).toEqual({ status: "pending", dueAt: min(5), code: "not_configured" });
  });
});

describe("when to knock again", () => {
  test("at the earliest due notice, at most the tick interval, never negative", () => {
    expect(nextInMs(null, NOW)).toBe(15_000);
    expect(nextInMs(new Date(NOW.getTime() + 4_000), NOW)).toBe(4_000);
    expect(nextInMs(hours(6), NOW)).toBe(15_000);
    expect(nextInMs(min(-1), NOW)).toBe(0);
  });
});
