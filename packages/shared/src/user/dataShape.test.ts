// The data shape number and the words for an app that is too old
// (docs/features/specialties-and-demo-entry, "Old apps: a clean break").
import { describe, expect, test } from 'bun:test';
import { APP_TOO_OLD_MESSAGE, DATA_SHAPE } from './dataShape';
import { APP_TOO_OLD_CODE, SESSION_END_CODES, sessionEndReasonFromCode } from './sessionEnd';

describe('the data shape number', () => {
  test('is 2 since the cutover (1 for everything released before it)', () => {
    expect(DATA_SHAPE).toBe(2);
  });

  test('the sentence and the code a server answers with', () => {
    expect(APP_TOO_OLD_MESSAGE).toBe('This app is too old for this server. Update the app.');
    expect(APP_TOO_OLD_CODE).toBe('APP_TOO_OLD');
  });

  test('the reasons a phone has a message for: the four they were, and too old', () => {
    // The phone keeps one message per key of this table: a key added here without the phone
    // change that adds its message does not compile there.
    expect(SESSION_END_CODES).toEqual({
      expired: 'SESSION_EXPIRED',
      removed: 'ACCOUNT_REMOVED',
      not_approved: 'ACCOUNT_NOT_APPROVED',
      signed_out_elsewhere: 'SIGNED_OUT_ELSEWHERE',
      too_old: 'APP_TOO_OLD',
    });
  });

  test('a phone reads the code as the reason too_old', () => {
    expect(sessionEndReasonFromCode(APP_TOO_OLD_CODE)).toBe('too_old');
    expect(SESSION_END_CODES.too_old).toBe(APP_TOO_OLD_CODE);
  });
});
