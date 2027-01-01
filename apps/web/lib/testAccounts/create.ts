// apps/web/lib/testAccounts/create.ts
//
// Makes one set of temporary test accounts (POST /api/cli/test-accounts). Each account is an
// ordinary `users` row made the way sign-up and approval make one (settings and messages rows,
// an `admins` row for an admin, specialties through lib/specialties/assign.ts), plus its
// `test_accounts` row. A test account therefore has exactly the rights of its kind of account.
//
// Passwords are generated here, hashed like every other password, and handed back once in the
// answer. They are never logged and never stored in plain. The log row (data_exchange_log)
// holds counts and the label only.
//
// One transaction, serialised with every other create and remove by an advisory lock, so the
// ceilings hold when two requests arrive together.

import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import {
  TEST_ACCOUNTS_LOG,
  TEST_ACCOUNT_LIMITS,
  TEST_PATIENT_LAST_NAME,
  type TestAccountView,
  type TestAccountsCreateResponse,
  type TestMissionView,
  type TestPatientView,
} from "@firstline/shared/test-accounts";
import type { db as appDb } from "@/db";
import { admins, patientCareTeam, patients, testAccounts, userMessages, userSettings, users } from "@/db/schema";
import { dataExchangeLog } from "@/db/schema/dataExchange";
import { patientStatusSet } from "@/lib/patient/statusSet";
import { defaultStatusFor } from "@firstline/shared/patient";
import { assignPatientSpecialties, assignPersonSpecialties } from "@/lib/specialties/assign";
import { planMissionShape, writeMissionShape } from "./missionShape";
import { generateLabel, generatePassword, nameAccounts, type CreatePlan, type PlannedAccount } from "./recipe";

export type TestAccountsDb = typeof appDb;
type Tx = Parameters<Parameters<TestAccountsDb["transaction"]>[0]>[0];

/** Thrown inside the transaction: rolls everything back and becomes the route's answer. */
export class TestAccountsRefusal extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 409 | 429,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "TestAccountsRefusal";
  }
}

/** Every create and remove takes this lock for its transaction. */
export async function lockTestAccounts(tx: Tx): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('firstline:test_accounts'))`);
}

/** True when an admin who is a test account created this account (the admin's create-user form). */
export async function madeByTestAccount(tx: Tx, userId: string): Promise<boolean> {
  const found = await tx.execute(sql`
    SELECT 1 AS n FROM users u
      JOIN test_accounts t ON t.user_id::text = (u.admin_created_by->>'adminId')
     WHERE u.id = ${userId}::uuid`);
  return ((found as { rows?: unknown[] }).rows ?? (found as unknown as unknown[])).length > 0;
}

/**
 * Who asks: an admin, through a command-line key (the routes under /api/cli) or through their
 * session (the admin dashboard's Testing section, which has no key).
 */
/**
 * For the requests that only read (list, status): a test account, or an account one of them
 * made, may not look at the sets either. Create, remove and rotate ask the same inside their
 * own transaction. `verb` finishes the sentence: "A test account can't <verb> test accounts."
 */
export async function refuseTestAccountCaller(database: Pick<TestAccountsDb, "execute">, userId: string, verb: string): Promise<void> {
  const rows = (result: unknown) => ((result as { rows?: unknown[] }).rows ?? (result as unknown[])).length;
  if (rows(await database.execute(sql`SELECT 1 AS n FROM test_accounts WHERE user_id = ${userId}::uuid`))) {
    throw new TestAccountsRefusal(403, `A test account can't ${verb} test accounts.`);
  }
  const child = await database.execute(sql`
    SELECT 1 AS n FROM users u
      JOIN test_accounts t ON t.user_id::text = (u.admin_created_by->>'adminId')
     WHERE u.id = ${userId}::uuid`);
  if (rows(child)) throw new TestAccountsRefusal(403, `An account made by a test account can't ${verb} test accounts.`);
}

export interface Caller {
  userId: string;
  keyId: string | null;
  /** The key's name, kept with a set so it still says who made it. Never a secret. */
  keyName?: string | null;
}

/** "First Last", or null when both are empty. */
export function personName(row: { firstName: string | null; lastName: string | null }): string | null {
  return `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim() || null;
}

const rowsOf = <T>(result: unknown): T[] => ((result as { rows?: T[] }).rows ?? (result as T[])) as T[];

/** Specialties this server offers to people and to patients alike, in the catalogue's order. */
async function offeredSpecialties(tx: Tx): Promise<string[]> {
  const rows = rowsOf<{ name: string }>(
    await tx.execute(sql`
      SELECT s.name FROM specialties s JOIN specialty_fields f ON f.id = s.field_id
       WHERE s.retired_at IS NULL AND f.in_use AND s.on_patients
       ORDER BY f.sort, s.sort, s.name`),
  );
  return rows.map((r) => r.name);
}

const PATIENT_FIRST_NAMES = ["Alba", "Bruno", "Clara", "Dario", "Elsa", "Felix", "Greta", "Hugo", "Ines", "Jonas"];
/** Care-team patients are made for this many clinicians of a set at most. */
const CARE_TEAM_PATIENTS_MAX = 10;

interface MadeAccount extends PlannedAccount {
  id: string;
  held: string[];
}

interface MadePatient {
  id: string;
  firstName: string;
  lastName: string;
  specialties: string[];
  careTeam: string[];
}

export interface CreateOutcome {
  label: string;
  /** Null for a kept set. */
  expiresAt: Date | null;
  accounts: Array<MadeAccount & { password: string }>;
  patients: MadePatient[];
  /** With a mission shape: the made-up mission (its patients are not in `patients`). */
  mission?: TestMissionView;
}

/**
 * Writes the set. Throws TestAccountsRefusal for anything refused (nothing is written then).
 * `now` and `pick` are passed in so tests can fix the clock and the dice.
 */
export async function createTestAccounts(
  database: TestAccountsDb,
  caller: Caller,
  plan: CreatePlan,
  opts: { now?: Date; pick?: (below: number) => number; hashRounds?: number } = {},
): Promise<CreateOutcome> {
  const now = opts.now ?? new Date();
  const pick = opts.pick ?? ((below: number) => randomInt(below));
  const label = plan.label ?? generateLabel(pick);
  const named = nameAccounts(label, plan.accounts);
  // Hashed before the transaction opens, so the lock is held for the writes only.
  const secrets: Array<{ password: string; hash: string }> = [];
  for (let i = 0; i < named.length; i++) {
    const password = generatePassword(pick);
    secrets.push({ password, hash: await bcrypt.hash(password, opts.hashRounds ?? 10) });
  }
  const expiresAt = plan.keep ? null : new Date(now.getTime() + plan.ttlSeconds * 1000);

  return database.transaction(async (tx) => {
    await lockTestAccounts(tx);

    // Who asks: an admin's key, and never a test account's own key.
    const [owner] = await tx
      .select({ firstName: users.firstName, lastName: users.lastName, testOf: testAccounts.userId })
      .from(users)
      .leftJoin(testAccounts, eq(testAccounts.userId, users.id))
      .where(eq(users.id, caller.userId))
      .limit(1);
    if (!owner) throw new TestAccountsRefusal(403, "This key's admin no longer exists.");
    if (owner.testOf) throw new TestAccountsRefusal(403, "A test account can't make test accounts.");
    if (await madeByTestAccount(tx, caller.userId)) {
      throw new TestAccountsRefusal(403, "An account made by a test account can't make test accounts.");
    }

    // Ceilings: sets per 10 minutes, accounts on the server, one set per label.
    const windowStart = new Date(now.getTime() - TEST_ACCOUNT_LIMITS.windowSeconds * 1000);
    const recent = await tx
      .select({ at: dataExchangeLog.createdAt })
      .from(dataExchangeLog)
      .where(and(eq(dataExchangeLog.action, TEST_ACCOUNTS_LOG.created), gte(dataExchangeLog.createdAt, windowStart)));
    if (recent.length >= TEST_ACCOUNT_LIMITS.createsPerWindow) {
      const oldest = Math.min(...recent.map((r) => r.at.getTime()));
      const wait = Math.max(1, Math.ceil((oldest + TEST_ACCOUNT_LIMITS.windowSeconds * 1000 - now.getTime()) / 1000));
      throw new TestAccountsRefusal(429, "Too many sets of test accounts were made in the last 10 minutes. Try again later.", wait);
    }
    const existing = await tx.select({ label: testAccounts.label, expiresAt: testAccounts.expiresAt }).from(testAccounts);
    if (existing.length + named.length > TEST_ACCOUNT_LIMITS.perServer) {
      throw new TestAccountsRefusal(
        409,
        `This server holds ${existing.length} test accounts; ${TEST_ACCOUNT_LIMITS.perServer} is the most. Remove some first (firstline test-accounts remove --expired).`,
      );
    }
    if (plan.keep) {
      const kept = existing.filter((e) => e.expiresAt === null).length;
      if (kept + named.length > TEST_ACCOUNT_LIMITS.keptPerServer) {
        throw new TestAccountsRefusal(
          409,
          `A server holds ${TEST_ACCOUNT_LIMITS.keptPerServer} kept test accounts at most, and this one has ${kept}. ` +
            "Find the ones nobody uses (firstline test-accounts list --stale 14d) and remove them.",
        );
      }
    }
    if (existing.some((e) => e.label === label)) {
      throw new TestAccountsRefusal(409, `A set labelled "${label}" exists. Remove it first, or use another label.`);
    }
    const taken = await tx
      .select({ email: users.email })
      .from(users)
      .where(inArray(users.email, named.map((a) => a.email)));
    if (taken.length) {
      throw new TestAccountsRefusal(409, `An account for the label "${label}" is still there. Use another label.`);
    }

    // Specialties by number: the n-th the server offers.
    const offered = named.some((a) => a.specialtySlot !== null) || plan.patients ? await offeredSpecialties(tx) : [];
    const wantsFor = (a: PlannedAccount): string[] => {
      if (a.kind !== "clinician") return [];
      if (a.specialtySlot === null) return a.specialties;
      const name = offered[a.specialtySlot - 1];
      if (!name) {
        throw new TestAccountsRefusal(400, `This server offers ${offered.length} specialties; the set asks for number ${a.specialtySlot}.`);
      }
      return [name];
    };

    const made: Array<MadeAccount & { password: string }> = [];
    for (let i = 0; i < named.length; i++) {
      const a = named[i];
      const approved = a.state === "approved";
      const [row] = await tx
        .insert(users)
        .values({
          email: a.email,
          firstName: a.firstName,
          lastName: a.lastName,
          accountType: a.kind === "clinician" ? CLINICIAN : TRIAGE,
          password: secrets[i].hash,
          languages: ["English"],
          countries: [],
          authorized: approved ? true : null,
          approvalDate: approved ? now : null,
          accountConfirmed: true,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: users.id });
      const wanted = wantsFor(a);
      let held: string[] = [];
      if (wanted.length) {
        const result = await assignPersonSpecialties(tx, row.id, wanted, now);
        if (!result.ok) throw new TestAccountsRefusal(400, result.message);
        held = result.value;
      }
      await tx.insert(userSettings).values({ userId: row.id, lastView: "/" });
      await tx.insert(userMessages).values({ userId: row.id, lastReadAt: now, unreadCount: 0 });
      if (a.admin) {
        await tx.insert(admins).values({ userId: row.id, firstName: a.firstName, lastName: a.lastName, email: a.email, adminStartDate: now });
      }
      await tx.insert(testAccounts).values({
        userId: row.id,
        label,
        expiresAt,
        createdBy: caller.userId,
        createdByKey: caller.keyId,
        createdByName: personName(owner),
        createdByKeyName: caller.keyName ?? null,
        createdAt: now,
      });
      made.push({ ...a, id: row.id, held, password: secrets[i].password });
    }

    const madePatients = plan.patients ? await makePatients(tx, label, made, offered, now) : [];
    const mission = plan.missionShape ? await writeMissionShape(tx, planMissionShape(plan.missionShape, label, made, now), now) : undefined;

    await tx.insert(dataExchangeLog).values({
      action: TEST_ACCOUNTS_LOG.created,
      outcome: "succeeded",
      userId: caller.userId,
      userName: personName(owner),
      cliKeyId: caller.keyId,
      counts: {
        accounts: made.length,
        admins: made.filter((a) => a.admin).length,
        pending: made.filter((a) => a.state === "pending").length,
        patients: madePatients.length + (mission?.patients ?? 0),
        ...(mission ? { missions: 1, cases: mission.plannedCases } : {}),
        ...(plan.keep ? { kept: 1 } : { ttlSeconds: plan.ttlSeconds }),
      },
      detail: `label ${label}`,
      createdAt: now,
    });

    return { label, expiresAt, accounts: made, patients: madePatients, ...(mission ? { mission } : {}) };
  });
}

/**
 * A few made-up patients for the set: one per specialty its approved clinicians hold (inside
 * their reach by specialty), one per approved clinician with that clinician leading the care
 * team and a specialty nobody in the set holds (inside by care team only), and one that no
 * clinician of the set can open. They are recorded as created by an account of the set, which
 * is how `remove` finds them.
 */
async function makePatients(tx: Tx, label: string, accounts: MadeAccount[], offered: string[], now: Date): Promise<MadePatient[]> {
  const approved = accounts.filter((a) => a.state === "approved");
  const creator = approved.find((a) => a.admin) ?? approved[0];
  const clinicians = approved.filter((a) => a.kind === "clinician");
  const heldBySet = new Set(clinicians.flatMap((a) => a.held));
  // A specialty no clinician of the set holds, when the server offers one; else none at all.
  const outside = offered.find((name) => !heldBySet.has(name));
  const outsideList = outside ? [outside] : [];

  const wanted: Array<{ specialties: string[]; lead: MadeAccount | null; complaint: string }> = [];
  for (const name of heldBySet) wanted.push({ specialties: [name], lead: null, complaint: `Made-up patient: ${name}` });
  for (const c of clinicians.slice(0, CARE_TEAM_PATIENTS_MAX)) {
    wanted.push({ specialties: outsideList, lead: c, complaint: `Made-up patient: care team of ${c.lastName}` });
  }
  wanted.push({ specialties: outsideList, lead: null, complaint: "Made-up patient: outside every test clinician's reach" });

  // New patients start at the first value of the organization's status set (org-modules D5).
  const status = defaultStatusFor(await patientStatusSet());
  const out: MadePatient[] = [];
  for (let i = 0; i < wanted.length; i++) {
    const w = wanted[i];
    const firstName = PATIENT_FIRST_NAMES[i % PATIENT_FIRST_NAMES.length] + (i >= PATIENT_FIRST_NAMES.length ? ` ${Math.floor(i / PATIENT_FIRST_NAMES.length) + 1}` : "");
    const lastName = `${TEST_PATIENT_LAST_NAME} (${label})`;
    const [row] = await tx
      .insert(patients)
      .values({
        firstName,
        lastName,
        language: "English",
        chiefComplaint: w.complaint,
        status,
        priority: "Routine",
        hasSubmittedInfo: true,
        isPatient: true,
        careTeam: w.lead
          ? [{ userId: w.lead.id, firstName: w.lead.firstName, lastName: w.lead.lastName, email: w.lead.email, role: "surgeon", isLead: true }]
          : [],
        createdById: creator.id,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: patients.id });
    let held: string[] = [];
    if (w.specialties.length) {
      const result = await assignPatientSpecialties(tx, row.id, w.specialties, now);
      if (!result.ok) throw new TestAccountsRefusal(400, result.message);
      held = result.value ?? [];
    }
    if (w.lead) {
      await tx.insert(patientCareTeam).values({
        patientId: row.id,
        userId: w.lead.id,
        role: "surgeon",
        isLead: true,
        assignedBy: creator.id,
        assignedAt: now,
      });
    }
    out.push({ id: row.id, firstName, lastName, specialties: held, careTeam: w.lead ? [w.lead.id] : [] });
  }
  return out;
}

export function accountView(a: MadeAccount & { password?: string }): TestAccountView {
  return {
    id: a.id,
    email: a.email,
    ...(a.password ? { password: a.password } : {}),
    firstName: a.firstName,
    lastName: a.lastName,
    kind: a.kind,
    admin: a.admin,
    state: a.state,
    specialties: a.held,
  };
}

/**
 * The create answer. `reach` asks the server's own chart rule (passed in, so this file needs no
 * session code) for every approved account and patient of the set.
 */
export async function createResponse(
  outcome: CreateOutcome,
  server: string,
  reachOf: (account: MadeAccount, patientId: string) => Promise<string | null>,
): Promise<TestAccountsCreateResponse> {
  const patientViews: TestPatientView[] = [];
  for (const p of outcome.patients) {
    const reach: Record<string, string | null> = {};
    for (const a of outcome.accounts) {
      if (a.state === "approved") reach[a.email] = await reachOf(a, p.id);
    }
    patientViews.push({ ...p, reach });
  }
  return {
    server,
    label: outcome.label,
    expiresAt: outcome.expiresAt ? outcome.expiresAt.toISOString() : null,
    kept: outcome.expiresAt === null,
    accounts: outcome.accounts.map(accountView),
    patients: patientViews,
    ...(outcome.mission ? { mission: outcome.mission } : {}),
  };
}
