#!/usr/bin/env bun
// apps/web/scripts/specialty-writes.ts
//
// Performs each route that writes a person's or a patient's specialties once, with names the
// catalogue offers, as a caller who may, on a running server; then writes down every answer
// and what the database holds for the people and patients it made: their list, their rows of
// user_specialties / patient_specialties, how many charts each person holds and why, and each
// person's sync scope. Run it before and after a change that must not alter a write and
// compare the two files byte for byte (docs/features/specialties-and-demo-entry, phase G5).
// Its companion for the reading routes is specialty-answers.ts.
//
//   cd apps/web          (with the server's own environment: DATABASE_URL and its secrets)
//   bun scripts/specialty-writes.ts --url http://localhost:3000 --out before.txt
//   ... the change, the server restarted on ANOTHER copy of the same database ...
//   bun scripts/specialty-writes.ts --url http://localhost:3000 --out after.txt
//   cmp before.txt after.txt && echo "every write is the same"
//
// IT WRITES: it makes accounts and patients (made-up, e-mail addresses at example.test).
// A throwaway copy of a seeded database only, on a local or rehearsal server that is not a
// demo (a demo blocks sign-up and account creation). Never a server with real patients.
// It signs its own session tokens the way the server does, so it needs the server's token
// secret in its environment; it reads the database directly and writes only through the
// server, apart from one short session row per account it acts as (every session token names
// an open session, lib/sessions/; scripts/scriptSessions.ts), ended when it finishes. Ids, times and one-time codes are replaced by placeholders in the file, in the
// order they first appear, so two runs on two copies of one database compare equal.
//
// Not performed here (each has a database test instead, lib/specialties/assign.db.test.ts or
// the demo's own): confirming an invited account (its invitation arrives by e-mail), the
// demo entry, the demo seed, a restore.
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { Client } from "pg";
import { CLINICIAN } from "@firstline/shared/user";
import { signSessionToken } from "../lib/sessionToken";
import { endScriptSessions, startScriptSession } from "./scriptSessions";

const args = process.argv.slice(2);
const option = (name: string) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const base = option("--url");
const outFile = option("--out");
if (!base) {
  console.error("usage: bun scripts/specialty-writes.ts --url <server> [--out <file>]");
  process.exit(2);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set (the database the server writes).");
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
const one = async <T>(text: string, values: unknown[] = []): Promise<T | undefined> =>
  (await client.query(text, values)).rows[0] as T | undefined;
const many = async <T>(text: string, values: unknown[] = []): Promise<T[]> =>
  (await client.query(text, values)).rows as T[];

const ACCOUNT = `
  SELECT u.id, u.email, u.account_type::text AS account_type, u.token_version,
         EXISTS (SELECT 1 FROM admins a WHERE a.user_id = u.id) AS is_admin
    FROM users u`;
const seeded = async (where: string) =>
  one<Account>(`${ACCOUNT} WHERE u.authorized IS TRUE AND u.demo_space IS NULL AND ${where} ORDER BY u.email LIMIT 1`);
const admin = await seeded("EXISTS (SELECT 1 FROM admins a WHERE a.user_id = u.id)");
const triage = await seeded(
  "NOT EXISTS (SELECT 1 FROM admins a WHERE a.user_id = u.id) AND NOT account_is_clinician(u.account_type::text)",
);
if (!admin || !triage) {
  console.error("This database has no approved admin or no approved triage account: seed it first.");
  process.exit(2);
}
// Four specialties the catalogue offers: not retired, of a field in use.
const [A, B, C, D] = (
  await many<{ name: string }>(
    `SELECT s.name FROM specialties s JOIN specialty_fields f ON f.id = s.field_id
      WHERE s.retired_at IS NULL AND f.in_use AND s.on_patients ORDER BY f.sort, s.sort, s.name LIMIT 4`,
  )
).map((row) => row.name);
if (!D) {
  console.error("The catalogue offers fewer than four specialties.");
  process.exit(2);
}

const started: string[] = [];
const tokenOf = async (account: Pick<Account, "id" | "email" | "account_type" | "is_admin" | "token_version">) => {
  const sessionId = await startScriptSession(client, account.id, "specialty-writes script");
  started.push(sessionId);
  return signSessionToken(
    { id: account.id, email: account.email, accountType: account.account_type, isAdmin: account.is_admin, sessionId },
    account.token_version ?? 0,
  );
};
const accountByEmail = async (email: string) => (await one<Account>(`${ACCOUNT} WHERE u.email = $1`, [email]))!;

const lines: string[] = [];
const statuses = new Map<number, number>();
let done = 0;
/** One write: who, what, and the answer as sent. */
async function send(
  who: string,
  token: string | null,
  method: string,
  path: string,
  body: unknown,
): Promise<{ status: number; json: Record<string, any> }> {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  done += 1;
  statuses.set(response.status, (statuses.get(response.status) ?? 0) + 1);
  lines.push(`### ${who} ${method} ${path} ${JSON.stringify(body)}`, String(response.status), text);
  let json: Record<string, any> = {};
  try {
    json = JSON.parse(text);
  } catch {
    // not JSON: the line above shows it
  }
  return { status: response.status, json };
}

const TAG = "specialty-writes";
const adminToken = await tokenOf(admin);
const triageToken = await tokenOf(triage);

// --- A person's specialties ---------------------------------------------------------------
// Sign-up.
await send("nobody", null, "POST", "/api/auth/signup", {
  email: `${TAG}-signup@example.test`,
  password: "made-up-password-1",
  accountType: CLINICIAN,
  firstName: "Made-up",
  lastName: "Writes sign-up",
  gender: "Female",
  doctorSpecialty: [A, B],
});
// An admin makes an account, then changes its specialties.
const invitedEmail = `${TAG}-invited@example.test`;
await send("admin", adminToken, "POST", "/api/admin/POST/create-user", {
  accountType: CLINICIAN,
  email: invitedEmail,
  firstName: "Made-up",
  lastName: "Writes invited",
  gender: "Female",
  doctorSpecialty: [A],
});
const invited = await accountByEmail(invitedEmail);
if (invited) {
  await send("admin", adminToken, "PATCH", `/api/user/${invited.id}`, { doctorSpecialty: [B, C] });
  // The person takes one off, asks for another, and an admin approves.
  const own = await tokenOf(invited);
  await send("the person", own, "PATCH", `/api/user/${invited.id}`, { removeSpecialty: C });
  const asked = await send("the person", own, "POST", "/api/profile-update-requests", {
    fieldName: "doctorSpecialty",
    requestedValue: [B, D],
  });
  const requestId = asked.json?.request?.id ?? asked.json?.id ?? asked.json?.data?.id;
  if (requestId) {
    await send("admin", adminToken, "PATCH", `/api/admin/profile-update-requests/${requestId}`, { action: "approve" });
  } else {
    lines.push("### no request id in the answer above: the approval was not tried");
  }
}

// --- A patient's specialties --------------------------------------------------------------
const created = await send("triage", triageToken, "POST", "/api/patient", {
  firstName: "Made-up",
  lastName: "Writes one",
  gender: "Female",
  specialties: [A, B],
});
await send("triage", triageToken, "POST", "/api/patient", {
  firstName: "Made-up",
  lastName: "Writes two",
  gender: "Male",
  specialty: C,
});
const patientId = created.json?.patient?.id;
if (patientId) {
  await send("triage", triageToken, "PATCH", `/api/patient/${patientId}`, { specialties: [B] });
  await send("triage", triageToken, "PATCH", `/api/patient/${patientId}/triage`, { specialty: D });
  await send("triage", triageToken, "PATCH", `/api/patient/${patientId}/triage`, { specialties: [A, D], hospital: "Made-up hospital" });
  await send("admin", adminToken, "PATCH", `/api/patient/${patientId}`, { specialties: [D, A, C], priority: "Urgent" });
}
const emptied = await send("triage", triageToken, "POST", "/api/patient", {
  firstName: "Made-up",
  lastName: "Writes three",
  gender: "Female",
  specialties: [D],
});
if (emptied.json?.patient?.id) {
  await send("triage", triageToken, "PATCH", `/api/patient/${emptied.json.patient.id}`, { specialties: [] });
}
// A draft with a specialty, then published.
const draft = await send("triage", triageToken, "POST", "/api/patient/drafts", {
  firstName: "Made-up",
  lastName: "Writes draft",
  specialties: [B, D],
});
const draftId = draft.json?.data?.id ?? draft.json?.draft?.id ?? draft.json?.id;
if (draftId) {
  await send("triage", triageToken, "POST", "/api/patient/drafts/publish", { draftId, gender: "Female" });
} else {
  lines.push("### no draft id in the answer above: publishing was not tried");
}

// --- What the database holds now, for the rows made above ---------------------------------
const stored = await many(
  `SELECT 'person' AS kind, u.email AS who, u.account_type::text AS account_type, u.authorized,
          to_json(u.doctor_specialty) AS list,
          (SELECT coalesce(json_agg(s.name ORDER BY us.position, s.name), '[]')
             FROM user_specialties us JOIN specialties s ON s.id = us.specialty_id WHERE us.user_id = u.id) AS rows,
          (SELECT coalesce(json_agg(json_build_array(x.reason, x.n) ORDER BY x.reason), '[]')
             FROM (SELECT reason, count(*)::int AS n FROM patient_access pa WHERE pa.user_id = u.id GROUP BY reason) x) AS charts,
          (SELECT ss.scope FROM sync_scope ss WHERE ss.user_id = u.id) AS scope
     FROM users u WHERE u.email LIKE $1
   UNION ALL
   SELECT 'patient', p.last_name, null, null, to_json(p.specialties),
          (SELECT coalesce(json_agg(s.name ORDER BY ps.position, s.name), '[]')
             FROM patient_specialties ps JOIN specialties s ON s.id = ps.specialty_id WHERE ps.patient_id = p.id),
          (SELECT coalesce(json_agg(json_build_array(x.reason, x.n) ORDER BY x.reason), '[]')
             FROM (SELECT reason, count(*)::int AS n FROM patient_access pa WHERE pa.patient_id = p.id GROUP BY reason) x),
          null
     FROM patients p WHERE p.last_name LIKE 'Writes %'
    ORDER BY 1, 2`,
  [`${TAG}-%`],
);
lines.push("### stored", ...stored.map((row) => JSON.stringify(row)));
const outOfStep = await one<{ n: number }>("SELECT count(*)::int AS n FROM specialties_in_step()");
const unsorted = await one<{ n: number }>(
  "SELECT count(*)::int AS n FROM specialties s JOIN specialty_fields f ON f.id = s.field_id WHERE f.key = 'unsorted'",
);
lines.push(`### lists and rows out of step: ${outOfStep?.n}; made-up specialties in the catalogue: ${unsorted?.n}`);
await endScriptSessions(client, started);
await client.end();

// Ids, times and one-time codes: placeholders, numbered in the order they first appear.
const ids = new Map<string, string>();
let text = lines
  .join("\n")
  .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, (id) => {
    const key = id.toLowerCase();
    if (!ids.has(key)) ids.set(key, `<id ${ids.size + 1}>`);
    return ids.get(key)!;
  })
  .replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:?\d\d)?/g, "<time>")
  .replace(/"(verificationCode|token|authToken|confirmationToken|passkeyRegistrationToken)":"[^"]*"/g, '"$1":"<one-time>"');
const digest = createHash("sha256").update(text).digest("hex").slice(0, 16);
const summary = `# ${done} writes (${[...statuses.entries()].sort((a, b) => a[0] - b[0]).map(([s, n]) => `${s}: ${n}`).join(", ")}); digest ${digest}`;
text = `${text}\n${summary}\n`;
if (outFile) {
  writeFileSync(outFile, text);
  console.log(`${summary.slice(2)}; written to ${outFile}`);
} else {
  process.stdout.write(text);
}
process.exit(0);
