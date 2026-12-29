// apps/mobile/src/utils/apiFailure.ts
//
// One sentence for a request that didn't work, so every screen can show the failure instead
// of a "saved" message (edge audit Phase 4). Pure: no React Native imports.
//
// - A demo server's "not allowed" answer: its own words (utils/demoBlocked.ts).
// - A JSON body with `error` or `message`: that text.
// - Anything else (an HTML 404 page, an empty body): the caller's fallback plus the status,
//   never the raw body.
// - Status 0 means the request never got an answer (no connection, server down).

import { demoBlockedMessage } from './demoBlocked';

export const NO_CONNECTION_MESSAGE =
  "Couldn't reach the server. Check the connection and try again.";

/** Parses a body read as text; anything that isn't JSON comes back as null. */
export function parseJsonBody(text: string | null | undefined): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** The sentence to show for a failed request. `body` is the parsed JSON or the raw text. */
export function failureMessage(status: number, body: unknown, fallback: string): string {
  if (status === 0) return NO_CONNECTION_MESSAGE;
  const demo = demoBlockedMessage(status, body);
  if (demo) return demo;
  const parsed = typeof body === 'string' ? parseJsonBody(body) : body;
  if (parsed && typeof parsed === 'object') {
    const { error, message } = parsed as { error?: unknown; message?: unknown };
    for (const text of [error, message]) {
      if (typeof text === 'string' && text.trim()) return text.trim();
    }
  }
  return `${fallback} (${status})`;
}

/** Reads a failed fetch response into a sentence. Never throws. */
export async function readFailure(
  response: { status: number; text: () => Promise<string> },
  fallback: string,
): Promise<string> {
  const text = await response.text().catch(() => '');
  return failureMessage(response.status, text, fallback);
}

/**
 * The sentence to show for an error a call threw: its message (view models throw the route's
 * own words, read with readFailure), or `fallback` when it has none.
 */
export function thrownText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() ? error.message.trim() : fallback;
}
