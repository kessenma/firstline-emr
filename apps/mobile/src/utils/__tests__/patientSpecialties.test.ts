import { SPECIALTY_CHANGE_DENIED_MESSAGE } from '@firstline/shared/care-team';
import { savePatientSpecialties, SPECIALTY_SAVE_FAILED_MESSAGE } from '../patientSpecialties';
import { CLINICIAN } from '@firstline/shared/user';

function fakeFetch(status: number, body?: unknown) {
  const calls: Array<{ url: string; init: any }> = [];
  const fn = (async (url: string, init: any) => {
    calls.push({ url, init });
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => {
        if (body === undefined) throw new Error('no body');
        return body;
      },
    };
  }) as unknown as typeof fetch;
  return { fn, calls };
}

const apiUrl = (path: string) => `https://example.test/api${path}`;

describe('savePatientSpecialties', () => {
  it('sends the list to PATCH /api/patient/{id} for triage, coordinators and admins', async () => {
    for (const user of [
      { accountType: 'Triage' },
      { accountType: 'Coordinator' },
      { accountType: CLINICIAN, isAdmin: true },
    ]) {
      const { fn, calls } = fakeFetch(200, { ok: true });
      await savePatientSpecialties(user, 'p-1', ['Joints', 'Spine'], { apiUrl, token: 't', fetchFn: fn });
      expect(calls).toHaveLength(1);
      expect(calls[0].url).toBe('https://example.test/api/patient/p-1');
      expect(calls[0].init.method).toBe('PATCH');
      expect(calls[0].init.headers.Authorization).toBe('Bearer t');
      expect(JSON.parse(calls[0].init.body)).toEqual({ specialties: ['Joints', 'Spine'] });
    }
  });

  it('refuses other users without calling the server', async () => {
    for (const user of [{ accountType: CLINICIAN }, null, undefined]) {
      const { fn, calls } = fakeFetch(200);
      await expect(
        savePatientSpecialties(user, 'p-1', ['Joints'], { apiUrl, token: 't', fetchFn: fn }),
      ).rejects.toThrow(SPECIALTY_CHANGE_DENIED_MESSAGE);
      expect(calls).toHaveLength(0);
    }
  });

  it("passes on the server's refusal message", async () => {
    const { fn } = fakeFetch(403, { error: SPECIALTY_CHANGE_DENIED_MESSAGE });
    await expect(
      savePatientSpecialties({ accountType: 'Triage' }, 'p-1', ['Joints'], { apiUrl, token: 't', fetchFn: fn }),
    ).rejects.toThrow(SPECIALTY_CHANGE_DENIED_MESSAGE);
  });

  it('falls back to a plain message when the reply has no JSON', async () => {
    const { fn } = fakeFetch(500);
    await expect(
      savePatientSpecialties({ accountType: 'Triage' }, 'p-1', ['Joints'], { apiUrl, token: null, fetchFn: fn }),
    ).rejects.toThrow(SPECIALTY_SAVE_FAILED_MESSAGE);
  });
});

describe('savePatientSpecialties without a connection (org-modules Phase 5)', () => {
  const offline = (async () => {
    throw new TypeError('Network request failed');
  }) as unknown as typeof fetch;

  it('writes the pick on the phone when the server gives no answer', async () => {
    const saveHere = jest.fn(async () => {});
    await expect(
      savePatientSpecialties({ accountType: 'Triage' }, 'p-1', ['Psychiatry'], { apiUrl, token: 't', fetchFn: offline, saveHere }),
    ).resolves.toBe('phone');
    expect(saveHere).toHaveBeenCalledWith(['Psychiatry']);
  });

  it('says the server stored it when it answered yes', async () => {
    const saveHere = jest.fn(async () => {});
    const { fn } = fakeFetch(200, { ok: true });
    await expect(
      savePatientSpecialties({ accountType: 'Triage' }, 'p-1', ['Psychiatry'], { apiUrl, token: 't', fetchFn: fn, saveHere }),
    ).resolves.toBe('server');
    expect(saveHere).not.toHaveBeenCalled();
  });

  it("never writes on the phone what the server refused", async () => {
    const saveHere = jest.fn(async () => {});
    const { fn } = fakeFetch(400, { error: 'Unknown specialty' });
    await expect(
      savePatientSpecialties({ accountType: 'Triage' }, 'p-1', ['Spine'], { apiUrl, token: 't', fetchFn: fn, saveHere }),
    ).rejects.toThrow('Unknown specialty');
    expect(saveHere).not.toHaveBeenCalled();
  });

  it('keeps the old behaviour without saveHere, and still refuses other users first', async () => {
    await expect(
      savePatientSpecialties({ accountType: 'Triage' }, 'p-1', ['Spine'], { apiUrl, token: 't', fetchFn: offline }),
    ).rejects.toThrow('Network request failed');
    const saveHere = jest.fn(async () => {});
    await expect(
      savePatientSpecialties({ accountType: CLINICIAN }, 'p-1', ['Spine'], { apiUrl, token: 't', fetchFn: offline, saveHere }),
    ).rejects.toThrow(SPECIALTY_CHANGE_DENIED_MESSAGE);
    expect(saveHere).not.toHaveBeenCalled();
  });
});
