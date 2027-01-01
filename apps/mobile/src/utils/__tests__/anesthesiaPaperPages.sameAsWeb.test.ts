// The phone's paper pages say and decide what the web's do.
//
// utils/anesthesia/paperPages.ts holds a checked copy of apps/web/lib/anesthesia/paperPagesView.ts
// (the phone cannot import a file of the web app). This file loads BOTH and fails when a
// sentence differs, when the two pick different photos as a case's pages or put them in another
// order, when a page's line differs, or when the count line is not the web's. It also reads the
// web's two components for the words they spell themselves (the button, a page's name, what a
// screen reader says), so a change of those on the web fails here too.
import { readFileSync } from 'fs';
import { join } from 'path';
import { PAPER_PAGE_SOURCE } from '@firstline/shared/anesthesia';
import * as web from '../../../../web/lib/anesthesia/paperPagesView';
import * as phone from '../anesthesia/paperPages';

const webFile = (name: string) => readFileSync(join(__dirname, '../../../../web/components/patient-chart/anesthesia', name), 'utf8');

const photo = (id: string, uploadedAt: string, over: Partial<phone.PaperPage> = {}): phone.PaperPage => ({
  id,
  url: `prod/patient-media/${id}.jpg`,
  uploadedAt,
  contentType: 'image/jpeg',
  source: PAPER_PAGE_SOURCE,
  caseId: 'case-1',
  ...over,
});

const PHOTOS: phone.PaperPage[] = [
  photo('late', '2026-12-29T15:30:00.000Z'),
  photo('other-case', '2026-12-29T14:00:00.000Z', { caseId: 'case-2' }),
  photo('ordinary', '2026-12-29T14:01:00.000Z', { source: 'upload', caseId: null }),
  photo('named-but-ordinary', '2026-12-29T14:02:00.000Z', { source: 'upload' }),
  photo('early', '2026-12-29T14:05:00.000Z'),
  photo('same-minute-b', '2026-12-29T14:05:00.000Z'),
  photo('pdf', '2026-12-29T14:10:00.000Z', { contentType: 'application/pdf' }),
  photo('no-time', ''),
];

describe('the paper pages on the phone and on the web', () => {
  it('use the same sentences', () => {
    expect(phone.PAPER_PAGES_TITLE).toBe(web.PAPER_PAGES_TITLE);
    expect(phone.NO_PAPER_PAGE).toBe(web.NO_PAPER_PAGE);
    expect(phone.PAPER_PAGES_DEMO_LINE).toBe(web.PAPER_PAGES_DEMO_LINE);
    expect(phone.PAPER_PAGES_NOTE).toBe(web.PAPER_PAGES_NOTE);
  });

  it('pick the same photos as a case\'s pages, in the same order', () => {
    for (const caseId of ['case-1', 'case-2', 'case-none']) {
      expect(phone.paperPagesOf(PHOTOS, caseId).map((p) => p.id)).toEqual(web.paperPagesOf(PHOTOS, caseId).map((p) => p.id));
    }
    expect(phone.paperPagesOf(PHOTOS, 'case-1').map((p) => p.id)).toEqual(['no-time', 'early', 'same-minute-b', 'pdf', 'late']);
    expect(phone.paperPagesOf(null, 'case-1')).toEqual(web.paperPagesOf(null, 'case-1'));
  });

  it('say the same about when a page was added, and that it was after the signature', () => {
    for (const signedAt of [null, undefined, '', '2026-12-29T14:05:00.000Z', '2026-12-29T15:00:00.000Z', '2026-12-30T00:00:00.000Z', 'not a time']) {
      for (const page of PHOTOS) expect(phone.paperPageLine(page, signedAt)).toBe(web.paperPageLine(page, signedAt));
    }
    const late = PHOTOS[0];
    expect(phone.paperPageLine(late, '2026-12-29T15:00:00.000Z')).toMatch(/^Added .+, after the record was signed$/);
    expect(phone.paperPageLine(late, null)).toMatch(/^Added \S.+\d$/);
    expect(phone.paperPageLine(late, '2026-12-30T00:00:00.000Z')).not.toContain('signed');
  });

  it('count the pages in the web\'s words', () => {
    for (const count of [1, 2, 3, 12]) expect(phone.paperPagesCountLine(count)).toBe(web.paperPagesPrintLine(count));
    expect(phone.paperPagesCountLine(2)).toBe('Paper pages: 2, kept in the chart');
    // No page: the web's list says so with this sentence (its printed line is left out then).
    expect(web.paperPagesPrintLine(0)).toBeNull();
    expect(phone.paperPagesCountLine(0)).toBe(web.NO_PAPER_PAGE);
  });

  it('tell a PDF page the same way', () => {
    for (const page of PHOTOS) expect(phone.isPdfPage(page)).toBe(web.isPdfPage(page));
  });

  it('spell the button, a page\'s name and its spoken label as the web\'s components do', () => {
    const panel = webFile('PaperPages.tsx');
    const list = webFile('PaperPageList.tsx');
    expect(panel).toContain(`\n              ${phone.ADD_PAPER_PAGE}\n`);
    expect(panel).toContain('fileName: `Paper page ${(open ?? 0) + 1}`');
    expect(phone.paperPageViewerName(0)).toBe('Paper page 1');
    // The web marks these two for translation (since the languages work); the phone marks the
    // same English with the same placeholders, so both apps share one translation.
    expect(list).toContain('{t("Page {page}", { page: index + 1 })}');
    expect(phone.paperPageName(1)).toBe('Page 2');
    expect(list).toContain('aria-label={t("Open paper page {page} of {pages}", { page: index + 1, pages: pages.length })}');
    expect(phone.openPaperPageLabel(0, 2)).toBe('Open paper page 1 of 2');
  });
});
