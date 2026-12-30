// apps/web/lib/demo/sampleNotices.ts
//
// Each demo visitor's sample notices (docs/features/notification-taps/plan.md, D10; Kyle's Q7):
// one notice of each kind the visitor's account would get, built from the notice catalog
// (packages/shared/src/notifications), pointing at the visitor's own records, so a tap opens
// something real:
//
//   patients   the visitor's copies of the seeded patients the samples name (Yusuf Saad, and
//              Fatima Noori for the specialty with no clinicians), in the visitor's space
//   mission    the seeded mission (missions are the clinic's, shared; what a visitor plans on
//              it is kept in their space)
//   thread     a staff chat of the visitor's own with the seeded Omar Khalil, made here with the
//              one message the sample tells of
//
// Which kinds: the role the account has now (admin rights or not; clinician or triage), as
// `noticeKindsFor` decides for `firstline notices send` too. Only kinds stored as a row in the
// app: a demo sends no push (lib/delivery stays silent there), and announcements and call
// rings have no row of their own.
//
// The rows are written straight into the visitor's list, never through NotificationService:
// nothing is pushed or sent to Telegram, and no other account gets them. Their ids come from
// the account's id and the kind, so giving them again (after a reset, or a new choice of role)
// adds what is missing and takes away what no longer fits. They carry DEMO_SAMPLE_SOURCE as
// their source, which is how a seeded account's own samples, if it ever has some, are told
// apart from what visitors copy (lib/demo/visitors.ts).
//
// Nothing here runs on a server that isn't a demo: its callers check isDemo() first.

import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { isClinician } from "@firstline/shared/user";
import {
  NOTICE_KIND_IDS,
  buildSample,
  noticeKind,
  noticeKindsFor,
  type NoticeKindId,
  type NoticeRole,
  type SampleRefs,
} from "@firstline/shared/notifications";
import {
  admins,
  internalMessageThreadParticipants,
  internalMessageThreads,
  internalMessages,
  missions,
  notifications,
  patients,
  userNotifications,
  users,
} from "@/db/schema";
import { seedId, type SeedTx } from "./seed";
import { demoCopyId } from "./spaces";

/** The source of every sample row: says "a demo sample", names no account or record. */
export const DEMO_SAMPLE_SOURCE = seedId("demo", "sample-notices");

/** The seeded records the samples point at (their names are in the catalog's sample texts). */
export const SAMPLE_PATIENT_KEY = "Yusuf Saad";
export const SAMPLE_NO_SPECIALIST_PATIENT_KEY = "Fatima Noori";
export const SAMPLE_MISSION_KEY = "amman";
/** The colleague who writes in the sample staff chat. */
export const SAMPLE_COLLEAGUE_KEY = "omar";
const SAMPLE_COLLEAGUE_NAME = "Omar Khalil";
const SAMPLE_CHAT_TEXT = "Can you look at bed 4?";

/** How many of the newest samples start unread; the rest are read. */
export const SAMPLE_UNREAD = 5;

/** The id of an account's sample row of a kind, and of the link that puts it in their list. */
export const sampleNoticeId = (userId: string, kind: NoticeKindId) => demoCopyId(userId, `sample-notice:${kind}`);
const sampleLinkId = (userId: string, kind: NoticeKindId) => demoCopyId(userId, `sample-link:${kind}`);
/** The account's sample staff chat, and its one message. */
export const sampleThreadId = (userId: string) => demoCopyId(userId, "sample-thread");
const sampleMessageId = (userId: string) => demoCopyId(userId, "sample-thread-message");

/** What a visitor's records are for the samples: the catalog's link values, per kind. */
export interface DemoSampleRefs extends SampleRefs {
  /** The patient the "specialty with no clinicians" sample is about. */
  noSpecialistPatientId?: string | null;
}

export interface DemoSampleRow {
  kind: NoticeKindId;
  notification: typeof notifications.$inferInsert;
  link: typeof userNotifications.$inferInsert;
}

/**
 * The sample rows for one account: one per kind its role gets that is stored as a row, built
 * from the catalog's sample with the account's own records. A kind whose record is missing is
 * left out (a link to nothing would be worse than no sample). Newest first, a minute apart.
 */
export function planDemoSamples(userId: string, role: NoticeRole, refs: DemoSampleRefs, now: Date): DemoSampleRow[] {
  const rows: DemoSampleRow[] = [];
  for (const kind of noticeKindsFor(role)) {
    const entry = noticeKind(kind);
    if (entry.store !== "notifications" || !entry.rowType) continue;
    const kindRefs = kind === "patient.specialty_no_doctors" ? { ...refs, patientId: refs.noSpecialistPatientId ?? null } : refs;
    const built = buildSample(kind, kindRefs);
    if (!built.ok) continue;
    const createdAt = new Date(now.getTime() - (rows.length + 1) * 60_000);
    const id = sampleNoticeId(userId, kind);
    const read = rows.length >= SAMPLE_UNREAD;
    rows.push({
      kind,
      notification: {
        id,
        sourceId: DEMO_SAMPLE_SOURCE,
        message: entry.sample.message,
        type: entry.rowType,
        patientId: built.patientId,
        redirectTo: built.link ?? null,
        category: entry.category,
        createdAt,
      },
      link: { id: sampleLinkId(userId, kind), userId, notificationId: id, read, readAt: read ? createdAt : null, createdAt },
    });
  }
  return rows;
}

/** The account's role, as the catalog's audiences read it. */
export function roleOf(account: { accountType: string | null; admin: boolean }): NoticeRole {
  return { admin: account.admin, kind: isClinician(account.accountType) ? "clinician" : "triage" };
}

/** A seeded patient as this space holds it (its copy), or null when the space has none. */
async function patientHere(tx: SeedTx, space: string | null, key: string): Promise<string | null> {
  const seeded = seedId("patients", key);
  const id = space ? demoCopyId(space, seeded) : seeded;
  const [row] = await tx
    .select({ id: patients.id })
    .from(patients)
    .where(and(eq(patients.id, id), space ? eq(patients.demoSpace, space) : isNull(patients.demoSpace)))
    .limit(1);
  return row?.id ?? null;
}

/**
 * The account's sample staff chat with the seeded colleague: made once, with the one message
 * the sample tells of. Null when the seeded colleague isn't there.
 */
async function sampleThread(tx: SeedTx, userId: string, now: Date): Promise<string | null> {
  const colleague = seedId("users", SAMPLE_COLLEAGUE_KEY);
  const [there] = await tx.select({ id: users.id }).from(users).where(eq(users.id, colleague)).limit(1);
  if (!there) return null;
  const id = sampleThreadId(userId);
  const at = new Date(now.getTime() - 30 * 60_000);
  const messageId = sampleMessageId(userId);
  const made = await tx
    .insert(internalMessageThreads)
    .values({
      id,
      title: "",
      participants: [userId, colleague],
      isGroupChat: false,
      createdBy: colleague,
      messages: [
        { id: messageId, text: SAMPLE_CHAT_TEXT, sender: SAMPLE_COLLEAGUE_NAME, senderId: colleague, timestamp: at, type: "text", read: false },
      ],
      unreadCount: 0,
      status: "active",
      lastActivity: at,
      createdAt: at,
      updatedAt: at,
    })
    .onConflictDoNothing()
    .returning({ id: internalMessageThreads.id });
  if (made.length) {
    await tx.insert(internalMessageThreadParticipants).values([
      { threadId: id, userId, unreadCount: 1, joinedAt: at },
      { threadId: id, userId: colleague, unreadCount: 0, joinedAt: at },
    ]);
    await tx.insert(internalMessages).values({
      id: messageId,
      threadId: id,
      text: SAMPLE_CHAT_TEXT,
      sender: SAMPLE_COLLEAGUE_NAME,
      senderId: colleague,
      timestamp: at,
      type: "text",
      read: false,
      createdAt: at,
    });
  }
  return id;
}

/** The value an upsert would have written to this column. */
const excluded = (column: string) => sql.raw(`excluded.${column}`);

/**
 * Give one visitor's account its samples: what its role gets now is added, a sample of a kind
 * it no longer gets (a new choice of admin rights or kind of account) is taken away. Answers
 * how many samples the account holds.
 */
export async function giveSampleNotices(tx: SeedTx, userId: string, space: string | null, now: Date = new Date()): Promise<number> {
  const [account] = await tx
    .select({ accountType: users.accountType, email: users.email, adminId: admins.id })
    .from(users)
    .leftJoin(admins, eq(admins.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);
  if (!account) return 0;
  const missionId = seedId("missions", SAMPLE_MISSION_KEY);
  const [mission] = await tx.select({ id: missions.id }).from(missions).where(eq(missions.id, missionId)).limit(1);
  const refs: DemoSampleRefs = {
    patientId: await patientHere(tx, space, SAMPLE_PATIENT_KEY),
    noSpecialistPatientId: await patientHere(tx, space, SAMPLE_NO_SPECIALIST_PATIENT_KEY),
    missionId: mission?.id ?? null,
    threadId: await sampleThread(tx, userId, now),
    email: account.email,
  };
  const rows = planDemoSamples(userId, roleOf({ accountType: account.accountType, admin: !!account.adminId }), refs, now);

  const wanted = new Set(rows.map((r) => r.notification.id));
  const stale = NOTICE_KIND_IDS.map((kind) => sampleNoticeId(userId, kind)).filter((id) => !wanted.has(id));
  if (stale.length) await tx.delete(notifications).where(inArray(notifications.id, stale));
  if (rows.length) {
    // A sample made before (with another space, or before the catalog changed) takes the
    // records and words it has now; when it was made, and whether it was read, stay.
    await tx
      .insert(notifications)
      .values(rows.map((r) => r.notification))
      .onConflictDoUpdate({
        target: notifications.id,
        set: {
          message: excluded("message"),
          type: excluded("type"),
          patientId: excluded("patient_id"),
          redirectTo: excluded("redirect_to"),
          category: excluded("category"),
        },
      });
    await tx.insert(userNotifications).values(rows.map((r) => r.link)).onConflictDoNothing();
  }
  return rows.length;
}
