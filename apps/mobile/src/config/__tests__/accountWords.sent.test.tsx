// What the phone SENDS for an account's type (plan docs/features/specialties-and-demo-entry,
// phase G7). The phone reads both stored words for a clinician, but it writes one: the constant
// CLINICIAN from @firstline/shared/user, which is the word the server stores (`Clinician`
// since the cutover, when the constant, the database's enum and this build changed together). This
// one file runs every place where the phone hands a server an account type and holds each to
// the constant:
//
//   sign-up                       POST /api/auth/signup                 accountType
//   an admin creates an account   POST /api/admin/POST/create-user      accountType
//   a request to change the type  POST …/profile-update-requests        requestedValue
//   a switch of the type          PATCH /api/user/{id}, and offline     accountType
//   the demo's clinician entry    POST /api/demo/session                role (a demo role)
//
// The word itself is not written here either: that it IS the word the server stores is read
// from the server's own schema file.
import fs from 'fs';
import path from 'path';
import { act, renderHook } from '@testing-library/react-native';

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { fetch: jest.fn(async () => ({ isConnected: true })) },
}));
jest.mock('../../db/powerSyncSchema', () => ({
  TABLES: { USERS: 'users', OFFLINE_QUEUE: 'offline_queue', USER_PROFILE_LOGS: 'user_profile_logs' },
}));
jest.mock('../../utils/storage', () => ({ storageUtils: { setUser: jest.fn(), clearAuth: jest.fn() } }));
jest.mock('../../services/TokenStorage', () => ({
  TokenStorage: {
    getAuthToken: () => 'auth-token-1',
    setAuthToken: jest.fn(),
    setPowerSyncToken: jest.fn(),
    clearPowerSyncToken: jest.fn(),
    setUser: jest.fn(),
    clearAll: jest.fn(),
  },
}));
jest.mock('../../services/PushNotificationService', () => ({ pushNotificationService: { reset: jest.fn() } }));
jest.mock('../../services/demoVisitor', () => ({ demoVisitorId: () => null, keepDemoVisitorId: jest.fn() }));
jest.mock('../../config', () => ({ getBaseUrl: () => 'https://clinic.example.org' }));
const mockPatch = jest.fn();
jest.mock('../../services/api', () => ({
  apiClient: { patch: (...args: unknown[]) => mockPatch(...args), post: jest.fn() },
}));
jest.mock('../../services/powersync/PowerSyncService', () => {
  const service = {
    isReady: () => true,
    execute: jest.fn(async () => {}),
    query: jest.fn(async () => []),
    getSyncStatus: () => ({ connected: false }),
  };
  return { PowerSyncService: { getInstance: () => service }, __service: service };
});

import {
  CLINICIAN,
  CLINICIAN_WORDS,
  STORED_ACCOUNT_TYPES,
  TRIAGE,
  isClinician,
  isStoredAccountType,
} from '@firstline/shared/user';
import { AuthService } from '../../services/AuthService';
import { offlineAccountSwitcher } from '../../services/powersync/OfflineAccountSwitcherService';
import { sendChangeRequest } from '../../utils/profileChangeRequests';
import { DEMO_DOCTOR_ROLE } from '../../utils/demoEntry';
import { useUserCreationViewModel } from '../../viewModels/admin/useUserCreationViewModel';

const MOBILE = path.join(__dirname, '..', '..', '..');
const ROOT = path.join(MOBILE, '..', '..');
const read = (file: string) => fs.readFileSync(path.join(MOBILE, 'src', file), 'utf8');
const BASE = 'https://clinic.example.org';

type Sent = { url: string; method: string; body: Record<string, unknown> | null };
/** A server that answers every request with `json`, and remembers what it was sent. */
function server(json: unknown = { success: true }, status = 200) {
  const sent: Sent[] = [];
  (globalThis as { fetch: unknown }).fetch = jest.fn(async (url: string, init?: { method?: string; body?: string }) => {
    sent.push({ url: String(url), method: init?.method ?? 'GET', body: init?.body ? JSON.parse(init.body) : null });
    return { ok: status >= 200 && status < 300, status, json: async () => json, text: async () => JSON.stringify(json) };
  });
  return sent;
}

describe('what the phone sends for an account type', () => {
  const realFetch = globalThis.fetch;
  beforeEach(() => {
    mockPatch.mockReset();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    jest.restoreAllMocks();
    (globalThis as { fetch: unknown }).fetch = realFetch;
  });

  it("the word the phone writes for a clinician is the one the server's database stores", () => {
    // apps/web/db/schema/users.ts declares the enum; the cutover changes it and CLINICIAN in
    // one merge, and this build rides that merge.
    const schema = fs.readFileSync(path.join(ROOT, 'apps/web/db/schema/users.ts'), 'utf8');
    const declared = /pgEnum\(\s*"account_type",\s*\[([^\]]*)\]/.exec(schema);
    expect(declared).not.toBeNull();
    const stored = [...declared![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(stored).toEqual([...STORED_ACCOUNT_TYPES]);
    expect(stored).toContain(CLINICIAN);
    expect(stored).toContain(TRIAGE);
    // One word to write, though two are read.
    expect(CLINICIAN_WORDS).toContain(CLINICIAN);
    expect(STORED_ACCOUNT_TYPES.filter((type) => isClinician(type))).toEqual([CLINICIAN]);
  });

  it('sign-up sends the type that was chosen, with the fields of its kind', async () => {
    const sent = server({ success: true, userId: 'new-1' });
    const service = new AuthService(BASE);
    await service.signup({
      email: 'New@Example.org',
      password: 'made-up-password',
      accountType: CLINICIAN,
      firstName: 'Nadia',
      lastName: 'Zetest',
      doctorSpecialty: ['Spine'],
      languages: ['Arabic'],
      countries: ['Jordan'],
      gender: 'Female',
    });
    await service.signup({
      email: 'triage@example.org',
      password: 'made-up-password',
      accountType: TRIAGE,
      firstName: 'Huda',
      lastName: 'Zetest',
      doctorSpecialty: ['Spine'],
      languages: ['Arabic'],
      countries: ['Jordan'],
    });
    expect(sent.map((s) => s.url)).toEqual([`${BASE}/api/auth/signup`, `${BASE}/api/auth/signup`]);
    expect(sent[0].body).toMatchObject({ accountType: CLINICIAN, doctorSpecialty: ['Spine'], gender: 'Female' });
    expect(sent[1].body).toMatchObject({ accountType: TRIAGE, countries: ['Jordan'] });
    expect(sent[1].body).not.toHaveProperty('doctorSpecialty');
    // The sign-up screen offers the two stored types and nothing of its own.
    const step = read('screens/signup/steps/UserTypeStep.tsx');
    expect(step).toContain('{ accountType: CLINICIAN, description:');
    expect(step).toContain('{ accountType: TRIAGE, description:');
  });

  it('an admin creating an account sends the type that was picked from the stored list', async () => {
    const sent = server({ success: true, userId: 'new-2' });
    const { result } = renderHook(() => useUserCreationViewModel());
    await act(async () => {
      result.current.updateField('accountType', CLINICIAN);
      result.current.updateField('firstName', 'Nadia');
      result.current.updateField('lastName', 'Zetest');
      result.current.updateField('email', 'nadia@example.org');
      result.current.updateField('gender', 'Female');
      result.current.updateField('doctorSpecialty', ['Spine']);
      await result.current.validateEmail('nadia@example.org');
    });
    await act(async () => {
      await result.current.createUser();
    });
    const created = sent.find((s) => s.url.endsWith('/api/admin/POST/create-user'));
    expect(created?.body).toMatchObject({ accountType: CLINICIAN, doctorSpecialty: ['Spine'] });
    // The form's choices are the stored list.
    expect(read('components/admin/sections/createUser/CreateUserView.tsx')).toContain('{STORED_ACCOUNT_TYPES.map(type => {');
  });

  it('a request to change the account type asks for a stored type', async () => {
    const sent = server({ success: true, request: { id: 'r1' } });
    for (const type of STORED_ACCOUNT_TYPES) {
      await sendChangeRequest(`${BASE}/api`, 'auth-token-1', 'accountType', type);
    }
    expect(sent.map((s) => s.body)).toEqual([
      { fieldName: 'accountType', requestedValue: CLINICIAN },
      { fieldName: 'accountType', requestedValue: TRIAGE },
    ]);
    // The sheet offers the stored list, sends what was picked and prints its word.
    const sheet = read('screens/user-profile/components/ProfileChangeRequestSheet.tsx');
    expect(sheet).toContain('{STORED_ACCOUNT_TYPES.map(type => {');
    expect(sheet).not.toMatch(/onSubmit\([^)]*accountTypeWord/);
  });

  it('a switch of account type sends the stored type, online and from the queue', async () => {
    mockPatch.mockResolvedValue({ data: { accountType: CLINICIAN }, status: 200 });
    const user = { id: 'u1', accountType: TRIAGE };
    const result = await offlineAccountSwitcher.switchAccountType('u1', TRIAGE, CLINICIAN, user as never);
    expect(mockPatch).toHaveBeenCalledWith('/api/user/u1', { accountType: CLINICIAN });
    expect(result.success).toBe(true);
    // With no answer from the server the same value is written locally and queued.
    const local = jest.requireMock('../../services/powersync/PowerSyncService').__service.execute as jest.Mock;
    local.mockClear();
    mockPatch.mockResolvedValue({ error: 'Network request failed', status: 0 });
    await offlineAccountSwitcher.switchAccountType('u1', TRIAGE, CLINICIAN, user as never);
    const written = local.mock.calls.map(([sql, params]) => ({ sql: String(sql), params: params as unknown[] }));
    const update = written.find((w) => /UPDATE users SET account_type = \?/.test(w.sql));
    expect(update?.params[0]).toBe(CLINICIAN);
    const queued = written.find((w) => /offline_queue/.test(w.sql));
    expect(queued?.params.some((value) => typeof value === 'string' && value.includes(JSON.stringify({ accountType: CLINICIAN }).slice(1, -1)))).toBe(true);
    // The switcher offers the stored list and hands on what was picked.
    const switcher = read('components/AccountSwitcher.tsx');
    expect(switcher).toContain('{STORED_ACCOUNT_TYPES.map(type => {');
    expect(switcher).toMatch(/switchAccountType\(\s*user\.id,\s*oldType,\s*newType,/);
  });

  it("the demo's clinician entry asks for a demo role, which is not an account type", async () => {
    const sent = server({ success: true, authToken: 'a', powerSyncToken: 'p', user: { id: 'u', email: 'e@x.y' } });
    await new AuthService(BASE).demoSession(DEMO_DOCTOR_ROLE);
    expect(sent[0].body).toEqual({ role: DEMO_DOCTOR_ROLE });
    expect(isStoredAccountType(DEMO_DOCTOR_ROLE)).toBe(false);
    expect(isClinician(DEMO_DOCTOR_ROLE)).toBe(false);
    expect(DEMO_DOCTOR_ROLE).toBe(DEMO_DOCTOR_ROLE.toLowerCase());
  });

  it('every type a form can offer is one the server stores', () => {
    for (const type of STORED_ACCOUNT_TYPES) expect(isStoredAccountType(type)).toBe(true);
    expect(isStoredAccountType(CLINICIAN_WORDS.find((word) => word !== CLINICIAN))).toBe(false);
  });
});
