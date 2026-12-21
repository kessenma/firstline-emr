// Account type and specialty change requests from the Profile screen (edge audit Phase 6).

import {
  choiceState,
  fetchPendingRequests,
  initialChoice,
  pendingLine,
  profileSaveRefusal,
  sendChangeRequest,
  toggleSpecialty,
  withoutGatedFields,
} from '../profileChangeRequests';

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
          { id: 'b', fieldName: 'accountType', requestedValue: 'Doctor', status: 'pending', requestedAt: '2026-12-03' },
          { id: 'c', fieldName: 'doctorSpecialty', requestedValue: ['Spine'], status: 'approved', requestedAt: '2026-12-02' },
        ],
      }),
    );
    const pending = await fetchPendingRequests(`${API}/`, 'tok', { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(fetchImpl).toHaveBeenCalledWith(`${API}/profile-update-requests?status=pending`, {
      headers: { Authorization: 'Bearer tok' },
    });
    expect(pending).toEqual({
      accountType: { id: 'b', fieldName: 'accountType', requestedValue: 'Doctor', status: 'pending', requestedAt: '2026-12-03' },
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

  it('shows the server\'s refusal, and plain words for no connection or an ended session', async () => {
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
    expect(r2).toEqual({ ok: false, message: expect.stringMatching(/session has ended/) });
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
    expect(initialChoice('accountType', 'Doctor', pending)).toBe('Triage');
    expect(initialChoice('accountType', 'Doctor', null)).toBe('Doctor');
    expect(initialChoice('doctorSpecialty', ['Spine'], null)).toEqual(['Spine']);
    expect(initialChoice('doctorSpecialty', null, null)).toEqual([]);
  });

  it('ticks at most two specialties', () => {
    expect(toggleSpecialty([], 'Spine')).toEqual(['Spine']);
    expect(toggleSpecialty(['Spine', 'Foot & Ankle'], 'Orthopedic Trauma')).toEqual(['Spine', 'Foot & Ankle']);
    expect(toggleSpecialty(['Spine', 'Foot & Ankle'], 'Spine')).toEqual(['Foot & Ankle']);
  });

  it('sends only a real change that isn\'t already waiting', () => {
    expect(choiceState('accountType', 'Doctor', null, 'Doctor')).toEqual({
      canSend: false,
      hint: 'That is what your profile has now.',
    });
    expect(choiceState('accountType', 'Doctor', pending, 'Triage')).toEqual({
      canSend: false,
      hint: 'This is already waiting for an admin.',
    });
    expect(choiceState('accountType', 'Doctor', null, 'Triage')).toEqual({ canSend: true, hint: null });
    expect(choiceState('doctorSpecialty', ['Spine', 'Foot & Ankle'], null, ['Foot & Ankle', 'Spine']).canSend).toBe(
      false,
    );
    expect(choiceState('doctorSpecialty', ['Spine'], null, []).canSend).toBe(true);
    expect(choiceState('accountType', 'Doctor', null, '').canSend).toBe(false);
  });

  it('describes a waiting request', () => {
    expect(pendingLine(pending)).toBe('Requested: Triage. Waiting for an admin.');
    expect(pendingLine({ ...pending, fieldName: 'doctorSpecialty', requestedValue: [] })).toBe(
      'Requested: None. Waiting for an admin.',
    );
    expect(pendingLine(null)).toBeNull();
  });
});
