// scripts/sync-rig/src/accounts.ts
// ALL account making of the rig is in this file. Today it signs made-up accounts up through
// the web's own routes on the rig's scratch database and has the seeded admin approve them.
// When the CLI's `firstline test-accounts` command is settled, replace `makeAccounts` with a
// call to it: nothing else in the rig creates, approves or promotes accounts at setup.
//
// Passwords are generated per run, kept in memory only, and never printed or written to a log.
import { randomBytes } from 'node:crypto';
import { ROLE_FACTS, type Role } from './scenario';
import { pg, WEB_DIR, type Stack } from './stack';

export interface Account {
  role: Role;
  id: string;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

export interface AccountSet {
  accounts: Partial<Record<Role, Account>>;
  /** The names the scenario calls S1 and S2. */
  specialties: { S1: string; S2: string };
}

// The seeded demo admin of a scratch stack (apps/web/lib/demo/seed.ts). Its password is the
// seed's public one; it is used once per run, to approve the rig's own accounts.
const SEED_ADMIN_EMAIL = 'amira@demo.firstline.local';
const SEED_PASSWORD = process.env.RIG_SEED_PASSWORD ?? 'firstline-demo';

async function post(stack: Stack, path: string, body: unknown, token?: string): Promise<{ status: number; body: any }> {
  const res = await fetch(`${stack.apiBase}/api${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

export async function mobileLogin(stack: Stack, email: string, password: string): Promise<{ status: number; token: string | null; user: any }> {
  const res = await post(stack, '/auth/mobile-login', { email, password });
  return { status: res.status, token: res.body?.authToken ?? null, user: res.body?.user ?? null };
}

async function specialtyNames(): Promise<{ S1: string; S2: string }> {
  const constants = await import(Bun.resolveSync('@firstline/shared/constants', WEB_DIR));
  const list = constants.DoctorSpecialtyList ?? {};
  return { S1: list.TRAUMA ?? 'Trauma', S2: list.SPINE ?? 'Spine' };
}

/**
 * Make one account per role. `tag` keeps the emails of one scenario run apart from every
 * other run on the same database.
 */
export async function makeAccounts(stack: Stack, tag: string, roles: readonly Role[]): Promise<AccountSet> {
  const specialties = await specialtyNames();
  const seedAdmin = await mobileLogin(stack, SEED_ADMIN_EMAIL, SEED_PASSWORD);
  if (!seedAdmin.token) throw new Error(`The seeded admin could not sign in (${seedAdmin.status}). Is this a stack made by up.sh?`);

  const accounts: Partial<Record<Role, Account>> = {};
  for (const role of roles) {
    const facts = ROLE_FACTS[role];
    const account: Account = {
      role,
      id: '',
      email: `rig-${tag}-${role.toLowerCase()}@syncrig.invalid`,
      password: `Rig-${randomBytes(12).toString('base64url')}`,
      firstName: `Rig${role[0].toUpperCase()}${role.slice(1)}`,
      lastName: `Run${tag}`,
    };
    const signup = await post(stack, '/auth/signup', {
      email: account.email,
      password: account.password,
      accountType: facts.accountType,
      firstName: account.firstName,
      lastName: account.lastName,
      gender: 'Female',
      dob: '1980-01-01',
      languages: ['English'],
      countries: ['Jordan'],
      doctorSpecialty: facts.specialty ? [specialties[facts.specialty]] : [],
    });
    if (signup.status >= 300) throw new Error(`Sign-up of the ${role} account was refused (${signup.status}): ${signup.body?.message ?? ''}`);
    const rows = await pg<{ id: string }>(stack, 'select id from users where email = $1', [account.email]);
    if (!rows[0]) throw new Error(`The ${role} account is not in the database after sign-up`);
    account.id = rows[0].id;
    accounts[role] = account;
  }

  const toApprove = roles.filter((r) => ROLE_FACTS[r].approved).map((r) => accounts[r]!.id);
  if (toApprove.length > 0) {
    const approved = await post(stack, '/admin/POST/approve-users', { userIds: toApprove }, seedAdmin.token);
    if (approved.status >= 300) throw new Error(`Approving the rig's accounts was refused (${approved.status})`);
  }
  for (const role of roles) {
    if (!ROLE_FACTS[role].admin) continue;
    const made = await post(stack, '/admin/POST/admin-mgmt-add', { userId: accounts[role]!.id }, seedAdmin.token);
    if (made.status >= 300) throw new Error(`Making the ${role} account an admin was refused (${made.status})`);
  }
  return { accounts, specialties };
}

/**
 * After a scenario: its patients are deleted (the admin's own route) and its accounts stop
 * counting as staff, so what a later scenario's phones download does not grow with every run.
 * Best effort.
 */
export async function retireAccounts(stack: Stack, set: AccountSet, patientIds: readonly string[] = []): Promise<void> {
  const ids = Object.values(set.accounts).map((a) => a!.id);
  if (ids.length === 0) return;
  const seedAdmin = await mobileLogin(stack, SEED_ADMIN_EMAIL, SEED_PASSWORD);
  if (!seedAdmin.token) return;
  for (const id of patientIds) {
    await fetch(`${stack.apiBase}/api/admin/patients/delete?id=${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${seedAdmin.token}` } })
      .then((res) => res.arrayBuffer())
      .catch(() => undefined);
  }
  await post(stack, '/admin/POST/deny-existing-users', { userIds: ids }, seedAdmin.token).catch(() => undefined);
}
