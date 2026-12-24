// apps/mobile/src/services/demoVisitor.ts
//
// The phone's random visitor id on a demo server (docs/features/demo-per-visitor.md). The demo
// gives each visitor an account of their own; this id is how the server finds it again on the
// next entry. One id per demo server, kept on the phone. "Leave the demo" lets the copy go on
// the server and forgets the id here, so the next entry starts with a new copy.

import { storage } from '../utils/storage';
import { errorForLog } from '../utils/logSafe';

const PREFIX = 'demo_visitor:';
const VISITOR_ID = /^[A-Za-z0-9_-]{22,64}$/;
const LEAVE_TIMEOUT_MS = 5_000;

function keyFor(baseUrl: string): string {
  return `${PREFIX}${baseUrl.trim().replace(/\/+$/, '').toLowerCase()}`;
}

/** A value the server could have made: 22-64 characters of base64url. */
export function isDemoVisitorId(value: unknown): value is string {
  return typeof value === 'string' && VISITOR_ID.test(value);
}

/** The id kept for this demo server, or null. */
export function demoVisitorId(baseUrl: string): string | null {
  try {
    const value = storage.getString(keyFor(baseUrl));
    return isDemoVisitorId(value) ? value : null;
  } catch {
    return null;
  }
}

/** Keep the id the server answered with (ignored unless it has the right form). */
export function keepDemoVisitorId(baseUrl: string, value: unknown): void {
  if (!isDemoVisitorId(value)) return;
  try {
    storage.set(keyFor(baseUrl), value);
  } catch (error) {
    console.warn('[Demo] Could not keep the visitor id:', errorForLog(error));
  }
}

export function forgetDemoVisitorId(baseUrl: string): void {
  try {
    storage.remove(keyFor(baseUrl));
  } catch (error) {
    console.warn('[Demo] Could not forget the visitor id:', errorForLog(error));
  }
}

/**
 * Tell the demo server this visitor is leaving (POST /api/demo/leave), then forget the id.
 * Never throws and waits at most a few seconds: leaving must work offline too. A copy the
 * server wasn't told about goes by itself after a day without use.
 */
export async function letDemoVisitorGo(baseUrl: string): Promise<void> {
  const visitor = demoVisitorId(baseUrl);
  forgetDemoVisitorId(baseUrl);
  if (!visitor) return;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), LEAVE_TIMEOUT_MS);
  try {
    const response = await fetch(`${baseUrl.replace(/\/+$/, '')}/api/demo/leave`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ visitor }),
      signal: controller.signal,
    });
    if (!response.ok) console.warn('[Demo] Leaving: the server answered', response.status);
  } catch (error) {
    console.warn(
      '[Demo] Leaving: could not reach the demo:',
      error instanceof Error ? error.name : 'unknown error',
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
