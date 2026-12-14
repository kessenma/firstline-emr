// The export sources with an API filter (Phase 7, RD6, RD7, RD10), against a real Postgres. Runs
// only when FHIRAPI_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply`, `bun scripts/load-codes.ts --startup` and
// `bun scripts/seed-demo.ts`. It moves a few seed patients to a made-up mission and puts them
// back afterwards.
//
//   FHIRAPI_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/fhir/api/filter.db
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import type { FhirResource } from "../types";
import type { ApiFilter } from "./types";

const url = process.env.FHIRAPI_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const CTX = { serverUrl: "https://emr.example.org", now: () => new Date("2026-12-14T12:00:00Z") };

/** The patient a resource belongs to, or null for Organization, Location, Practitioner. */
function patientOf(r: FhirResource): string | null {
  if (r.resourceType === "Patient") return r.id ?? null;
  const ref = (r as { subject?: { reference?: string }; patient?: { reference?: string } }).subject?.reference ??
    (r as { patient?: { reference?: string } }).patient?.reference;
  return ref?.startsWith("Patient/") ? ref.slice("Patient/".length) : null;
}

describe.skipIf(!url)("export sources with an API filter", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let sources: typeof import("../export/sources");
  let missionA: string;
  let missionB: string;
  let moved: Array<{ id: string; missionId: string | null }> = [];
  const touched: Array<{ id: string; updatedAt: Date }> = [];

  async function readAll(filter?: ApiFilter): Promise<FhirResource[]> {
    const out: FhirResource[] = [];
    for (const source of sources.databaseSources()) {
      let after: string | null = null;
      for (;;) {
        const rows = await source.fetch(after, 7, CTX, filter);
        for (const row of rows) out.push(...row.resources);
        if (rows.length < 7) break;
        after = rows[rows.length - 1].key;
      }
    }
    return out;
  }
  const key = (r: FhirResource) => `${r.resourceType}/${r.id}`;

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 3 });
    db = drizzle(pool, { schema });
    sources = await import("../export/sources");
    const [a] = await db.select({ id: schema.missions.id }).from(schema.missions).limit(1);
    missionA = a.id;
    const [b] = await db
      .insert(schema.missions)
      .values({ name: "Zzfilter made-up mission", country: "Made-up Land" })
      .returning({ id: schema.missions.id });
    missionB = b.id;
    const some = await db
      .select({ id: schema.patients.id, missionId: schema.patients.missionId })
      .from(schema.patients)
      .orderBy(schema.patients.id)
      .limit(4);
    moved = some;
    await db.update(schema.patients).set({ missionId: missionB }).where(inArray(schema.patients.id, some.map((p) => p.id)));
  });

  afterAll(async () => {
    for (const p of moved) await db.update(schema.patients).set({ missionId: p.missionId }).where(eq(schema.patients.id, p.id));
    for (const t of touched) {
      await db.update(schema.patientListItems).set({ updatedAt: t.updatedAt }).where(eq(schema.patientListItems.id, t.id));
    }
    await db.delete(schema.missions).where(eq(schema.missions.id, missionB));
    await pool.end();
  });

  test("a mission filter returns exactly the unfiltered resources of that mission's patients", async () => {
    const all = await readAll();
    const inB = new Set(moved.map((p) => p.id));
    const filtered = await readAll({ missionIds: [missionB] });
    const expected = all
      .filter((r) => {
        if (r.resourceType === "Location") return r.id === missionB;
        const pid = patientOf(r);
        return pid === null ? true : inB.has(pid);
      })
      .map(key)
      .sort();
    expect(filtered.map(key).sort()).toEqual(expected);
    expect(filtered.some((r) => r.resourceType === "Patient")).toBe(true);
    // Byte for byte the same resources as unfiltered.
    const byKey = new Map(all.map((r) => [key(r), JSON.stringify(r)]));
    for (const r of filtered) expect(JSON.stringify(r)).toBe(byKey.get(key(r))!);
  });

  test("no missions → no patient data and no Location; given patients → only theirs", async () => {
    const none = await readAll({ missionIds: [] });
    expect(none.filter((r) => patientOf(r) !== null || r.resourceType === "Location")).toEqual([]);
    const one = moved[0].id;
    const onlyOne = await readAll({ missionIds: null, patientIds: [one] });
    const pids = new Set(onlyOne.map(patientOf).filter(Boolean));
    expect([...pids]).toEqual([one]);
  });

  test("a time window returns the rows changed in it", async () => {
    const [item] = await db
      .select({ id: schema.patientListItems.id, updatedAt: schema.patientListItems.updatedAt, patientId: schema.patientListItems.patientId })
      .from(schema.patientListItems)
      .where(eq(schema.patientListItems.kind, "problem"))
      .limit(1);
    touched.push({ id: item.id, updatedAt: item.updatedAt });
    const [{ now }] = (await db.execute(sql`SELECT now() + interval '1 hour' AS now`)).rows as Array<{ now: Date }>;
    const at = new Date(now);
    await db.update(schema.patientListItems).set({ updatedAt: at }).where(eq(schema.patientListItems.id, item.id));
    const since = new Date(at.getTime() - 1000);
    const changed = await readAll({ missionIds: null, since });
    expect(changed.map(key)).toEqual([`Condition/${item.id}`]);
    expect(await readAll({ missionIds: null, since, until: new Date(at.getTime() - 1) })).toEqual([]);
    expect((await readAll({ missionIds: null, since: at })).map(key)).toEqual([]);
  });

  test("Organization without a profile row: there for an end time alone, unchanged for a _since", async () => {
    const profiles = await db.select({ id: schema.organizationProfile.id }).from(schema.organizationProfile).limit(1);
    if (profiles.length) {
      console.warn("organization_profile has a row on this database; the no-row case isn't checked");
      return;
    }
    const org = sources.databaseSources().find((s) => s.resourceType === "Organization")!;
    const types = async (filter?: ApiFilter) => (await org.fetch(null, 10, CTX, filter)).flatMap((r) => r.resources).map((r) => r.resourceType);
    const until = new Date(Date.now() - 10 * 60_000);
    expect(await types()).toEqual(["Organization"]);
    expect(await types({ missionIds: null, until })).toEqual(["Organization"]);
    expect(await types({ missionIds: [missionB], until })).toEqual(["Organization"]);
    expect(await types({ missionIds: null, since: new Date(0), until })).toEqual([]);
    expect(await types({ missionIds: null, since: new Date(0) })).toEqual([]);
  });
});
