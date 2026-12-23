// apps/web/lib/portal/noteShares.ts
//
// Sharing clinical notes with portal patients (docs/features/patient-portal/phases/
// 14-shared-notes.md). Rules: ./noteSharingRules.ts.
//
// Where it lives:
//   setting       portal_settings.share_notes ("Clinicians may share notes with patients"), off
//   a share       a note_edits row `shared` whose snapshot is the shared version, written with a
//                 chart_access_log row `share-note` in one transaction; an unshare is a
//                 `unshared` row and an `unshare-note` row. Nothing here updates or deletes them.
//   share state   the note's newest shared/unshared row (taken under a lock on the note row, so
//                 two clicks can't interleave)
//
// The portal readers take the signed-in patient's id and ask for that patient's notes only, so
// a note of another patient, an unshared or draft note, or any note while sharing is off, is
// never found. Note text goes to the portal and the staff chart only: the author's notice and
// the record name the note's kind and date (authorNotice, chartAccessNoteReason).

import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { getPool } from "@/db/connection";
import { notes, noteEdits } from "@/db/schema/notes";
import { users } from "@/db/schema/users";
import { patientCareTeam } from "@/db/schema/patientCareTeam";
import { chartAccessLog } from "@/db/schema/chartAccess";
import { portalSettings } from "@/db/schema/patientPortal";
import { decideChannel } from "@firstline/shared/patient-portal";
import type { ChartAccessSource } from "@firstline/shared/care-team";
import { isClinician } from "@firstline/shared/user";
import { readChannelFacts } from "@/lib/patient-channel/decide";
import { notificationService } from "@/lib/NotificationService";
import { errorSummary } from "@/lib/errorSummary";
import { isUuid } from "./session/tokens";
import {
  authorNotice,
  chartAccessNoteReason,
  chartShareRefusal,
  currentShare,
  editedSinceShared,
  isShareableNoteType,
  portalNoteSections,
  shareRefusal,
  type PortalNoteDetail,
  type PortalNoteSummary,
  type ShareEntry,
  type ShareRefusal,
  type StaffNoteShare,
  type StaffNoteSharesAnswer,
} from "./noteSharingRules";

// ── The organization setting ─────────────────────────────────────────────────────────────

/** True when an admin switched on "Clinicians may share notes with patients". */
export async function readNoteSharingSetting(): Promise<boolean> {
  const [row] = await db
    .select({ on: portalSettings.shareNotes })
    .from(portalSettings)
    .where(eq(portalSettings.id, "org"))
    .limit(1);
  return row?.on === true;
}

/** Saves the setting (the organization row is made with its defaults when missing). */
export async function saveNoteSharingSetting(enabled: boolean, userId: string | null): Promise<boolean> {
  const now = new Date();
  const [row] = await db
    .insert(portalSettings)
    .values({ id: "org", shareNotes: enabled, updatedBy: userId, updatedAt: now })
    .onConflictDoUpdate({
      target: portalSettings.id,
      set: { shareNotes: enabled, updatedBy: userId, updatedAt: now },
    })
    .returning({ on: portalSettings.shareNotes });
  return row?.on === true;
}

// ── Who is sharing ───────────────────────────────────────────────────────────────────────

/** The staff member sharing or unsharing, as the note's history names them. */
export interface ShareActor {
  userId: string;
  name: string | null;
  accountType: string | null;
  careTeamRole: string | null;
}

/** The person's name ("Dr. " for clinicians, as staff notices write it) and care-team role. */
export async function shareActor(userId: string, patientId: string): Promise<ShareActor> {
  const [u] = await db
    .select({ firstName: users.firstName, lastName: users.lastName, accountType: users.accountType })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const [team] = await db
    .select({ role: patientCareTeam.role })
    .from(patientCareTeam)
    .where(and(eq(patientCareTeam.patientId, patientId), eq(patientCareTeam.userId, userId), isNull(patientCareTeam.removedAt)))
    .limit(1);
  const plain = [u?.firstName, u?.lastName].filter(Boolean).join(" ").trim();
  const name = plain ? (isClinician(u?.accountType) ? `Dr. ${plain}` : plain) : null;
  return { userId, name, accountType: u?.accountType ?? null, careTeamRole: team?.role ?? null };
}

// ── Reading share state ──────────────────────────────────────────────────────────────────

interface EntryRow {
  id: string;
  note_id: string;
  edit_type: "shared" | "unshared";
  editor_id: string | null;
  editor_name: string | null;
  created_at: Date;
  content_snapshot: unknown;
}

/** Every share/unshare entry of this patient's notes, newest first, grouped by note. */
async function shareEntriesOf(patientId: string, noteId?: string): Promise<Map<string, ShareEntry[]>> {
  const { rows } = await getPool().query<EntryRow>(
    `select e.id, e.note_id, e.edit_type, e.editor_id, e.editor_name, e.created_at, e.content_snapshot
       from note_edits e
       join notes n on n.id = e.note_id
      where n.patient_id = $1
        and e.edit_type in ('shared', 'unshared')
        and ($2::uuid is null or n.id = $2::uuid)
      order by e.created_at desc, e.id desc`,
    [patientId, noteId ?? null],
  );
  const byNote = new Map<string, ShareEntry[]>();
  for (const r of rows) {
    const list = byNote.get(r.note_id) ?? [];
    list.push({
      id: r.id,
      editType: r.edit_type,
      editorId: r.editor_id,
      editorName: r.editor_name,
      createdAt: r.created_at,
      contentSnapshot: r.content_snapshot,
    });
    byNote.set(r.note_id, list);
  }
  return byNote;
}

/** What the staff chart needs: whether Share is offered, and the shares in force. */
export async function readStaffNoteShares(patientId: string): Promise<StaffNoteSharesAnswer> {
  const [sharingOn, facts] = await Promise.all([readNoteSharingSetting(), readChannelFacts(patientId)]);
  const channel = decideChannel(facts);
  const [entries, { rows: noteRows }] = await Promise.all([
    shareEntriesOf(patientId),
    getPool().query<{ id: string; content: unknown }>(
      `select id, content from notes where patient_id = $1
          and exists (select 1 from note_edits e where e.note_id = notes.id and e.edit_type = 'shared')`,
      [patientId],
    ),
  ]);
  const contentOf = new Map(noteRows.map((r) => [r.id, r.content]));
  const shares: Record<string, StaffNoteShare> = {};
  for (const [noteId, list] of entries) {
    const share = currentShare(list);
    if (!share) continue;
    shares[noteId] = {
      noteId,
      versionId: share.id,
      sharedById: share.editorId,
      sharedByName: share.editorName,
      sharedAt: share.createdAt.toISOString(),
      editedSinceShared: editedSinceShared(contentOf.get(noteId), share.contentSnapshot),
    };
  }
  return { sharingOn, channel, refusal: chartShareRefusal({ sharingOn, channel }), shares };
}

// ── Sharing and unsharing ────────────────────────────────────────────────────────────────

export type ShareOutcome =
  | { ok: true; share: StaffNoteShare | null; authorNotified: boolean }
  | { ok: false; status: 404 }
  | { ok: false; status: 409; code: ShareRefusal | "not_shared" };

type Tx = Parameters<Parameters<(typeof db)["transaction"]>[0]>[0];

interface LockedNote {
  id: string;
  patientId: string;
  noteType: string;
  draft: boolean;
  date: Date;
  authorId: string | null;
  content: unknown;
}

/** The note, locked until the transaction ends, when it is this patient's; else null. */
async function lockNote(tx: Tx, patientId: string, noteId: string): Promise<LockedNote | null> {
  const [note] = await tx
    .select({
      id: notes.id,
      patientId: notes.patientId,
      noteType: notes.noteType,
      draft: notes.draft,
      date: notes.date,
      authorId: notes.authorId,
      content: notes.content,
    })
    .from(notes)
    .where(and(eq(notes.id, noteId), eq(notes.patientId, patientId)))
    .for("update");
  return note ?? null;
}

/** The note's share in force, read inside the transaction (after the lock). */
async function shareInForce(tx: Tx, noteId: string): Promise<ShareEntry | null> {
  const rows = await tx
    .select({
      id: noteEdits.id,
      editType: noteEdits.editType,
      editorId: noteEdits.editorId,
      editorName: noteEdits.editorName,
      createdAt: noteEdits.createdAt,
      contentSnapshot: noteEdits.contentSnapshot,
    })
    .from(noteEdits)
    .where(and(eq(noteEdits.noteId, noteId), sql`${noteEdits.editType} in ('shared', 'unshared')`))
    .orderBy(sql`${noteEdits.createdAt} desc, ${noteEdits.id} desc`)
    .limit(1);
  const newest = rows[0];
  if (!newest || newest.editType !== "shared") return null;
  return { ...newest, editType: "shared" };
}

async function writeEntry(
  tx: Tx,
  note: LockedNote,
  actor: ShareActor,
  kind: "shared" | "unshared",
  source: ChartAccessSource,
  /** Unsharing: the share it withdraws (the record names that version). */
  withdrawn?: ShareEntry,
): Promise<{ id: string; createdAt: Date }> {
  // clock_timestamp(), not the transaction's start: the newest entry decides the state, and two
  // quick clicks must never get the same time.
  const [entry] = await tx
    .insert(noteEdits)
    .values({
      noteId: note.id,
      editorId: actor.userId,
      editorName: actor.name,
      editorAccountType: actor.accountType,
      editorCareTeamRole: actor.careTeamRole,
      editType: kind,
      contentSnapshot: kind === "shared" ? (note.content as typeof noteEdits.$inferInsert.contentSnapshot) : null,
      createdAt: sql`clock_timestamp()`,
    })
    .returning({ id: noteEdits.id, createdAt: noteEdits.createdAt });
  await tx.insert(chartAccessLog).values({
    userId: actor.userId,
    patientId: note.patientId,
    action: kind === "shared" ? "share-note" : "unshare-note",
    source,
    reason: chartAccessNoteReason({
      noteType: note.noteType,
      noteDate: note.date,
      noteId: note.id,
      versionId: withdrawn?.id ?? entry!.id,
    }),
    occurredAt: entry!.createdAt,
  });
  return entry!;
}

/**
 * Shares the note's current version with the patient (again, when it was shared before: the
 * patient then reads the new version). Tells the author when someone else shares their note.
 */
export async function shareNote(f: {
  patientId: string;
  noteId: string;
  actor: ShareActor;
  source: ChartAccessSource;
}): Promise<ShareOutcome> {
  if (!isUuid(f.patientId) || !isUuid(f.noteId)) return { ok: false, status: 404 };
  const [sharingOn, facts] = await Promise.all([readNoteSharingSetting(), readChannelFacts(f.patientId)]);
  const channel = decideChannel(facts);
  const result = await db.transaction(async (tx) => {
    const note = await lockNote(tx, f.patientId, f.noteId);
    if (!note) return { ok: false as const, status: 404 as const };
    const refusal = shareRefusal({ sharingOn, channel, draft: note.draft, noteType: note.noteType });
    if (refusal) return { ok: false as const, status: 409 as const, code: refusal };
    const entry = await writeEntry(tx, note, f.actor, "shared", f.source);
    return { ok: true as const, note, entry };
  });
  if (!result.ok) return result;
  const { note, entry } = result;
  const authorNotified = await tellAuthor(note, f.actor);
  return {
    ok: true,
    authorNotified,
    share: {
      noteId: note.id,
      versionId: entry.id,
      sharedById: f.actor.userId,
      sharedByName: f.actor.name,
      sharedAt: entry.createdAt.toISOString(),
      editedSinceShared: false,
    },
  };
}

/** Stops sharing the note. Tells nobody. Allowed while sharing is off or the patient left the portal. */
export async function unshareNote(f: {
  patientId: string;
  noteId: string;
  actor: ShareActor;
  source: ChartAccessSource;
}): Promise<ShareOutcome> {
  if (!isUuid(f.patientId) || !isUuid(f.noteId)) return { ok: false, status: 404 };
  return db.transaction(async (tx) => {
    const note = await lockNote(tx, f.patientId, f.noteId);
    if (!note) return { ok: false as const, status: 404 as const };
    const share = await shareInForce(tx, note.id);
    if (!share) return { ok: false as const, status: 409 as const, code: "not_shared" as const };
    await writeEntry(tx, note, f.actor, "unshared", f.source, share);
    return { ok: true as const, share: null, authorNotified: false };
  });
}

/**
 * The author's notice when someone else shared their note: in-app, push and the staff bot by
 * their own settings. Never the note's text. A failure is logged (ids only); the share stands.
 */
async function tellAuthor(note: LockedNote, actor: ShareActor): Promise<boolean> {
  if (!note.authorId || note.authorId === actor.userId) return false;
  try {
    const { title, message } = authorNotice({ sharerName: actor.name ?? "", noteType: note.noteType, noteDate: note.date });
    const result = await notificationService.send({
      type: "patient_update",
      category: "patient_action",
      title,
      message,
      recipientIds: [note.authorId],
      patientId: note.patientId,
      sourceId: note.id,
      senderId: actor.userId,
      redirectTo: `/patient/${note.patientId}`,
      staffBotKind: "note_shared",
    });
    return result.totalCount > 0;
  } catch (error) {
    console.error("[note-shares] could not tell the author", { noteId: note.id, error: errorSummary(error) });
    return false;
  }
}

// ── The portal ───────────────────────────────────────────────────────────────────────────

interface PortalRow {
  id: string;
  note_type: string;
  author_name: string | null;
  date: Date;
}

/** This patient's published notes that have a share entry, newest first (candidates only). */
async function sharedNoteRows(patientId: string, noteId?: string): Promise<PortalRow[]> {
  const { rows } = await getPool().query<PortalRow>(
    `select n.id, n.note_type, n.author_name, n.date
       from notes n
      where n.patient_id = $1
        and n.draft = false
        and ($2::uuid is null or n.id = $2::uuid)
        and exists (select 1 from note_edits e where e.note_id = n.id and e.edit_type = 'shared')
      order by n.date desc, n.id desc`,
    [patientId, noteId ?? null],
  );
  return rows;
}

function summaryOf(row: PortalRow, share: ShareEntry): PortalNoteSummary | null {
  if (!isShareableNoteType(row.note_type)) return null;
  return {
    id: row.id,
    kind: row.note_type,
    author: row.author_name?.trim() || null,
    writtenAt: row.date.toISOString(),
    sharedAt: share.createdAt.toISOString(),
  };
}

/** The notes shared with this patient, newest first. Empty while sharing is off. */
export async function listPortalNotes(patientId: string): Promise<PortalNoteSummary[]> {
  if (!isUuid(patientId) || !(await readNoteSharingSetting())) return [];
  const [rows, entries] = await Promise.all([sharedNoteRows(patientId), shareEntriesOf(patientId)]);
  const out: PortalNoteSummary[] = [];
  for (const row of rows) {
    const share = currentShare(entries.get(row.id) ?? []);
    const summary = share ? summaryOf(row, share) : null;
    if (summary) out.push(summary);
  }
  return out;
}

/** One note shared with this patient, as shared; null when it isn't (or isn't theirs). */
export async function getPortalNote(patientId: string, noteId: string): Promise<PortalNoteDetail | null> {
  if (!isUuid(patientId) || !isUuid(noteId) || !(await readNoteSharingSetting())) return null;
  const [rows, entries] = await Promise.all([sharedNoteRows(patientId, noteId), shareEntriesOf(patientId, noteId)]);
  const row = rows[0];
  if (!row) return null;
  const share = currentShare(entries.get(row.id) ?? []);
  const summary = share ? summaryOf(row, share) : null;
  if (!share || !summary) return null;
  return { ...summary, sections: portalNoteSections(summary.kind, share.contentSnapshot) };
}
