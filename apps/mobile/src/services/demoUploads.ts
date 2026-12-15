// apps/mobile/src/services/demoUploads.ts
//
// No file leaves the phone on a demo server (demo plan D10; contract section 4): the server
// refuses uploads anyway, and a visitor's photo or voice note must not travel to a server
// that strangers share. A patient photo (chart media, patient chat) or a voice note in the
// patient chat is kept on the phone instead and shown with the demo label
// (services/demoMedia, plan Phase 3B). Every other upload path says "Not available in the
// demo".
//
// Two layers, both asking the one isDemo source (the organization profile):
//   1. the upload entry points call assertUploadAllowed() / uploadsBlockedInDemo() before
//      they build a request, so the person gets a plain message and nothing is queued;
//   2. installDemoUploadGuard() wraps fetch once: on a demo server a request whose body
//      carries a file is not sent and is answered like the server would (403, demo: true).
//      That holds for an upload path nobody remembered to guard.

import { Alert } from 'react-native';
import { demoBlockedBody } from '@firstline/shared/demo';
import { DEMO_BLOCKED_MESSAGE, DemoBlockedError } from '../utils/demoBlocked';
import { orgProfileStore } from './OrgProfileService';

/** True when the app points at a demo server: files must not be uploaded. */
export function uploadsBlockedInDemo(): boolean {
  try {
    return orgProfileStore.isDemo();
  } catch {
    return false;
  }
}

/** Throws DemoBlockedError on a demo server. Call before building an upload request. */
export function assertUploadAllowed(message?: string): void {
  if (uploadsBlockedInDemo()) throw new DemoBlockedError(message);
}

/**
 * For a button that would open the camera, a picker or the recorder: on a demo server,
 * says "Not available in the demo" and returns true so the caller stops.
 */
export function demoUploadNotice(): boolean {
  if (!uploadsBlockedInDemo()) return false;
  Alert.alert(DEMO_BLOCKED_MESSAGE);
  return true;
}

/** True when a request body is form data that carries at least one file. */
export function bodyCarriesFile(body: unknown): boolean {
  if (typeof FormData === 'undefined' || !(body instanceof FormData)) return false;
  // React Native's FormData: a file is a part with a `uri`.
  const getParts = (body as unknown as { getParts?: () => unknown[] }).getParts;
  if (typeof getParts === 'function') {
    try {
      return getParts
        .call(body)
        .some((part) => !!part && typeof part === 'object' && 'uri' in (part as object));
    } catch {
      return true;
    }
  }
  // Standard FormData: a file is any value that isn't a string.
  let hasFile = false;
  body.forEach((value: unknown) => {
    if (typeof value !== 'string') hasFile = true;
  });
  return hasFile;
}

type FetchLike = (input: any, init?: any) => Promise<Response>;
const GUARD_MARK = '__demoUploadGuard';

/**
 * Wrap `fetch` so that, on a demo server, a request carrying a file is never sent. The
 * caller gets the demo's "not allowed" answer and handles it as it would the server's.
 * Every other request, and every request on a server that isn't a demo, goes straight
 * through. Safe to call more than once.
 */
export function installDemoUploadGuard(target: { fetch?: FetchLike } = globalThis as any): void {
  const original = target.fetch;
  if (typeof original !== 'function' || (original as any)[GUARD_MARK]) return;

  const guarded: FetchLike = (input, init) => {
    if (init && bodyCarriesFile(init.body) && uploadsBlockedInDemo()) {
      console.log('[Demo] Upload not sent: not available in the demo');
      return Promise.resolve(
        new Response(JSON.stringify(demoBlockedBody()), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    }
    return original(input, init);
  };
  (guarded as any)[GUARD_MARK] = true;
  target.fetch = guarded;
}
