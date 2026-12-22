// The data shape number on the phone (utils/dataShape.ts): what is read from a server's
// profile, how the app stands to a server, what each sign-in request states, and which answers
// mean "this app is too old".
import {
  APP_TOO_OLD_CODE,
  APP_TOO_OLD_MESSAGE,
  DATA_SHAPE,
  SESSION_END_CODES,
} from '@firstline/shared/user';
import type { PublicOrgProfile } from '@firstline/shared/org';
import {
  APP_DATA_SHAPE,
  APP_TOO_OLD_SENTENCE,
  SERVER_NOT_UPDATED_MESSAGE,
  appIsTooOldFor,
  dataShapeStanding,
  demoEntryDataShape,
  isAppTooOldAnswer,
  serverDataShapeOf,
  serverStatesDataShape,
  signInDataShape,
} from '../dataShape';
import { parseOrgProfile } from '../orgProfile';

const profile = (extra: Record<string, unknown> = {}): PublicOrgProfile =>
  parseOrgProfile({ displayName: 'Example Clinic', ...extra }) as PublicOrgProfile;

describe('the two sentences', () => {
  it('are the ones the plan names, in English', () => {
    expect(SERVER_NOT_UPDATED_MESSAGE).toBe('This server has not been updated yet.');
    expect(APP_TOO_OLD_SENTENCE).toBe('This app is too old for this server. Update the app.');
    // The second is the server's own sentence: one text, written once.
    expect(APP_TOO_OLD_SENTENCE).toBe(APP_TOO_OLD_MESSAGE);
  });

  it("this build's number is the shared one", () => {
    expect(APP_DATA_SHAPE).toBe(DATA_SHAPE);
  });
});

describe("the server's number, from its profile", () => {
  it('is what the profile states', () => {
    expect(serverDataShapeOf(profile({ dataShape: 1 }))).toBe(1);
    expect(serverDataShapeOf(profile({ dataShape: 2 }))).toBe(2);
    expect(serverStatesDataShape(profile({ dataShape: 2 }))).toBe(true);
  });

  it('is 1 for a profile without the field: a server from before the number', () => {
    expect(profile()).not.toHaveProperty('dataShape');
    expect(serverDataShapeOf(profile())).toBe(1);
    expect(serverStatesDataShape(profile())).toBe(false);
  });

  it('is 1 for anything that is not a whole number of 1 or more', () => {
    for (const bad of [0, -1, 1.5, '2', null, true, Number.NaN, Number.MAX_VALUE, {}, [2]]) {
      const read = profile({ dataShape: bad });
      expect(read).not.toHaveProperty('dataShape');
      expect(serverDataShapeOf(read)).toBe(1);
      expect(serverStatesDataShape(read)).toBe(false);
    }
  });

  it('is 1, and not stated, when no profile is known', () => {
    expect(serverDataShapeOf(null)).toBe(1);
    expect(serverDataShapeOf(undefined)).toBe(1);
    expect(serverStatesDataShape(null)).toBe(false);
  });

  it('survives the cache: the number is read back from a stored profile', () => {
    const stored = JSON.parse(JSON.stringify(profile({ dataShape: 2 })));
    expect(serverDataShapeOf(parseOrgProfile(stored))).toBe(2);
  });
});

describe('how the app stands to a server', () => {
  it('the same number: sign in as before', () => {
    expect(dataShapeStanding(profile({ dataShape: 1 }), 1)).toBe('same');
    expect(dataShapeStanding(profile({ dataShape: 2 }), 2)).toBe('same');
    // Today: this build against a server that states 1, and one that states nothing.
    expect(dataShapeStanding(profile({ dataShape: DATA_SHAPE }))).toBe('same');
  });

  it('a server from before the number is at 1', () => {
    expect(dataShapeStanding(profile(), 1)).toBe('same');
    expect(dataShapeStanding(profile(), 2)).toBe('server_behind');
  });

  it('a lower number on the server: it has not been updated yet', () => {
    expect(dataShapeStanding(profile({ dataShape: 1 }), 2)).toBe('server_behind');
    expect(dataShapeStanding(profile({ dataShape: 2 }), 5)).toBe('server_behind');
  });

  it('a higher number on the server: this app is too old', () => {
    expect(dataShapeStanding(profile({ dataShape: 2 }), 1)).toBe('app_too_old');
    expect(dataShapeStanding(profile({ dataShape: 3 }), 2)).toBe('app_too_old');
  });

  it('no profile: not known, so nothing is said and nothing is stopped', () => {
    expect(dataShapeStanding(null)).toBe('unknown');
    expect(dataShapeStanding(undefined, 2)).toBe('unknown');
  });
});

describe('what a sign-in request states', () => {
  it('mobile-login and its second step: always the number', () => {
    expect(signInDataShape()).toEqual({ dataShape: DATA_SHAPE });
    expect(signInDataShape(2)).toEqual({ dataShape: 2 });
  });

  it('the demo entry: the number only for a server whose profile carries one', () => {
    expect(demoEntryDataShape(profile({ dataShape: 1 }))).toEqual({ dataShape: DATA_SHAPE });
    expect(demoEntryDataShape(profile({ dataShape: 2 }), 1)).toEqual({ dataShape: 1 });
    // A demo from before the number answers 400 to a field it does not know.
    expect(demoEntryDataShape(profile())).toEqual({});
    expect(demoEntryDataShape(null)).toEqual({});
    expect(demoEntryDataShape(undefined)).toEqual({});
    expect(Object.keys(demoEntryDataShape(profile()))).toEqual([]);
  });
});

describe('an answer that says the app is too old', () => {
  it('HTTP 426, whatever the body', () => {
    expect(isAppTooOldAnswer(426, { error: APP_TOO_OLD_MESSAGE, code: APP_TOO_OLD_CODE })).toBe(true);
    expect(isAppTooOldAnswer(426, null)).toBe(true);
    expect(isAppTooOldAnswer(426, 'not json')).toBe(true);
  });

  it('any answer whose body carries the code: the 401 of a session that was open', () => {
    expect(isAppTooOldAnswer(401, { error: 'Unauthorized', code: APP_TOO_OLD_CODE })).toBe(true);
    expect(isAppTooOldAnswer(401, { code: SESSION_END_CODES.too_old })).toBe(true);
  });

  it('nothing else', () => {
    expect(isAppTooOldAnswer(401, { error: 'Unauthorized', code: SESSION_END_CODES.expired })).toBe(false);
    expect(isAppTooOldAnswer(401, { error: 'Unauthorized' })).toBe(false);
    expect(isAppTooOldAnswer(400, { error: 'Unknown field: dataShape' })).toBe(false);
    expect(isAppTooOldAnswer(200, { success: true })).toBe(false);
    expect(isAppTooOldAnswer(500, null)).toBe(false);
    expect(isAppTooOldAnswer(null, undefined)).toBe(false);
    expect(isAppTooOldAnswer(401, { code: 'app_too_old' })).toBe(false);
  });
});

describe('whether the full screen stands', () => {
  const key = 'https://clinic.example.org';

  it('stands when this server said so to a request of this run', () => {
    expect(appIsTooOldFor({ serverKey: key, saidByServerKey: key, profile: profile({ dataShape: 1 }) })).toBe(true);
    expect(appIsTooOldFor({ serverKey: key, saidByServerKey: key, profile: null })).toBe(true);
  });

  it("stands when the server's profile states a higher number", () => {
    expect(appIsTooOldFor({ serverKey: key, saidByServerKey: null, profile: profile({ dataShape: 2 }), appShape: 1 })).toBe(true);
  });

  it('does not stand for another server than the one that said so', () => {
    expect(
      appIsTooOldFor({ serverKey: 'https://other.example.org', saidByServerKey: key, profile: profile({ dataShape: 1 }) }),
    ).toBe(false);
  });

  it('does not stand today: both at 1, a server without the field, no profile, no server', () => {
    expect(appIsTooOldFor({ serverKey: key, saidByServerKey: null, profile: profile({ dataShape: DATA_SHAPE }) })).toBe(false);
    expect(appIsTooOldFor({ serverKey: key, saidByServerKey: null, profile: profile() })).toBe(false);
    expect(appIsTooOldFor({ serverKey: key, saidByServerKey: null, profile: null })).toBe(false);
    expect(appIsTooOldFor({ serverKey: '', saidByServerKey: '', profile: profile({ dataShape: 9 }) })).toBe(false);
  });

  it('does not stand for a server that is behind', () => {
    expect(appIsTooOldFor({ serverKey: key, saidByServerKey: null, profile: profile({ dataShape: 1 }), appShape: 2 })).toBe(false);
  });
});
