// useUserCreationViewModel: what Create user offers and sends matches what
// POST /api/admin/POST/create-user takes (apps/web/app/api/admin/POST/create-user/route.ts):
// specialty names from the server's catalogue and at most two of them, languages required for
// Triage, countries optional for everyone (the route stores them as sent and requires none).
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { DoctorSpecialties, CountriesList, LanguagesList } from '@firstline/shared/constants';
import { KNOWN_LANGUAGE_NAMES } from '@firstline/shared/constants/knownLanguages';
import { CLINICIAN, TRIAGE, MAX_DOCTOR_SPECIALTIES } from '@firstline/shared/user';

jest.mock('../../../services/TokenStorage', () => ({
  TokenStorage: { getAuthToken: jest.fn(() => 'admin-token') },
}));

jest.mock('../../../config', () => ({
  getBaseUrl: () => 'https://clinic.example.test',
}));

import { useUserCreationViewModel } from '../useUserCreationViewModel';

jest.setTimeout(30_000);

type Hook = ReturnType<typeof renderHook<ReturnType<typeof useUserCreationViewModel>, unknown>>;

const fetchMock = jest.fn();

function answer(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

async function filledBasics(accountType: typeof CLINICIAN | typeof TRIAGE): Promise<Hook> {
  const hook = renderHook(() => useUserCreationViewModel());
  act(() => {
    hook.result.current.updateField('accountType', accountType);
    hook.result.current.updateField('firstName', 'Ana');
    hook.result.current.updateField('lastName', 'Haddad');
    hook.result.current.updateField('gender', 'Female');
    hook.result.current.updateField('email', 'ana@example.org');
  });
  // The email is checked after a short pause (GET /api/auth/signup/email-check: 200 = free).
  await waitFor(() => expect(hook.result.current.isBasicInfoComplete).toBe(true), { timeout: 3000 });
  return hook;
}

function lastCreateBody(): Record<string, unknown> {
  const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/api/admin/POST/create-user'));
  return JSON.parse(String(call![1].body));
}

describe('useUserCreationViewModel', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/api/auth/signup/email-check')) return answer(200, { exists: false });
      if (url.endsWith('/api/admin/POST/create-user')) {
        return answer(201, { success: true, message: 'User created successfully', userId: 'u-1' });
      }
      return answer(200, {});
    });
    (globalThis as { fetch: unknown }).fetch = fetchMock;
  });

  it('offers the shared language and country lists (specialties come from the profile, in the view)', () => {
    const { result } = renderHook(() => useUserCreationViewModel());
    // The known-languages list: the old eight plus German and Dari (board voice-tinyasr Q10).
    expect(result.current.languageOptions).toEqual(KNOWN_LANGUAGE_NAMES);
    expect(result.current.countryOptions).toEqual(CountriesList);
  });

  it(`keeps at most ${MAX_DOCTOR_SPECIALTIES} specialties`, () => {
    const { result } = renderHook(() => useUserCreationViewModel());
    const [a, b, c] = DoctorSpecialties;
    act(() => result.current.toggleSpecialty(a));
    act(() => result.current.toggleSpecialty(b));
    act(() => result.current.toggleSpecialty(c));
    expect(result.current.formData.doctorSpecialty).toEqual([a, b]);
    expect(result.current.canAddSpecialty).toBe(false);
    act(() => result.current.toggleSpecialty(a));
    expect(result.current.formData.doctorSpecialty).toEqual([b]);
    expect(result.current.canAddSpecialty).toBe(true);
  });

  it('needs a language for Triage, and no country', async () => {
    const hook = await filledBasics(TRIAGE);
    act(() => hook.result.current.updateField('countries', [CountriesList[0]]));
    expect(hook.result.current.isAccountSpecificComplete).toBe(false);
    act(() => {
      hook.result.current.updateField('countries', []);
      hook.result.current.updateField('languages', [LanguagesList[1]]);
    });
    expect(hook.result.current.isAccountSpecificComplete).toBe(true);
  });

  it('sends a Triage account with its languages and without countries when none are chosen', async () => {
    const hook = await filledBasics(TRIAGE);
    act(() => hook.result.current.updateField('languages', [LanguagesList[1]]));
    await act(async () => {
      await hook.result.current.createUser();
    });
    const body = lastCreateBody();
    expect(body).toMatchObject({ accountType: TRIAGE, languages: [LanguagesList[1]] });
    expect(body).not.toHaveProperty('countries');
    expect(body).not.toHaveProperty('doctorSpecialty');
  });

  it("sends a Clinician's specialties and the countries chosen", async () => {
    const hook = await filledBasics(CLINICIAN);
    expect(hook.result.current.isAccountSpecificComplete).toBe(false);
    act(() => {
      hook.result.current.toggleSpecialty(DoctorSpecialties[0]);
      hook.result.current.updateField('countries', [CountriesList[0]]);
    });
    expect(hook.result.current.isAccountSpecificComplete).toBe(true);
    await act(async () => {
      await hook.result.current.createUser();
    });
    expect(lastCreateBody()).toMatchObject({
      accountType: CLINICIAN,
      doctorSpecialty: [DoctorSpecialties[0]],
      countries: [CountriesList[0]],
    });
  });
});
