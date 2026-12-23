// apps/web/lib/portal/notices/store.ts
//
// Where the bot notices live (`portal_notices`, docs/features/patient-portal/contract.md →
// Tables) and what the tick needs to know about each patient. The queue (queue.ts) and the tick
// (tick.ts) work through the NoticeStore below; `pgNoticeStore` is the real one. Tests swap in
// an in-memory store (memoryStore.ts) with `useNoticeStore`, so the closed-loop test runs without
// a database.
//
// Times come from the caller's clock (`now`), so the doorbell rules and the stored times agree.
// The read marker and presence times are written by the portal pages with the database clock;
// both run on the same server.
//
// A claimed notice is held as `sending` with `due_at` = now + CLAIM_LEASE_MS: a tick that dies
// mid-send frees it when the lease runs out, and the next tick claims it again.

import { getPool } from "@/db/connection";
import { channelFactsFromRow, modeFromFacts } from "@/lib/patient-channel/decide";
import { mayUsePortal } from "@/lib/portal/session/access";
import { decideChannel, type NoticeKind, type PortalMode } from "@firstline/shared/patient-portal";
import { toPatientLanguage, type PatientLanguage } from "@firstline/shared/org";
import { CLAIM_LEASE_MS, GATHER_MS, type NoticeFacts, type SkipReason } from "./rules";

export interface ClaimedNotice {
  id: string;
  patientId: string;
  kind: NoticeKind;
  /** Send attempts before this one. */
  attempts: number;
  eventCount: number;
  facts: NoticeFacts;
  language: PatientLanguage;
  missionId: string | null;
  mode: PortalMode;
}

export type NoticeOutcome =
  | { status: "sent"; messageId: number | null }
  | { status: "failed"; code: string; blocked: boolean; attempted: boolean }
  | { status: "pending"; dueAt: Date; code: string | null; attempted: boolean }
  | { status: "skipped"; code: SkipReason };

export type QueueResult = "queued" | "gathered" | "no_chat";

export interface NoticeStore {
  /** The patient's one pending doorbell: a new one due after the gather time, or one more event. */
  queueDoorbell(patientId: string, now: Date): Promise<QueueResult>;
  /** An invite or mode-change notice, due now, unless one of that kind is already waiting. */
  queueNotice(patientId: string, kind: "invite" | "mode_changed", now: Date): Promise<boolean>;
  /** Is anything using the portal: a mission or the default in portal/chooser, or a notice waiting? */
  portalInUse(): Promise<boolean>;
  /** Claims up to `limit` due notices (oldest due first) with their patients' facts. */
  claimDue(now: Date, limit: number): Promise<ClaimedNotice[]>;
  /** Stores what became of a claimed notice. */
  finish(notice: ClaimedNotice, outcome: NoticeOutcome, now: Date): Promise<void>;
  /** Notices still waiting (pending or held) and the earliest due time among them. */
  waitingStats(): Promise<{ waiting: number; earliestDue: Date | null }>;
}

// ── Postgres ───────────────────────────────────────────────────────────────────────────────

const HAS_CHAT = `coalesce(btrim(p.telegram_chat_id), '') <> ''`;

interface FactsRow {
  patient_id: string;
  telegram_chat_id: string | null;
  language: string | null;
  mission_id: string | null;
  mission_mode: string | null;
  org_default_mode: string | null;
  choice: string | null;
  doorbell_state: string | null;
  read_through: Date | null;
  last_opened_at: Date | null;
  last_doorbell_at: Date | null;
  last_visible_at: Date | null;
  newest_staff_at: Date | null;
  sent_last_24h: Date[] | null;
}

/** One query for the facts of several patients. */
async function factsFor(patientIds: string[], now: Date): Promise<Map<string, FactsRow>> {
  if (patientIds.length === 0) return new Map();
  const { rows } = await getPool().query<FactsRow>(
    `select p.id as patient_id, p.telegram_chat_id, p.language, p.mission_id,
            ms.mode as mission_mode, os.default_mode as org_default_mode,
            st.channel_choice as choice, st.doorbell_state, st.read_through, st.last_opened_at,
            st.last_doorbell_at,
            (select max(s.last_visible_at) from portal_sessions s
              where s.patient_id = p.id and s.ended_at is null and s.expires_at > $2) as last_visible_at,
            (select max(m.timestamp) from portal_message_meta mm
               join telegram_messages m on m.id = mm.message_id
               join telegram_threads t on t.id = m.thread_id
              where t.chat_id = btrim(p.telegram_chat_id) and mm.via = 'staff_portal'
                and m.deleted_at is null) as newest_staff_at,
            (select array_agg(d.sent_at order by d.sent_at) from portal_notices d
              where d.patient_id = p.id and d.kind = 'doorbell' and d.status = 'sent'
                and d.sent_at > $2::timestamptz - interval '24 hours') as sent_last_24h
       from patients p
       left join portal_mission_settings ms on ms.mission_id = p.mission_id
       left join portal_settings os on os.id = 'org'
       left join portal_patient_state st on st.patient_id = p.id
      where p.id = any($1::uuid[])`,
    [patientIds, now],
  );
  return new Map(rows.map((r) => [r.patient_id, r]));
}

function toFacts(row: FactsRow | undefined): { facts: NoticeFacts; language: PatientLanguage; missionId: string | null; mode: PortalMode } {
  const channelFacts = channelFactsFromRow(
    row
      ? {
          telegramChatId: row.telegram_chat_id,
          missionId: row.mission_id,
          missionMode: row.mission_mode,
          orgDefaultMode: row.org_default_mode,
          choice: row.choice,
        }
      : undefined,
  );
  const chat = row?.telegram_chat_id?.trim();
  return {
    facts: {
      chatId: chat ? chat : null,
      channel: decideChannel(channelFacts),
      mayUsePortal: mayUsePortal(channelFacts),
      doorbellState: row?.doorbell_state === "blocked" ? "blocked" : "ok",
      newestStaffMessageAt: row?.newest_staff_at ?? null,
      readThrough: row?.read_through ?? null,
      lastVisibleAt: row?.last_visible_at ?? null,
      lastOpenedAt: row?.last_opened_at ?? null,
      lastDoorbellAt: row?.last_doorbell_at ?? null,
      sentLast24h: row?.sent_last_24h ?? [],
    },
    language: toPatientLanguage(row?.language ?? null),
    missionId: row?.mission_id ?? null,
    mode: modeFromFacts(channelFacts),
  };
}

const plus = (d: Date, ms: number) => new Date(d.getTime() + ms);

export const pgNoticeStore: NoticeStore = {
  async queueDoorbell(patientId, now) {
    const { rows } = await getPool().query<{ inserted: boolean }>(
      `insert into portal_notices (patient_id, chat_id, kind, status, due_at, first_event_at, event_count, created_at)
       select p.id, btrim(p.telegram_chat_id), 'doorbell', 'pending', $2, $3, 1, $3
         from patients p where p.id = $1 and ${HAS_CHAT}
       on conflict (patient_id) where kind = 'doorbell' and status = 'pending'
       do update set event_count = portal_notices.event_count + 1
       returning (xmax = 0) as inserted`,
      [patientId, plus(now, GATHER_MS), now],
    );
    if (rows.length === 0) return "no_chat";
    return rows[0]!.inserted ? "queued" : "gathered";
  },

  async queueNotice(patientId, kind, now) {
    const { rowCount } = await getPool().query(
      `insert into portal_notices (patient_id, chat_id, kind, status, due_at, first_event_at, created_at)
       select p.id, btrim(p.telegram_chat_id), $2::text, 'pending', $3, $3, $3
         from patients p
        where p.id = $1 and ${HAS_CHAT}
          and not exists (select 1 from portal_notices n
                           where n.patient_id = p.id and n.kind = $2::text and n.status in ('pending', 'sending'))`,
      [patientId, kind, now],
    );
    return (rowCount ?? 0) > 0;
  },

  async portalInUse() {
    const { rows } = await getPool().query<{ on: boolean }>(
      `select exists (select 1 from portal_mission_settings where mode in ('portal', 'chooser'))
           or exists (select 1 from portal_settings where id = 'org' and default_mode in ('portal', 'chooser'))
           or exists (select 1 from portal_notices where status in ('pending', 'sending')) as on`,
    );
    return Boolean(rows[0]?.on);
  },

  async claimDue(now, limit) {
    const { rows } = await getPool().query<{
      id: string;
      patient_id: string;
      kind: NoticeKind;
      attempts: number;
      event_count: number;
    }>(
      `update portal_notices n set status = 'sending', due_at = $2
         from (select id from portal_notices
                where status in ('pending', 'sending') and due_at <= $1
                order by due_at
                limit $3
                for update skip locked) due
        where n.id = due.id
        returning n.id, n.patient_id, n.kind, n.attempts, n.event_count`,
      [now, plus(now, CLAIM_LEASE_MS), limit],
    );
    const facts = await factsFor([...new Set(rows.map((r) => r.patient_id))], now);
    return rows.map((r) => ({
      id: r.id,
      patientId: r.patient_id,
      kind: r.kind,
      attempts: r.attempts,
      eventCount: r.event_count,
      ...toFacts(facts.get(r.patient_id)),
    }));
  },

  async finish(notice, outcome, now) {
    const pool = getPool();
    switch (outcome.status) {
      case "sent": {
        await pool.query(
          `update portal_notices set status = 'sent', sent_at = $2, telegram_message_id = $3,
                  attempts = attempts + 1, error_code = null
            where id = $1`,
          [notice.id, now, outcome.messageId],
        );
        await pool.query(
          `insert into portal_patient_state (patient_id, doorbell_state, last_doorbell_at)
           values ($1, 'ok', case when $3 then $2::timestamptz end)
           on conflict (patient_id) do update set doorbell_state = 'ok',
             last_doorbell_at = case when $3 then $2::timestamptz else portal_patient_state.last_doorbell_at end`,
          [notice.patientId, now, notice.kind === "doorbell"],
        );
        return;
      }
      case "failed": {
        await pool.query(
          `update portal_notices set status = 'failed', error_code = $2,
                  attempts = attempts + case when $3 then 1 else 0 end
            where id = $1`,
          [notice.id, outcome.code.slice(0, 32), outcome.attempted],
        );
        if (outcome.blocked) {
          await pool.query(
            `insert into portal_patient_state (patient_id, doorbell_state) values ($1, 'blocked')
             on conflict (patient_id) do update set doorbell_state = 'blocked'`,
            [notice.patientId],
          );
        }
        return;
      }
      case "skipped": {
        await pool.query(`update portal_notices set status = 'skipped', error_code = $2 where id = $1`, [
          notice.id,
          outcome.code,
        ]);
        return;
      }
      case "pending": {
        const values = [notice.id, outcome.dueAt, outcome.code?.slice(0, 32) ?? null, outcome.attempted];
        try {
          await pool.query(
            `update portal_notices set status = 'pending', due_at = $2, error_code = $3,
                    attempts = attempts + case when $4 then 1 else 0 end
              where id = $1`,
            values,
          );
        } catch (error) {
          // Another doorbell for this patient started gathering while this one was held: fold
          // this one's events into it and keep the earlier due time.
          if ((error as { code?: string })?.code !== "23505" || notice.kind !== "doorbell") throw error;
          await pool.query(
            `update portal_notices o set event_count = o.event_count + $2,
                    due_at = least(o.due_at, $3)
              where o.patient_id = $1 and o.kind = 'doorbell' and o.status = 'pending'`,
            [notice.patientId, notice.eventCount, outcome.dueAt],
          );
          await pool.query(`update portal_notices set status = 'skipped', error_code = 'merged' where id = $1`, [
            notice.id,
          ]);
        }
        return;
      }
    }
  },

  async waitingStats() {
    const { rows } = await getPool().query<{ waiting: number; earliest: Date | null }>(
      `select count(*)::int as waiting, min(due_at) as earliest
         from portal_notices where status in ('pending', 'sending')`,
    );
    return { waiting: rows[0]?.waiting ?? 0, earliestDue: rows[0]?.earliest ?? null };
  },
};

// ── The store in use ───────────────────────────────────────────────────────────────────────

let current: NoticeStore = pgNoticeStore;

export function noticeStore(): NoticeStore {
  return current;
}

/** Tests only: use another store until the returned function is called. */
export function useNoticeStore(store: NoticeStore): () => void {
  const before = current;
  current = store;
  return () => {
    current = before;
  };
}
