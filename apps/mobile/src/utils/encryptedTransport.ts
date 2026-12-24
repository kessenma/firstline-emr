// apps/mobile/src/utils/encryptedTransport.ts
//
// Which addresses the app connects to. A release build uses encrypted connections only:
// https:// for the organization's server and its sync service, wss:// or https:// for calls.
// A development build also accepts plain http:// and ws://, for a server on the developer's
// own machine or network.
//
// The same rule is in the native projects: iOS allows plain http on the local network in the
// Debug configuration only (ios/FajrEMR/Info.Debug.plist), and Android release builds set
// `usesCleartextTraffic` to false (android/app/build.gradle). This file makes the app refuse
// such an address with a sentence a person can act on, before the system blocks the request.
//
// A server on a private network therefore needs https with a certificate the phone trusts
// (a public certificate, or the organization's own one installed and trusted on the phone).

/** True in development builds, where plain http:// and ws:// addresses are accepted. */
export function plainTransportAllowed(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__ === true;
}

/** True for an http:// or ws:// address (no encryption). */
export function isPlainTransport(url: string | null | undefined): boolean {
  return typeof url === 'string' && /^(http|ws):\/\//i.test(url.trim());
}

/** Why an address was refused, in words for the person who typed or received it. */
export const ENCRYPTED_ONLY_REASON =
  'This app connects only over an encrypted connection. Use an address starting with https://.';

/** Why a call could not start when the server sent an unencrypted call address. */
export const ENCRYPTED_CALL_REASON =
  "This server's call address is not encrypted, so the app can't use it for calls.";

/**
 * Why a PowerSync address typed in Settings can't be used, or null when it can (or is empty,
 * which means "use the server's own"). Release builds take https:// only.
 */
export function powersyncAddressProblem(
  url: string,
  allowPlain: boolean = plainTransportAllowed(),
): string | null {
  const s = url.trim();
  if (!s) return null;
  const valid = /^https?:\/\/[^\s]+$/i.test(s);
  if (allowPlain) return valid ? null : 'The PowerSync address must start with http:// or https://';
  return valid && !isPlainTransport(s) ? null : 'The PowerSync address must start with https://';
}

/**
 * The address when this build may connect to it, else null. Empty input gives null.
 * `allowPlain` defaults to the build's rule; tests pass it explicitly.
 */
export function usableAddress(
  url: string | null | undefined,
  allowPlain: boolean = plainTransportAllowed(),
): string | null {
  if (typeof url !== 'string' || !url.trim()) return null;
  if (!allowPlain && isPlainTransport(url)) return null;
  return url;
}

/**
 * The call address the server sent, when this build may connect to it. Throws an Error
 * saying why otherwise, so the caller's error path shows it and ends the call cleanly.
 */
export function encryptedCallAddress(
  url: string,
  allowPlain: boolean = plainTransportAllowed(),
): string {
  const usable = usableAddress(url, allowPlain);
  if (!usable) throw new Error(ENCRYPTED_CALL_REASON);
  return usable;
}
