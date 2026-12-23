// packages/shared/src/test-accounts/rules.ts
// Temporary test accounts (`firstline test-accounts`): the names, limits and shapes the CLI and
// the server share. A test account is an ordinary account with a time to live, made only on a
// server whose operator switched the feature on (apps/web/lib/testAccounts/switch.ts).
//
// Docs: https://docs.firstline.care/command-line/test-accounts/

/** The routes. With the feature off they answer like any address that has no route. */
export const TEST_ACCOUNTS_PATH = "/api/cli/test-accounts";
export const TEST_ACCOUNTS_REMOVE_PATH = `${TEST_ACCOUNTS_PATH}/remove`;

/**
 * Every test account's e-mail ends in this. `.invalid` can never receive mail (RFC 2606), so
 * nobody's real address looks like one, and an admin sees at a glance what the account is.
 */
export const TEST_ACCOUNT_EMAIL_DOMAIN = "testaccount.invalid";
/** First name of every test account, so lists of people show what it is. */
export const TEST_ACCOUNT_FIRST_NAME = "Test";
/** Family name of every made-up patient of a set. */
export const TEST_PATIENT_LAST_NAME = "Testpatient";

export function isTestAccountEmail(email: string | null | undefined): boolean {
  return typeof email === "string" && email.trim().toLowerCase().endsWith(`@${TEST_ACCOUNT_EMAIL_DOMAIN}`);
}

// ── Limits ──

export const TEST_ACCOUNT_LIMITS = {
  /** Accounts in one set. */
  perSet: 30,
  /** Test accounts on a server at one time, expired ones not yet removed included. */
  perServer: 200,
  /** Sets made per 10 minutes on a server. */
  createsPerWindow: 30,
  windowSeconds: 600,
  /** Shortest, default and longest time to live, in seconds. */
  ttlMinSeconds: 10,
  ttlDefaultSeconds: 2 * 3600,
  ttlMaxSeconds: 7 * 24 * 3600,
  labelMax: 24,
} as const;

/** A label: lower-case letters, digits and dashes, starting with a letter or digit. */
export function isTestAccountLabel(value: unknown): value is string {
  return typeof value === "string" && value.length <= TEST_ACCOUNT_LIMITS.labelMax && /^[a-z0-9][a-z0-9-]*$/.test(value);
}

/** "90s", "15m", "2h", "3d" → seconds; null when it isn't one of these. */
export function parseTtl(text: string): number | null {
  const m = /^(\d{1,6})\s*([smhd])$/.exec(text.trim().toLowerCase());
  if (!m) return null;
  const unit = { s: 1, m: 60, h: 3600, d: 86400 }[m[2] as "s" | "m" | "h" | "d"];
  return Number(m[1]) * unit;
}

/** Why a time to live is refused, or null when it is fine. */
export function ttlProblem(seconds: unknown): string | null {
  const { ttlMinSeconds, ttlMaxSeconds } = TEST_ACCOUNT_LIMITS;
  if (typeof seconds !== "number" || !Number.isInteger(seconds)) return "The time to live must be a whole number of seconds.";
  if (seconds < ttlMinSeconds) return `The time to live must be at least ${ttlMinSeconds} seconds.`;
  if (seconds > ttlMaxSeconds) return `The time to live can't be longer than ${ttlMaxSeconds / 86400} days.`;
  return null;
}

// ── What is asked for ──

export const TEST_ACCOUNT_KINDS = ["clinician", "triage"] as const;
export type TestAccountKind = (typeof TEST_ACCOUNT_KINDS)[number];
export type TestAccountState = "approved" | "pending";

/** One account of a set, as asked for. */
export interface TestAccountSpec {
  kind: TestAccountKind;
  /** With admin rights. Only an approved account can be an admin. */
  admin?: boolean;
  /** "pending": signed up, waiting for an admin's approval. Default "approved". */
  state?: TestAccountState;
  /** Specialty names as the server's catalogue has them (clinicians only). */
  specialties?: string[];
  /**
   * Instead of names: the n-th specialty the server offers (1, 2, 3…), so a ready-made set works
   * on any server. Clinicians given the same number share a specialty.
   */
  specialtySlot?: number;
}

export interface TestAccountsCreateRequest {
  /** Names the set; made up by the server when absent. */
  label?: string;
  ttlSeconds?: number;
  accounts: TestAccountSpec[];
  /** Also make a few made-up patients: for each clinician one chart inside and one outside its reach. */
  patients?: boolean;
}

// ── Ready-made sets ──

const clinician = (specialtySlot: number, more: Partial<TestAccountSpec> = {}): TestAccountSpec => ({
  kind: "clinician",
  specialtySlot,
  ...more,
});

/**
 * Sets by name (`--set`). `sync-rig` is what the many-phone sync rig signs in as: an admin, three
 * clinicians over two specialties (one to take access away from mid-run), a triage account and
 * one account still waiting for approval, with made-up patients.
 */
export const TEST_ACCOUNT_SETS: Readonly<Record<string, { summary: string; accounts: readonly TestAccountSpec[]; patients: boolean }>> = {
  basic: {
    summary: "One admin and one clinician",
    accounts: [{ kind: "triage", admin: true }, clinician(1)],
    patients: false,
  },
  "sync-rig": {
    summary: "An admin, three clinicians over two specialties, a triage account, one pending; with patients",
    accounts: [
      { kind: "triage", admin: true },
      clinician(1),
      clinician(2),
      clinician(1),
      { kind: "triage" },
      clinician(2, { state: "pending" }),
    ],
    patients: true,
  },
};

// ── Answers ──

/** One account of a set. `password` is present only in the answer to the create request. */
export interface TestAccountView {
  id: string;
  email: string;
  password?: string;
  firstName: string;
  lastName: string;
  kind: TestAccountKind;
  admin: boolean;
  state: TestAccountState | "denied";
  specialties: string[];
}

/** Why an account may open a chart, as the server's chart rule answers; null when it may not. */
export type TestPatientReach = string | null;

export interface TestPatientView {
  id: string;
  firstName: string;
  lastName: string;
  specialties: string[];
  /** Ids of the set's accounts on the care team. */
  careTeam: string[];
  /** Account e-mail → the chart rule's reason, or null for "may not open". Approved accounts only. */
  reach: Record<string, TestPatientReach>;
}

export interface TestAccountSetView {
  label: string;
  expiresAt: string;
  /** True once the time to live has run out: no sign-in, and `remove --expired` takes it. */
  expired: boolean;
  createdAt: string;
  /** Who made it (the admin whose key was used), when still known. */
  createdBy: string | null;
  accounts: TestAccountView[];
  /** Made-up patients of the set still there. */
  patientCount: number;
}

/** POST /api/cli/test-accounts. The only answer that carries passwords. */
export interface TestAccountsCreateResponse {
  /** The server's public address: where the accounts sign in. */
  server: string;
  label: string;
  expiresAt: string;
  accounts: TestAccountView[];
  patients: TestPatientView[];
}

/** GET /api/cli/test-accounts. */
export interface TestAccountsListResponse {
  server: string;
  sets: TestAccountSetView[];
}

/** POST /api/cli/test-accounts/remove: exactly one of the three. */
export interface TestAccountsRemoveRequest {
  label?: string;
  expired?: boolean;
  all?: boolean;
}

export interface TestAccountsRemoveResponse {
  /** Labels of the sets removed. */
  labels: string[];
  accounts: number;
  patients: number;
  /** Rows deleted or cleared per table, the accounts' and patients' own rows included. */
  rows: Record<string, number>;
  /** Stored files deleted, and those that could not be. */
  files: { deleted: number; failed: number };
}

/** The log actions (data_exchange_log.action). */
export const TEST_ACCOUNTS_LOG = { created: "test_accounts_created", removed: "test_accounts_removed" } as const;

/**
 * The scope a command-line key needs for all three routes. A set can hold an admin account, so
 * a key that only exports must not be able to make one: this is the one existing scope that is
 * never ticked by default (packages/shared/src/cli/scopes.ts).
 */
export const TEST_ACCOUNTS_SCOPE = "api-clients" as const;

/** Said by the CLI when the routes answer 404. */
export const TEST_ACCOUNTS_OFF_MESSAGE =
  "Test accounts are not switched on on this server (or it is older than the feature). " +
  "Its operator switches them on by setting ALLOW_TEST_ACCOUNTS_ON to the server's own address. " +
  "They are never available on a demo server.";
