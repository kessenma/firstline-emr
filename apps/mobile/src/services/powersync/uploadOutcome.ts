// apps/mobile/src/services/powersync/uploadOutcome.ts
// What the upload connector does with a server's answer to one change, for the handlers that
// don't have their own rules file (patients, users, notes, care team, Telegram link codes).
// The rules files for list entries and for visits and vitals throw the same UploadRefusedError.
//
// Before this, those handlers threw a plain Error for ANY failed answer (a 500 during a deploy
// restart, no network, a real refusal), and the connector completed the batch as soon as one
// other table in it went through, so the change was gone without a word (edge audit DB-6).
//
// Rules (the same as listItemUpload's):
// - 2xx: done.
// - No answer (network error), 401, 408, 429: send again later (UploadRetryError keeps the
//   whole batch queued).
// - 5xx: send again later, but only for a while: a server that keeps failing the same change
//   would otherwise hold every later change behind it for good. After SERVER_ERROR_GIVE_UP_MS
//   of failures it is treated as refused.
// - Any other 4xx: refused for good (UploadRefusedError): dropped from the queue and listed in
//   uploadRefusals, so the person sees it in the sync sheet.
// - An error of the app itself while sending (any table): sent again like a 5xx, then given up
//   and listed the same way (retryUnexpectedFailure).
//
// Pure: no React Native imports. Tested in __tests__/uploadOutcome.test.ts.

import { UploadRetryError } from './uploadRoutes';

/** How long a change may keep getting 5xx answers before it counts as refused. */
export const SERVER_ERROR_GIVE_UP_MS = 15 * 60 * 1000;

export type UploadStatusKind = 'done' | 'retry' | 'serverError' | 'refused';

export function classifyUploadStatus(status: number): UploadStatusKind {
  if (status >= 200 && status < 300) return 'done';
  if (status === 0 || status === 401 || status === 408 || status === 429) return 'retry';
  if (status >= 500) return 'serverError';
  return 'refused';
}

/** Thrown when the server refused a change for good: the connector drops it and lists it. */
export class UploadRefusedError extends Error {
  readonly status: number;
  /** The server's own sentence (its `error` field), for the person; never logged. */
  readonly serverMessage: string;
  constructor(message: string, status: number, serverMessage: string) {
    super(message);
    this.name = 'UploadRefusedError';
    this.status = status;
    this.serverMessage = serverMessage;
  }
}

/** The `error` (or `message`) field of a JSON answer, else a short generic sentence. */
export function serverMessageFrom(bodyText: string, status: number): string {
  let json: unknown = null;
  try {
    json = JSON.parse(bodyText);
  } catch {
    // not JSON: an HTML error page or plain text; don't show it
  }
  return serverMessageFromJson(json, status);
}

/** The same, for an answer whose JSON is already read. */
export function serverMessageFromJson(json: unknown, status: number): string {
  const body = json as { error?: unknown; message?: unknown } | null;
  const field = body && (body.error ?? body.message);
  const text = typeof field === 'string' ? field.trim() : '';
  if (!text) return `The server refused it (${status}).`;
  return text.length > 160 ? `${text.slice(0, 157)}...` : text;
}

/** First time each change got a 5xx answer; the connector keeps one map for the app's life. */
export type ServerErrorClock = Map<string, number>;

export interface FailedAnswer {
  status: number;
  text: () => Promise<string>;
}

/**
 * Throw the right error for a failed answer: UploadRetryError to send it again, or
 * UploadRefusedError once it is refused for good. `key` names the change (clientId, op, id).
 */
export async function throwForFailedAnswer(
  what: string,
  key: string,
  res: FailedAnswer,
  clock: ServerErrorClock,
  now: number = Date.now(),
): Promise<never> {
  const kind = classifyUploadStatus(res.status);
  if (kind === 'retry') {
    throw new UploadRetryError(`${what}: ${res.status}, will retry`, res.status);
  }
  if (kind === 'serverError') {
    const since = clock.get(key);
    if (since === undefined) clock.set(key, now);
    if (since === undefined || now - since < SERVER_ERROR_GIVE_UP_MS) {
      throw new UploadRetryError(`${what}: ${res.status}, will retry`, res.status);
    }
  }
  clock.delete(key);
  const body = await res.text().catch(() => '');
  throw new UploadRefusedError(`${what}: refused (${res.status})`, res.status, serverMessageFrom(body, res.status));
}

/**
 * For a change whose upload failed with an error of the app itself (not an answer of the
 * server, not a missing network: those are sorted above). It goes again with its batch, as
 * after a 5xx and for as long: this throws UploadRetryError. Once it has failed for
 * SERVER_ERROR_GIVE_UP_MS this returns, and the caller gives the change up and lists it, so
 * one change the app can't send doesn't hold every later one for good.
 */
export function retryUnexpectedFailure(
  what: string,
  key: string,
  clock: ServerErrorClock,
  now: number = Date.now(),
): void {
  const since = clock.get(key);
  if (since === undefined) clock.set(key, now);
  if (since === undefined || now - since < SERVER_ERROR_GIVE_UP_MS) {
    throw new UploadRetryError(`${what}: failed in the app, will retry`);
  }
  clock.delete(key);
}

/** What the sync sheet says about a change given up that way. */
export const NOT_SENT_MESSAGE = 'The app could not send it. Please enter it again.';

/** fetch for an upload: a request that gets no answer at all is sent again later. */
export async function fetchForUpload<R>(what: string, send: () => Promise<R>): Promise<R> {
  try {
    return await send();
  } catch {
    throw new UploadRetryError(`${what}: network error`);
  }
}
