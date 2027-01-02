#!/usr/bin/env bun
// apps/web/scripts/access-snapshot.ts
//
// Prints, for every account, which charts the database gives its phone and what the chart rule
// answers for every patient. Run it before and after a change that must move nobody's charts
// and compare the two files (docs/features/specialties-and-demo-entry, "Tests that prove it").
//
//   cd apps/web
//   DATABASE_URL=postgres://... bun scripts/access-snapshot.ts --out before.txt
//   ... the change ...
//   DATABASE_URL=postgres://... bun scripts/access-snapshot.ts --out after.txt
//   diff <(grep -v '^#' before.txt) <(grep -v '^#' after.txt) && echo "nobody's charts moved"
//
// The last line of each file is a digest of its compared lines: equal digests, equal files.
//
// It only reads: one transaction, READ ONLY, rolled back at the end. It opens its own connection
// and imports nothing that connects to the database, starts a job or writes a log.
// What a person and a patient hold is read from the specialty tables (user_specialties,
// patient_specialties), the only place it is written since the cutover. Before the cutover
// the tables were kept equal to the two list columns by the database, so a file taken with
// this script before the cutover's migration compares with one taken after it.
//
// It prints ids, counts and digests: no name, no e-mail address, no specialty. The file can sit
// in a report. Two runs on a database nobody wrote to in between give the same file.
//
// Options:
//   --out <file>     write the snapshot there instead of printing it
//   --summary        counts and digests only (one line per account and group, no patient ids)
//   --rules <file>   the sync rules to read (default: apps/powersync-server/config/sync-rules.yaml)
//
// A 24-hour look that ends between two runs changes what its holder is given: that difference
// is real, not noise.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import {
  asPostgresQuery,
  parameterQueries,
  snapshotLines,
  type SnapshotAccount,
  type SnapshotPatient,
} from "../lib/accessSnapshot";

function option(name: string): string | undefined {
  const at = process.argv.indexOf(name);
  return at > 0 ? process.argv[at + 1] : undefined;
}

async function main(): Promise<number> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set.");
    return 2;
  }
  const rulesPath = resolve(
    option("--rules") ??
      resolve(dirname(fileURLToPath(import.meta.url)), "../../powersync-server/config/sync-rules.yaml"),
  );
  const rulesText = readFileSync(rulesPath, "utf8");
  const queries = parameterQueries(rulesText);
  if (queries.length === 0) {
    console.error(`No parameter queries found in ${rulesPath}.`);
    return 2;
  }

  const client = new Client({ connectionString: url, application_name: "access-snapshot" });
  await client.connect();
  try {
    await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await client.query("SET LOCAL statement_timeout = '120s'");

    const users = (
      await client.query<{
        id: string;
        email: string | null;
        account_type: string | null;
        authorized: boolean | null;
        is_admin: boolean;
        demo_space: string | null;
        is_visitor: boolean;
        specialties: string[] | null;
        scope_kept: string | null;
        scope_wanted: string | null;
      }>(
        `SELECT u.id::text AS id, u.email, u.account_type::text AS account_type, u.authorized,
                EXISTS (SELECT 1 FROM admins a WHERE a.user_id = u.id) AS is_admin,
                u.demo_space::text AS demo_space,
                u.demo_visitor_id IS NOT NULL AS is_visitor,
                ARRAY(SELECT s.name FROM user_specialties h JOIN specialties s ON s.id = h.specialty_id
                       WHERE h.user_id = u.id ORDER BY h.position, s.name) AS specialties,
                (SELECT s.scope FROM sync_scope s WHERE s.user_id = u.id) AS scope_kept,
                chart_sync_scope_for(u.id) AS scope_wanted
           FROM users u
          ORDER BY u.id`,
      )
    ).rows;

    const held = new Map<string, { patientId: string; reason: string }[]>();
    for (const row of (
      await client.query<{ user_id: string; patient_id: string; reason: string }>(
        "SELECT user_id::text AS user_id, patient_id::text AS patient_id, reason FROM patient_access ORDER BY 1, 2",
      )
    ).rows) {
      held.set(row.user_id, [...(held.get(row.user_id) ?? []), { patientId: row.patient_id, reason: row.reason }]);
    }

    const team = new Map<string, string[]>();
    for (const row of (
      await client.query<{ patient_id: string; user_id: string }>(
        "SELECT patient_id::text AS patient_id, user_id::text AS user_id FROM patient_care_team WHERE removed_at IS NULL ORDER BY 1, 2",
      )
    ).rows) {
      team.set(row.patient_id, [...(team.get(row.patient_id) ?? []), row.user_id]);
    }
    const looks = new Map<string, string[]>();
    for (const row of (
      await client.query<{ patient_id: string; user_id: string }>(
        `SELECT patient_id::text AS patient_id, user_id::text AS user_id FROM chart_access_grants
          WHERE revoked_at IS NULL AND expires_at > now() ORDER BY 1, 2`,
      )
    ).rows) {
      looks.set(row.patient_id, [...(looks.get(row.patient_id) ?? []), row.user_id]);
    }

    const patients: SnapshotPatient[] = (
      await client.query<{ id: string; demo_space: string | null; specialties: unknown; care_team: unknown }>(
        `SELECT p.id::text AS id, p.demo_space::text AS demo_space,
                ARRAY(SELECT s.name FROM patient_specialties h JOIN specialties s ON s.id = h.specialty_id
                       WHERE h.patient_id = p.id ORDER BY h.position, s.name) AS specialties,
                p.care_team
           FROM patients p ORDER BY p.id`,
      )
    ).rows.map((p) => ({
      id: p.id,
      demoSpace: p.demo_space,
      specialties: Array.isArray(p.specialties) ? (p.specialties as string[]) : null,
      careTeam: Array.isArray(p.care_team) ? (p.care_team as SnapshotPatient["careTeam"]) : null,
      careTeamUserIds: team.get(p.id) ?? [],
      lookUserIds: looks.get(p.id) ?? [],
    }));

    const accounts: SnapshotAccount[] = [];
    for (const u of users) {
      const buckets = new Map<string, string[] | null>();
      for (const { bucket, query } of queries) {
        if (buckets.get(bucket) === null) continue;
        await client.query("SAVEPOINT parameter_query");
        try {
          const result = await client.query({ text: asPostgresQuery(query), values: [u.id], rowMode: "array" });
          buckets.set(bucket, [
            ...(buckets.get(bucket) ?? []),
            ...result.rows.map((r: unknown[]) => r.map((v) => String(v)).join(" ")),
          ]);
          await client.query("RELEASE SAVEPOINT parameter_query");
        } catch {
          // A query Postgres cannot run as written: said in the snapshot, never guessed.
          await client.query("ROLLBACK TO SAVEPOINT parameter_query");
          buckets.set(bucket, null);
        }
      }
      accounts.push({
        id: u.id,
        email: u.email,
        accountType: u.account_type,
        authorized: u.authorized,
        isAdmin: u.is_admin,
        demoSpace: u.demo_space,
        isDemoVisitor: u.is_visitor,
        specialties: Array.isArray(u.specialties) ? u.specialties : [],
        scopeKept: u.scope_kept,
        scopeWanted: u.scope_wanted,
        held: held.get(u.id) ?? [],
        buckets: [...buckets].map(([bucket, values]) => ({ bucket, values })),
      });
    }

    const words = new Map<string, number>();
    for (const u of users) words.set(u.account_type ?? "(none)", (words.get(u.account_type ?? "(none)") ?? 0) + 1);

    const lines = snapshotLines(
      {
        accounts,
        patients,
        storedWords: [...words].sort(([a], [b]) => (a < b ? -1 : 1)).map(([word, count]) => ({ word, count })),
        rules: {
          buckets: new Set(queries.map((q) => q.bucket)).size,
          queries: queries.length,
          digest: createHash("sha256").update(queries.map((q) => `${q.bucket} ${q.query}`).join("\n")).digest("hex").slice(0, 16),
        },
      },
      { summary: process.argv.includes("--summary") },
    );

    const out = option("--out");
    if (out) {
      writeFileSync(resolve(out), `${lines.join("\n")}\n`);
      console.error(`${lines.length} lines written to ${resolve(out)}; ${lines[lines.length - 1]}`);
    } else {
      console.log(lines.join("\n"));
    }
    return 0;
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    await client.end();
  }
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
