// The paper pages of a case as the phone reads them: from its own copy of the chart's photos,
// and from the offline photo queue (utils/anesthesia/paperPages.ts). Made-up ids only.
import { PAPER_PAGE_SOURCE } from '@firstline/shared/anesthesia';
import {
  paperPageLine,
  paperPagesFromRows,
  paperPagesOf,
  queuedPaperPagesOf,
  withJustAdded,
  type PaperPage,
  type PaperPageRow,
} from '../anesthesia/paperPages';

const row = (id: string, uploaded_at: string | null, over: Partial<PaperPageRow> = {}): PaperPageRow => ({
  id,
  url: `prod/patient-media/${id}.jpg`,
  content_type: 'image/jpeg',
  source: PAPER_PAGE_SOURCE,
  case_id: 'case-1',
  uploaded_at,
  ...over,
});

describe('the pages on this phone', () => {
  it('reads the synced rows, with the time as the sync writes it (a space, not a T)', () => {
    const pages = paperPagesFromRows([row('b', '2026-12-29 14:10:22.995Z'), row('a', '2026-12-29 14:05:00.000Z'), row('gone', null, { url: null })]);
    expect(pages.map((p) => p.id)).toEqual(['b', 'a']);
    expect(paperPagesOf(pages, 'case-1').map((p) => p.id)).toEqual(['a', 'b']);
    // The line is built from that time: a day and a clock time, not "Added " alone.
    expect(paperPageLine(pages[0], null)).toMatch(/^Added \d{1,2} Dec 2026 \d{2}:\d{2}$/);
    expect(paperPageLine(pages[0], '2026-12-29 14:08:00.000Z')).toMatch(/, after the record was signed$/);
    expect(paperPageLine(pages[1], '2026-12-29 14:08:00.000Z')).not.toContain('signed');
  });

  it('shows a page this phone has just uploaded once: before the sync brings it, and after', () => {
    const added: PaperPage = { id: 'media-9', url: 'prod/patient-media/new.jpg', uploadedAt: '2026-12-29T14:20:00.000Z', source: PAPER_PAGE_SOURCE, caseId: 'case-1' };
    const synced = paperPagesFromRows([row('a', '2026-12-29 14:05:00.000Z')]);
    expect(withJustAdded(synced, [added]).map((p) => p.id)).toEqual(['a', 'media-9']);
    // The sync delivered it (same id), or delivered it under the stored path alone: still once.
    expect(withJustAdded([...synced, { ...added }], [added]).map((p) => p.id)).toEqual(['a', 'media-9']);
    expect(withJustAdded([...synced, { ...added, id: 'server-id' }], [added]).map((p) => p.id)).toEqual(['a', 'server-id']);
    expect(withJustAdded([], [])).toEqual([]);
  });
});

describe('the pages waiting in the photo queue', () => {
  const queued = (id: string, data: object | null, error: string | null = null) => ({ id, data: data === null ? null : JSON.stringify(data), error, created_at: '2026-12-29T14:00:00.000Z' });
  const rows = [
    queued('q1', { file: 'q1.jpg', fileName: 'page.jpg', caseId: 'case-1', source: PAPER_PAGE_SOURCE }),
    queued('q2', { file: 'q2.jpg', fileName: 'page2.jpg', caseId: 'case-1', source: PAPER_PAGE_SOURCE }, 'The server says no, in its own words.'),
    // Not this case's: another case, an ordinary chart photo, a photo that names a case but is no paper page, a broken row.
    queued('q3', { file: 'q3.jpg', fileName: 'page.jpg', caseId: 'case-2', source: PAPER_PAGE_SOURCE }),
    queued('q4', { file: 'q4.jpg', fileName: 'shot.jpg' }),
    queued('q5', { file: 'q5.jpg', fileName: 'shot.jpg', caseId: 'case-1', source: 'upload' }),
    queued('q6', null),
  ];

  it('are the queued photos that name this case as a paper page, and no other', () => {
    const mine = queuedPaperPagesOf(rows, 'case-1');
    expect(mine.waiting.map((p) => p.id)).toEqual(['q1']);
    expect(mine.refused.map((p) => p.id)).toEqual(['q2']);
    expect(mine.waiting[0].data).toMatchObject({ file: 'q1.jpg', caseId: 'case-1' });
  });

  it('say that they wait in the queue\'s own words, and a refusal in the server\'s', () => {
    const mine = queuedPaperPagesOf(rows, 'case-1');
    expect(mine.waitingLine).toBe('1 photo will upload when the phone is online');
    expect(mine.refusedLine).toBe("1 photo couldn't be uploaded: The server says no, in its own words.");
  });

  it('say nothing when nothing of the case waits', () => {
    expect(queuedPaperPagesOf(rows, 'case-9')).toEqual({ waiting: [], refused: [], waitingLine: null, refusedLine: null });
    expect(queuedPaperPagesOf(undefined, 'case-1')).toEqual({ waiting: [], refused: [], waitingLine: null, refusedLine: null });
  });
});
