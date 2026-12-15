import { demoBlockedBody } from '@firstline/shared/demo';
import {
  DEMO_BLOCKED_MESSAGE,
  DemoBlockedError,
  demoBlockedMessage,
  failedActionAlert,
  isDemoBlockedError,
} from '../demoBlocked';

describe('demoBlockedMessage', () => {
  it("reads the server's text from the demo's 403", () => {
    expect(demoBlockedMessage(403, demoBlockedBody())).toBe(DEMO_BLOCKED_MESSAGE);
    expect(demoBlockedMessage(403, { ...demoBlockedBody(), error: 'Backups are off in the demo' })).toBe(
      'Backups are off in the demo',
    );
  });

  it('accepts the body as raw text', () => {
    expect(demoBlockedMessage(403, JSON.stringify(demoBlockedBody()))).toBe(DEMO_BLOCKED_MESSAGE);
    expect(demoBlockedMessage(403, 'Forbidden')).toBeNull();
    expect(demoBlockedMessage(403, '')).toBeNull();
  });

  it('falls back to the standard text when the server sends none', () => {
    expect(demoBlockedMessage(403, { ...demoBlockedBody(), error: '' })).toBe(DEMO_BLOCKED_MESSAGE);
  });

  it('is null for an ordinary 403 and for other statuses', () => {
    expect(demoBlockedMessage(403, { error: 'Forbidden' })).toBeNull();
    expect(demoBlockedMessage(403, null)).toBeNull();
    expect(demoBlockedMessage(401, demoBlockedBody())).toBeNull();
    expect(demoBlockedMessage(200, demoBlockedBody())).toBeNull();
  });
});

describe('DemoBlockedError', () => {
  it('carries the message and can be told apart from other errors', () => {
    const error = new DemoBlockedError();
    expect(error.message).toBe(DEMO_BLOCKED_MESSAGE);
    expect(error.statusCode).toBe(403);
    expect(isDemoBlockedError(error)).toBe(true);
    expect(isDemoBlockedError(new Error(DEMO_BLOCKED_MESSAGE))).toBe(false);
  });
});

describe('failedActionAlert', () => {
  it("shows the server's words alone when the demo refused the action", () => {
    expect(failedActionAlert(new DemoBlockedError(), 'Failed to deny user. Please try again.')).toEqual([
      DEMO_BLOCKED_MESSAGE,
    ]);
    expect(failedActionAlert(new DemoBlockedError('Backups are off in the demo'), 'Failed')).toEqual([
      'Backups are off in the demo',
    ]);
  });

  it("keeps the screen's own message for every other failure", () => {
    expect(failedActionAlert(new Error('Network request failed'), 'Failed to deny user.')).toEqual([
      'Error',
      'Failed to deny user.',
    ]);
    expect(failedActionAlert(undefined, 'Failed to deny user.')).toEqual(['Error', 'Failed to deny user.']);
  });
});
