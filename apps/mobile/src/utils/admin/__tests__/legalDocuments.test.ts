// Legal Documents on the phone (admin parity M6d): the web's list words, checkbox editing,
// the publish body and the version lines in pure functions; the web's routes and bodies, with a
// "someone else saved first" answer and the rules' reasons for a refused publish kept.
jest.mock('../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'admin-token' } }));
jest.mock('../../../config', () => ({ getApiUrl: (p = '') => `https://clinic.example.test/api${p}` }));
jest.mock('../../../services/sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));

import {
  MAX_CHECKBOXES,
  addCheckbox,
  canPublish,
  documentGroups,
  draftStatusLine,
  isStaffDocument,
  isValidDate,
  moveCheckbox,
  nextCheckboxKey,
  publishBody,
  removeCheckbox,
  statusBadges,
  todayDate,
  updateCheckbox,
  versionLine,
  type LegalDocumentSummary,
} from '../legalDocuments';
import {
  conflictOf,
  loadLegalDocument,
  loadLegalDocuments,
  loadLegalVersion,
  problemsOf,
  publishDocument,
  saveDraft,
  setTranslationChecked,
  startFromBoilerplate,
} from '../legalDocumentsApi';

const BASE = 'https://clinic.example.test/api';
const fetchMock = jest.fn();

function answer(status: number, body: unknown) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  });
}

const row = (over: Partial<LegalDocumentSummary>): LegalDocumentSummary => ({
  kind: 'patient_agreement',
  language: 'English',
  status: 'not_started',
  currentVersion: null,
  effectiveAt: null,
  draftChanged: false,
  olderThanBase: false,
  translationChecked: true,
  detailsChanged: false,
  ...over,
});

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('the list', () => {
  it('groups rows by document in the web order and knows when English is out', () => {
    const groups = documentGroups([
      row({ kind: 'patient_agreement', language: 'English', status: 'published', currentVersion: 2 }),
      row({ kind: 'patient_agreement', language: 'Arabic' }),
      row({ kind: 'staff_terms' }),
    ]);
    expect(groups.map(g => g.kind)).toEqual(['staff_terms', 'staff_privacy', 'patient_agreement', 'patient_privacy']);
    expect(groups[2].rows.map(r => r.language)).toEqual(['English', 'Arabic']);
    expect(groups[2].englishPublished).toBe(true);
    expect(groups[0].englishPublished).toBe(false);
  });

  it('words each state like the web badges', () => {
    expect(statusBadges(row({}), false)).toEqual([{ label: 'Not started (built-in text in use)', tone: 'neutral' }]);
    expect(statusBadges(row({ language: 'Arabic', status: 'draft', translationChecked: false }), true)).toEqual([
      { label: 'Draft (patients see English)', tone: 'neutral' },
      { label: 'Translation not checked', tone: 'warning' },
    ]);
    expect(
      statusBadges(
        row({
          status: 'published',
          currentVersion: 3,
          effectiveAt: '2026-12-16T00:00:00.000Z',
          draftChanged: true,
          olderThanBase: true,
          detailsChanged: true,
        }),
        true,
      ).map(b => b.label),
    ).toEqual([
      'Published v3 · 2026-12-16',
      'Draft edited since publishing',
      'Older than English',
      'Uses old organization details',
    ]);
  });
});

describe('checkboxes', () => {
  const boxes = [
    { key: 'declare_true', text: 'I declare', required: true },
    { key: 'item_3', text: 'Contact me', required: false },
  ];

  it('gives a new box the first free item_<n> key, required, and stops at 12', () => {
    expect(nextCheckboxKey(boxes)).toBe('item_4');
    expect(nextCheckboxKey([])).toBe('item_1');
    expect(addCheckbox(boxes)[2]).toEqual({ key: 'item_4', text: '', required: true });
    const full = Array.from({ length: MAX_CHECKBOXES }, (_, i) => ({ key: `k${i}`, text: 't', required: true }));
    expect(addCheckbox(full)).toHaveLength(MAX_CHECKBOXES);
  });

  it('changes, moves and removes one box, and a move past an end changes nothing', () => {
    expect(updateCheckbox(boxes, 1, { required: true })[1].required).toBe(true);
    expect(moveCheckbox(boxes, 1, -1).map(b => b.key)).toEqual(['item_3', 'declare_true']);
    expect(moveCheckbox(boxes, 0, -1)).toEqual(boxes);
    expect(moveCheckbox(boxes, 1, 1)).toEqual(boxes);
    expect(removeCheckbox(boxes, 0)).toEqual([boxes[1]]);
  });
});

describe('publishing', () => {
  it('sends the date at 00:00 UTC and the two choices, as the web does', () => {
    expect(publishBody({ effectiveDate: '2027-01-05', requiresReacceptance: true, confirmUnchecked: false })).toEqual({
      action: 'publish',
      effectiveAt: '2027-01-05T00:00:00.000Z',
      requiresReacceptance: true,
      confirmUnchecked: false,
    });
    expect(publishBody({ effectiveDate: '', requiresReacceptance: false, confirmUnchecked: true }).effectiveAt).toBeNull();
  });

  it('takes only real dates', () => {
    expect(isValidDate('2027-02-28')).toBe(true);
    expect(isValidDate('2027-02-30')).toBe(false);
    expect(isValidDate('27-2-1')).toBe(false);
    expect(todayDate(new Date('2026-12-30T22:00:00Z'))).toBe('2026-12-30');
  });

  it('offers Publish once there is text, and for a translation once English is published', () => {
    expect(canPublish({ markdown: '  ', language: 'English', basePublished: false })).toBe(false);
    expect(canPublish({ markdown: '# Terms', language: 'English', basePublished: false })).toBe(true);
    expect(canPublish({ markdown: '# Terms', language: 'Arabic', basePublished: false })).toBe(false);
    expect(canPublish({ markdown: '# Terms', language: 'Arabic', basePublished: true })).toBe(true);
  });

  it('asks staff to agree again only for staff documents', () => {
    expect(isStaffDocument('staff_terms')).toBe(true);
    expect(isStaffDocument('staff_privacy')).toBe(true);
    expect(isStaffDocument('patient_agreement')).toBe(false);
  });

  it('writes a version line like the web', () => {
    const v = {
      id: 'v1',
      version: 2,
      effectiveAt: '2026-12-16T00:00:00.000Z',
      publishedAt: '2026-12-16T09:30:00.000Z',
      publishedBy: 'Amira Saleh',
      requiresReacceptance: true,
      translationChecked: false,
      agreements: 1,
    };
    expect(versionLine(v, 'staff_terms', false)).toBe(
      'effective 2026-12-16, published 2026-12-16 09:30 UTC by Amira Saleh · 1 staff agreement · staff asked to agree again',
    );
    expect(versionLine({ ...v, requiresReacceptance: false, agreements: 4 }, 'patient_agreement', true)).toBe(
      'effective 2026-12-16, published 2026-12-16 09:30 UTC by Amira Saleh · 4 patient agreements · translation not checked',
    );
    expect(draftStatusLine(true, null)).toBe('Unsaved changes.');
    expect(draftStatusLine(false, { updatedAt: '2026-12-29T08:05:00.000Z', updatedBy: 'Omar' })).toBe(
      'Draft saved 2026-12-29 08:05 UTC by Omar.',
    );
  });
});

describe('legal document calls', () => {
  it('reads the list, one document and one version from the admin route', async () => {
    fetchMock
      .mockReturnValueOnce(answer(200, { documents: [row({})] }))
      .mockReturnValueOnce(answer(200, { document: { kind: 'staff_terms', versions: [] }, values: { 'org.name': 'A' } }))
      .mockReturnValueOnce(answer(200, { version: { version: 1, content: { title: 'T' }, checkboxes: [] } }));
    expect(await loadLegalDocuments()).toEqual({ ok: true, data: [row({})] });
    const one = await loadLegalDocument('staff_terms', 'English');
    expect(one.ok && one.data.values).toEqual({ 'org.name': 'A' });
    await loadLegalVersion('ver 1');
    expect(fetchMock.mock.calls.map(c => c[0])).toEqual([
      `${BASE}/admin/GET/legal-documents`,
      `${BASE}/admin/GET/legal-documents?kind=staff_terms&language=English`,
      `${BASE}/admin/GET/legal-documents?versionId=ver%201`,
    ]);
  });

  it('posts each action with kind and language as JSON', async () => {
    fetchMock.mockImplementation(() => answer(200, { ok: true, version: 3 }));
    await saveDraft('patient_agreement', 'Arabic', {
      markdown: '# A',
      checkboxes: [{ key: 'k', text: 't', required: true }],
      expectedUpdatedAt: '2026-12-29T08:05:00.000Z',
      force: false,
    });
    await startFromBoilerplate('patient_agreement', 'Arabic');
    await setTranslationChecked('patient_agreement', 'Arabic', true);
    const published = await publishDocument('staff_terms', 'English', {
      effectiveDate: '2027-01-05',
      requiresReacceptance: true,
      confirmUnchecked: false,
    });
    const bodies = fetchMock.mock.calls.map(c => {
      expect(c[0]).toBe(`${BASE}/admin/POST/legal-documents`);
      expect(c[1].method).toBe('POST');
      return JSON.parse(c[1].body);
    });
    expect(bodies).toEqual([
      {
        kind: 'patient_agreement',
        language: 'Arabic',
        action: 'save',
        markdown: '# A',
        checkboxes: [{ key: 'k', text: 't', required: true }],
        expectedUpdatedAt: '2026-12-29T08:05:00.000Z',
        force: false,
      },
      { kind: 'patient_agreement', language: 'Arabic', action: 'boilerplate' },
      { kind: 'patient_agreement', language: 'Arabic', action: 'check', checked: true },
      {
        kind: 'staff_terms',
        language: 'English',
        action: 'publish',
        effectiveAt: '2027-01-05T00:00:00.000Z',
        requiresReacceptance: true,
        confirmUnchecked: false,
      },
    ]);
    expect(published).toEqual({ ok: true, data: { ok: true, version: 3 } });
  });

  it('reads a conflict from a 409 and the reasons from a refused publish', async () => {
    fetchMock.mockReturnValueOnce(
      answer(409, { ok: false, conflict: { updatedBy: 'Omar', updatedAt: '2026-12-29T08:05:00.000Z' } }),
    );
    const saved = await saveDraft('staff_terms', 'English', { markdown: 'x', checkboxes: [], expectedUpdatedAt: null, force: false });
    expect(conflictOf(saved)).toEqual({ updatedBy: 'Omar', updatedAt: '2026-12-29T08:05:00.000Z' });

    fetchMock.mockReturnValueOnce(
      answer(400, { message: 'This draft can’t be published yet.', problems: ['The document is empty.'] }),
    );
    const refused = await publishDocument('staff_terms', 'English', {
      effectiveDate: '2027-01-05',
      requiresReacceptance: false,
      confirmUnchecked: false,
    });
    expect(refused).toMatchObject({ ok: false, status: 400, message: 'This draft can’t be published yet.' });
    expect(problemsOf(refused)).toEqual(['The document is empty.']);
    expect(conflictOf(refused)).toBeNull();
  });
});
