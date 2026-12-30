// apps/mobile/src/utils/admin/missionForm.ts
//
// The phone's Missions Management form (docs/features/admin-parity, M3): calendar dates for
// the date pickers, the files picked before a mission exists (uploaded right after it is made,
// as the web does), and when the members sheet can open the mission's group chat.
// Pure: no React Native imports.

/** What the attachment route takes (apps/web/app/api/missions/[missionId]/upload-attachment). */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg'];

// ─── Calendar dates ──────────────────────────────────────────────────────────

/**
 * The picker's day as the routes take it ("2026-03-01"). The picker gives local midnight, so
 * the local fields are the day the person chose.
 */
export function calendarDateText(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * The day a stored mission date names, as a local-midnight Date for the picker, or null. A
 * mission's dates are kept as UTC midnight ("2026-03-01 00:00:00Z" when synced), so the first
 * ten characters are the day: no time-zone shift.
 */
export function dateFromCalendarText(text: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((text ?? '').trim());
  if (!m) return null;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return date.getMonth() === Number(m[2]) - 1 ? date : null;
}

/** The day part of a stored or typed date ("2026-03-01"), or '' for none. */
export function calendarDay(text: string | null | undefined): string {
  const date = dateFromCalendarText(text);
  return date ? calendarDateText(date) : '';
}

/** The change-summary lines for the two dates, in the words of the other lines. */
export function dateChangeLines(
  original: { startDate?: string | null; endDate?: string | null },
  updated: { startDate?: string; endDate?: string },
): string[] {
  const lines: string[] = [];
  const pairs: [string, string | null | undefined, string | undefined][] = [
    ['start date', original.startDate, updated.startDate],
    ['end date', original.endDate, updated.endDate],
  ];
  for (const [label, before, after] of pairs) {
    if (after === undefined) continue;
    const was = calendarDay(before);
    const now = calendarDay(after);
    if (was === now) continue;
    lines.push(now ? `Change ${label} to ${now}` : `Remove ${label}`);
  }
  return lines;
}

/** Why the dates can't be saved, or null: an end before the start. */
export function dateRangeProblem(startDate: string, endDate: string): string | null {
  const start = calendarDay(startDate);
  const end = calendarDay(endDate);
  return start && end && end < start ? 'The end date is before the start date.' : null;
}

// ─── Files picked before the mission exists ─────────────────────────────────

export interface StagedFile {
  uri: string;
  name: string;
  type: string;
  size: number | null;
}

/** Why the attachment route would refuse this file, or null (checked before upload). */
export function attachmentProblem(file: Pick<StagedFile, 'type' | 'size'>): string | null {
  if (!ATTACHMENT_TYPES.includes((file.type || '').toLowerCase())) {
    return 'Only PDF, PNG and JPG files can be attached.';
  }
  if (file.size != null && file.size > MAX_ATTACHMENT_BYTES) {
    return 'The file is larger than 10 MB.';
  }
  return null;
}

export interface StagedUploadResult {
  uploaded: number;
  failed: { name: string; message: string }[];
}

/** Uploads the picked files one after the other; a failed file doesn't stop the rest. */
export async function uploadStagedFiles(
  files: readonly StagedFile[],
  upload: (file: StagedFile) => Promise<unknown>,
): Promise<StagedUploadResult> {
  const result: StagedUploadResult = { uploaded: 0, failed: [] };
  for (const file of files) {
    try {
      await upload(file);
      result.uploaded += 1;
    } catch (err) {
      const message = err instanceof Error && err.message.trim() ? err.message.trim() : 'Upload failed';
      result.failed.push({ name: file.name, message });
    }
  }
  return result;
}

/** What the phone says once the mission is made and its files were sent. */
export function createdMessage(result: StagedUploadResult | null): string {
  if (!result || (result.uploaded === 0 && result.failed.length === 0)) return 'Mission created successfully';
  if (result.failed.length === 0) {
    return `Mission created with ${result.uploaded} attachment${result.uploaded === 1 ? '' : 's'}.`;
  }
  const total = result.uploaded + result.failed.length;
  const lines = result.failed.map((f) => `• ${f.name}: ${f.message}`).join('\n');
  return (
    `Mission created. ${result.failed.length} of ${total} files could not be attached; ` +
    `add them from Edit.\n\n${lines}`
  );
}

// ─── The mission's group chat ────────────────────────────────────────────────

/**
 * What "Open Group Chat" does: nothing to open, open it in Messages, or say that the chat is
 * not on this phone (Messages lists only the chats this person is in).
 */
export function groupChatAction(
  threadId: string | null | undefined,
  myThreadIds: ReadonlySet<string>,
): 'none' | 'open' | 'not-member' {
  if (!threadId) return 'none';
  return myThreadIds.has(threadId) ? 'open' : 'not-member';
}

export const NOT_IN_GROUP_CHAT =
  "You are not in this mission's group chat, so it isn't on this phone. Its members see it in Messages.";
