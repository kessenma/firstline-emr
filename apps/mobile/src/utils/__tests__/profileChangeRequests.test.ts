// Account type and specialty change requests from the Profile screen (edge audit Phase 6).

import {
  choiceState,
  fetchPendingRequests,
  initialChoice,
  pendingLine,
  profileSaveRefusal,
  removeOwnSpecialty,
  removeSpecialtyPrompt,
  sendChangeRequest,
  toggleSpecialty,
  withdrawChangeRequest,
  withdrawPrompt,
  withoutGatedFields,
  specialtyRemoval,
} from '../profileChangeRequests';
import { CLINICIAN } from '@firstline/shared/user';

const API = 'https://demo.example.org/api';

function reply(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

describe('fetchPendingRequests', () => {
  it('asks for the open requests with the Bearer token and keeps the newest per field', async () => {
    const fetchImpl = jest.fn(async () =>
      reply(200, {
        requests: [
          { id: 'a', fieldName: 'accountType', requestedValue: 'Triage', status: 'pending', requestedAt: '2026-12-01' },
          { id: 'b', fieldName: 'accountType', requestedValue: CLINICIAN, status: 'pending', requestedAt: '2026-12-03' },
          { id: 'c', fieldName: 'doctorSpecialty', requestedValue: ['Spine'], status: 'approved', requestedAt: '2026-12-02' },
        ],
      }),
    );
    const pending = await fetchPendingRequests(`${API}/`, 'tok', { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(fetchImpl).toHaveBeenCalledWith(`${API}/profile-update-requests?status=pending`, {
      headers: { Authorization: 'Bearer tok' },
    });
    expect(pending).toEqual({
      accountType: { id: 'b', fieldName: 'accountType', requestedValue: CLINICIAN, status: 'pending', requestedAt: '2026-12-03' },
    });
  });

  it('answers null when it can\'t read them (offline, refused)', async () => {
    const offline = jest.fn(async () => {
      throw new Error('Network request failed');
    });
    expect(await fetchPendingRequests(API, 'tok', { fetchImpl: offline as unknown as typeof fetch })).toBeNull();
    const refused = jest.fn(async () => reply(401, { error: 'Unauthorized' }));
    expect(await fetchPendingRequests(API, 'tok', { fetchImpl: refused as unknown as typeof fetch })).toBeNull();
  });
});

describe('sendChangeRequest', () => {
  it('posts the field and value', async () => {
    const fetchImpl = jest.fn(async () =>
      reply(201, { request: { id: 'r1', fieldName: 'accountType', requestedValue: 'Triage', status: 'pending' }, replaced: false }),
    );
    const result = await sendChangeRequest(API, 'tok', 'accountType', 'Triage', {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(fetchImpl).toHaveBeenCalledWith(`${API}/profile-update-requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
      body: JSON.stringify({ fieldName: 'accountType', requestedValue: 'Triage' }),
    });
    expect(result).toEqual({
      ok: true,
      replaced: false,
      request: { id: 'r1', fieldName: 'accountType', requestedValue: 'Triage', status: 'pending' },
      message: 'Request sent. An admin will review it.',
    });
  });

  it('says when an open request was replaced', async () => {
    const fetchImpl = jest.fn(async () => reply(200, { request: { id: 'r1' }, replaced: true }));
    const result = await sendChangeRequest(API, 'tok', 'doctorSpecialty', ['Spine'], {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.ok && result.replaced).toBe(true);
    expect(result.message).toMatch(/updated/);
  });

  it('shows the server\'s refusal, and plain words for no connection or a 401', async () => {
    const bad = jest.fn(async () => reply(400, { error: 'Unknown specialty: Cardiology' }));
    expect(
      await sendChangeRequest(API, 't', 'doctorSpecialty', ['Cardiology'], { fetchImpl: bad as unknown as typeof fetch }),
    ).toEqual({ ok: false, message: 'Unknown specialty: Cardiology' });
    const offline = jest.fn(async () => {
      throw new Error('x');
    });
    const r1 = await sendChangeRequest(API, 't', 'accountType', 'Triage', { fetchImpl: offline as unknown as typeof fetch });
    expect(r1).toEqual({ ok: false, message: expect.stringMatching(/No connection/) });
    const ended = jest.fn(async () => reply(401, {}));
    const r2 = await sendChangeRequest(API, 't', 'accountType', 'Triage', { fetchImpl: ended as unknown as typeof fetch });
    expect(r2).toEqual({ ok: false, message: expect.stringMatching(/web only/) });
    const broken = jest.fn(async () => reply(500, null));
    const r3 = await sendChangeRequest(API, 't', 'accountType', 'Triage', { fetchImpl: broken as unknown as typeof fetch });
    expect(r3).toEqual({ ok: false, message: 'Could not send the request. Try again.' });
  });
});

describe('profile save helpers', () => {
  it('drops account type and specialties from a non-admin save', () => {
    expect(withoutGatedFields({ firstName: 'N', accountType: 'Triage', doctorSpecialty: ['Spine'] })).toEqual({
      firstName: 'N',
    });
  });

  it('explains the server\'s admin-only refusal', () => {
    expect(profileSaveRefusal(403, { code: 'ADMIN_APPROVAL_REQUIRED', error: 'x' }, 'fallback')).toMatch(
      /Request a change/,
    );
    expect(profileSaveRefusal(400, { error: 'Gender must be one of: Male, Female' }, 'fallback')).toBe(
      'Gender must be one of: Male, Female',
    );
    expect(profileSaveRefusal(500, null, 'fallback')).toBe('fallback');
  });
});

describe('the request sheet', () => {
  const pending = { id: 'p', fieldName: 'accountType', requestedValue: 'Triage', status: 'pending' };

  it('starts from the open request, else the profile', () => {
    expect(initialChoice('accountType', CLINICIAN, pending)).toBe('Triage');
    expect(initialChoice('accountType', CLINICIAN, null)).toBe(CLINICIAN);
    expect(initialChoice('doctorSpecialty', ['Spine'], null)).toEqual(['Spine']);
    expect(initialChoice('doctorSpecialty', null, null)).toEqual([]);
  });

  it('ticks at most two specialties', () => {
    expect(toggleSpecialty([], 'Spine')).toEqual(['Spine']);
    expect(toggleSpecialty(['Spine', 'Foot & Ankle'], 'Orthopedic Trauma')).toEqual(['Spine', 'Foot & Ankle']);
    expect(toggleSpecialty(['Spine', 'Foot & Ankle'], 'Spine')).toEqual(['Foot & Ankle']);
  });

  it('sends only a real change that isn\'t already waiting', () => {
    expect(choiceState('accountType', CLINICIAN, null, CLINICIAN)).toEqual({
      canSend: false,
      hint: 'That is what your profile has now.',
    });
    expect(choiceState('accountType', CLINICIAN, pending, 'Triage')).toEqual({
      canSend: false,
      hint: 'This is already waiting for an admin.',
    });
    expect(choiceState('accountType', CLINICIAN, null, 'Triage')).toEqual({ canSend: true, hint: null });
    expect(choiceState('doctorSpecialty', ['Spine', 'Foot & Ankle'], null, ['Foot & Ankle', 'Spine']).canSend).toBe(
      false,
    );
    // Taking every specialty away is no request (the remove marks do removals).
    expect(choiceState('doctorSpecialty', ['Spine'], null, []).canSend).toBe(false);
    expect(choiceState('accountType', CLINICIAN, null, '').canSend).toBe(false);
  });

  it('describes a waiting request', () => {
    expect(pendingLine(pending)).toBe('Requested: Triage. Waiting for an admin.');
    expect(pendingLine({ ...pending, fieldName: 'doctorSpecialty', requestedValue: [] })).toBe(
      'Requested: None. Waiting for an admin.',
    );
    expect(pendingLine(null)).toBeNull();
  });
});

describe('withdrawChangeRequest (follow-up)', () => {
  it('sends PATCH { action: withdraw } for that request', async () => {
    const fetchImpl = jest.fn(async () => reply(200, { message: 'Request withdrawn' }));
    const result = await withdrawChangeRequest(API, 'tok', 'r 1', { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result).toEqual({ ok: true, message: 'Request withdrawn.' });
    expect(fetchImpl).toHaveBeenCalledWith(`${API}/profile-update-requests/r%201`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
      body: JSON.stringify({ action: 'withdraw' }),
    });
  });

  it("the server's reason when refused; a server without the route says so", async () => {
    const refused = jest.fn(async () => reply(409, { error: 'An admin reviewed this request a moment ago.' }));
    expect(await withdrawChangeRequest(API, 'tok', 'r1', { fetchImpl: refused as unknown as typeof fetch })).toEqual({
      ok: false,
      message: 'An admin reviewed this request a moment ago.',
    });
    const missing = jest.fn(async () => reply(404, null));
    const old = await withdrawChangeRequest(API, 'tok', 'r1', { fetchImpl: missing as unknown as typeof fetch });
    expect(old.ok).toBe(false);
    expect(old.message).toContain("can't withdraw");
    const offline = jest.fn(async () => {
      throw new Error('Network request failed');
    });
    expect((await withdrawChangeRequest(API, 'tok', 'r1', { fetchImpl: offline as unknown as typeof fetch })).ok).toBe(false);
  });

  it('the confirmation names what was asked for', () => {
    const open = { id: 'p', fieldName: 'accountType', requestedValue: 'Triage', status: 'pending' };
    expect(withdrawPrompt(open).message).toContain('You asked for: Triage.');
    expect(withdrawPrompt(null).title).toBe('Withdraw this request?');
  });
});

describe('removeOwnSpecialty (follow-up)', () => {
  it('PATCHes removeSpecialty and returns the stored list', async () => {
    const fetchImpl = jest.fn(async () => reply(200, { id: 'u1', doctorSpecialty: ['Spine'] }));
    const result = await removeOwnSpecialty(API, 'tok', 'u1', 'Foot & Ankle', { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result).toEqual({ ok: true, doctorSpecialty: ['Spine'], message: 'Foot & Ankle removed.' });
    expect(fetchImpl).toHaveBeenCalledWith(`${API}/user/u1`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
      body: JSON.stringify({ removeSpecialty: 'Foot & Ankle' }),
    });
  });

  it('a server that still gates removals points to "Request a change"', async () => {
    const fetchImpl = jest.fn(async () => reply(403, { code: 'ADMIN_APPROVAL_REQUIRED', error: 'x' }));
    const result = await removeOwnSpecialty(API, 'tok', 'u1', 'Spine', { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result.ok).toBe(false);
    expect(result.message).toContain('Request a change');
  });

  it('the confirmation says adding it back needs an admin', () => {
    expect(removeSpecialtyPrompt('Spine')).toEqual({
      title: 'Remove Spine?',
      message: 'Adding it back later needs an admin to approve it.',
    });
  });
});

describe('a doctor keeps a specialty', () => {
  test("a Doctor's last specialty has no remove mark, a short hint instead", () => {
    expect(specialtyRemoval(CLINICIAN, ['Spine'])).toEqual({
      canRemove: false,
      hint: 'A clinician keeps at least one specialty, so this one stays.',
    });
    expect(specialtyRemoval(CLINICIAN, ['Spine', 'Foot & Ankle'])).toEqual({ canRemove: true, hint: null });
    expect(specialtyRemoval('Triage', ['Spine'])).toEqual({ canRemove: true, hint: null });
    expect(specialtyRemoval(CLINICIAN, [])).toEqual({ canRemove: true, hint: null });
  });

  test("the server's refusal of the last one reaches the person as its message", async () => {
    const fetchImpl = jest.fn(async () => ({
      ok: false,
      status: 400,
      json: async () => ({ error: 'A clinician keeps at least one specialty.', code: 'DOCTOR_NEEDS_A_SPECIALTY' }),
    })) as unknown as typeof fetch;
    const result = await removeOwnSpecialty('https://x.test/api', 't', 'u1', 'Spine', { fetchImpl });
    expect(result).toEqual({ ok: false, message: 'A clinician keeps at least one specialty.' });
  });
});
