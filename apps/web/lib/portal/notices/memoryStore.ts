// apps/web/lib/portal/notices/memoryStore.ts
//
// An in-memory NoticeStore for tests (closedLoop.test.ts, tick.test.ts): the same answers as
// pgNoticeStore for the facts a test sets, with no database. Not used by the app.

import type { DoorbellState, NoticeKind, NoticeStatus, PatientChannel, PortalMode } from "@firstline/shared/patient-portal";
import type { PatientLanguage } from "@firstline/shared/org";
import { CLAIM_LEASE_MS, DAY_MS, GATHER_MS } from "./rules";
import type { ClaimedNotice, NoticeOutcome, NoticeStore, QueueResult } from "./store";

export interface MemoryPatient {
  id: string;
  chatId: string | null;
  language: PatientLanguage;
  missionId: string | null;
  channel: PatientChannel;
  mayUsePortal: boolean;
  mode: PortalMode;
  doorbellState: DoorbellState;
  readThrough: Date | null;
  lastOpenedAt: Date | null;
  lastVisibleAt: Date | null;
  lastDoorbellAt: Date | null;
  newestStaffMessageAt: Date | null;
}

export interface MemoryNotice {
  id: string;
  patientId: string;
  chatId: string;
  kind: NoticeKind;
  status: NoticeStatus;
  dueAt: Date;
  firstEventAt: Date;
  eventCount: number;
  attempts: number;
  sentAt: Date | null;
  telegramMessageId: number | null;
  errorCode: string | null;
}

export function memoryPatient(id: string, over: Partial<MemoryPatient> = {}): MemoryPatient {
  return {
    id,
    chatId: "900000500",
    language: "English",
    missionId: null,
    channel: "portal",
    mayUsePortal: true,
    mode: "portal",
    doorbellState: "ok",
    readThrough: null,
    lastOpenedAt: null,
    lastVisibleAt: null,
    lastDoorbellAt: null,
    newestStaffMessageAt: null,
    ...over,
  };
}

export type MemoryNoticeStore = NoticeStore & {
  patients: Map<string, MemoryPatient>;
  notices: MemoryNotice[];
};

export function memoryNoticeStore(patients: MemoryPatient[] = []): MemoryNoticeStore {
  const byId = new Map(patients.map((p) => [p.id, p]));
  const notices: MemoryNotice[] = [];
  let seq = 0;
  const add = (p: MemoryPatient, kind: NoticeKind, dueAt: Date, now: Date) => {
    seq += 1;
    notices.push({
      id: `n${seq}`,
      patientId: p.id,
      chatId: p.chatId!,
      kind,
      status: "pending",
      dueAt,
      firstEventAt: now,
      eventCount: 1,
      attempts: 0,
      sentAt: null,
      telegramMessageId: null,
      errorCode: null,
    });
  };
  const waitingRow = (n: MemoryNotice) => n.status === "pending" || n.status === "sending";

  const store: MemoryNoticeStore = {
    patients: byId,
    notices,

    async queueDoorbell(patientId, now): Promise<QueueResult> {
      const p = byId.get(patientId);
      if (!p?.chatId) return "no_chat";
      const pending = notices.find((n) => n.patientId === patientId && n.kind === "doorbell" && n.status === "pending");
      if (pending) {
        pending.eventCount += 1;
        return "gathered";
      }
      add(p, "doorbell", new Date(now.getTime() + GATHER_MS), now);
      return "queued";
    },

    async queueNotice(patientId, kind, now) {
      const p = byId.get(patientId);
      if (!p?.chatId) return false;
      if (notices.some((n) => n.patientId === patientId && n.kind === kind && waitingRow(n))) return false;
      add(p, kind, now, now);
      return true;
    },

    async portalInUse() {
      return [...byId.values()].some((p) => p.mode !== "telegram") || notices.some(waitingRow);
    },

    async claimDue(now, limit): Promise<ClaimedNotice[]> {
      const due = notices
        .filter((n) => waitingRow(n) && n.dueAt.getTime() <= now.getTime())
        .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())
        .slice(0, limit);
      return due.map((n) => {
        n.status = "sending";
        n.dueAt = new Date(now.getTime() + CLAIM_LEASE_MS);
        const p = byId.get(n.patientId);
        const sentLast24h = notices
          .filter((d) => d.patientId === n.patientId && d.kind === "doorbell" && d.status === "sent" && d.sentAt)
          .map((d) => d.sentAt!)
          .filter((s) => now.getTime() - s.getTime() < DAY_MS);
        return {
          id: n.id,
          patientId: n.patientId,
          kind: n.kind,
          attempts: n.attempts,
          eventCount: n.eventCount,
          facts: {
            chatId: p?.chatId ?? null,
            channel: p?.channel ?? "none",
            mayUsePortal: p?.mayUsePortal ?? false,
            doorbellState: p?.doorbellState ?? "ok",
            newestStaffMessageAt: p?.newestStaffMessageAt ?? null,
            readThrough: p?.readThrough ?? null,
            lastVisibleAt: p?.lastVisibleAt ?? null,
            lastOpenedAt: p?.lastOpenedAt ?? null,
            lastDoorbellAt: p?.lastDoorbellAt ?? null,
            sentLast24h,
          },
          language: p?.language ?? "English",
          missionId: p?.missionId ?? null,
          mode: p?.mode ?? "telegram",
        };
      });
    },

    async finish(claimed, outcome: NoticeOutcome, now) {
      const n = notices.find((x) => x.id === claimed.id);
      if (!n) return;
      const p = byId.get(n.patientId);
      switch (outcome.status) {
        case "sent":
          n.status = "sent";
          n.sentAt = now;
          n.telegramMessageId = outcome.messageId;
          n.attempts += 1;
          n.errorCode = null;
          if (p) {
            p.doorbellState = "ok";
            if (n.kind === "doorbell") p.lastDoorbellAt = now;
          }
          return;
        case "failed":
          n.status = "failed";
          n.errorCode = outcome.code;
          if (outcome.attempted) n.attempts += 1;
          if (outcome.blocked && p) p.doorbellState = "blocked";
          return;
        case "skipped":
          n.status = "skipped";
          n.errorCode = outcome.code;
          return;
        case "pending": {
          const other = notices.find(
            (o) => o !== n && o.patientId === n.patientId && o.kind === "doorbell" && o.status === "pending",
          );
          if (n.kind === "doorbell" && other) {
            other.eventCount += n.eventCount;
            if (outcome.dueAt < other.dueAt) other.dueAt = outcome.dueAt;
            n.status = "skipped";
            n.errorCode = "merged";
            return;
          }
          n.status = "pending";
          n.dueAt = outcome.dueAt;
          n.errorCode = outcome.code;
          if (outcome.attempted) n.attempts += 1;
          return;
        }
      }
    },

    async waitingStats() {
      const waiting = notices.filter(waitingRow);
      const earliest = waiting.reduce<Date | null>((min, n) => (!min || n.dueAt < min ? n.dueAt : min), null);
      return { waiting: waiting.length, earliestDue: earliest };
    },
  };
  return store;
}
