// apps/mobile/src/utils/demoBlocked.ts
//
// The demo's "not allowed" answer (docs/features/demo-mode-contract.md, section 3):
//
//   HTTP 403  { "error": "Not available in the demo", "demo": true, "code": "demo_blocked" }
//
// It is never a reason to sign anyone out or clear data: the session is fine, the action
// just isn't offered on a demo server. The app shows `error` like any other API error.
// Pure (no React Native imports); the API clients and upload paths use it.

import { DEMO_BLOCKED_MESSAGE, isDemoBlocked } from '@firstline/shared/demo';

export { DEMO_BLOCKED_MESSAGE };

/** Shown when the demo can't be entered (server down, not a demo, entry refused). */
export const DEMO_UNAVAILABLE_MESSAGE = 'The demo is unavailable right now. Try again later.';

/** An action the demo server refused, or one the app didn't send because it would be. */
export class DemoBlockedError extends Error {
  readonly demo = true;
  readonly statusCode = 403;

  constructor(message: string = DEMO_BLOCKED_MESSAGE) {
    super(message);
    this.name = 'DemoBlockedError';
  }
}

export function isDemoBlockedError(error: unknown): error is DemoBlockedError {
  return error instanceof DemoBlockedError;
}

/**
 * The text to show for a demo "not allowed" answer, or null for every other response
 * (an ordinary 403 included). `body` is the parsed JSON, or the raw text of the body.
 */
export function demoBlockedMessage(status: number, body: unknown): string | null {
  if (status !== 403) return null;
  let parsed = body;
  if (typeof body === 'string') {
    try {
      parsed = JSON.parse(body);
    } catch {
      return null;
    }
  }
  if (!isDemoBlocked(status, parsed)) return null;
  return typeof parsed.error === 'string' && parsed.error.trim() ? parsed.error : DEMO_BLOCKED_MESSAGE;
}

/**
 * Title and text for the alert after an action failed, as arguments for `Alert.alert`.
 * When the demo refused the action it is the server's words alone, like the app's other
 * demo notes; a screen's own "Failed to ... Please try again." would send the visitor
 * round in circles. Anything else keeps the screen's message under "Error".
 */
export function failedActionAlert(error: unknown, fallback: string): [title: string, message?: string] {
  return isDemoBlockedError(error) ? [error.message] : ['Error', fallback];
}
