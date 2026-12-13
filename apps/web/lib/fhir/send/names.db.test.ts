// The patient-names read (names.ts) against a real Postgres: only the patients in that send's
// report, removed patients left out, other kinds refused, and no data_exchange_log row written.
// Runs only when SEND_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It adds made-up
// patients and jobs and removes them again.
//
//   SEND_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/fhir/send
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import type { JobsDb } from "../jobs/runner";

const url = process.env.SEND_TEST_DATABASE_URL;

describe.skipIf(!url)("patient names of a send on a scratch database", () => {
  let pool: Pool;
  let db: JobsDb;
  let names: typeof import("./names");
  let adminId: string;
  const patientIds: string[] = [];
  const jobIds: string[] = [];

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 2 });
    db = drizzle(pool, { schema }) as unknown as JobsDb;
    names = await import("./names");
    const [admin] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, "amira@demo.firstline.local"))
      .limit(1);
    adminId = admin.id;
  });

  afterAll(async () => {
    if (jobIds.length) await db.delete(schema.fhirJobs).where(inArray(schema.fhirJobs.id, jobIds));
    if (patientIds.length) await db.delete(schema.patients).where(inArray(schema.patients.id, patientIds));
    await pool.end();
  });

  async function newPatient(firstName: string, lastName: string) {
    const [p] = await db.insert(schema.patients).values({ firstName, lastName, gender: "Female" }).returning({ id: schema.patients.id });
    patientIds.push(p.id);
    return p.id;
  }

  async function newJob(kind: "send" | "import_file", sendIds: string[]) {
    const report = {
      byType: {},
      send: sendIds.map((patientId) => ({ patientId, ready: true, reasons: [], externalId: null, items: [] })),
    };
    const [j] = await db
      .insert(schema.fhirJobs)
      .values({ kind, status: "done", createdById: adminId, report: report as unknown as Record<string, unknown> })
      .returning({ id: schema.fhirJobs.id });
    jobIds.push(j.id);
    return j.id;
  }

  const logRows = async () => {
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.dataExchangeLog);
    return r.n;
  };

  test("names of the report's patients only; removed ones left out; no log row", async () => {
    const a = await newPatient("Made-up Rana", "Zzfu Testperson");
    const b = await newPatient("Made-up Omar", "Zzfu Sample");
    const other = await newPatient("Made-up Not", "Zzfu Inthisjob");
    const gone = await newPatient("Made-up Gone", "Zzfu Removed");
    const jobId = await newJob("send", [a, b, gone]);
    await db.delete(schema.patients).where(eq(schema.patients.id, gone));

    const before = await logRows();
    const res = await names.patientNamesRoute(new Request("http://localhost/x"), jobId, {
      verify: async () => ({ userId: adminId, isAdmin: true }),
      actor: async (userId) => ({ userId, name: "Made-up Admin" }),
      names: (id) => names.patientNamesForJob(id, db),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      names: { [a]: "Made-up Rana Zzfu Testperson", [b]: "Made-up Omar Zzfu Sample" },
    });
    expect(Object.keys((await names.patientNamesForJob(jobId, db)).names)).not.toContain(other);
    expect(await logRows()).toBe(before);
  });

  test("unknown job 404; a job that isn't a send 400", async () => {
    const importJob = await newJob("import_file", []);
    await expect(names.patientNamesForJob("00000000-0000-4000-8000-00000000ffff", db)).rejects.toMatchObject({ status: 404 });
    await expect(names.patientNamesForJob("not-a-uuid", db)).rejects.toMatchObject({ status: 404 });
    await expect(names.patientNamesForJob(importJob, db)).rejects.toMatchObject({ status: 400 });
  });
});
