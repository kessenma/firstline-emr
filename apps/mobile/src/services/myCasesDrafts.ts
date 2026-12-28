// Docs: https://docs.firstline.care/clinicians/mobile-app/
// apps/mobile/src/services/myCasesDrafts.ts
// A planner's draft of one mission day, kept on the phone (D4, D10; edge case "Planner closes
// the app mid-draft, offline"). Each edit rewrites the day's row in `case_list_drafts`; the
// upload connector sends it with PUT /api/my-cases/drafts when there is a connection
// (powersync/draftUpload.ts), and the reminder service hears about every edit.
import { powerSyncService } from './powersync/PowerSyncService';
import { DRAFTS_TABLE, DRAFT_SEEN_TABLE } from './powersync/draftUpload';
import { generateUUID } from '../utils/uuid';
import type { DraftData } from '@firstline/shared/my-cases';
import { draftReminder } from './myCasesReminder';

export interface DraftTarget {
  scopeKey: string;
  missionId: string | null;
  day: string;
}

interface StoredRow {
  id: string;
  edited_at: string | null;
}

interface SeenRow {
  seen_edited_at: string | null;
  local_edited_at: string | null;
}

/** The row the phone edits for a mission day: the newest one (a synced copy or the phone's own). */
async function rowFor(t: DraftTarget): Promise<StoredRow | null> {
  const rows = await powerSyncService.query<StoredRow>(
    `SELECT id, edited_at FROM ${DRAFTS_TABLE} WHERE scope_key = ? AND day = ? ORDER BY edited_at DESC LIMIT 1`,
    [t.scopeKey, t.day],
  );
  return rows[0] ?? null;
}

/**
 * Saves the whole draft for a day. `seen_edited_at` keeps the server's edited_at from before the
 * phone's first edit on top of it: a row whose edited_at is not the one this phone wrote last is
 * the server's copy, and its edited_at is what the planner saw.
 */
export async function saveDraftOnPhone(
  t: DraftTarget,
  data: DraftData,
  me: { id: string; name: string },
): Promise<void> {
  const now = new Date().toISOString();
  const existing = await rowFor(t);
  const json = JSON.stringify(data);
  if (existing) {
    const seenRows = await powerSyncService.query<SeenRow>(
      `SELECT seen_edited_at, local_edited_at FROM ${DRAFT_SEEN_TABLE} WHERE id = ? LIMIT 1`,
      [existing.id],
    );
    const seenRow = seenRows[0];
    const seen = seenRow && seenRow.local_edited_at === existing.edited_at ? seenRow.seen_edited_at : existing.edited_at;
    await powerSyncService.update(DRAFTS_TABLE, existing.id, {
      data: json,
      edited_by_id: me.id,
      edited_by_name: me.name,
      edited_at: now,
      edited_on: 'phone',
    });
    await writeSeen(existing.id, t, seen, now, !!seenRow);
  } else {
    const id = generateUUID();
    await powerSyncService.insert(DRAFTS_TABLE, {
      id,
      mission_id: t.missionId,
      scope_key: t.scopeKey,
      day: t.day,
      data: json,
      edited_by_id: me.id,
      edited_by_name: me.name,
      edited_at: now,
      edited_on: 'phone',
      reminded_at: null,
      created_at: now,
    });
    await writeSeen(id, t, null, now, false);
  }
  draftReminder.edited(t);
}

async function writeSeen(id: string, t: DraftTarget, seen: string | null, localAt: string, exists: boolean) {
  if (exists) {
    await powerSyncService.execute(
      `UPDATE ${DRAFT_SEEN_TABLE} SET seen_edited_at = ?, local_edited_at = ? WHERE id = ?`,
      [seen, localAt, id],
    );
  } else {
    await powerSyncService.execute(
      `INSERT INTO ${DRAFT_SEEN_TABLE} (id, mission_id, scope_key, day, seen_edited_at, local_edited_at) VALUES (?, ?, ?, ?, ?, ?)`,
      [id, t.missionId, t.scopeKey, t.day, seen, localAt],
    );
  }
}

/**
 * Removes the day's draft from the phone (after Publish, or Discard). The delete uploads as a
 * discard, which also clears a copy an earlier queued save put back on the server.
 */
export async function removeDraftOnPhone(t: DraftTarget): Promise<void> {
  const rows = await powerSyncService.query<{ id: string }>(
    `SELECT id FROM ${DRAFTS_TABLE} WHERE scope_key = ? AND day = ?`,
    [t.scopeKey, t.day],
  );
  for (const r of rows) {
    const seen = await powerSyncService.query<{ id: string }>(`SELECT id FROM ${DRAFT_SEEN_TABLE} WHERE id = ? LIMIT 1`, [r.id]);
    if (seen.length === 0) await writeSeen(r.id, t, null, new Date().toISOString(), false);
    await powerSyncService.delete(DRAFTS_TABLE, r.id);
  }
}
