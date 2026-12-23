// apps/mobile/src/utils/logSafe.ts
//
// What a log line of this app may say.
//
// A log line says what happened: a status, a count, a length, the end of an id. It never says
// what was said: no answer from a server, no token or code, no name or address of a person, no
// typed, sent or dictated text. The helpers here are the short forms of that rule, so a line
// that needs one reads the same everywhere.

/** Errors whose message is a server's own sentence, with the status that came with it. */
const serverAnswers = new WeakMap<object, number | undefined>();

/**
 * An Error whose message is the server's own sentence. The message is for the person (an
 * alert, a line under a form); a log line that gets this error through `errorForLog` prints
 * the status only.
 */
export function serverAnswerError(message: string, status?: number): Error {
  const error = new Error(message);
  serverAnswers.set(error, status);
  return error;
}

type Loose = Record<string, unknown>;

const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null;

/**
 * A new Error that says `message`, for code that passes a caught error on under its own
 * wording. When `from` was made from a server's answer, the new error is one too (same
 * status), so the server's sentence does not become printable on the way.
 */
export function errorSaying(message: string, from: unknown): Error {
  if (isObject(from) && serverAnswers.has(from)) return serverAnswerError(message, serverAnswers.get(from));
  return new Error(message);
}

/** The status an HTTP client's error carries, when it has one. */
function statusOf(error: Loose): number | undefined {
  const response = error.response;
  const fromResponse = isObject(response) ? response.status : undefined;
  const status = typeof fromResponse === 'number' ? fromResponse : error.status;
  return typeof status === 'number' ? status : undefined;
}

/** A short code such as ECONNABORTED: letters, digits and underscores only. */
function codeOf(error: Loose): string | undefined {
  return typeof error.code === 'string' && /^\w{1,40}$/.test(error.code) ? error.code : undefined;
}

function summary(what: string, status: number | undefined, code: string | undefined): string {
  const parts: string[] = [];
  if (status !== undefined) parts.push(`status ${status}`);
  if (code !== undefined) parts.push(`code ${code}`);
  return parts.length > 0 ? `${what} (${parts.join(', ')})` : what;
}

/**
 * The form of a caught error that may go into a log line.
 *
 * Four kinds of error hold what a server said or what was sent to it, and are reduced to
 * their status and code: one made by `serverAnswerError`, one that keeps the server's sentence
 * in a `serverMessage` field, a demo server's "not allowed", and an HTTP client's error (it
 * holds the request with its headers and both bodies). Every other value is returned as it
 * is, so a local failure still shows its message and stack to a developer.
 */
export function errorForLog(error: unknown): unknown {
  if (!isObject(error)) return error;
  if (serverAnswers.has(error)) {
    return summary('the server refused', serverAnswers.get(error), undefined);
  }
  if (typeof error.serverMessage === 'string') {
    return summary('the server refused', statusOf(error), undefined);
  }
  if (error.demo === true && typeof error.statusCode === 'number') {
    // A demo server's "not allowed" (utils/demoBlocked.ts): its message is the server's text.
    return summary('the demo refused', error.statusCode, undefined);
  }
  if (error.isAxiosError === true || (isObject(error.config) && ('response' in error || 'request' in error))) {
    return summary('request failed', statusOf(error), codeOf(error));
  }
  return error;
}

/** The end of an id: enough to tell two records apart in a log, not enough to look one up. */
export function lastFour(id: unknown): string {
  if (typeof id !== 'string' && typeof id !== 'number') return 'none';
  const text = String(id);
  if (text.length === 0) return 'none';
  return text.length <= 4 ? `…${text}` : `…${text.slice(-4)}`;
}

/**
 * An address without its query and fragment: search words, tokens and signatures travel
 * there. Sign-in details before the host (`user:pass@`) are dropped too.
 */
export function addressForLog(url: unknown): string {
  if (typeof url !== 'string') return 'none';
  const cut = url.search(/[?#]/);
  const plain = cut === -1 ? url : url.slice(0, cut);
  return plain.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@]*@/i, '$1');
}
