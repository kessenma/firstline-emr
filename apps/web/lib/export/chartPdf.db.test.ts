// The chart PDF loader (loadChartPdf.ts) against a real Postgres. Runs only when
// PDF_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It adds a made-up
// patient with notes and removes it again.
//
//   PDF_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/export
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import { buildExportPayload } from "./chartPdf";
import { loadChartPdfRows } from "./loadChartPdf";

const url = process.env.PDF_TEST_DATABASE_URL;

describe.skipIf(!url)("chart PDF loader on a scratch database", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  const patientIds: string[] = [];

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 2 });
    db = drizzle(pool, { schema });
  });

  afterAll(async () => {
    if (patientIds.length) await db.delete(schema.patients).where(inArray(schema.patients.id, patientIds));
    await pool.end();
  });

  test("loads the seeded patient's finished notes, newest first, and no drafts", async () => {
    const [mahmoud] = await db
      .select({ id: schema.patients.id })
      .from(schema.patients)
      .where(eq(schema.patients.firstName, "Mahmoud"))
      .limit(1);
    const all = await db
      .select({ id: schema.notes.id, draft: schema.notes.draft })
      .from(schema.notes)
      .where(eq(schema.notes.patientId, mahmoud.id));
    const finished = all.filter((n) => !n.draft).map((n) => n.id);
    expect(finished.length).toBeGreaterThan(0);

    const rows = await loadChartPdfRows(db, mahmoud.id);
    expect(rows).not.toBeNull();
    expect(rows!.notes.map((n) => n.id).sort()).toEqual([...finished].sort());
    const dates = rows!.notes.map((n) => new Date(n.date).getTime());
    expect(dates).toEqual([...dates].sort((a, b) => b - a));
    expect(rows!.telegramThread?.messages?.length ?? 0).toBeGreaterThan(0);
  });

  test("a made-up patient: drafts stay out; Full and Anonymous print the finished note", async () => {
    const [p] = await db
      .insert(schema.patients)
      .values({ firstName: "Made-up", lastName: "Zzpdf Testperson", gender: "Female" })
      .returning({ id: schema.patients.id });
    patientIds.push(p.id);
    await db.insert(schema.notes).values([
      {
        patientId: p.id,
        email: "made-up@example.test",
        noteType: "blank",
        authorName: "Zzauthor Sample",
        content: { noteField: "Finished made-up note" },
        draft: false,
        date: new Date("2026-11-01T09:00:00Z"),
      },
      {
        patientId: p.id,
        email: "made-up@example.test",
        noteType: "blank",
        authorName: "Zzauthor Sample",
        content: { noteField: "Draft made-up note" },
        draft: true,
        date: new Date("2026-11-02T09:00:00Z"),
      },
    ]);

    const rows = await loadChartPdfRows(db, p.id);
    expect(rows!.notes).toHaveLength(1);
    expect(rows!.telegramThread).toBeNull();

    const full = JSON.stringify(buildExportPayload(rows!, "full"));
    expect(full).toContain("Finished made-up note");
    expect(full).toContain("Zzauthor Sample");
    expect(full).not.toContain("Draft made-up note");

    const anon = JSON.stringify(buildExportPayload(rows!, "anon"));
    expect(anon).toContain("Finished made-up note");
    expect(anon).not.toContain("Zzauthor");
    expect(anon).not.toContain("Zzpdf");
    expect(anon).not.toContain("example.test");
  });

  test("no patient: null", async () => {
    expect(await loadChartPdfRows(db, "00000000-0000-4000-8000-000000000000")).toBeNull();
  });
});
