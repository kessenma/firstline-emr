// apps/web/lib/portal/notices/tick.test.ts
//
// One tick of the portal notices (tick.ts) on an in-memory store with a fixed clock and a fake
// sender: off when nothing uses the portal, the batching, presence, a reminder, 403 and 429,
// invites and mode-change notices, and the time budget. No database, no network.
import { describe, expect, test } from "bun:test";
import { memoryNoticeStore, memoryPatient, type MemoryPatient } from "./memoryStore";
import type { SendResult } from "./rules";
import { runPortalTick, SEND_BUDGET_MS } from "./tick";
import type { NoticeMessage } from "./texts";

const T0 = new Date("2026-12-23T12:00:00.000Z");
const at = (ms: number) => new Date(T0.getTime() + ms);
const MIN = 60_000;

function rig(patients: MemoryPatient[], answers: SendResult[] = []) {
  const store = memoryNoticeStore(patients);
  const sent: Array<{ chatId: string; text: string; buttons: NoticeMessage["buttons"] }> = [];
  let clock = T0;
  const tick = (now: Date, advancePerSend = 0) => {
    clock = now;
    return runPortalTick({
      store,
      now: () => clock,
      textSettings: async () => ({ org: { choice: "clinic", basedOn: null, texts: {} }, missions: new Map() }),
      clinic: async () => "Hope Clinic",
      sweep: async () => {},
      send: async (chatId, notice) => {
        sent.push({ chatId, text: notice.text, buttons: notice.buttons });
        clock = new Date(clock.getTime() + advancePerSend);
        return answers.shift() ?? { ok: true, messageId: 500 + sent.length };
      },
    });
  };
  return { store, sent, tick };
}

describe("the tick", () => {
  test("off when nothing uses the portal: no claim, ask again in 5 minutes", async () => {
    const { tick, sent } = rig([memoryPatient("p1", { mode: "telegram", channel: "telegram", mayUsePortal: false })]);
    expect(await tick(T0)).toEqual({ state: "off", sent: 0, waiting: 0, nextInMs: 300_000 });
    expect(sent).toEqual([]);
  });

  test("three staff messages: one doorbell after the gather time, none before", async () => {
    const { store, tick, sent } = rig([memoryPatient("p1")]);
    for (let i = 0; i < 3; i++) await store.queueDoorbell("p1", at(i * 5_000));
    expect(await tick(at(1 * MIN))).toEqual({ state: "on", sent: 0, waiting: 1, nextInMs: 15_000 });
    expect(await tick(at(2 * MIN + 1))).toEqual({ state: "on", sent: 1, waiting: 0, nextInMs: 15_000 });
    expect(sent).toEqual([
      { chatId: "900000500", text: "New message from Hope Clinic. Open the portal to read it.", buttons: [[{ text: "Open my portal", data: "pp:open" }]] },
    ]);
    expect(store.notices[0]).toMatchObject({ status: "sent", eventCount: 3, telegramMessageId: 501, attempts: 1 });
    expect(store.patients.get("p1")!.lastDoorbellAt).toEqual(at(2 * MIN + 1));
  });

  test("the portal open and visible: no doorbell; read: skipped", async () => {
    const p = memoryPatient("p1", { lastVisibleAt: at(90_000), newestStaffMessageAt: T0 });
    const { store, tick, sent } = rig([p]);
    await store.queueDoorbell("p1", T0);
    await tick(at(2 * MIN));
    expect(store.notices[0]).toMatchObject({ status: "pending", dueAt: at(3 * MIN) });
    p.readThrough = T0;
    await tick(at(3 * MIN));
    expect(store.notices[0]).toMatchObject({ status: "skipped", errorCode: "read" });
    expect(sent).toEqual([]);
  });

  test("read, then staff send again: a new doorbell", async () => {
    const p = memoryPatient("p1", { newestStaffMessageAt: T0 });
    const { store, tick, sent } = rig([p]);
    await store.queueDoorbell("p1", T0);
    await tick(at(2 * MIN));
    expect(sent.length).toBe(1);
    // The patient opens the portal and reads; staff write again.
    p.lastOpenedAt = at(5 * MIN);
    p.readThrough = T0;
    p.newestStaffMessageAt = at(10 * MIN);
    await store.queueDoorbell("p1", at(10 * MIN));
    await tick(at(12 * MIN));
    expect(sent.length).toBe(2);
  });

  test("not opened after a doorbell: the next one waits for the 6-hour reminder", async () => {
    const { store, tick, sent } = rig([memoryPatient("p1")]);
    await store.queueDoorbell("p1", T0);
    await tick(at(2 * MIN));
    await store.queueDoorbell("p1", at(30 * MIN));
    await tick(at(33 * MIN));
    expect(sent.length).toBe(1);
    expect(store.notices[1]).toMatchObject({ status: "pending", dueAt: at(2 * MIN + 6 * 60 * MIN) });
    await tick(at(2 * MIN + 6 * 60 * MIN));
    expect(sent.length).toBe(2);
  });

  test("403: failed, notices blocked, the next doorbell skipped", async () => {
    const { store, tick } = rig([memoryPatient("p1")], [{ ok: false, status: 403, retryAfterSec: null, code: "http_403" }]);
    await store.queueDoorbell("p1", T0);
    await tick(at(2 * MIN));
    expect(store.notices[0]).toMatchObject({ status: "failed", errorCode: "blocked" });
    expect(store.patients.get("p1")!.doorbellState).toBe("blocked");
    await store.queueDoorbell("p1", at(10 * MIN));
    await tick(at(13 * MIN));
    expect(store.notices[1]).toMatchObject({ status: "skipped", errorCode: "blocked" });
  });

  test("429: back to waiting until retry_after, nextInMs says when", async () => {
    const { store, tick, sent } = rig([memoryPatient("p1")], [{ ok: false, status: 429, retryAfterSec: 9, code: "http_429" }]);
    await store.queueDoorbell("p1", T0);
    const answer = await tick(at(2 * MIN));
    expect(answer).toEqual({ state: "on", sent: 0, waiting: 1, nextInMs: 9_000 });
    expect(store.notices[0]).toMatchObject({ status: "pending", attempts: 1, dueAt: at(2 * MIN + 9_000) });
    await tick(at(2 * MIN + 9_000));
    expect(sent.length).toBe(2);
    expect(store.notices[0]).toMatchObject({ status: "sent", attempts: 2 });
  });

  test("invite per mode and the mode-change notice go when due, without the doorbell rules", async () => {
    const { store, tick, sent } = rig([
      memoryPatient("p1", { lastVisibleAt: T0 }),
      memoryPatient("p2", { chatId: "900000501", mode: "chooser", channel: "telegram", language: "Spanish" }),
      memoryPatient("p3", { chatId: "900000502", mode: "telegram", channel: "telegram", mayUsePortal: false }),
    ]);
    await store.queueNotice("p1", "invite", T0);
    await store.queueNotice("p2", "invite", T0);
    await store.queueNotice("p3", "mode_changed", T0);
    expect(await store.queueNotice("p1", "invite", T0)).toBe(false); // one waiting is enough
    await tick(T0);
    expect(sent.map((s) => [s.chatId, s.buttons.flat().map((b) => b.data)])).toEqual([
      ["900000500", ["pp:open"]],
      ["900000501", ["pp:ch:portal", "pp:ch:telegram"]],
      ["900000502", []],
    ]);
    expect(sent[1]!.text).toStartWith("Puede hablar con Hope Clinic");
    // Invites and mode-change notices don't count as doorbells.
    expect(store.patients.get("p1")!.lastDoorbellAt).toBeNull();
  });

  test("an invite to a patient who left the portal meanwhile is skipped", async () => {
    const p = memoryPatient("p1");
    const { store, tick, sent } = rig([p]);
    await store.queueNotice("p1", "invite", T0);
    Object.assign(p, { mode: "telegram", channel: "telegram", mayUsePortal: false });
    await tick(T0);
    expect(sent).toEqual([]);
    expect(store.notices[0]).toMatchObject({ status: "skipped", errorCode: "not_in_portal" });
  });

  test("at most 20 a tick, and sends stop when the time budget is spent", async () => {
    const patients = Array.from({ length: 25 }, (_, i) => memoryPatient(`p${i}`, { chatId: String(900000600 + i) }));
    const { store, tick, sent } = rig(patients);
    for (const p of patients) await store.queueNotice(p.id, "invite", T0);
    // Each send takes 1 s of the clock: the budget allows the first 7 (0 s … 6 s).
    const answer = await tick(T0, 1_000);
    expect(sent.length).toBe(Math.floor(SEND_BUDGET_MS / 1_000) + 1);
    expect(answer).toMatchObject({ state: "on", sent: sent.length, waiting: 25 - sent.length, nextInMs: 0 });
    expect(store.notices.filter((n) => n.status === "pending").length).toBe(25 - sent.length);
  });

  test("no bot token: kept waiting, not counted as an attempt", async () => {
    const { store, tick } = rig([memoryPatient("p1")], [{ ok: false, status: null, retryAfterSec: null, code: "not_configured" }]);
    await store.queueNotice("p1", "invite", T0);
    await tick(T0);
    expect(store.notices[0]).toMatchObject({ status: "pending", attempts: 0, dueAt: at(5 * MIN) });
  });
});
