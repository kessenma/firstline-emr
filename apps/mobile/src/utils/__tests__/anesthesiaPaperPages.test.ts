// The paper pages of a case as the phone reads them: from its own copy of the chart's photos,
// and from the offline photo queue (utils/anesthesia/paperPages.ts). Made-up ids only.
import { PAPER_PAGE_SOURCE } from '@firstline/shared/anesthesia';
import { pluralMessage, setActiveI18n, setLanguage } from '@firstline/shared/i18n';
import { queuedPhotosLine } from '../patientPhotoQueue';
import {
  ADD_PAPER_PAGE,
  NO_PAPER_PAGE,
  PAPER_PAGES_DEMO_LINE,
  PAPER_PAGES_NOTE,
  PAPER_PAGES_TITLE,
  PAPER_PAGE_FROM_CAMERA,
  PAPER_PAGE_FROM_LIBRARY,
  PAPER_PAGE_NOT_ADDED,
  PAPER_PAGE_SENTENCES,
  openPaperPageLabel,
  paperPageLine,
  paperPageName,
  paperPageViewerName,
  paperPagesCountLine,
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

// For the languages (main marks the phone's screens; these are the paper pages' marks). The
// catalogs below are stand-ins written for the test, not translations anybody reads.
describe('the paper pages in another language', () => {
  afterEach(() => setActiveI18n(null));

  const queued = (id: string, error: string | null = null) => ({
    id,
    data: JSON.stringify({ file: `${id}.jpg`, fileName: 'page.jpg', caseId: 'case-1', source: PAPER_PAGE_SOURCE }),
    error,
    created_at: '2026-12-29T14:00:00.000Z',
  });
  const WAITS = pluralMessage({ one: '# photo will upload when the phone is online', other: '# photos will upload when the phone is online' });
  const REFUSED = pluralMessage({ one: "# photo couldn't be uploaded: {reason}", other: "# photos couldn't be uploaded: {reason}" });

  it('marks every sentence it keeps in a constant, once', () => {
    const marked = PAPER_PAGE_SENTENCES.map((m) => m.message);
    const kept = [
      PAPER_PAGES_TITLE,
      NO_PAPER_PAGE,
      PAPER_PAGES_DEMO_LINE,
      PAPER_PAGES_NOTE,
      ADD_PAPER_PAGE,
      PAPER_PAGE_FROM_CAMERA,
      PAPER_PAGE_FROM_LIBRARY,
      PAPER_PAGE_NOT_ADDED,
    ];
    expect([...marked].sort()).toEqual([...kept].sort());
    expect(new Set(marked).size).toBe(marked.length);
  });

  it('says in English what the photo queue says, for every number of waiting and refused photos', () => {
    const mixes = [
      [queued('a')],
      [queued('a'), queued('b')],
      [queued('a', 'No, says the server.')],
      [queued('a', 'No, says the server.'), queued('b', 'Another sentence.'), queued('c', 'A third.')],
      [queued('a'), queued('b'), queued('c'), queued('d', 'No, says the server.')],
    ];
    for (const rows of mixes) {
      const mine = queuedPaperPagesOf(rows, 'case-1');
      const theirs = queuedPhotosLine(rows);
      expect(mine.waitingLine).toBe(theirs.waiting);
      expect(mine.refusedLine).toBe(theirs.refused);
    }
  });

  it('draws its lines in the reader\'s language, and keeps the count, the time and the server\'s sentence as they are', () => {
    const page: PaperPage = { id: 'a', url: 'prod/patient-media/a.jpg', uploadedAt: '2026-12-29T14:05:00.000Z', source: PAPER_PAGE_SOURCE, caseId: 'case-1' };
    const english = { added: paperPageLine(page, null), late: paperPageLine(page, '2026-12-29T14:00:00.000Z') };
    const when = english.added.replace(/^Added /, '');
    setLanguage('de', {
      'Paper pages: {count}, kept in the chart': 'ZZ Seiten: {count}, in der Akte',
      [NO_PAPER_PAGE]: 'ZZ keine Seite',
      'Added {when}': 'ZZ dazu {when}',
      'Added {when}, after the record was signed': 'ZZ dazu {when}, nach der Unterschrift',
      'Page {number}': 'ZZ Seite {number}',
      'Paper page {number}': 'ZZ Papierseite {number}',
      'Open paper page {number} of {count}': 'ZZ Seite {number} von {count} öffnen',
      [WAITS]: '{count, plural, one {ZZ # Foto wartet} other {ZZ # Fotos warten}}',
      [REFUSED]: '{count, plural, one {ZZ # Foto abgelehnt: {reason}} other {ZZ # Fotos abgelehnt: {reason}}}',
      // A row for the server's own sentence: it must not be used on the reason.
      'No, says the server.': 'ZZ NEIN',
    });
    expect(paperPagesCountLine(2)).toBe('ZZ Seiten: 2, in der Akte');
    expect(paperPagesCountLine(0)).toBe('ZZ keine Seite');
    expect(paperPageName(1)).toBe('ZZ Seite 2');
    expect(paperPageViewerName(0)).toBe('ZZ Papierseite 1');
    expect(openPaperPageLabel(0, 3)).toBe('ZZ Seite 1 von 3 öffnen');
    // The day and the time are the ones the English line carries (the date has no month name here).
    expect(paperPageLine(page, null)).toMatch(/^ZZ dazu \S/);
    expect(paperPageLine(page, null)).toContain(when.slice(-5));
    expect(paperPageLine(page, '2026-12-29T14:00:00.000Z')).toMatch(/^ZZ dazu .+, nach der Unterschrift$/);
    const one = queuedPaperPagesOf([queued('a'), queued('b', 'No, says the server.')], 'case-1');
    expect(one.waitingLine).toBe('ZZ 1 Foto wartet');
    expect(one.refusedLine).toBe('ZZ 1 Foto abgelehnt: No, says the server.');
    expect(queuedPaperPagesOf([queued('a'), queued('b'), queued('c')], 'case-1').waitingLine).toBe('ZZ 3 Fotos warten');
  });

  it('falls back to its English where a language has no row yet', () => {
    setLanguage('de', {});
    expect(paperPagesCountLine(2)).toBe('Paper pages: 2, kept in the chart');
    expect(paperPagesCountLine(0)).toBe(NO_PAPER_PAGE);
    expect(paperPageName(0)).toBe('Page 1');
    expect(queuedPaperPagesOf([queued('a')], 'case-1').waitingLine).toBe('1 photo will upload when the phone is online');
  });
});
