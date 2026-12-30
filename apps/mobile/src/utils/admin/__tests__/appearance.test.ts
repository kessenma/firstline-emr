// Appearance on the phone (admin parity M6d): the web's rules in pure functions, and the web's
// routes and bodies, the logo sent as multipart form data like the phone's other uploads.
import { orgTheme } from '@firstline/shared/org';
import { installRecordingFormData, partsOf } from '../../../testing/recordingFormData';

jest.mock('../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'admin-token' } }));
jest.mock('../../../config', () => ({ getApiUrl: (p = '') => `https://clinic.example.test/api${p}` }));
jest.mock('../../../services/sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));

import {
  COLOR_SWATCHES,
  LOGO_TOO_BIG,
  MAX_LOGO_BYTES,
  appearanceProfileOf,
  colorsBody,
  formChanged,
  formFromProfile,
  isFullHex,
  logoFileFrom,
  logoPath,
  logoRoute,
  logosPresent,
  normalizedPicks,
  resetPending,
  suggestedColorsOf,
  warningLine,
  warningsKey,
  type AppearanceProfile,
} from '../appearance';
import { fieldErrorsOf, loadAppearance, removeLogo, saveColors, uploadLogo } from '../appearanceApi';
import { sessionEvents } from '../../../services/sessionEvents';

const BASE = 'https://clinic.example.test/api';
const fetchMock = jest.fn();

function answer(status: number, body: unknown) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)),
  });
}

const PROFILE: AppearanceProfile = {
  displayName: 'Amman Surgical',
  logoUrls: { '512': '/api/org/logo/512?v=h1', '192': '/a', '180': '/b', '64': '/c' },
  logoVariants: { wide: '/api/org/logo/wide?v=h2' },
  primaryColor: '#0f766e',
  secondaryColor: null,
  brandPatientPages: false,
};

let restoreFormData: () => void;
beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  restoreFormData = installRecordingFormData();
});
afterEach(() => restoreFormData());

describe('appearance rules', () => {
  it('uses the web addresses for the three logo slots', () => {
    expect(logoRoute('square')).toBe('/admin/POST/org-logo');
    expect(logoRoute('wide')).toBe('/admin/POST/org-logo?variant=wide');
    expect(logoRoute('dark')).toBe('/admin/POST/org-logo?variant=dark');
  });

  it('reads the profile field by field', () => {
    expect(appearanceProfileOf({ profile: { ...PROFILE, primaryColor: '', brandPatientPages: 'yes' } })).toEqual({
      ...PROFILE,
      primaryColor: null,
      brandPatientPages: false,
    });
    expect(appearanceProfileOf({ profile: { displayName: '' } })?.displayName).toBe('Firstline');
    expect(appearanceProfileOf({})).toBeNull();
    expect(suggestedColorsOf({ suggestedColors: ['#112233', 'red', 7] })).toEqual(['#112233']);
  });

  it('knows when the form differs from what is saved, and when a reset waits for Save', () => {
    const form = formFromProfile(PROFILE);
    expect(form).toEqual({ primaryColor: '#0f766e', secondaryColor: '', brandPatientPages: false });
    expect(formChanged(form, PROFILE)).toBe(false);
    expect(formChanged({ ...form, brandPatientPages: true }, PROFILE)).toBe(true);
    expect(formChanged({ ...form, primaryColor: ' #0f766e ' }, PROFILE)).toBe(false);
    expect(formChanged(form, null)).toBe(false);
    expect(resetPending({ ...form, primaryColor: '' }, PROFILE)).toBe(true);
    expect(resetPending({ ...form, primaryColor: '' }, { ...PROFILE, primaryColor: null })).toBe(false);
  });

  it('sends empty colours as null (Firstline colours), as the web does', () => {
    expect(colorsBody({ primaryColor: ' #0F766E ', secondaryColor: '  ', brandPatientPages: true })).toEqual({
      primaryColor: '#0F766E',
      secondaryColor: null,
      brandPatientPages: true,
    });
  });

  it('counts a half-typed colour as none in the preview', () => {
    expect(normalizedPicks({ primaryColor: '#0f7', secondaryColor: '#B45309', brandPatientPages: false })).toEqual({
      primary: expect.any(String),
      secondary: '#b45309',
    });
    expect(normalizedPicks({ primaryColor: '#0f76', secondaryColor: '', brandPatientPages: false }).primary).toBeNull();
    expect(isFullHex('#0f766e')).toBe(true);
    expect(isFullHex('#0f76')).toBe(false);
  });

  it('offers preset swatches that are all full colours, none twice, none like a status colour', () => {
    expect(COLOR_SWATCHES.length).toBeGreaterThanOrEqual(8);
    expect(COLOR_SWATCHES.every(isFullHex)).toBe(true);
    expect(new Set(COLOR_SWATCHES.map(c => c.toLowerCase())).size).toBe(COLOR_SWATCHES.length);
    // A preset never brings up the "looks like a status colour" question.
    for (const c of COLOR_SWATCHES) expect(`${c}: ${orgTheme(c, c).warnings.length}`).toBe(`${c}: 0`);
  });

  it('words a status warning like the web, and keys warnings so a saved one is not asked again', () => {
    const red = orgTheme('#dc2626', null);
    expect(red.warnings.length).toBeGreaterThan(0);
    expect(warningLine(red.warnings[0])).toBe('The primary color is close to the red Firstline uses for errors.');
    expect(warningsKey(red.warnings)).toBe(warningsKey(orgTheme('#dc2626', null).warnings));
    expect(warningsKey([])).toBe('');
  });

  it('knows which slots hold a logo and where to load each from', () => {
    expect(logosPresent(PROFILE)).toEqual({ square: true, wide: true, dark: false });
    expect(logoPath(PROFILE, 'square')).toBe('/api/org/logo/512?v=h1');
    expect(logoPath(PROFILE, 'wide')).toBe('/api/org/logo/wide?v=h2');
    expect(logoPath(PROFILE, 'dark')).toBeNull();
    expect(logosPresent(null)).toEqual({ square: false, wide: false, dark: false });
  });

  it('turns a picked image into an upload part, and refuses one over 5 MB before sending', () => {
    expect(logoFileFrom({ uri: 'file:///a/logo.png', fileName: 'logo.png', type: 'image/png', fileSize: 1000 })).toEqual({
      file: { uri: 'file:///a/logo.png', name: 'logo.png', type: 'image/png' },
    });
    expect(logoFileFrom({ uri: 'file:///a/x.webp', name: 'x.webp', size: 10 })).toEqual({
      file: { uri: 'file:///a/x.webp', name: 'x.webp', type: 'image/webp' },
    });
    expect(logoFileFrom({ uri: 'file:///a/big.png', fileSize: MAX_LOGO_BYTES + 1 })).toEqual({ error: LOGO_TOO_BIG });
    expect(logoFileFrom({ uri: null })).toEqual({ error: expect.any(String) });
  });
});

describe('appearance calls', () => {
  it('loads the profile and the logo colours from the admin route with the token', async () => {
    fetchMock.mockReturnValueOnce(answer(200, { profile: PROFILE, suggestedColors: ['#123456'] }));
    const result = await loadAppearance();
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/admin/GET/org-profile`, {
      method: 'GET',
      headers: { Authorization: 'Bearer admin-token' },
    });
    expect(result).toEqual({ ok: true, data: { profile: PROFILE, suggestedColors: ['#123456'] } });
  });

  it('saves the colours as JSON and keeps the field errors of a refusal', async () => {
    fetchMock.mockReturnValueOnce(
      answer(400, { message: 'Check the highlighted fields.', errors: { primaryColor: 'Use a color like #1a2b3c.' } }),
    );
    const result = await saveColors({ primaryColor: '#zz', secondaryColor: '', brandPatientPages: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BASE}/admin/POST/org-profile`);
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ Authorization: 'Bearer admin-token', 'Content-Type': 'application/json' });
    expect(JSON.parse(init.body)).toEqual({ primaryColor: '#zz', secondaryColor: null, brandPatientPages: true });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toBe('Check the highlighted fields.');
    expect(fieldErrorsOf(result.body)).toEqual({ primaryColor: 'Use a color like #1a2b3c.' });
  });

  it('uploads a logo as multipart form data with only the token header', async () => {
    fetchMock.mockReturnValueOnce(answer(200, { ok: true, padded: true, suggestedColors: ['#0f766e'] }));
    const result = await uploadLogo({ uri: 'file:///tmp/logo.png', name: 'logo.png', type: 'image/png' }, 'square');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BASE}/admin/POST/org-logo`);
    expect(init.method).toBe('POST');
    // No Content-Type: fetch sets the multipart boundary itself.
    expect(init.headers).toEqual({ Authorization: 'Bearer admin-token' });
    expect(partsOf(init.body)).toEqual([
      { uri: 'file:///tmp/logo.png', name: 'logo.png', type: 'image/png', fieldName: 'file' },
    ]);
    expect(result).toEqual({ ok: true, data: { ok: true, padded: true, suggestedColors: ['#0f766e'] } });
  });

  it('removes a logo variant with DELETE on the same address', async () => {
    fetchMock.mockReturnValueOnce(answer(200, { ok: true }));
    await removeLogo('dark');
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/admin/POST/org-logo?variant=dark`);
    expect(fetchMock.mock.calls[0][1].method).toBe('DELETE');
  });

  it('says so when there is no answer, and asks about the session on a 401', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    const offline = await loadAppearance();
    expect(offline).toMatchObject({ ok: false, status: 0 });

    fetchMock.mockReturnValueOnce(answer(401, { message: 'Unauthorized' }));
    const out = await removeLogo('square');
    expect(out).toMatchObject({ ok: false, status: 401, message: 'Unauthorized' });
    expect(sessionEvents.emitUnauthorized).toHaveBeenCalled();
  });

  it('shows a short line, not an HTML page, for a server error without JSON', async () => {
    fetchMock.mockReturnValueOnce(answer(500, '<html>oops</html>'));
    const result = await uploadLogo({ uri: 'file:///x.png', name: 'x.png', type: 'image/png' }, 'wide');
    expect(result).toEqual({ ok: false, status: 500, message: 'Logo not uploaded (500)', body: null });
  });
});
