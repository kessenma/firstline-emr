// apps/web/lib/push/registration.ts
// This install's key on the push gateway (docs/features/push-gateway/contract.md,
// "Registration", "rotate"; plan D5, D7b, Q2):
//
//   1. POST <gateway>/v1/installs/challenge {address}       → a token, valid 10 minutes
//   2. this server answers GET /.well-known/firstline-push/<token> with the token
//      (app/.well-known/firstline-push/[token]/route.ts, reading the stored challenge)
//   3. POST <gateway>/v1/installs {challenge_id}             → the gateway fetches 2, gives a key
//
// The key is stored sealed (lib/push/settings.ts). A key in env (PUSH_GATEWAY_KEY) wins, so
// registering then is refused. Every failure is a "problem" on the admin card, never a throw.
import { BRAND_DOMAIN } from "@firstline/shared/constants";
import { getServerBaseUrl } from "../org/serverUrl";
import { invalidatePushGatewayConfig, pushGatewayConfig, type PushGatewayConfig } from "./config";
import { GATEWAY_TIMEOUT_MS } from "./wire";

/** Longest a challenge stays open on this side (the gateway says 600 s too). */
export const CHALLENGE_MAX_S = 600;

/** POST /v1/installs waits while the gateway fetches our address (5 s there), so a bit longer. */
const REGISTER_TIMEOUT_MS = 15_000;

/** Wait after start-up before registering, so this server's address answers by then. */
export const REGISTER_ON_START_DELAY_MS = 30_000;

export type RegistrationProblem =
  | "env_key"
  | "no_address"
  | "unreachable"
  | "closed"
  | "bad_address"
  | "address_taken"
  | "check_failed"
  | "rate_limited"
  | "expired"
  | "bad_answer"
  | "no_secret_key"
  | "no_key"
  | "key";

export type RegistrationResult =
  | { ok: true; installId: string }
  | { ok: false; problem: RegistrationProblem; detail: string };

export type RotateResult = { ok: true } | { ok: false; problem: RegistrationProblem; detail: string };

/** Where registration keeps its state (the settings row; tests pass a fake). */
export interface RegistrationStore {
  saveChallenge(token: string, expiresAt: Date): Promise<void>;
  clearChallenge(): Promise<void>;
  /** Seal and store the key. Throws when it can't be sealed (no TOTP_ENCRYPTION_KEY). */
  saveKey(installId: string | null, key: string, at: Date): Promise<void>;
  recordProblem(problem: string, detail: string, at: Date): Promise<void>;
}

export interface RegistrationDeps {
  store?: RegistrationStore;
  fetchImpl?: typeof fetch;
  config?: () => Promise<PushGatewayConfig>;
  /** This server's own address (https://emr.example.org), or null when it isn't set. */
  address?: () => string | null;
  now?: () => Date;
}

const realStore: RegistrationStore = {
  async saveChallenge(token, expiresAt) {
    const { writePushSettings } = await import("./settings");
    await writePushSettings({ challengeToken: token, challengeExpiresAt: expiresAt });
  },
  async clearChallenge() {
    const { writePushSettings } = await import("./settings");
    await writePushSettings({ challengeToken: null, challengeExpiresAt: null });
  },
  async saveKey(installId, key, at) {
    const { sealKey, writePushSettings } = await import("./settings");
    await writePushSettings({
      ...sealKey(key),
      ...(installId ? { installId } : {}),
      registeredAt: at,
      lastProblem: null,
      lastProblemDetail: null,
      lastProblemAt: null,
    });
  },
  async recordProblem(problem, detail, at) {
    const { writePushSettings } = await import("./settings");
    await writePushSettings({ lastProblem: problem, lastProblemDetail: detail.slice(0, 200), lastProblemAt: at });
  },
};

/**
 * This server's own public address, as links to it use (NEXTAUTH_URL, lib/org/serverUrl.ts),
 * cut to scheme, host and port. Null when it isn't set: the product site isn't this server.
 */
export function installAddress(env: Record<string, string | undefined> = process.env): string | null {
  const base = getServerBaseUrl();
  const fallback = `https://${BRAND_DOMAIN}`;
  const set = [env.NEXTAUTH_URL, env.NEXT_PUBLIC_SITE_URL].some((v) => v?.trim());
  if (!set && base === fallback) return null;
  try {
    return new URL(base).origin;
  } catch {
    return null;
  }
}

function resolve(deps: RegistrationDeps) {
  return {
    store: deps.store ?? realStore,
    fetchImpl: deps.fetchImpl ?? fetch,
    config: deps.config ?? (() => pushGatewayConfig()),
    address: deps.address ?? (() => installAddress()),
    now: deps.now ?? (() => new Date()),
  };
}

async function postJson(
  f: typeof fetch,
  url: string,
  body: unknown,
  timeoutMs: number,
  key?: string,
): Promise<{ status: number; json: Record<string, unknown> | null } | null> {
  try {
    const res = await f(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: res.status, json };
  } catch {
    return null;
  }
}

const text = (v: unknown) => (typeof v === "string" ? v : "");

function failure(problem: RegistrationProblem, detail: string): { ok: false; problem: RegistrationProblem; detail: string } {
  return { ok: false, problem, detail };
}

/** What a refused challenge or registration means, in the admin's words. */
function refused(status: number, json: Record<string, unknown> | null, step: "challenge" | "register") {
  const error = text(json?.error);
  if (status === 404 && step === "challenge") {
    return failure("closed", "This push gateway doesn't take registrations. Ask its operator for a key and set PUSH_GATEWAY_KEY.");
  }
  if (status === 404) return failure("expired", "The registration took too long. Try again.");
  if (status === 409 || error === "address_taken") {
    return failure("address_taken", "Another install already registered this address. Ask the gateway's operator to move it to a new key.");
  }
  if (status === 422 || error === "check_failed") {
    const why = text(json?.detail);
    return failure("check_failed", `The gateway couldn't read this server's check address${why ? ` (${why})` : ""}.`);
  }
  if (status === 429) return failure("rate_limited", "Too many registration attempts. Try again in an hour.");
  if (status === 400) {
    const why = text(json?.detail);
    return failure("bad_address", `The gateway refused this server's address${why ? ` (${why})` : ""}. It needs an https address with a host name.`);
  }
  if (status === 401 || status === 403) return failure("key", "The gateway refused this server's key.");
  return failure("unreachable", `The push gateway answered ${status}.`);
}

let inFlight: Promise<RegistrationResult> | null = null;

/** Register this install with the gateway. One at a time per process; never throws. */
export function registerInstall(deps: RegistrationDeps = {}): Promise<RegistrationResult> {
  inFlight ??= doRegister(deps).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function doRegister(deps: RegistrationDeps): Promise<RegistrationResult> {
  const d = resolve(deps);
  const result = await registerSteps(d).catch(() => failure("unreachable", "Registration failed unexpectedly."));
  if (!result.ok) {
    await d.store.recordProblem(`registration: ${result.problem}`, result.detail, d.now()).catch(() => {});
    console.warn(`[push] registration failed: ${result.problem}`);
  } else {
    console.log(`[push] registered with the push gateway as ${result.installId}`);
  }
  invalidatePushGatewayConfig();
  return result;
}

async function registerSteps(d: ReturnType<typeof resolve>): Promise<RegistrationResult> {
  const config = await d.config();
  if (config.keySource === "env") {
    return failure("env_key", "A key is set in the server's environment (PUSH_GATEWAY_KEY); it is used instead.");
  }
  const address = d.address();
  if (!address) return failure("no_address", "This server's address isn't set (NEXTAUTH_URL).");

  const challenge = await postJson(d.fetchImpl, `${config.url}/v1/installs/challenge`, { address }, GATEWAY_TIMEOUT_MS);
  if (!challenge) return failure("unreachable", "The push gateway can't be reached.");
  if (challenge.status !== 200) return refused(challenge.status, challenge.json, "challenge");
  const challengeId = text(challenge.json?.challenge_id);
  const token = text(challenge.json?.token);
  const expiresIn = Number(challenge.json?.expires_in_s);
  if (!challengeId || !/^[A-Za-z0-9_-]{8,128}$/.test(token)) {
    return failure("bad_answer", "The push gateway's answer wasn't understood.");
  }

  const openFor = Math.min(Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : CHALLENGE_MAX_S, CHALLENGE_MAX_S);
  await d.store.saveChallenge(token, new Date(d.now().getTime() + openFor * 1000));
  try {
    const done = await postJson(d.fetchImpl, `${config.url}/v1/installs`, { challenge_id: challengeId }, REGISTER_TIMEOUT_MS);
    if (!done) return failure("unreachable", "The push gateway stopped answering during registration.");
    if (done.status !== 201 && done.status !== 200) return refused(done.status, done.json, "register");
    const installId = text(done.json?.install_id);
    const key = text(done.json?.key);
    if (!installId || !key) return failure("bad_answer", "The push gateway's answer wasn't understood.");
    try {
      await d.store.saveKey(installId, key, d.now());
    } catch {
      return failure("no_secret_key", "The key couldn't be stored: TOTP_ENCRYPTION_KEY isn't set on this server.");
    }
    return { ok: true, installId };
  } finally {
    await d.store.clearChallenge().catch(() => {});
  }
}

/** A new key for this install; the old one stops working at once. Never throws. */
export async function rotateKey(deps: RegistrationDeps = {}): Promise<RotateResult> {
  const d = resolve(deps);
  const result = await rotateSteps(d).catch(() => failure("unreachable", "Getting a new key failed unexpectedly."));
  if (!result.ok) {
    await d.store.recordProblem(`new key: ${result.problem}`, result.detail, d.now()).catch(() => {});
  }
  invalidatePushGatewayConfig();
  return result;
}

async function rotateSteps(d: ReturnType<typeof resolve>): Promise<RotateResult> {
  const config = await d.config();
  if (config.keySource === "env") {
    return failure("env_key", "The key is set in the server's environment (PUSH_GATEWAY_KEY); change it there.");
  }
  if (!config.key) return failure("no_key", "This server has no key yet. Register first.");
  const res = await postJson(d.fetchImpl, `${config.url}/v1/installs/rotate`, {}, GATEWAY_TIMEOUT_MS, config.key);
  if (!res) return failure("unreachable", "The push gateway can't be reached.");
  if (res.status === 404) return failure("closed", "This push gateway doesn't hand out new keys. Ask its operator.");
  if (res.status !== 200) return refused(res.status, res.json, "register");
  const key = text(res.json?.key);
  if (!key) return failure("bad_answer", "The push gateway's answer wasn't understood.");
  try {
    await d.store.saveKey(null, key, d.now());
  } catch {
    return failure("no_secret_key", "The new key couldn't be stored: TOTP_ENCRYPTION_KEY isn't set on this server.");
  }
  return { ok: true };
}

/** Push is on and there is no key to send with: registering would help. */
export function needsRegistration(config: PushGatewayConfig): boolean {
  return config.enabled && !config.key && !config.storedKeyUnreadable;
}

/** Register when push is on and no key is stored. Returns null when nothing was needed. */
export async function ensureRegistered(deps: RegistrationDeps = {}): Promise<RegistrationResult | null> {
  const config = await (deps.config ?? (() => pushGatewayConfig()))();
  if (!needsRegistration(config)) return null;
  return registerInstall({ ...deps, config: async () => config });
}

let startScheduled = false;

/**
 * Once per process, a while after start-up: register if push is on and there is no key
 * (D7b: the installer sets PUSH_GATEWAY_ENABLED=true and the server registers itself once its
 * address answers). Returns false when it was already scheduled.
 */
export function registerOnStart(
  opts: { delayMs?: number; setTimer?: (fn: () => void, ms: number) => void; run?: () => Promise<unknown> } = {},
): boolean {
  if (startScheduled) return false;
  startScheduled = true;
  const run = opts.run ?? (() => ensureRegistered());
  const fire = () => {
    void run().catch(() => {});
  };
  const delay = opts.delayMs ?? REGISTER_ON_START_DELAY_MS;
  if (opts.setTimer) opts.setTimer(fire, delay);
  else setTimeout(fire, delay).unref?.();
  return true;
}

/** Tests: allow registerOnStart to schedule again. */
export function resetRegisterOnStartForTests(): void {
  startScheduled = false;
}
