// packages/shared/src/test-accounts/rules.ts
// Temporary test accounts (`firstline test-accounts`): the names, limits and shapes the CLI and
// the server share. A test account is an ordinary account with a time to live, made only on a
// server whose operator switched the feature on (apps/web/lib/testAccounts/switch.ts).
//
// Docs: https://docs.firstline.care/command-line/test-accounts/

import type { ImportRow } from '../my-cases/api';

/** The routes. With the feature off they answer like any address that has no route. */
export const TEST_ACCOUNTS_PATH = "/api/cli/test-accounts";
export const TEST_ACCOUNTS_REMOVE_PATH = `${TEST_ACCOUNTS_PATH}/remove`;
export const TEST_ACCOUNTS_ROTATE_PATH = `${TEST_ACCOUNTS_PATH}/rotate`;
export const TEST_ACCOUNTS_STATUS_PATH = `${TEST_ACCOUNTS_PATH}/status`;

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
  /** Kept accounts (no end) on a server at one time. A guess: enough for a few bots. */
  keptPerServer: 20,
  /** A kept or expired set nobody used for this many days counts as stale. */
  staleDays: 14,
  /** An accepted request is noted as "last used" at most this often per account. */
  useNoteSeconds: 300,
  /** A kept account's sync token lasts this long at most, so a new password ends it within the hour. */
  keptSyncTokenSeconds: 3600,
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

/** "14d", "36h" → seconds for `list --stale`; null when it isn't a number and a unit. */
export function parseAge(text: string): number | null {
  const seconds = parseTtl(text);
  return seconds !== null && seconds > 0 ? seconds : null;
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
  /** A kept set: no end of its own. Not together with ttlSeconds. */
  keep?: boolean;
  /** Needed when a kept set holds an admin account: said on purpose, never by default. */
  keepAdmin?: boolean;
  /**
   * Also make a made-up mission for My cases, with made-up cleared patients in it (patients is
   * then true). `before_arrival`: cases planned across its five days and rows to import for the
   * patients still waiting. `on_ground`: patients arriving each day so far, nothing planned.
   */
  missionShape?: TestMissionShape;
}

/** The two ways a mission's list is built (D17 of the My cases plan), as made-up missions. */
export const TEST_MISSION_SHAPES = ['before_arrival', 'on_ground'] as const;
export type TestMissionShape = (typeof TEST_MISSION_SHAPES)[number];

/** The made-up mission of a set (`missionShape`), in the create answer. */
export interface TestMissionView {
  id: string;
  name: string;
  shape: TestMissionShape;
  /** First and last mission day, YYYY-MM-DD (UTC). */
  startDate: string;
  endDate: string;
  timeZone: string;
  /** Cases planned and published (before arrival only). */
  plannedCases: number;
  /** Made-up patients of the mission, and how many of them wait for a case. */
  patients: number;
  waiting: number;
  /**
   * Before arrival: spreadsheet rows for `firstline cases import` (the waiting patients by record
   * number or by name and date of birth, and one row that matches nobody). Empty on the ground.
   */
  importRows: ImportRow[];
  /** Round 2 (absent from older servers): accounts of the set made members (all of them). */
  members?: number;
  /** Round 2: the mission's day, HH:MM in mission time. */
  dayStart?: string;
  dayEnd?: string;
  /** Round 2: made-up patients with a finished case that has start and end times. */
  finishedCases?: number;
  /** Round 2: the one room with a published team, its day and its people by name. */
  roomTeam?: { day: string; room: string; people: string[] } | null;
  /** Round 2: cleared patients with an operation and minutes planned at clearing. */
  clearingPlans?: number;
}

/** Why a kept admin needs its own word. One sentence, shown by the server and the CLI's help. */
export const KEPT_ADMIN_REASON =
  "A kept admin account is a standing admin sign-in on this server whose password sits in a file, " +
  "so it is made only when asked for by name.";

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
  /**
   * In lists only: the later of the account's last sign-in and the last request its session or
   * token was accepted for (noted every few minutes at most). Null: never used.
   */
  lastUsedAt?: string | null;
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
  /** When the set ends; null for a kept set. */
  expiresAt: string | null;
  /** A kept set has no end of its own. `remove --expired` never takes it. */
  kept: boolean;
  /** True once the time to live has run out: no sign-in, and `remove --expired` takes it. */
  expired: boolean;
  createdAt: string;
  /** Whose set it is: the admin whose key made it, by the name they had then. */
  createdBy: string | null;
  /** The name of the key that made it. A name, never a secret. */
  createdByKey: string | null;
  /** True when the asking admin made it. Other people's sets need `--others` to remove. */
  mine: boolean;
  /** The latest `lastUsedAt` of its accounts; null when none was ever used. */
  lastUsedAt: string | null;
  accounts: TestAccountView[];
  /** Made-up patients of the set still there. */
  patientCount: number;
}

/** "Amira Haddad (key rig)", "Amira Haddad", or "someone who is gone" when nothing is known. */
export function madeByText(set: Pick<TestAccountSetView, "createdBy" | "createdByKey">): string {
  const who = set.createdBy?.trim() || "someone who is gone";
  return set.createdByKey?.trim() ? `${who} (key ${set.createdByKey.trim()})` : who;
}

/**
 * Stale: a kept or expired set nobody used for `seconds` (since it was made, when it was never
 * used). A set still inside its time to live is never stale: it ends by itself.
 */
export function isStaleSet(
  set: Pick<TestAccountSetView, "kept" | "expired" | "lastUsedAt" | "createdAt">,
  now: Date,
  seconds: number = TEST_ACCOUNT_LIMITS.staleDays * 86400,
): boolean {
  if (!set.kept && !set.expired) return false;
  const since = new Date(set.lastUsedAt ?? set.createdAt).getTime();
  return now.getTime() - since >= seconds * 1000;
}

/** POST /api/cli/test-accounts. The only answer that carries passwords. */
export interface TestAccountsCreateResponse {
  /** The server's public address: where the accounts sign in. */
  server: string;
  label: string;
  /** Null for a kept set. */
  expiresAt: string | null;
  kept: boolean;
  accounts: TestAccountView[];
  patients: TestPatientView[];
  /** With `missionShape`: the made-up mission. */
  mission?: TestMissionView;
}

/** GET /api/cli/test-accounts. */
export interface TestAccountsListResponse {
  server: string;
  sets: TestAccountSetView[];
}

/**
 * POST /api/cli/test-accounts/remove: exactly one of the three. It takes the asking admin's own
 * sets. `others` widens it to sets other people made; each such removal is logged as its own
 * action (TEST_ACCOUNTS_LOG.removedOther).
 */
export interface TestAccountsRemoveRequest {
  label?: string;
  expired?: boolean;
  all?: boolean;
  others?: boolean;
}

export interface TestAccountsRemoveResponse {
  /** Labels of the sets removed. */
  labels: string[];
  /** Sets that matched but belong to someone else, left alone because `others` was not sent. */
  skipped: Array<{ label: string; madeBy: string }>;
  accounts: number;
  patients: number;
  /** Rows deleted or cleared per table, the accounts' and patients' own rows included. */
  rows: Record<string, number>;
  /** Stored files deleted, and those that could not be. */
  files: { deleted: number; failed: number };
}

/** POST /api/cli/test-accounts/rotate: new passwords for a set's accounts, old sessions ended. */
export interface TestAccountsRotateRequest {
  label: string;
  /** Only these accounts of the set; all of them when left out. */
  emails?: string[];
  /** As for remove: needed for a set someone else made. */
  others?: boolean;
}

/** The second answer that carries passwords (the first is the create answer). */
export interface TestAccountsRotateResponse {
  server: string;
  label: string;
  accounts: Array<{ id: string; email: string; password: string }>;
}

/** GET /api/cli/test-accounts/status. Answered only where the switch is on. */
export interface TestAccountsStatusResponse {
  server: string;
  on: true;
  /** The address the server compares ALLOW_TEST_ACCOUNTS_ON with: its own, as it knows it. */
  address: string;
  sets: { total: number; mine: number; kept: number; expired: number; stale: number };
  accounts: { total: number; limit: number; kept: number; keptLimit: number };
  staleAfterDays: number;
  /** The kept set that has gone unused for longest, and since when. */
  oldestUnusedKept: { label: string; since: string } | null;
  /** Signs that this server may hold more than test data. Never a refusal. */
  warnings: string[];
}

/**
 * GET /api/admin/test-accounts/overview: what the admin dashboard's Testing section shows, for
 * the phone's admin (a signed-in admin's session). Answered only where the switch is on.
 * `sets` is empty when the admin asking is a test account itself.
 */
export interface TestAccountsOverviewResponse {
  sets: TestAccountSetView[];
  status: TestAccountsStatusResponse;
  viewerIsTestAccount: boolean;
}

/** Said to admins on every page of a server with the switch on, and in the Testing section. */
export const TEST_ACCOUNTS_ON_NOTICE =
  "Test accounts are switched on for this server. Do not keep real patient records here.";

/** The log actions (data_exchange_log.action). */
export const TEST_ACCOUNTS_LOG = {
  created: "test_accounts_created",
  removed: "test_accounts_removed",
  /** A set someone else made, removed with `--others` or from the admin dashboard. */
  removedOther: "test_accounts_removed_other",
  rotated: "test_accounts_rotated",
} as const;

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
