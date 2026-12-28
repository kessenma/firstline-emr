// apps/web/lib/org/serviceAddress.ts
//
// The offline sync and video call addresses this server hands to phones and browsers: the
// settings an operator sets (PUBLIC_POWERSYNC_URL, NEXT_PUBLIC_LIVEKIT_URL, and LIVEKIT_URL
// where calls fall back to it). A production server (NODE_ENV=production, as the Docker image
// sets it) hands out encrypted addresses only: https:// for sync, wss:// or https:// for calls.
// A plain http:// or ws:// address is refused: /api/org/profile leaves it out, calls don't start
// (503 with the reason), Server Setup shows the reason and the server log names the setting at
// start (and once more the first time a request is refused, from the routes' copy of this
// module). Development mode (`next dev`) keeps passing them, for a sync or call server on the
// developer's own machine. The phone applies the same rule on its side
// (apps/mobile/src/utils/encryptedTransport.ts).
//
// No database, no framework: instrumentation.ts and tests import it directly. Messages name
// the setting, never its value.

export type ServiceSetting = "PUBLIC_POWERSYNC_URL" | "NEXT_PUBLIC_LIVEKIT_URL" | "LIVEKIT_URL";

type Env = Record<string, string | undefined>;

/**
 * The settings as the rest of the server reads them: literal reads, so a production build
 * sees the same values as lib/calls.ts (Next fills in NODE_ENV and NEXT_PUBLIC_* at build time).
 */
function currentEnv(): Env {
  return {
    NODE_ENV: process.env.NODE_ENV,
    PUBLIC_POWERSYNC_URL: process.env.PUBLIC_POWERSYNC_URL,
    NEXT_PUBLIC_LIVEKIT_URL: process.env.NEXT_PUBLIC_LIVEKIT_URL,
    LIVEKIT_URL: process.env.LIVEKIT_URL,
  };
}

/** True for an http:// or ws:// address (no encryption). */
export function isPlainAddress(url: string | null | undefined): boolean {
  return typeof url === "string" && /^(http|ws):\/\//i.test(url.trim());
}

/** True on a production server, where plain addresses are refused. */
export function plainAddressesRefused(env: Env = currentEnv()): boolean {
  return env.NODE_ENV === "production";
}

/** Why a setting's address is refused, in words for the operator. */
export function plainAddressMessage(name: ServiceSetting): string {
  const off =
    name === "PUBLIC_POWERSYNC_URL"
      ? "offline sync is off until it starts with https://"
      : "video calls are off until it starts with wss:// (or https://)";
  return (
    `${name} starts with http:// or ws://. A production server hands out encrypted addresses ` +
    `only, so ${off}. ${
      name === "NEXT_PUBLIC_LIVEKIT_URL"
        ? "Change the setting and redeploy (the app reads it when it is built)."
        : "Change the setting and restart the web app."
    }`
  );
}

const warned = new Set<ServiceSetting>();

/** Logs a refused setting once per copy of this module (start-up and routes each have one). */
function warnOnce(name: ServiceSetting): void {
  if (warned.has(name)) return;
  warned.add(name);
  console.error(`[settings] ${plainAddressMessage(name)}`);
}

/**
 * The address to hand out for a setting, or null when it is refused (plain on a production
 * server). Null and empty stay null.
 */
export function servedAddress(
  name: ServiceSetting,
  value: string | null | undefined,
  env: Env = currentEnv(),
): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  if (isPlainAddress(value) && plainAddressesRefused(env)) {
    warnOnce(name);
    return null;
  }
  return value;
}

/** Which setting the call address comes from (NEXT_PUBLIC_LIVEKIT_URL, else LIVEKIT_URL). */
function callSetting(env: Env): { name: ServiceSetting; value: string } | null {
  if (env.NEXT_PUBLIC_LIVEKIT_URL) return { name: "NEXT_PUBLIC_LIVEKIT_URL", value: env.NEXT_PUBLIC_LIVEKIT_URL };
  if (env.LIVEKIT_URL) return { name: "LIVEKIT_URL", value: env.LIVEKIT_URL };
  return null;
}

/**
 * Why a call can't start because of its address, or null when it can (or no address is set,
 * which the call routes report themselves). Call routes answer 503 with this before any work.
 */
export function callAddressProblem(env: Env = currentEnv()): string | null {
  const s = callSetting(env);
  if (!s || servedAddress(s.name, s.value, env) !== null) return null;
  return plainAddressMessage(s.name);
}

/** Every setting whose address is plain, and whether this server refuses it. */
export function plainServiceSettings(env: Env = currentEnv()): { name: ServiceSetting; refused: boolean }[] {
  const out: { name: ServiceSetting; refused: boolean }[] = [];
  const refused = plainAddressesRefused(env);
  if (isPlainAddress(env.PUBLIC_POWERSYNC_URL)) out.push({ name: "PUBLIC_POWERSYNC_URL", refused });
  const call = callSetting(env);
  if (call && isPlainAddress(call.value)) out.push({ name: call.name, refused });
  return out;
}

/** At server start: one log line per refused setting. */
export function logRefusedServiceAddresses(env: Env = currentEnv()): void {
  for (const s of plainServiceSettings(env)) if (s.refused) warnOnce(s.name);
}

/** Test hook. */
export function _resetServiceAddressWarnings(): void {
  warned.clear();
}
