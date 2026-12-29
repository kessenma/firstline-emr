// The "update required" fact (services/updateRequired.ts) and the build header
// (services/phoneApp.ts), PRG10.
jest.mock('react-native-device-info', () => ({
  __esModule: true,
  default: { getVersion: () => '1.0.142', getBuildNumber: () => '143' },
}));

import { Platform } from 'react-native';
import { updateRequired, UpdateRequiredError } from '../updateRequired';
import { phoneAppHeaders, _forgetPhoneAppHeaders } from '../phoneApp';

const BODY = {
  success: false,
  error: 'Update Firstline to keep syncing.',
  code: 'UPDATE_REQUIRED',
  platform: 'android',
  minimumBuild: 9,
  updateUrl: 'https://play.example.org/firstline',
};
const res = (status: number, body: unknown) => ({ status, json: async () => body });

beforeEach(() => updateRequired._reset());

describe('updateRequired', () => {
  it('holds after a 426 with the code, and tells listeners', async () => {
    const listener = jest.fn();
    const stop = updateRequired.subscribe(listener);
    expect(await updateRequired.noteAnswer(res(426, BODY))).toBe(true);
    expect(updateRequired.getSnapshot()).toEqual(BODY);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(() => updateRequired.stopSyncIfHeld()).toThrow(UpdateRequiredError);
    stop();
  });

  it('ignores every other answer', async () => {
    expect(await updateRequired.noteAnswer(res(401, BODY))).toBe(false);
    expect(await updateRequired.noteAnswer(res(426, { code: 'APP_TOO_OLD' }))).toBe(false);
    expect(await updateRequired.noteAnswer(res(426, { ...BODY, updateUrl: 'http://x.example' }))).toBe(false);
    expect(
      await updateRequired.noteAnswer({ status: 426, json: async () => Promise.reject(new Error('not json')) }),
    ).toBe(false);
    expect(updateRequired.isHeld()).toBe(false);
    expect(() => updateRequired.stopSyncIfHeld()).not.toThrow();
  });

  it('choosing another server clears it', async () => {
    await updateRequired.noteAnswer(res(426, BODY));
    updateRequired.clear();
    expect(updateRequired.getSnapshot()).toBeNull();
  });

  it('asks the server once per launch', () => {
    expect(updateRequired.askServerOnce()).toBe(true);
    expect(updateRequired.askServerOnce()).toBe(false);
    updateRequired._reset();
    expect(updateRequired.askServerOnce()).toBe(true);
  });
});

describe('phoneAppHeaders', () => {
  it('states the platform, version and build', () => {
    _forgetPhoneAppHeaders();
    expect(phoneAppHeaders()).toEqual({ 'X-Firstline-App': `${Platform.OS}/1.0.142 (143)` });
  });
});
