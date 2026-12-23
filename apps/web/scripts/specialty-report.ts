// scripts/specialty-report.ts
//
// Read-only report for whoever runs a server, before and after the specialty tables arrive
// (docs/features/specialties-and-demo-entry, phase G3):
//
//   cd apps/web && DATABASE_URL=postgres://... bun scripts/specialty-report.ts
//
//   1. How many specialty names on people and on patients match no specialty of a field in
//      use. Such names are kept as they are; once the tables are there each is a retired
//      specialty of the field `unsorted`. This only counts them.
//   2. Whether the specialty tables and the names agree (they must), and for how many people
//      and patients the names the server now reads from the tables are spelled otherwise
//      than their list (another case, outer spaces, a name twice, a blank).
//   3. Which app versions phones registered with, and how many phones each.
//
// It prints COUNTS ONLY: no name of a person or patient, no id, no e-mail, and not the
// unmatched names themselves (they are free text and could hold anything). It runs in one
// READ ONLY transaction and writes nothing.
//
// Works on a database from before the specialty tables too: it then compares the names with
// the built-in names (lib/specialties/builtin.ts) and says so.

import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { config } from "dotenv";
import { BUILTIN_SPECIALTY_FIELDS } from "../lib/specialties/builtin";

const rootEnv = path.resolve(process.cwd(), "../..", ".env");
if (fs.existsSync(rootEnv)) config({ path: rootEnv });

type Row = Record<string, unknown>;

const BUILTIN_NAMES = BUILTIN_SPECIALTY_FIELDS.flatMap((f) => f.specialties.map((s) => s.name));

function describeTarget(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname}:${u.port || "5432"}${u.pathname}`;
  } catch {
    return "<unparseable DATABASE_URL>";
  }
}

/**
 * Counts for one name column: rows, rows with names, names, and what matches nothing.
 * `catalogue` is a FROM item named `c` with a column `name`.
 */
function nameCounts(table: "users" | "patients", column: string, catalogue: string): string {
  return `
    with names as (
      select t.id, n.name
        from "${table}" t cross join lateral unnest(t."${column}") as n(name)
    ), unmatched as (
      select id, name from names
       where btrim(names.name, E' \\t\\r\\n') <> ''
         and not exists (
           select 1 from ${catalogue}
            where lower(btrim(c.name, E' \\t\\r\\n')) = lower(btrim(names.name, E' \\t\\r\\n')))
    )
    select (select count(*) from "${table}")::int as rows,
           (select count(*) from "${table}" where cardinality("${column}") > 0)::int as rows_with_names,
           (select count(*) from names)::int as names,
           (select count(*) from unmatched)::int as unmatched_names,
           (select count(distinct lower(btrim(name, E' \\t\\r\\n'))) from unmatched)::int as unmatched_distinct,
           (select count(distinct id) from unmatched)::int as rows_with_unmatched`;
}

async function main(): Promise<number> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("✖ DATABASE_URL is not set.");
    return 1;
  }
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 15_000, max: 1 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN TRANSACTION READ ONLY");
    const one = async (text: string, values: unknown[] = []): Promise<Row> =>
      (await client.query(text, values)).rows[0] ?? {};
    const exists = async (table: string) =>
      (await one("select to_regclass($1) is not null as there", [`public.${table}`])).there === true;

    console.log(`Specialty report for ${describeTarget(connectionString)} (read-only, counts only)`);
    console.log("");

    const hasTables = await exists("specialties");
    // Names are compared with the specialties that are not `unsorted` ones.
    let catalogue =
      "(select s.name from specialties s join specialty_fields f on f.id = s.field_id where f.key <> 'unsorted') as c";
    if (hasTables) {
      const c = await one(
        `select (select count(*) from specialty_fields where key <> 'unsorted')::int as fields,
                (select count(*) from specialty_fields where in_use)::int as fields_in_use,
                (select count(*) from specialties s join specialty_fields f on f.id = s.field_id
                  where f.key <> 'unsorted')::int as specialties,
                (select count(*) from specialties s join specialty_fields f on f.id = s.field_id
                  where f.key <> 'unsorted' and s.retired_at is not null)::int as retired,
                (select count(*) from specialties s join specialty_fields f on f.id = s.field_id
                  where f.key = 'unsorted')::int as unsorted,
                (select count(distinct us.user_id) from user_specialties us
                   join specialties s on s.id = us.specialty_id
                   join specialty_fields f on f.id = s.field_id where f.key = 'unsorted')::int as unsorted_people,
                (select count(distinct ps.patient_id) from patient_specialties ps
                   join specialties s on s.id = ps.specialty_id
                   join specialty_fields f on f.id = s.field_id where f.key = 'unsorted')::int as unsorted_patients,
                (select count(*) from specialties s join specialty_fields f on f.id = s.field_id
                  where f.key = 'unsorted'
                    and not exists (select 1 from user_specialties us where us.specialty_id = s.id)
                    and not exists (select 1 from patient_specialties ps where ps.specialty_id = s.id))::int as unsorted_unheld`,
      );
      console.log("Catalogue");
      console.log(`  fields: ${c.fields} (${c.fields_in_use} in use)`);
      console.log(`  specialties: ${c.specialties} (${c.retired} retired)`);
      console.log(
        `  \`unsorted\` specialties (made for names that match nothing): ${c.unsorted}, ` +
          `held by ${c.unsorted_people} people and ${c.unsorted_patients} patients; ${c.unsorted_unheld} held by nobody`,
      );
    } else {
      // Before the tables: the catalogue is the built-in list.
      const list = BUILTIN_NAMES.map((n) => `('${n.replace(/'/g, "''")}')`).join(", ");
      catalogue = `(values ${list}) as c(name)`;
      console.log("Catalogue");
      console.log(`  the specialty tables are not in this database yet;`);
      console.log(`  names are compared with the ${BUILTIN_NAMES.length} built-in ones`);
    }
    console.log("");

    for (const [label, table, column] of [
      ["People (users.doctor_specialty)", "users", "doctor_specialty"],
      ["Patients (patients.specialties)", "patients", "specialties"],
    ] as const) {
      const r = await one(nameCounts(table, column, catalogue));
      console.log(label);
      console.log(`  rows: ${r.rows}, with at least one name: ${r.rows_with_names}`);
      console.log(`  names in all: ${r.names}`);
      console.log(
        `  names that match no specialty: ${r.unmatched_names} ` +
          `(${r.unmatched_distinct} different, on ${r.rows_with_unmatched} rows). They are kept.`,
      );
      console.log("");
    }

    if (hasTables) {
      const held = await one(
        `select (select count(*) from user_specialties)::int as user_rows,
                (select count(*) from patient_specialties)::int as patient_rows`,
      );
      const off = (
        await client.query("select kind, count(*)::int as n from specialties_in_step() group by kind")
      ).rows as Array<{ kind: string; n: number }>;
      const n = (kind: string) => off.find((o) => o.kind === kind)?.n ?? 0;
      console.log("Tables and names");
      console.log(`  rows held: ${held.user_rows} by people, ${held.patient_rows} by patients`);
      console.log(
        off.length === 0
          ? "  in step: yes"
          : `  in step: NO, ${n("user")} people and ${n("patient")} patients differ`,
      );
      // What a reader gets (lib/specialties/read.ts: the catalogue's names, from the rows)
      // against the list as written: another spelling, a name twice, a blank.
      const spelled = await one(
        `select (select count(*) from users u
                  where u.doctor_specialty is not null
                    and u.doctor_specialty is distinct from array(
                      select s.name from user_specialties us join specialties s on s.id = us.specialty_id
                       where us.user_id = u.id order by us.position, s.name))::int as people,
                (select count(*) from patients p
                  where p.specialties is not null
                    and p.specialties is distinct from array(
                      select s.name from patient_specialties ps join specialties s on s.id = ps.specialty_id
                       where ps.patient_id = p.id order by ps.position, s.name))::int as patients`,
      );
      console.log(
        `  lists that read differently from how they were written: ${spelled.people} people, ${spelled.patients} patients`,
      );
      console.log("  (another spelling than the catalogue's, a name twice, a blank; the reader gives the catalogue's name)");
      console.log("");
    }

    console.log("App versions phones registered with (push_devices)");
    if (await exists("push_devices")) {
      const versions = (
        await client.query(
          `select platform::text as platform,
                  coalesce(nullif(btrim(app_version), ''), '(not reported)')
                    || coalesce(' (' || nullif(btrim(build_number), '') || ')', '') as version,
                  count(*)::int as phones,
                  count(*) filter (where last_seen_at > now() - interval '30 days')::int as seen_30_days
             from push_devices
            group by 1, 2
            order by 1, 2`,
        )
      ).rows as Array<{ platform: string; version: string; phones: number; seen_30_days: number }>;
      if (versions.length === 0) console.log("  none");
      for (const v of versions) {
        console.log(`  ${v.platform} ${v.version}: ${v.phones} phones (${v.seen_30_days} seen in the last 30 days)`);
      }
    } else {
      console.log("  this database has no push_devices table");
    }
    await client.query("ROLLBACK");
    return 0;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("✖ The report could not be made:", String(error).slice(0, 300));
    return 1;
  } finally {
    client.release();
    await pool.end();
  }
}

main().then((code) => process.exit(code));
