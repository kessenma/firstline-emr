import {
  NO_CONNECTION_MESSAGE,
  failureMessage,
  parseJsonBody,
  readFailure,
} from '../apiFailure';

describe('failureMessage', () => {
  it('says the server could not be reached for status 0', () => {
    expect(failureMessage(0, null, 'Failed to save')).toBe(NO_CONNECTION_MESSAGE);
  });

  it("shows a demo server's own words", () => {
    const body = { error: 'Not available in the demo', demo: true, code: 'demo_blocked' };
    expect(failureMessage(403, body, 'Failed to save')).toBe('Not available in the demo');
    expect(failureMessage(403, JSON.stringify(body), 'Failed to save')).toBe(
      'Not available in the demo',
    );
  });

  it("shows the server's error or message text", () => {
    expect(failureMessage(400, { error: 'Email already exists' }, 'x')).toBe('Email already exists');
    expect(failureMessage(403, '{"message":"Unauthorized access"}', 'x')).toBe('Unauthorized access');
  });

  it('never shows an HTML page or an empty body', () => {
    expect(failureMessage(404, '<!DOCTYPE html><html>…</html>', 'Failed to save')).toBe(
      'Failed to save (404)',
    );
    expect(failureMessage(500, '', 'Failed to save')).toBe('Failed to save (500)');
    expect(failureMessage(500, { error: '  ' }, 'Failed to save')).toBe('Failed to save (500)');
  });
});

describe('readFailure', () => {
  it('reads the body as text and never throws', async () => {
    const ok = { status: 409, text: async () => '{"error":"Already there"}' };
    await expect(readFailure(ok, 'x')).resolves.toBe('Already there');
    const broken = { status: 502, text: () => Promise.reject(new Error('stream')) };
    await expect(readFailure(broken, 'Failed')).resolves.toBe('Failed (502)');
  });
});

describe('parseJsonBody', () => {
  it('returns null for text that is not JSON', () => {
    expect(parseJsonBody('<html>')).toBeNull();
    expect(parseJsonBody(undefined)).toBeNull();
    expect(parseJsonBody('{"a":1}')).toEqual({ a: 1 });
  });
});
