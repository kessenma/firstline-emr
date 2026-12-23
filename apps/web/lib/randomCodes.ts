// apps/web/lib/randomCodes.ts
//
// Where the server makes its one-time codes, link codes and tokens. Every one of
// them comes from the platform's cryptographic random source (node:crypto), and
// through these few functions, so there is one place to read how a code is made.
// `Math.random` and a library's own generator are not used for them
// (randomCodes.guard.test.ts).
//
// Each function fixes a format (length and alphabet). A code a person types, or
// a client already stores, keeps its format: pick the function that matches it.

import { randomBytes, randomInt } from "node:crypto";

/**
 * A code of `digits` decimal digits, every value equally likely. Leading zeros
 * are kept ("004821" is a code). With `leadingZero: false` the first digit is
 * 1 to 9, for codes that have always been shown that way.
 */
export function randomDigits(digits: number, options: { leadingZero?: boolean } = {}): string {
  if (!Number.isInteger(digits) || digits < 1 || digits > 14) {
    throw new RangeError("randomDigits: 1 to 14 digits");
  }
  const max = 10 ** digits;
  if (options.leadingZero === false) return String(randomInt(max / 10, max));
  return String(randomInt(0, max)).padStart(digits, "0");
}

/** `bytes` random bytes as lower-case hex: two characters per byte. */
export function randomHex(bytes: number): string {
  return randomBytes(bytes).toString("hex");
}

/** `bytes` random bytes as upper-case hex. The 6-character codes sent by email are 3 bytes. */
export function randomHexCode(bytes: number): string {
  return randomHex(bytes).toUpperCase();
}

/** `bytes` random bytes as base64url, without padding. 32 bytes are 256 bits in 43 characters. */
export function randomToken(bytes: number = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/**
 * `length` characters, each drawn evenly from `alphabet` (a list of characters,
 * so that letters of more than one code unit count once).
 */
export function randomFromAlphabet(length: number, alphabet: readonly string[]): string {
  if (alphabet.length < 2) throw new RangeError("randomFromAlphabet: an alphabet of 2 or more");
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[randomInt(alphabet.length)];
  return out;
}
