// apps/web/lib/dataShape.ts
//
// This server's data shape number and what it does with an app's
// (docs/features/specialties-and-demo-entry, "Old apps: a clean break").
//
// - A sign-in request from a phone may state the app's number (`dataShape` in the JSON body).
//   Lower than the server's: the sign-in answers 426 with APP_TOO_OLD_BODY and nobody is
//   signed in. No number, or anything that is not a whole number of 1 or more, counts as 1.
// - Every session token records the server's number at the moment it was signed
//   (lib/sessionToken.ts), and `readSessionToken` refuses a token whose number is lower than
//   the server's now. The app's own number is never written into a token, so no request can
//   make a token say more than the server it came from.
//
// The server's number is the constant DATA_SHAPE and nothing else: no setting, no environment
// variable and no request can change it. Tests have one way to stand in another number
// (forceServerDataShapeForTests), which refuses to run in a production process.
import { APP_TOO_OLD_CODE, APP_TOO_OLD_MESSAGE, DATA_SHAPE } from "@firstline/shared/user";

let forcedForTests: number | null = null;

/** This server's data shape number. */
export function serverDataShape(): number {
  return forcedForTests ?? DATA_SHAPE;
}

/** Tests only: stand in another number for the server's, or null to end that. */
export function forceServerDataShapeForTests(shape: number | null): void {
  if (process.env.NODE_ENV === "production") {
    throw new Error("forceServerDataShapeForTests is for tests only");
  }
  forcedForTests = shape;
}

/**
 * The number an app stated at sign-in. Anything that is not a whole number of 1 or more (no
 * field at all, a string, 0, a negative, a fraction, a list) counts as no number, which is 1.
 */
export function statedDataShape(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 ? value : 1;
}

/** True when an app that stated this at sign-in is too old for this server. */
export function appIsTooOld(stated: unknown): boolean {
  return statedDataShape(stated) < serverDataShape();
}

/** The HTTP status and body a sign-in from an app that is too old gets. */
export const APP_TOO_OLD_STATUS = 426;
export const APP_TOO_OLD_BODY = { error: APP_TOO_OLD_MESSAGE, code: APP_TOO_OLD_CODE } as const;
