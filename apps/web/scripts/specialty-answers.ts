#!/usr/bin/env bun
// apps/web/scripts/specialty-answers.ts
//
// Asks a running server every question whose answer holds a person's or a patient's
// specialties, as an admin, a triage account, a clinician and (when the database has one) a
// demo visitor's clinician, and writes the answers to one file. Run it before and after a
// change that must not alter an answer and compare the two files byte for byte
// (docs/features/specialties-and-demo-entry, phase G5).
//
//   cd apps/web          (with the server's own environment: DATABASE_URL and its secrets)
//   bun scripts/specialty-answers.ts --url http://localhost:3000 --out before.txt
//   ... the change, the server restarted on a copy of the same database ...
//   bun scripts/specialty-answers.ts --url http://localhost:3000 --out after.txt
//   cmp before.txt after.txt && echo "every answer is the same"
//
// It only asks: GET requests, and three POST requests that read (they take a specialty name
// in the body). It signs its own session tokens for accounts it picks from the database, the
// way the server signs them, so it needs the server's token secret in its environment. It
// reads the database with one READ ONLY transaction and imports nothing that connects. Its
// only write: one short session row per account it asks as, ended when it finishes (every
// session token names an open session, lib/sessions/; scripts/scriptSessions.ts).
// Local and rehearsal servers only: the file holds names and chart data of the database it
// was pointed at (made-up people on a seeded database). Never run it against a server with
// real patients, and never keep its output in the repository.
//
// Options:
//   --url <base>   the server to ask (required)
//   --out <file>   write the answers there instead of printing them
//   --list         print the questions only
//
// Each answer is the status and the body as the server sent it. The last line is a digest of
// everything above it: equal digests, equal files.

import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { Client } from "pg";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import { signSessionToken } from "../lib/sessionToken";
import { endScriptSessions, startScriptSession } from "./scriptSessions";

const args = process.argv.slice(2);
const option = (name: string) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const base = option("--url");
const outFile = option("--out");
const listOnly = args.includes("--list");
if (!base && !listOnly) {
  console.error("usage: bun scripts/specialty-answers.ts --url <server> [--out <file>] [--list]");
  process.exit(2);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set (the database the server reads).");
  process.exit(2);
}

interface Account {
  id: string;
  email: string;
  account_type: string;
  token_version: number;
  is_admin: boolean;
}

const client = new Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
await client.query("BEGIN TRANSACTION READ ONLY");
const one = async <T>(text: string, values: unknown[] = []): Promise<T | undefined> =>
  (await client.query(text, values)).rows[0] as T | undefined;
const many = async <T>(text: string, values: unknown[] = []): Promise<T[]> =>
  (await client.query(text, values)).rows as T[];

const ACCOUNT = `
  SELECT u.id, u.email, u.account_type::text AS account_type, u.token_version,
         EXISTS (SELECT 1 FROM admins a WHERE a.user_id = u.id) AS is_admin
    FROM users u`;
const APPROVED = `u.authorized IS TRUE`;
const IS_ADMIN = `EXISTS (SELECT 1 FROM admins a WHERE a.user_id = u.id)`;
const HELD = `(SELECT count(*) FROM user_specialties us WHERE us.user_id = u.id)`;

// Who asks. Seeded staff first (no demo space); a visitor's clinician last, when there is one.
const askers: Array<[string, Account | undefined]> = [
  ["admin", await one<Account>(`${ACCOUNT} WHERE ${APPROVED} AND u.demo_space IS NULL AND ${IS_ADMIN} ORDER BY u.email LIMIT 1`)],
  ["triage", await one<Account>(`${ACCOUNT} WHERE ${APPROVED} AND u.demo_space IS NULL AND NOT ${IS_ADMIN} AND NOT account_is_clinician(u.account_type::text) ORDER BY u.email LIMIT 1`)],
  // The clinician who holds a retired or made-up specialty if one does, else the first.
  ["clinician", await one<Account>(`${ACCOUNT} WHERE ${APPROVED} AND u.demo_space IS NULL AND NOT ${IS_ADMIN} AND account_is_clinician(u.account_type::text) AND ${HELD} > 0
     ORDER BY (SELECT count(*) FROM user_specialties us JOIN specialties s ON s.id = us.specialty_id WHERE us.user_id = u.id AND s.retired_at IS NOT NULL) DESC, u.email LIMIT 1`)],
  ["visitor", await one<Account>(`${ACCOUNT} WHERE ${APPROVED} AND u.demo_space IS NOT NULL AND NOT ${IS_ADMIN} AND account_is_clinician(u.account_type::text) ORDER BY ${HELD} DESC, u.id LIMIT 1`)],
];

// What is asked about. Every person; every patient outside a demo space and three of each
// space (a seeded database is small; on a large one the lists below carry the rest).
const people = await many<{ id: string }>(`SELECT u.id FROM users u ORDER BY u.demo_space NULLS FIRST, u.email LIMIT 60`);
const patients = await many<{ id: string }>(`
  SELECT id FROM (
    SELECT p.id, p.demo_space, p.created_at,
           row_number() OVER (PARTITION BY p.demo_space ORDER BY p.created_at, p.id) AS n
      FROM patients p) x
   WHERE (demo_space IS NULL AND n <= 40) OR n <= 3
   ORDER BY demo_space NULLS FIRST, created_at, id`);
const missions = await many<{ id: string }>(`SELECT id FROM missions ORDER BY created_at, id LIMIT 3`);
const threads = await many<{ id: string }>(
  `SELECT id FROM internal_message_threads ORDER BY created_at, id LIMIT 6`,
);
// Names to filter by: the catalogue's (retired and made-up ones too), two of them in another
// case and with outer spaces, a blank, and one nobody holds.
const catalogue = (await many<{ name: string }>(`SELECT name FROM specialties ORDER BY sort, name`)).map((r) => r.name);
const names = [
  ...catalogue,
  ...catalogue.slice(0, 2).flatMap((name) => [name.toLowerCase(), ` ${name} `]),
  "",
  "No such specialty",
].filter((name, at, all) => all.indexOf(name) === at);
await client.query("ROLLBACK");

interface Question {
  method: "GET" | "POST";
  path: string;
  body?: unknown;
}
const q = (path: string): Question => ({ method: "GET", path });
const post = (path: string, body: unknown): Question => ({ method: "POST", path, body });
const enc = encodeURIComponent;

const questions: Question[] = [
  // The patient list, search and charts.
  q("/api/patient"),
  q("/api/patient?scope=all"),
  q("/api/patient/archived"),
  q("/api/patient/unassigned-specialty"),
  q("/api/patients/search"),
  ...names.map((name) => q(`/api/patients/search?specialty=${enc(name)}`)),
  ...patients.flatMap((p) => [
    q(`/api/patient/${p.id}`),
    q(`/api/patient/care-team?patientId=${p.id}`),
    q(`/api/patient/${p.id}/export?mode=full`),
    q(`/api/patient/${p.id}/export?mode=anon`),
  ]),
  // People: the directory, profiles, settings.
  q("/api/users/directory"),
  q(`/api/users/directory?accountType=${CLINICIAN}`),
  q(`/api/users/directory?accountType=${TRIAGE}`),
  q("/api/users/directory?q=a"),
  ...names.map((name) => q(`/api/users/directory?specialty=${enc(name)}`)),
  ...missions.map((m) => q(`/api/users/directory?missionId=${m.id}`)),
  ...people.flatMap((u) => [q(`/api/user/${u.id}`), q(`/api/user-settings/${u.id}`)]),
  q("/api/doctors/available-specialties"),
  ...names.map((name) => post("/api/doctors/available-specialties", { specialty: name })),
  ...names.map((name) => post("/api/user-settings/get-by-specialty", { specialty: name })),
  q("/api/profile-update-requests"),
  ...missions.map((m) => q(`/api/missions/${m.id}/members`)),
  // Messages between staff (participants carry their specialties).
  q("/api/internal-messages"),
  ...threads.map((t) => q(`/api/internal-messages/${t.id}`)),
  // The admin's lists and statistics.
  q("/api/admin-signup/pending-users"),
  q("/api/admin/GET/confirmed-users"),
  q("/api/admin/GET/denied-users"),
  q("/api/admin/GET/existing-users"),
  q("/api/admin/GET/existing-users?search=a"),
  q("/api/admin/GET/new-users"),
  q("/api/admin/GET/forgot-password/user-search?email=demo"),
  q("/api/admin/GET/user-notifications"),
  q("/api/admin/GET/doctor-specialty-breakdown"),
  q("/api/admin/GET/statistics/doctor-specialty-spread"),
  q("/api/admin/GET/statistics/patient-specialty-spread"),
  q("/api/admin/profile-update-requests"),
  q("/api/admin/profile-update-requests?status=pending"),
  q("/api/admin/GET/med-orders"),
  q("/api/admin/management"),
  ...missions.map((m) => q(`/api/admin/GET/mission-members?missionId=${m.id}`)),
];

if (listOnly) {
  for (const question of questions) console.log(question.method, question.path, question.body ? JSON.stringify(question.body) : "");
  console.log(`${questions.length} questions, ${askers.filter(([, a]) => a).length} askers`);
  process.exit(0);
}

const lines: string[] = [];
const started: string[] = [];
let asked = 0;
const statuses = new Map<number, number>();
for (const [role, account] of askers) {
  if (!account) {
    lines.push(`### ${role}: no such account in this database`);
    continue;
  }
  const sessionId = await startScriptSession(client, account.id, "specialty-answers script");
  started.push(sessionId);
  const token = signSessionToken(
    { id: account.id, email: account.email, accountType: account.account_type, isAdmin: account.is_admin, sessionId },
    account.token_version ?? 0,
  );
  for (const question of questions) {
    const response = await fetch(`${base}${question.path}`, {
      method: question.method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: question.body === undefined ? undefined : JSON.stringify(question.body),
    });
    const text = await response.text();
    asked += 1;
    statuses.set(response.status, (statuses.get(response.status) ?? 0) + 1);
    lines.push(
      `### ${role} ${question.method} ${question.path}${question.body === undefined ? "" : ` ${JSON.stringify(question.body)}`}`,
      String(response.status),
      text,
    );
  }
}

await endScriptSessions(client, started);
await client.end();

const digest = createHash("sha256").update(lines.join("\n")).digest("hex").slice(0, 16);
const summary = `# ${asked} answers (${[...statuses.entries()].sort((a, b) => a[0] - b[0]).map(([s, n]) => `${s}: ${n}`).join(", ")}); digest ${digest}`;
const text = `${lines.join("\n")}\n${summary}\n`;
if (outFile) {
  writeFileSync(outFile, text);
  console.log(`${summary.slice(2)}; written to ${outFile}`);
} else {
  process.stdout.write(text);
}
process.exit(0);
