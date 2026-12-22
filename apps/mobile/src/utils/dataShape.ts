// apps/mobile/src/utils/dataShape.ts
//
// The data shape number on the phone (plan docs/features/specialties-and-demo-entry, "Old
// apps: a clean break"). One whole number says which tables, columns and stored words a server
// holds and an app reads. This build's number is DATA_SHAPE from @firstline/shared/user; a
// server states its own in /api/org/profile (`dataShape`).
//
//   the two are equal        sign in as before
//   the server's is lower    "This server has not been updated yet." on the server and
//                            sign-in screens, and no sign-in is tried
//   the server's is higher   the app is too old: one full screen with the server's sentence,
//                            the session ended once, nothing asked again
//
// What the phone sends:
//   - /api/auth/mobile-login and its second step (verify-2fa): `dataShape`, always. Every
//     server from before the number reads the fields it knows and ignores this one.
//   - /api/demo/session: `dataShape` only when the server's profile carries the number. A
//     demo from before the number answers 400 to any field it does not know, so it is not
//     sent there. A demo that answers "too old" to a request without the number knows the
//     field, so that request goes once more with it (AuthService.demoSession).
//
// A profile without the field is a server from before the number: 1. No profile at all (none
// fetched yet, or a server too old to have one) is "not known": nothing is said and nothing is
// stopped, and the sign-in's own answer decides.
//
// No React Native imports here: pure, and tested in __tests__/dataShape.test.ts.

import { APP_TOO_OLD_CODE, APP_TOO_OLD_MESSAGE, DATA_SHAPE } from '@firstline/shared/user';
import type { PublicOrgProfile } from '@firstline/shared/org';

/** This build's data shape number. */
export const APP_DATA_SHAPE: number = DATA_SHAPE;

/** Said on the server and sign-in screens for a server whose number is lower than the app's. */
export const SERVER_NOT_UPDATED_MESSAGE = 'This server has not been updated yet.';

/** Said on the one full screen for a server whose number is higher than the app's. */
export const APP_TOO_OLD_SENTENCE: string = APP_TOO_OLD_MESSAGE;

/** A whole number of 1 or more, the only thing that counts as a data shape number. */
function isShapeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

/** True when the profile carries the number: the server knows the field `dataShape`. */
export function serverStatesDataShape(profile: PublicOrgProfile | null | undefined): boolean {
  return !!profile && isShapeNumber(profile.dataShape);
}

/** The server's number: what its profile states, or 1 for a profile without it. */
export function serverDataShapeOf(profile: PublicOrgProfile | null | undefined): number {
  return profile && isShapeNumber(profile.dataShape) ? profile.dataShape : 1;
}

export type DataShapeStanding =
  /** No profile of this server is known. */
  | 'unknown'
  /** The same number: sign in as before. */
  | 'same'
  /** The server's number is lower: it has not been updated yet. */
  | 'server_behind'
  /** The server's number is higher: this app is too old for it. */
  | 'app_too_old';

/** How this app stands to a server, from the server's profile. */
export function dataShapeStanding(
  profile: PublicOrgProfile | null | undefined,
  appShape: number = APP_DATA_SHAPE,
): DataShapeStanding {
  if (!profile) return 'unknown';
  const server = serverDataShapeOf(profile);
  if (server < appShape) return 'server_behind';
  if (server > appShape) return 'app_too_old';
  return 'same';
}

/** The field a sign-in request states (mobile-login and verify-2fa): always. */
export function signInDataShape(appShape: number = APP_DATA_SHAPE): { dataShape: number } {
  return { dataShape: appShape };
}

/**
 * The field for the demo entry: only for a server whose profile carries the number, because a
 * demo from before the number refuses a field it does not know.
 */
export function demoEntryDataShape(
  profile: PublicOrgProfile | null | undefined,
  appShape: number = APP_DATA_SHAPE,
): { dataShape?: number } {
  return serverStatesDataShape(profile) ? { dataShape: appShape } : {};
}

/**
 * True for an answer that says this app is too old for the server: HTTP 426, or any answer
 * whose body carries the code APP_TOO_OLD (the 401 of a session that was open).
 */
export function isAppTooOldAnswer(status: number | null | undefined, body: unknown): boolean {
  if (status === 426) return true;
  return !!body && typeof body === 'object' && (body as { code?: unknown }).code === APP_TOO_OLD_CODE;
}

/**
 * Whether the full "too old" screen stands for the server the app points at: the server said
 * so to a request of this run (`saidByServerKey` is that server), or its profile states a
 * higher number than the app's.
 */
export function appIsTooOldFor(input: {
  serverKey: string;
  saidByServerKey: string | null;
  profile: PublicOrgProfile | null | undefined;
  appShape?: number;
}): boolean {
  if (!input.serverKey) return false;
  if (input.saidByServerKey === input.serverKey) return true;
  return dataShapeStanding(input.profile, input.appShape ?? APP_DATA_SHAPE) === 'app_too_old';
}
