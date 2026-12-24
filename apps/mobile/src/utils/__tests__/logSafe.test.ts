import { DemoBlockedError } from '../demoBlocked';
import { addressForLog, errorForLog, errorSaying, lastFour, serverAnswerError } from '../logSafe';

describe('errorForLog', () => {
  it('prints only the status of an error made from a server answer', () => {
    const error = serverAnswerError('A person named Example Person already exists', 409);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('A person named Example Person already exists');
    expect(errorForLog(error)).toBe('the server refused (status 409)');
  });

  it('prints no status when the server answer came without one', () => {
    expect(errorForLog(serverAnswerError('Not allowed'))).toBe('the server refused');
  });

  it('prints only the status of an error that keeps the server sentence in a field', () => {
    const error = Object.assign(new Error('note PATCH: refused (403)'), {
      status: 403,
      serverMessage: 'You are not on this care team',
    });
    expect(errorForLog(error)).toBe('the server refused (status 403)');
  });

  it('prints status and code of an HTTP client error, and nothing it carries', () => {
    const error = Object.assign(new Error('Request failed with status code 401'), {
      isAxiosError: true,
      code: 'ERR_BAD_REQUEST',
      config: { headers: { Authorization: 'Bearer not-a-real-token' }, data: '{"note":"typed text"}' },
      response: { status: 401, data: { error: 'the answer body' } },
    });
    const line = String(errorForLog(error));
    expect(line).toBe('request failed (status 401, code ERR_BAD_REQUEST)');
    expect(line).not.toContain('not-a-real-token');
    expect(line).not.toContain('typed text');
    expect(line).not.toContain('the answer body');
  });

  it('prints only the status of a demo server refusal', () => {
    expect(errorForLog(new DemoBlockedError('This is switched off in the demo'))).toBe('the demo refused (status 403)');
  });

  it('keeps an error a server answer when it is passed on under new words', () => {
    const first = serverAnswerError('The server said this', 422);
    const passedOn = errorSaying(first.message || 'Something failed', first);
    expect(passedOn.message).toBe('The server said this');
    expect(errorForLog(passedOn)).toBe('the server refused (status 422)');

    const local = errorSaying('The file could not be read', new Error('ENOENT'));
    expect(errorForLog(local)).toBe(local);
    expect(errorSaying('No cause', undefined).message).toBe('No cause');
  });

  it('recognizes an HTTP client error by its shape, and drops a code that is not a short word', () => {
    const error = { config: { url: '/x' }, request: {}, code: 'not a code, a sentence' };
    expect(errorForLog(error)).toBe('request failed');
  });

  it('returns every other value as it is', () => {
    const local = new TypeError('Network request failed');
    expect(errorForLog(local)).toBe(local);
    expect(errorForLog('plain text')).toBe('plain text');
    expect(errorForLog(undefined)).toBeUndefined();
    expect(errorForLog(null)).toBeNull();
    const plain = { reason: 'timeout' };
    expect(errorForLog(plain)).toBe(plain);
  });
});

describe('lastFour', () => {
  it('keeps the last four characters of an id', () => {
    expect(lastFour('0b1f6d2e-aaaa-bbbb-cccc-1234567890ab')).toBe('…90ab');
    expect(lastFour(1234567)).toBe('…4567');
  });

  it('never prints more than the id holds, and says when there is none', () => {
    expect(lastFour('ab')).toBe('…ab');
    expect(lastFour('')).toBe('none');
    expect(lastFour(undefined)).toBe('none');
    expect(lastFour(null)).toBe('none');
    expect(lastFour({ id: 'x' })).toBe('none');
  });
});

describe('addressForLog', () => {
  it('drops the query and the fragment', () => {
    expect(addressForLog('https://example.org/api/users/search?q=some+name&limit=10')).toBe(
      'https://example.org/api/users/search',
    );
    expect(addressForLog('https://example.org/file.jpg#part')).toBe('https://example.org/file.jpg');
    expect(addressForLog('/api/patient/abc')).toBe('/api/patient/abc');
  });

  it('drops sign-in details in front of the host', () => {
    expect(addressForLog('https://someone:secret@example.org/path?x=1')).toBe('https://example.org/path');
  });

  it('says when there is no address', () => {
    expect(addressForLog(undefined)).toBe('none');
    expect(addressForLog(null)).toBe('none');
  });
});
