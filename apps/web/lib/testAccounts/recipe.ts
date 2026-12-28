// apps/web/lib/testAccounts/recipe.ts
//
// What a create request asks for, checked and turned into a plan. No database here: names of
// specialties are checked by create.ts against the server's catalogue.
//
// Refusals answer 400 with one sentence. Nothing a request sends is trusted for more than its
// shape: the label's form, the number of accounts, the time to live and each account's fields.

import {
  KEPT_ADMIN_REASON,
  TEST_ACCOUNT_EMAIL_DOMAIN,
  TEST_ACCOUNT_FIRST_NAME,
  TEST_ACCOUNT_KINDS,
  TEST_ACCOUNT_LIMITS,
  TEST_MISSION_SHAPES,
  isTestAccountLabel,
  ttlProblem,
  type TestAccountKind,
  type TestAccountState,
  type TestMissionShape,
} from "@firstline/shared/test-accounts";

export interface PlannedAccount {
  kind: TestAccountKind;
  admin: boolean;
  state: TestAccountState;
  /** Names asked for; empty when a slot is used or the kind holds none. */
  specialties: string[];
  /** 1, 2, 3…: the n-th specialty the server offers; null when names were given. */
  specialtySlot: number | null;
  email: string;
  firstName: string;
  lastName: string;
}

export interface CreatePlan {
  /** Null: the server makes one up. */
  label: string | null;
  ttlSeconds: number;
  /** A kept set: no end of its own (ttlSeconds is not used then). */
  keep: boolean;
  accounts: Omit<PlannedAccount, "email" | "lastName">[];
  patients: boolean;
  /** A made-up My cases mission with its own patients (missionShape.ts); null for none. */
  missionShape?: TestMissionShape | null;
}

export type PlanResult = { ok: true; plan: CreatePlan } | { ok: false; error: string };

const refuse = (error: string): PlanResult => ({ ok: false, error });
const KEYS = new Set(["label", "ttlSeconds", "accounts", "patients", "keep", "keepAdmin", "missionShape"]);
const ACCOUNT_KEYS = new Set(["kind", "admin", "state", "specialties", "specialtySlot"]);

/** Longest specialty name and most names on one account that a request may carry. */
const SPECIALTY_NAME_MAX = 120;
const SPECIALTIES_MAX = 5;

export function planFromRequest(body: unknown): PlanResult {
  if (!body || typeof body !== "object" || Array.isArray(body)) return refuse("Send a JSON object.");
  const b = body as Record<string, unknown>;
  const unknown = Object.keys(b).filter((k) => !KEYS.has(k));
  if (unknown.length) return refuse(`Unknown field: ${unknown.join(", ")}.`);

  if (b.label !== undefined && !isTestAccountLabel(b.label)) {
    return refuse(`A label is up to ${TEST_ACCOUNT_LIMITS.labelMax} lower-case letters, digits and dashes.`);
  }
  if (b.keep !== undefined && typeof b.keep !== "boolean") return refuse("keep is true or false.");
  if (b.keepAdmin !== undefined && typeof b.keepAdmin !== "boolean") return refuse("keepAdmin is true or false.");
  const keep = b.keep === true;
  if (keep && b.ttlSeconds !== undefined) return refuse("A kept set has no time to live: send keep or ttlSeconds, not both.");
  const ttlSeconds = b.ttlSeconds === undefined ? TEST_ACCOUNT_LIMITS.ttlDefaultSeconds : b.ttlSeconds;
  const ttl = ttlProblem(ttlSeconds);
  if (ttl) return refuse(ttl);
  if (b.patients !== undefined && typeof b.patients !== "boolean") return refuse("patients is true or false.");
  if (b.missionShape !== undefined && !(TEST_MISSION_SHAPES as readonly unknown[]).includes(b.missionShape)) {
    return refuse(`missionShape is one of: ${TEST_MISSION_SHAPES.join(", ")}.`);
  }
  const missionShape = (b.missionShape as TestMissionShape | undefined) ?? null;
  // A mission's patients are made-up patients of the set: asking for one asks for them.
  const patients = b.patients === true || missionShape !== null;

  if (!Array.isArray(b.accounts) || b.accounts.length === 0) return refuse("Ask for at least one account.");
  if (b.accounts.length > TEST_ACCOUNT_LIMITS.perSet) {
    return refuse(`A set holds ${TEST_ACCOUNT_LIMITS.perSet} accounts at most.`);
  }

  const accounts: CreatePlan["accounts"] = [];
  for (const raw of b.accounts) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return refuse("Each account is an object.");
    const a = raw as Record<string, unknown>;
    const extra = Object.keys(a).filter((k) => !ACCOUNT_KEYS.has(k));
    if (extra.length) return refuse(`Unknown account field: ${extra.join(", ")}.`);
    if (!(TEST_ACCOUNT_KINDS as readonly unknown[]).includes(a.kind)) {
      return refuse(`An account's kind is one of: ${TEST_ACCOUNT_KINDS.join(", ")}.`);
    }
    const kind = a.kind as TestAccountKind;
    if (a.admin !== undefined && typeof a.admin !== "boolean") return refuse("admin is true or false.");
    if (a.state !== undefined && a.state !== "approved" && a.state !== "pending") {
      return refuse("An account's state is approved or pending.");
    }
    const state: TestAccountState = a.state === "pending" ? "pending" : "approved";
    if (a.admin === true && state === "pending") return refuse("An account waiting for approval can't be an admin.");

    let specialties: string[] = [];
    let specialtySlot: number | null = null;
    if (a.specialties !== undefined) {
      if (
        !Array.isArray(a.specialties) ||
        a.specialties.length > SPECIALTIES_MAX ||
        a.specialties.some((s) => typeof s !== "string" || !s.trim() || s.length > SPECIALTY_NAME_MAX)
      ) {
        return refuse(`specialties is a list of up to ${SPECIALTIES_MAX} names.`);
      }
      specialties = (a.specialties as string[]).map((s) => s.trim());
    }
    if (a.specialtySlot !== undefined) {
      if (typeof a.specialtySlot !== "number" || !Number.isInteger(a.specialtySlot) || a.specialtySlot < 1 || a.specialtySlot > 8) {
        return refuse("specialtySlot is a whole number from 1 to 8.");
      }
      if (specialties.length) return refuse("Give an account specialties or a specialtySlot, not both.");
      specialtySlot = a.specialtySlot;
    }
    if (kind !== "clinician" && (specialties.length || specialtySlot !== null)) {
      return refuse("Only a clinician account holds specialties.");
    }
    if (kind === "clinician" && !specialties.length && specialtySlot === null) specialtySlot = 1;

    accounts.push({ kind, admin: a.admin === true, state, specialties, specialtySlot, firstName: TEST_ACCOUNT_FIRST_NAME });
  }

  if (patients && !accounts.some((a) => a.state === "approved")) {
    return refuse("Patients need at least one approved account in the set.");
  }
  // A kept admin is made only when the request says so by name; the word alone means nothing.
  const keptAdmin = keep && accounts.some((a) => a.admin);
  if (keptAdmin && b.keepAdmin !== true) return refuse(`${KEPT_ADMIN_REASON} Add --keep-admin to make one.`);
  if (b.keepAdmin === true && !keptAdmin) return refuse("keepAdmin goes with keep and an admin account.");
  return {
    ok: true,
    plan: { label: (b.label as string | undefined) ?? null, ttlSeconds: ttlSeconds as number, keep, accounts, patients, missionShape },
  };
}

/** What a role is called in an e-mail and a name: admin1, clinician2, triage1, pending1. */
function roleWord(a: { kind: TestAccountKind; admin: boolean; state: TestAccountState }): string {
  if (a.state === "pending") return "pending";
  if (a.admin) return "admin";
  return a.kind;
}

/**
 * E-mails and names for a plan's accounts under a label. An admin looking at any list of people
 * sees "Test Clinician 2 (label)" and an address that can't exist.
 */
export function nameAccounts(label: string, accounts: CreatePlan["accounts"]): PlannedAccount[] {
  const seen = new Map<string, number>();
  return accounts.map((a) => {
    const word = roleWord(a);
    const n = (seen.get(word) ?? 0) + 1;
    seen.set(word, n);
    const title = word.charAt(0).toUpperCase() + word.slice(1);
    return {
      ...a,
      email: `${label}.${word}${n}@${TEST_ACCOUNT_EMAIL_DOMAIN}`,
      lastName: `${title} ${n} (${label})`,
    };
  });
}

/** Unambiguous letters and digits (no 0, O, 1, l, I). */
const PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyz" + "ABCDEFGHJKMNPQRSTUVWXYZ" + "23456789";

/** A generated password: 20 characters, about 115 bits. `pick(n)` answers a whole number below n. */
export function generatePassword(pick: (below: number) => number, length = 20): string {
  let out = "";
  for (let i = 0; i < length; i++) out += PASSWORD_ALPHABET[pick(PASSWORD_ALPHABET.length)];
  return out;
}

/** A made-up label for a set that was given none: "t-" and six letters or digits. */
export function generateLabel(pick: (below: number) => number): string {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  let out = "t-";
  for (let i = 0; i < 6; i++) out += letters[pick(letters.length)];
  return out;
}
