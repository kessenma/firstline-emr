// apps/mobile/src/utils/anesthesia/paperPages.ts
// The paper pages of one case on the phone (round 2, D12): photos of a paper anesthesia record.
// A paper page is a chart photo with the source `anesthesia_paper` that names its case. It is a
// picture: nothing is read out of it.
//
// The words and the three small rules (which photos are the case's pages, what a page says
// about when it was added, how many there are) are a checked copy of the web's
// apps/web/lib/anesthesia/paperPagesView.ts, since the phone cannot import a file of the web
// app. __tests__/anesthesiaPaperPages.sameAsWeb.test.ts loads both and fails when they differ.
//
// The phone adds two things the web does not have: the pages come from this phone's own copy of
// the chart's photos (so the list works without a connection), and a page taken offline waits
// in the photo queue. The lines about waiting and refused pages say in English what the queue's
// own say (utils/patientPhotoQueue.ts; a test holds them equal); a refusal is the server's
// sentence, unchanged.
//
// For the languages: the sentences kept in constants stay English (tests compare them with the
// web's) and are marked once in PAPER_PAGE_SENTENCES; a screen draws them through `said()`. A
// line made here is made in the reader's language. A count and a time go in as values.
//
// Pure: no React Native imports.
import { PAPER_PAGE_SOURCE, dayAndClock, toMs } from '@firstline/shared/anesthesia';
import { msg, plural, t, type MessageDescriptor } from '@firstline/shared/i18n';
import { PATIENT_PHOTO_OPERATION, parseQueuedPhoto, type QueuedPhotoData } from '../patientPhotoQueue';
import { said, screenReader } from './reader';

/** A chart photo as far as this file reads it. */
export interface PaperPage {
  id: string;
  /** The stored path of the file (not an address a picture can be loaded from). */
  url: string;
  uploadedAt: string;
  contentType?: string | null;
  source?: string | null;
  caseId?: string | null;
}

export const PAPER_PAGES_TITLE = 'Paper pages';
export const NO_PAPER_PAGE = 'No paper page is attached to this case.';
/** What a demo visitor reads where the button would be: uploads are switched off on a demo. */
export const PAPER_PAGES_DEMO_LINE = 'Paper pages cannot be added on the demo: no file is uploaded here.';
export const PAPER_PAGES_NOTE = "Photos of a paper record, kept with the chart's photos. Nothing is read out of a picture.";
/** The button, as on the web. */
export const ADD_PAPER_PAGE = 'Add a photo of the paper record';
/** The two ways to add one on a phone (the web opens the computer's file picker instead). */
export const PAPER_PAGE_FROM_CAMERA = 'Take a photo';
export const PAPER_PAGE_FROM_LIBRARY = 'Choose from the photo library';
/** Shown when a page could not be added and the server gave no sentence of its own. */
export const PAPER_PAGE_NOT_ADDED = 'The page could not be added.';

/** The sentences above, marked for the list of texts. A test holds this list against the constants. */
export const PAPER_PAGE_SENTENCES: readonly MessageDescriptor[] = [
  msg('Paper pages'),
  msg('No paper page is attached to this case.'),
  msg('Paper pages cannot be added on the demo: no file is uploaded here.'),
  msg("Photos of a paper record, kept with the chart's photos. Nothing is read out of a picture."),
  msg('Add a photo of the paper record'),
  msg('Take a photo'),
  msg('Choose from the photo library'),
  msg('The page could not be added.'),
];

/** The photos that are paper pages of this case, oldest first. Any other photo is left out. */
export function paperPagesOf<T extends PaperPage>(photos: readonly T[] | null | undefined, caseId: string): T[] {
  return (photos ?? [])
    .filter((p) => p.source === PAPER_PAGE_SOURCE && p.caseId === caseId)
    .map((p, i) => ({ p, i, ms: toMs(p.uploadedAt) ?? 0 }))
    .sort((a, b) => a.ms - b.ms || a.i - b.i)
    .map((x) => x.p);
}

/** "Added 29 Dec 2026 14:05", and that it was after the signature when it was. */
export function paperPageLine(page: Pick<PaperPage, 'uploadedAt'>, signedAt: string | null | undefined): string {
  const when = dayAndClock(page.uploadedAt, screenReader());
  const signed = toMs(signedAt);
  const at = toMs(page.uploadedAt);
  return signed !== null && at !== null && at > signed
    ? t('Added {when}, after the record was signed', { when })
    : t('Added {when}', { when });
}

/** How many pages the case has: "Paper pages: 2, kept in the chart", or that it has none. */
export function paperPagesCountLine(count: number): string {
  return count > 0 ? t('Paper pages: {count}, kept in the chart', { count }) : said(NO_PAPER_PAGE);
}

export const isPdfPage = (page: Pick<PaperPage, 'contentType'>): boolean => page.contentType === 'application/pdf';

/**
 * Under a page's small picture. The three texts below are the web's own marked texts, letter for
 * letter with their placeholders (PaperPageList.tsx), so one translation serves both apps.
 */
export const paperPageName = (index: number): string => t('Page {page}', { page: index + 1 });
/** What a screen reader says for a page's small picture. */
export const openPaperPageLabel = (index: number, count: number): string =>
  t('Open paper page {page} of {pages}', { page: index + 1, pages: count });
/** The page's name in the full-screen viewer. */
export const paperPageViewerName = (index: number): string => t('Paper page {page}', { page: index + 1 });

// ── This phone's copy of the chart's photos ──

/** The case's paper pages on this phone. Parameters: the case, then PAPER_PAGE_SOURCE. */
export const CASE_PAPER_PAGES_SQL =
  'SELECT id, url, content_type, source, case_id, uploaded_at FROM patient_media WHERE case_id = ? AND source = ?';

export interface PaperPageRow {
  id: string;
  url: string | null;
  content_type: string | null;
  source: string | null;
  case_id: string | null;
  uploaded_at: string | null;
}

export function paperPagesFromRows(rows: readonly PaperPageRow[] | null | undefined): PaperPage[] {
  return (rows ?? [])
    .filter((r) => !!r.id && !!r.url)
    .map((r) => ({
      id: r.id,
      url: r.url as string,
      uploadedAt: r.uploaded_at ?? '',
      contentType: r.content_type,
      source: r.source,
      caseId: r.case_id,
    }));
}

/**
 * The synced pages plus the ones this phone has just uploaded (the server answered, the sync
 * has not brought the row back yet). A page the sync has delivered is shown once.
 */
export function withJustAdded(synced: readonly PaperPage[], justAdded: readonly PaperPage[]): PaperPage[] {
  const have = new Set(synced.flatMap((p) => [p.id, p.url]));
  return [...synced, ...justAdded.filter((p) => !have.has(p.id) && !have.has(p.url))];
}

// ── Pages waiting in the offline photo queue ──

/** This patient's queued photos, oldest first. Parameters: PATIENT_PHOTO_OPERATION, then the patient. */
export const PATIENT_QUEUED_PHOTOS_SQL =
  'SELECT id, data, error, created_at FROM offline_queue WHERE operation = ? AND record_id = ? ORDER BY created_at ASC';
export const QUEUED_PHOTOS_OPERATION = PATIENT_PHOTO_OPERATION;

export interface QueuedPhotoOfPatient {
  id: string;
  data: string | null;
  error?: string | null;
  created_at?: string | null;
}

export interface QueuedPaperPage {
  /** The queue row's id. */
  id: string;
  /** Where the phone's copy of the photo is (utils/patientPhotoQueue.ts reads it). */
  data: QueuedPhotoData;
  /** The server's sentence when it refused the page; null while the page waits. */
  error: string | null;
}

export interface QueuedPaperPages {
  waiting: QueuedPaperPage[];
  refused: QueuedPaperPage[];
  /** "1 photo will upload when the phone is online", or null. In English the queue's own words. */
  waitingLine: string | null;
  /** "1 photo couldn't be uploaded: <the server's sentence>", or null. In English the queue's own words. */
  refusedLine: string | null;
}

/** The queued photos that are paper pages of this case: those waiting, and those the server refused. */
export function queuedPaperPagesOf(rows: readonly QueuedPhotoOfPatient[] | null | undefined, caseId: string): QueuedPaperPages {
  const mine: QueuedPaperPage[] = [];
  for (const row of rows ?? []) {
    const data = parseQueuedPhoto(row.data);
    if (!data || data.caseId !== caseId || data.source !== PAPER_PAGE_SOURCE) continue;
    mine.push({ id: row.id, data, error: row.error ? row.error : null });
  }
  const waiting = mine.filter((p) => !p.error);
  const refused = mine.filter((p) => p.error);
  return {
    waiting,
    refused,
    waitingLine:
      waiting.length === 0
        ? null
        : plural(waiting.length, { one: '# photo will upload when the phone is online', other: '# photos will upload when the phone is online' }),
    // The reason is the server's sentence: it goes in as a value, as it came.
    refusedLine:
      refused.length === 0
        ? null
        : plural(
            refused.length,
            { one: "# photo couldn't be uploaded: {reason}", other: "# photos couldn't be uploaded: {reason}" },
            { reason: refused[0].error },
          ),
  };
}
