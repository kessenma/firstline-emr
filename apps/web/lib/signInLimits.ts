// apps/web/lib/signInLimits.ts
// One limit on tries for every check of a password or a second step: web,
// phone and admin sign-in, the authenticator code, recovery codes, the
// signed-in password checks (password change, new backup codes, removing the
// authenticator) and the emailed codes (forgot password, invitation). Kept in
// Postgres (table sign_in_limits), so a restart or a second server process
// sees the same count.
//
// The rule, per account:
// - SIGN_IN_FREE_TRIES wrong tries in a row (default 10) go without waiting.
// - After that, every wrong try makes the next one wait: 30 seconds, then
//   twice as long each time, at most SIGN_IN_MAX_WAIT_MINUTES (default 60).
// - After SIGN_IN_LOCK_AFTER wrong tries in a row (default 100, never more)
//   the account is locked until an administrator clears it (Password & 2FA
//   Reset) or the password is reset.
// - A finished sign-in (or a right second step) clears the count.
// While an account waits or is locked, a password try is answered exactly like
// a wrong password, after the same work, so the answer doesn't tell that the
// account is waiting or locked. Passkeys are not counted: a passkey can't be
// guessed, so a passkey sign-in still works while password tries wait.
//
// Emailed codes are counted per email address the same way, but are never
// locked for good (they are the way back in). Client addresses are counted
// only when SIGN_IN_ADDRESS_TRIES is set: that many wrong tries from one
// address within an hour make it wait until the hour is over. The address is
// the last X-Forwarded-For entry, the one the server's own proxy wrote.
//
// A try is counted when it starts (startSignInTry) and given back when it
// turns out right, so tries sent all at once can't slip past the count.
//
// Also here: second-step proofs and authenticator codes are accepted once
// (useSecondStepProofOnce, useAuthenticatorStepOnce).
import { createHmac } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db/connection";
import { signInLimits } from "@/db/schema/signInLimits";
import { totpCodeStep } from "@/lib/totp";
import { SECOND_STEP_TOKEN_MAX_AGE_SECONDS, type SecondStepProof } from "@/lib/secondStepToken";

// ---------------------------------------------------------------- settings

export interface SignInLimitSettings {
  /** Wrong tries in a row that go without waiting. */
  freeTries: number;
  /** Longest wait between two tries once waits have started. */
  maxWaitMinutes: number;
  /** Wrong tries in a row after which the account is locked (at most 100). */
  lockAfter: number;
  /** Wrong tries per client address and hour; 0 = addresses are not counted. */
  addressTries: number;
}

export const SIGN_IN_LIMIT_DEFAULTS: SignInLimitSettings = {
  freeTries: 10,
  maxWaitMinutes: 60,
  lockAfter: 100,
  addressTries: 0,
};

/** NIST SP 800-63B: no more than 100 wrong tries in a row on one account. */
export const MOST_TRIES_BEFORE_LOCK = 100;
const FIRST_WAIT_MS = 30 * 1000;
const ADDRESS_WINDOW_MS = 60 * 60 * 1000;
const ACCOUNT_FORGET_MS = 30 * 24 * 60 * 60 * 1000;
const CODE_FORGET_MS = 24 * 60 * 60 * 1000;
/** `blocked_until` of a locked account: until someone clears it. */
export const LOCKED_UNTIL = new Date(Date.UTC(9999, 11, 31));

function wholeNumber(raw: string | undefined, fallback: number, min: number, max: number): number {
  const text = (raw ?? "").trim();
  if (!/^\d+$/.test(text)) return fallback;
  return Math.min(max, Math.max(min, Number(text)));
}

/** The numbers, read on every call so a changed setting needs no new code. */
export function signInLimitSettings(): SignInLimitSettings {
  const freeTries = wholeNumber(
    process.env.SIGN_IN_FREE_TRIES,
    SIGN_IN_LIMIT_DEFAULTS.freeTries,
    1,
    MOST_TRIES_BEFORE_LOCK - 1,
  );
  return {
    freeTries,
    maxWaitMinutes: wholeNumber(
      process.env.SIGN_IN_MAX_WAIT_MINUTES,
      SIGN_IN_LIMIT_DEFAULTS.maxWaitMinutes,
      1,
      24 * 60,
    ),
    lockAfter: wholeNumber(
      process.env.SIGN_IN_LOCK_AFTER,
      SIGN_IN_LIMIT_DEFAULTS.lockAfter,
      freeTries + 1,
      MOST_TRIES_BEFORE_LOCK,
    ),
    addressTries: wholeNumber(
      process.env.SIGN_IN_ADDRESS_TRIES,
      SIGN_IN_LIMIT_DEFAULTS.addressTries,
      0,
      1_000_000,
    ),
  };
}

// ------------------------------------------------------------- the counting

export type LimitKind = "account" | "address" | "reset-code" | "invite-code";
type UsedKind = "used-code" | "used-proof";

export interface LimitState {
  failures: number;
  blockedUntil: Date | null;
  windowStartedAt: Date | null;
  lastFailureAt: Date | null;
  expiresAt: Date;
}

export interface LimitTarget {
  id: string;
  kind: LimitKind;
}

/** What is stored, as of `now`: a row past its expiry counts as nothing. */
export function currentState(row: LimitState | null | undefined, now: Date): LimitState {
  if (!row || row.expiresAt.getTime() <= now.getTime()) {
    return { failures: 0, blockedUntil: null, windowStartedAt: null, lastFailureAt: null, expiresAt: now };
  }
  return row;
}

export function isBlocked(state: LimitState, now: Date): boolean {
  return !!state.blockedUntil && state.blockedUntil.getTime() > now.getTime();
}

/**
 * How long the next try waits after `failures` wrong tries in a row: null for
 * none, Infinity for locked.
 */
export function waitAfter(failures: number, s: SignInLimitSettings, canLock = true): number | null {
  if (canLock && failures >= s.lockAfter) return Infinity;
  if (failures < s.freeTries) return null;
  const doubled = FIRST_WAIT_MS * 2 ** Math.min(failures - s.freeTries, 30);
  return Math.min(doubled, s.maxWaitMinutes * 60 * 1000);
}

/** The state after one more wrong try. */
export function afterFailure(
  kind: LimitKind,
  before: LimitState,
  now: Date,
  s: SignInLimitSettings,
): LimitState {
  const at = now.getTime();
  if (kind === "address") {
    const start =
      before.windowStartedAt && at - before.windowStartedAt.getTime() < ADDRESS_WINDOW_MS
        ? before.windowStartedAt
        : now;
    const failures = (start === before.windowStartedAt ? before.failures : 0) + 1;
    const end = new Date(start.getTime() + ADDRESS_WINDOW_MS);
    return {
      failures,
      blockedUntil: s.addressTries > 0 && failures >= s.addressTries ? end : null,
      windowStartedAt: start,
      lastFailureAt: now,
      expiresAt: end,
    };
  }
  const failures = before.failures + 1;
  const wait = waitAfter(failures, s, kind === "account");
  const forget = kind === "account" ? ACCOUNT_FORGET_MS : CODE_FORGET_MS;
  if (wait === Infinity) {
    return { failures, blockedUntil: LOCKED_UNTIL, windowStartedAt: null, lastFailureAt: now, expiresAt: LOCKED_UNTIL };
  }
  return {
    failures,
    blockedUntil: wait === null ? null : new Date(at + wait),
    windowStartedAt: null,
    lastFailureAt: now,
    expiresAt: new Date(at + forget),
  };
}

/**
 * The state after a counted try turned out right (or wasn't a guess): one
 * try fewer, and no wait that this try started.
 */
export function afterGivingBack(kind: LimitKind, before: LimitState, s: SignInLimitSettings): LimitState {
  const failures = Math.max(0, before.failures - 1);
  const stillBlocked =
    kind === "address"
      ? s.addressTries > 0 && failures >= s.addressTries
      : kind === "account" && before.blockedUntil?.getTime() === LOCKED_UNTIL.getTime() && failures >= s.lockAfter;
  return { ...before, failures, blockedUntil: stillBlocked ? before.blockedUntil : null };
}

// ------------------------------------------------------------------ storage

export interface ClaimResult {
  allowed: boolean;
  /** When blocked: until when (LOCKED_UNTIL for a locked account). */
  blockedUntil: Date | null;
}

/** Where the counts live. Postgres on a server; tests may use the memory one. */
export interface SignInLimitStore {
  /** Counts a try on every target unless one of them is blocked. */
  claim(targets: LimitTarget[], now: Date, s: SignInLimitSettings): Promise<ClaimResult>;
  giveBack(targets: LimitTarget[], now: Date, s: SignInLimitSettings): Promise<void>;
  clear(ids: string[]): Promise<void>;
  read(id: string, now: Date): Promise<LimitState>;
  /** True the first time `id` is marked before `expiresAt`; false after that. */
  markOnce(id: string, kind: UsedKind, expiresAt: Date, now: Date): Promise<boolean>;
  /** Removes rows past their expiry. */
  sweep(now: Date): Promise<void>;
}

function rowToState(row: {
  failures: number;
  blockedUntil: Date | null;
  windowStartedAt: Date | null;
  lastFailureAt: Date | null;
  expiresAt: Date;
}): LimitState {
  return {
    failures: row.failures,
    blockedUntil: row.blockedUntil,
    windowStartedAt: row.windowStartedAt,
    lastFailureAt: row.lastFailureAt,
    expiresAt: row.expiresAt,
  };
}

function latestBlock(states: LimitState[], now: Date): Date | null {
  let until: Date | null = null;
  for (const st of states) {
    if (isBlocked(st, now) && (!until || st.blockedUntil!.getTime() > until.getTime())) {
      until = st.blockedUntil;
    }
  }
  return until;
}

const postgresStore: SignInLimitStore = {
  async claim(targets, now, s) {
    if (targets.length === 0) return { allowed: true, blockedUntil: null };
    const sorted = [...targets].sort((a, b) => a.id.localeCompare(b.id));
    return db.transaction(async (tx) => {
      // A row for every target, so each can be locked for this transaction.
      await tx
        .insert(signInLimits)
        .values(sorted.map((t) => ({ id: t.id, kind: t.kind, failures: 0, expiresAt: now })))
        .onConflictDoNothing();
      const rows = await tx
        .select()
        .from(signInLimits)
        .where(inArray(signInLimits.id, sorted.map((t) => t.id)))
        .orderBy(signInLimits.id)
        .for("update");
      const byId = new Map(rows.map((r) => [r.id, currentState(rowToState(r), now)]));
      const states = sorted.map((t) => byId.get(t.id) ?? currentState(null, now));
      const blockedUntil = latestBlock(states, now);
      if (blockedUntil) return { allowed: false, blockedUntil };
      for (const [i, t] of sorted.entries()) {
        const next = afterFailure(t.kind, states[i], now, s);
        await tx
          .update(signInLimits)
          .set({ ...next, kind: t.kind, updatedAt: now })
          .where(eq(signInLimits.id, t.id));
      }
      return { allowed: true, blockedUntil: null };
    });
  },

  async giveBack(targets, now, s) {
    if (targets.length === 0) return;
    const sorted = [...targets].sort((a, b) => a.id.localeCompare(b.id));
    await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(signInLimits)
        .where(inArray(signInLimits.id, sorted.map((t) => t.id)))
        .orderBy(signInLimits.id)
        .for("update");
      for (const row of rows) {
        const state = currentState(rowToState(row), now);
        if (state.failures === 0) continue;
        const kind = sorted.find((t) => t.id === row.id)!.kind;
        const next = afterGivingBack(kind, state, s);
        await tx
          .update(signInLimits)
          .set({ failures: next.failures, blockedUntil: next.blockedUntil, updatedAt: now })
          .where(eq(signInLimits.id, row.id));
      }
    });
  },

  async clear(ids) {
    if (ids.length === 0) return;
    await db.delete(signInLimits).where(inArray(signInLimits.id, ids));
  },

  async read(id, now) {
    const [row] = await db.select().from(signInLimits).where(eq(signInLimits.id, id)).limit(1);
    return currentState(row ? rowToState(row) : null, now);
  },

  async markOnce(id, kind, expiresAt, now) {
    const result = await db.execute(sql`
      insert into sign_in_limits (id, kind, failures, expires_at, updated_at)
      values (${id}, ${kind}, 0, ${expiresAt.toISOString()}, ${now.toISOString()})
      on conflict (id) do update
        set expires_at = excluded.expires_at, updated_at = excluded.updated_at
        where sign_in_limits.expires_at <= ${now.toISOString()}
      returning id`);
    return (result as unknown as { rows: unknown[] }).rows.length > 0;
  },

  async sweep(now) {
    await db.execute(sql`
      delete from sign_in_limits
      where id in (
        select id from sign_in_limits where expires_at <= ${now.toISOString()} limit 500
      )`);
  },
};

/** The same rules over a Map, for tests. */
export function memorySignInLimitStore(): SignInLimitStore & {
  rows: Map<string, LimitState & { kind: string }>;
} {
  const rows = new Map<string, LimitState & { kind: string }>();
  return {
    rows,
    async claim(targets, now, s) {
      const states = targets.map((t) => currentState(rows.get(t.id), now));
      const blockedUntil = latestBlock(states, now);
      if (blockedUntil) return { allowed: false, blockedUntil };
      targets.forEach((t, i) => rows.set(t.id, { ...afterFailure(t.kind, states[i], now, s), kind: t.kind }));
      return { allowed: true, blockedUntil: null };
    },
    async giveBack(targets, now, s) {
      for (const t of targets) {
        const state = currentState(rows.get(t.id), now);
        if (state.failures === 0) continue;
        rows.set(t.id, { ...afterGivingBack(t.kind, state, s), kind: t.kind });
      }
    },
    async clear(ids) {
      for (const id of ids) rows.delete(id);
    },
    async read(id, now) {
      return currentState(rows.get(id), now);
    },
    async markOnce(id, kind, expiresAt, now) {
      const row = rows.get(id);
      if (row && row.expiresAt.getTime() > now.getTime()) return false;
      rows.set(id, { ...currentState(null, now), expiresAt, kind });
      return true;
    },
    async sweep(now) {
      for (const [id, row] of rows) if (row.expiresAt.getTime() <= now.getTime()) rows.delete(id);
    },
  };
}

let storeInUse: SignInLimitStore | null = null;

/** Tests only: count in `store` instead of Postgres (null: back to Postgres). */
export function _useSignInLimitStore(store: SignInLimitStore | null): void {
  if (process.env.NODE_ENV === "production") {
    throw new Error("The sign-in limit store can't be replaced on a production server");
  }
  storeInUse = store;
}

function store(): SignInLimitStore {
  return storeInUse ?? postgresStore;
}

// Expired rows go at most once a minute per process (either way: a clock set
// back does not hold off the next sweep).
const SWEEP_EVERY_MS = 60 * 1000;
let lastSweep = 0;
async function sweepNow(now: Date): Promise<void> {
  if (Math.abs(now.getTime() - lastSweep) < SWEEP_EVERY_MS) return;
  lastSweep = now.getTime();
  try {
    await store().sweep(now);
  } catch (error) {
    console.error("[sign-in limits] removing expired rows failed:", error instanceof Error ? error.name : "unknown");
  }
}

// ------------------------------------------------------------------- keys

function hashed(kind: string, value: string): string {
  const key = process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET || "sign-in-limits";
  return createHmac("sha256", key).update(`${kind}:${value}`).digest("hex");
}

const accountId = (userId: string) => `account:${userId}`;
const normEmail = (email: string) => email.trim().toLowerCase();

/**
 * The client address to count, when addresses are counted: the last
 * X-Forwarded-For entry (written by the server's own proxy), else X-Real-IP.
 * Null when SIGN_IN_ADDRESS_TRIES is 0 or no address is known.
 */
export function signInAddress(
  headers: { get(name: string): string | null } | Record<string, unknown> | null | undefined,
): string | null {
  if (signInLimitSettings().addressTries === 0 || !headers) return null;
  const get = (name: string): string | null => {
    if (typeof (headers as { get?: unknown }).get === "function") {
      return (headers as { get(name: string): string | null }).get(name);
    }
    const value = (headers as Record<string, unknown>)[name];
    return typeof value === "string" ? value : Array.isArray(value) ? value.join(",") : null;
  };
  const forwarded = (get("x-forwarded-for") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const address = forwarded.at(-1) ?? get("x-real-ip")?.trim() ?? "";
  return address ? address.slice(0, 100) : null;
}

// ---------------------------------------------------------------- the API

export interface SignInTry {
  /** False: the account (or address) is waiting or locked. Answer like a wrong try. */
  readonly allowed: boolean;
  readonly account: string | null;
  /** When not allowed: until when; LOCKED_UNTIL for a locked account. */
  readonly blockedUntil: Date | null;
  readonly targets: readonly LimitTarget[];
}

/**
 * Starts one try of a password or code: counts it, unless the account (or
 * the client address, or the email for an emailed code) is waiting or locked.
 * End every try with noteSignIn.
 */
export async function startSignInTry(
  input: {
    /** The account being checked, when there is one. */
    account?: string | null;
    /** From signInAddress(); ignored when null. */
    address?: string | null;
    /** An emailed code: counted per email address instead of per account. */
    emailedCode?: { kind: "reset-code" | "invite-code"; email: string };
  },
  now = new Date(),
): Promise<SignInTry> {
  const targets: LimitTarget[] = [];
  if (input.account) targets.push({ id: accountId(input.account), kind: "account" });
  if (input.emailedCode) {
    const { kind, email } = input.emailedCode;
    targets.push({ id: `${kind}:${hashed(kind, normEmail(email))}`, kind });
  }
  if (input.address) {
    targets.push({ id: `address:${hashed("address", input.address)}`, kind: "address" });
  }
  await sweepNow(now);
  const result = await store().claim(targets, now, signInLimitSettings());
  return {
    allowed: result.allowed,
    account: input.account ?? null,
    blockedUntil: result.blockedUntil,
    targets,
  };
}

/** A check that counts nothing (a passkey or a second-step proof), noted all the same. */
export function uncountedTry(account: string | null): SignInTry {
  return { allowed: true, account, blockedUntil: null, targets: [] };
}

/**
 * - success: the person is in (or proved the second step): the count of the
 *   account and of the emailed code is cleared, the address gets its try back.
 * - next-step: the password was right and a second step follows: the try is
 *   given back, the count stays.
 * - not-checked: the server could not check (a setup problem, not a guess):
 *   the try is given back.
 * - refused: the password was right, but this door doesn't let the account in
 *   (admin sign-in for someone who is not an administrator): given back.
 * - failure: wrong; the try stays counted.
 */
export type SignInOutcome = "success" | "next-step" | "not-checked" | "refused" | "failure";

export interface SignInNote {
  /** Which door: web, phone, admin sign-in, a signed-in check, an emailed code. */
  path: "web" | "phone" | "admin" | "account" | "admin-tool" | "password-reset" | "invitation";
  factor: "password" | "authenticator" | "recovery-code" | "passkey-or-proof" | "emailed-code";
}

/**
 * Every path that checks a password or a second step reports how it ended
 * here, once per try. Today the result feeds the limits on tries only.
 */
export async function noteSignIn(
  attempt: SignInTry,
  outcome: SignInOutcome,
  note: SignInNote,
  now = new Date(),
): Promise<void> {
  void note;
  if (!attempt.allowed || outcome === "failure") return;
  const s = signInLimitSettings();
  const addresses = attempt.targets.filter((t) => t.kind === "address");
  if (outcome === "success") {
    const cleared = attempt.targets.filter((t) => t.kind !== "address").map((t) => t.id);
    if (attempt.account) cleared.push(accountId(attempt.account));
    await store().clear([...new Set(cleared)]);
    await store().giveBack(addresses, now, s);
    return;
  }
  await store().giveBack(attempt.targets as LimitTarget[], now, s);
}

/** How an account stands, for the administrator's view. */
export interface SignInLimitView {
  failures: number;
  /** ISO time until which password and code tries wait, or null. */
  waitUntil: string | null;
  locked: boolean;
}

export async function signInLimitOf(userId: string, now = new Date()): Promise<SignInLimitView> {
  const state = await store().read(accountId(userId), now);
  const locked = state.blockedUntil?.getTime() === LOCKED_UNTIL.getTime();
  return {
    failures: state.failures,
    waitUntil: !locked && isBlocked(state, now) ? state.blockedUntil!.toISOString() : null,
    locked,
  };
}

/** An administrator cleared the lock, or the password was reset. */
export async function clearSignInLimit(userId: string): Promise<void> {
  await store().clear([accountId(userId)]);
}

/**
 * An authenticator code is accepted once: true the first time the account
 * uses the code of `step` (the 30-second step it matched), false after.
 */
export async function useAuthenticatorStepOnce(
  userId: string,
  step: number,
  now = new Date(),
): Promise<boolean> {
  // The code of a step is accepted until the end of the following step.
  const expiresAt = new Date((step + 2) * 30 * 1000);
  return store().markOnce(`used-code:${userId}:${step}`, "used-code", expiresAt, now);
}

/**
 * Whether `code` is a current code of the account's authenticator that the
 * account has not used yet; a right code is used up by this call. Throws
 * when the stored secret can't be decrypted (lib/totp.ts).
 */
export async function authenticatorCodeAccepted(
  userId: string,
  credential: { encryptedSecret: string; encryptionIv: string; encryptionTag: string },
  code: string,
  now = new Date(),
): Promise<boolean> {
  const step = totpCodeStep(
    credential.encryptedSecret,
    credential.encryptionIv,
    credential.encryptionTag,
    code,
    now.getTime(),
  );
  if (step === null) return false;
  return useAuthenticatorStepOnce(userId, step, now);
}

/** A second-step proof (lib/secondStepToken.ts) is accepted once. */
export async function useSecondStepProofOnce(
  token: string,
  proof: SecondStepProof,
  now = new Date(),
): Promise<boolean> {
  const expiresAt = new Date((proof.issuedAt + SECOND_STEP_TOKEN_MAX_AGE_SECONDS + 60) * 1000);
  return store().markOnce(`used-proof:${hashed("proof", token)}`, "used-proof", expiresAt, now);
}

function minutesUntil(until: Date | null, now: Date): number {
  if (!until) return 1;
  return Math.max(1, Math.ceil((until.getTime() - now.getTime()) / 60000));
}

/**
 * The answer for a try that has to wait, where the person has already shown
 * who they are (a second step after the right password, a signed-in check) or
 * where the answer is the same for every address (emailed codes).
 */
export function tooManyTriesMessage(
  attempt: SignInTry,
  what: "codes" | "passwords",
  now = new Date(),
): string {
  if (attempt.blockedUntil?.getTime() === LOCKED_UNTIL.getTime()) {
    return `Too many wrong ${what}. Ask an administrator to clear the sign-in lock.`;
  }
  const minutes = minutesUntil(attempt.blockedUntil, now);
  return `Too many wrong ${what}. Wait ${minutes} minute${minutes === 1 ? "" : "s"}, then try again.`;
}
