// The data shape number and the words for an app that is too old
// (docs/features/specialties-and-demo-entry, "Old apps: a clean break").
import { describe, expect, test } from 'bun:test';
import { APP_TOO_OLD_MESSAGE, DATA_SHAPE } from './dataShape';
import { APP_TOO_OLD_CODE, SESSION_END_CODES, sessionEndReasonFromCode } from './sessionEnd';

describe('the data shape number', () => {
  test('is 1 for everything released so far', () => {
    expect(DATA_SHAPE).toBe(1);
  });

  test('the sentence and the code a server answers with', () => {
    expect(APP_TOO_OLD_MESSAGE).toBe('This app is too old for this server. Update the app.');
    expect(APP_TOO_OLD_CODE).toBe('APP_TOO_OLD');
  });

  test('the reasons a phone has a message for are the four they were', () => {
    // The phone keeps one message per key of this table: a key added here without the phone
    // change that adds its message would not compile there.
    expect(SESSION_END_CODES).toEqual({
      expired: 'SESSION_EXPIRED',
      removed: 'ACCOUNT_REMOVED',
      not_approved: 'ACCOUNT_NOT_APPROVED',
      signed_out_elsewhere: 'SIGNED_OUT_ELSEWHERE',
    });
  });

  test('a phone reads the new code as no stated reason, which it treats as a session that ended', () => {
    expect(sessionEndReasonFromCode(APP_TOO_OLD_CODE)).toBeNull();
    expect((Object.values(SESSION_END_CODES) as string[]).includes(APP_TOO_OLD_CODE)).toBe(false);
  });
});
