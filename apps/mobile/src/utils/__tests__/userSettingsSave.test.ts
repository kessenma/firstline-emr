import { saveUserSettings, settingNotSavedAlert } from '../userSettingsSave';

const url = (id: string) => `https://emr.example.org/api/user-settings/${id}`;

function answer(status: number, body = '') {
  return jest.fn().mockResolvedValue({ ok: status < 300, status, text: async () => body });
}

describe('saveUserSettings', () => {
  it('sends the settings with the session token', async () => {
    const fetchImpl = answer(200);
    const outcome = await saveUserSettings({
      userId: 'u1',
      token: 't',
      url,
      settings: { patientChartView: 'tabs' },
      fetchImpl,
    });
    expect(outcome).toEqual({ saved: true });
    const [calledUrl, init] = fetchImpl.mock.calls[0];
    expect(calledUrl).toBe('https://emr.example.org/api/user-settings/u1');
    expect(init.method).toBe('PATCH');
    expect(init.headers.Authorization).toBe('Bearer t');
    expect(JSON.parse(init.body)).toEqual({ settings: { patientChartView: 'tabs' } });
  });

  it('does not send while signed out', async () => {
    const fetchImpl = answer(200);
    const outcome = await saveUserSettings({ userId: 'u1', token: null, url, settings: {}, fetchImpl });
    expect(outcome).toMatchObject({ saved: false, reason: 'signed_out' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('reports a request that got no answer', async () => {
    const fetchImpl = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    const outcome = await saveUserSettings({ userId: 'u1', token: 't', url, settings: {}, fetchImpl });
    expect(outcome).toMatchObject({ saved: false, reason: 'offline' });
  });

  it("reports a refusal with the server's sentence", async () => {
    const demo = JSON.stringify({ error: 'Not available in the demo', demo: true, code: 'demo_blocked' });
    expect(
      await saveUserSettings({ userId: 'u', token: 't', url, settings: {}, fetchImpl: answer(403, demo) }),
    ).toEqual({ saved: false, reason: 'refused', message: 'Not available in the demo' });
    expect(
      await saveUserSettings({ userId: 'u', token: 't', url, settings: {}, fetchImpl: answer(500, '<html>') }),
    ).toEqual({ saved: false, reason: 'refused', message: 'The server refused the change (500)' });
  });
});

describe('settingNotSavedAlert', () => {
  const offline = { saved: false as const, reason: 'offline' as const, message: "Couldn't reach the server." };

  it('says the change stays on this phone when the hook keeps it', () => {
    const [title, text] = settingNotSavedAlert(offline, true);
    expect(title).toBe('Changed on this phone only');
    expect(text).toContain("Couldn't reach the server.");
    expect(text).toContain('other devices keep the old setting');
  });

  it('says nothing changed when the hook put the old value back', () => {
    const refused = { saved: false as const, reason: 'refused' as const, message: 'Not available in the demo' };
    expect(settingNotSavedAlert(refused, false)).toEqual([
      'Setting not changed',
      "Not available in the demo. Try again when you're online.",
    ]);
  });
});
