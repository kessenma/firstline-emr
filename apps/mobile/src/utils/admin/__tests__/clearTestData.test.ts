// Clear Test Data on the phone (admin parity M6e): the search addresses per tab, the web's
// words (warning, confirmation, results), and the two requests the section sends.
import { readFileSync } from 'fs';
import { join } from 'path';

jest.mock('../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'tok' } }));
jest.mock('../../../config', () => ({ getApiUrl: (p = '') => `https://clinic.example.test/api${p}` }));
jest.mock('../../../services/sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));

import {
  CLEAR_TEST_DATA_WARNING,
  DELETE_CONFIRM_LINES,
  EMPTY_SEARCH_INPUTS,
  PATIENT_SEARCH_TABS,
  canSearch,
  deleteConfirmMessage,
  deleteTestPatient,
  deletedMessage,
  foundMessage,
  searchEndpoint,
  searchTestPatients,
  testPatientCreated,
  testPatientInitials,
  testPatientName,
  testPatientPhone,
  withoutPatient,
} from '../clearTestData';

const WEB_SECTION = join(__dirname, '../../../../../web/components/adminDashboard/sections/delete-patients');
const webViewModel = readFileSync(join(WEB_SECTION, 'ClearTestDataViewModel.ts'), 'utf8');
const webView = readFileSync(join(WEB_SECTION, 'ClearTestDataView.tsx'), 'utf8');

const realFetch = global.fetch;
afterEach(() => {
  global.fetch = realFetch;
});

function answer(status: number, body: unknown) {
  const fetchMock = jest.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  }));
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

describe('the search address per tab', () => {
  test('recent needs nothing; the others need their field, in the web words', () => {
    expect(searchEndpoint('recent', EMPTY_SEARCH_INPUTS)).toEqual({ endpoint: '/admin/patients/search?type=recent' });
    expect(searchEndpoint('id', EMPTY_SEARCH_INPUTS)).toEqual({ problem: 'Please enter a patient ID' });
    expect(searchEndpoint('phone', { ...EMPTY_SEARCH_INPUTS, phoneNumber: '  ' })).toEqual({ problem: 'Please enter a phone number' });
    expect(searchEndpoint('name', EMPTY_SEARCH_INPUTS)).toEqual({ problem: 'Please enter at least first name or last name' });
    for (const problem of ['Please enter a patient ID', 'Please enter a phone number', 'Please enter at least first name or last name']) {
      expect(webViewModel).toContain(problem);
    }
  });

  test('the fields are trimmed and encoded; a name search sends what was typed of the two', () => {
    expect(searchEndpoint('id', { ...EMPTY_SEARCH_INPUTS, patientId: ' 1a2b ' })).toEqual({
      endpoint: '/admin/patients/search?type=id&query=1a2b',
    });
    expect(searchEndpoint('phone', { ...EMPTY_SEARCH_INPUTS, phoneNumber: '+961 70' })).toEqual({
      endpoint: '/admin/patients/search?type=phone&query=%2B961%2070',
    });
    expect(searchEndpoint('name', { ...EMPTY_SEARCH_INPUTS, lastName: 'Haddad' })).toEqual({
      endpoint: '/admin/patients/search?type=name&lastName=Haddad',
    });
    expect(searchEndpoint('name', { ...EMPTY_SEARCH_INPUTS, firstName: 'Test', lastName: 'Patient' })).toEqual({
      endpoint: '/admin/patients/search?type=name&firstName=Test&lastName=Patient',
    });
    expect(canSearch('id', EMPTY_SEARCH_INPUTS)).toBe(false);
    expect(canSearch('recent', EMPTY_SEARCH_INPUTS)).toBe(true);
  });

  test('the tabs are the web tabs, without a patient type filter (no MedEvac table)', () => {
    expect(PATIENT_SEARCH_TABS.map(t => t.value)).toEqual(['recent', 'id', 'phone', 'name']);
    for (const tab of PATIENT_SEARCH_TABS) expect(webView).toContain(tab.label);
    expect(JSON.stringify(PATIENT_SEARCH_TABS)).not.toMatch(/medevac/i);
  });
});

describe('the web words', () => {
  test('the warning and the confirmation are the web section\'s', () => {
    // The web wraps its warning over lines; compare the words.
    const words = (text: string) => text.replace(/\s+/g, ' ');
    expect(words(webView)).toContain(CLEAR_TEST_DATA_WARNING);
    for (const line of DELETE_CONFIRM_LINES) expect(webViewModel).toContain(`• ${line}`);
    expect(webViewModel).toContain('This action cannot be undone.');
    expect(deleteConfirmMessage({ firstName: 'Test', lastName: 'Patient' })).toBe(
      'Are you sure you want to delete Regular patient "Test Patient"?\n\n' +
        'This will permanently delete:\n' +
        '• Patient record\n• All associated data\n• All media files (photos, videos, audio)\n• Telegram thread (if exists)\n\n' +
        'This action cannot be undone.',
    );
    expect(deleteConfirmMessage({ firstName: null, lastName: null })).toContain('"Unknown"');
  });

  test('results and deletes are said as the web says them', () => {
    expect(foundMessage(0)).toBe('No patients found matching your search');
    expect(foundMessage(3)).toBe('Found 3 patient(s)');
    expect(deletedMessage({ firstName: 'Test', lastName: 'Patient' }, 0)).toBe('Patient "Test Patient" deleted successfully');
    expect(deletedMessage({ firstName: 'Test', lastName: 'Patient' }, 1)).toBe('Patient "Test Patient" deleted successfully (1 media file deleted)');
    expect(deletedMessage({ firstName: 'Test', lastName: null }, 3)).toBe('Patient "Test" deleted successfully (3 media files deleted)');
    expect(webViewModel).toContain('No patients found matching your search');
    expect(webViewModel).toContain('deleted successfully');
  });

  test('a patient on a card', () => {
    expect(testPatientName({ firstName: ' ', lastName: null })).toBe('Unknown');
    expect(testPatientInitials({ firstName: 'test', lastName: 'patient' })).toBe('TP');
    expect(testPatientInitials({ firstName: null, lastName: null })).toBe('?');
    expect(testPatientPhone({ countryCode: '+961', phoneNumber: '70123456' })).toBe('+961 70123456');
    expect(testPatientPhone(null)).toBe('N/A');
    expect(testPatientPhone({})).toBe('N/A');
    expect(testPatientCreated('2026-12-14T09:05:00.000Z')).toBe('14 Dec 2026, 09:05 UTC');
    expect(testPatientCreated('nonsense')).toBe('Unknown');
    expect(withoutPatient([{ id: 'a' }, { id: 'b' }], 'a')).toEqual([{ id: 'b' }]);
  });
});

describe('the requests', () => {
  test('search: GET with the admin token; rows without an id are dropped', async () => {
    const fetchMock = answer(200, { patients: [{ id: 'p1', firstName: 'Test', lastName: 'Patient', createdAt: 'x' }, { nope: 1 }], count: 2 });
    const result = await searchTestPatients('/admin/patients/search?type=recent', true);
    expect(result).toEqual({ ok: true, data: [{ id: 'p1', firstName: 'Test', lastName: 'Patient', createdAt: 'x' }] });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://clinic.example.test/api/admin/patients/search?type=recent');
    expect(init.method).toBe('GET');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  test('delete: DELETE with the id; the media count comes back', async () => {
    const fetchMock = answer(200, { success: true, deletedPatientId: 'p 1', deletedMediaCount: 2 });
    expect(await deleteTestPatient('p 1')).toEqual({ ok: true, data: { deletedMediaCount: 2 } });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://clinic.example.test/api/admin/patients/delete?id=p%201');
    expect(init.method).toBe('DELETE');
  });

  test("a refusal keeps the server's sentence; no connection says so", async () => {
    answer(404, { error: 'Patient not found' });
    expect(await deleteTestPatient('p1')).toEqual({ ok: false, status: 404, message: 'Patient not found' });
    global.fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    const offline = await searchTestPatients('/admin/patients/search?type=recent', true);
    expect(offline.ok).toBe(false);
    expect(offline.ok ? 0 : offline.status).toBe(0);
  });
});
