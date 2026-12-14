// lib/fhir/api/derivedIndex.ts
//
// Read by id for resources that have no row of their own (RF6, RD8): a patient's diagnosis and
// chief complaint (Condition), smoking, drinking and other drugs (Observation), care team
// (CareTeam), each visit's BMI (Observation), medicine-order lines without a uuid and prescription
// lines read from the old JSON array (MedicationRequest). Their ids are uuid v5 of the owner's id
// and a field, which can't be reversed, so this in-process index maps each such id to its patient.
//
// Built on first use from every patient, visit, medicine order and prescription (P7-0 measured
// ~60 ms for 10 000 patients and 20 000 visits); on a miss it is extended with rows changed since
// the last build (by `updated_at`, with an overlap for other processes' clocks), at most once per
// REFRESH_MS, so a flood of unknown ids costs one small query a minute. A miss after that is a
// 404. Entries of deleted patients stay until the process restarts: the reader finds the patient
// gone and answers 404 or 410 from the deletion records.

import { sql } from "drizzle-orm";
import { db as appDb } from "@/db";
import { PATIENT_FIELD, patientFieldId, rxLineId, derivedUuid } from "../ids";
import { CARE_TEAM_FIELD } from "../mappers/careTeam";
import { bmiObservationId } from "../mappers/observation";

type IndexDb = Pick<typeof appDb, "execute">;

/** At most one extension per this long (RD8). */
export const DERIVED_INDEX_REFRESH_MS = 60_000;
/** Rows changed this long before the last build are read again on extension (other clocks). */
const OVERLAP_MS = 2 * 60_000;

const PATIENT_FIELDS = [
  PATIENT_FIELD.primaryDiagnosis,
  PATIENT_FIELD.chiefComplaint,
  PATIENT_FIELD.smoking,
  PATIENT_FIELD.drinking,
  PATIENT_FIELD.otherDrugs,
  CARE_TEAM_FIELD,
] as const;

/** Medicine-order line id when the line has no uuid (medOrder.ts → medOrderLineId). */
function medOrderLineDerivedId(orderId: string, index: number): string {
  return derivedUuid(`${orderId.toLowerCase()}:line:${index}`);
}

interface OwnerRows {
  patients: string[];
  visits: Array<{ id: string; patient_id: string }>;
  medOrders: Array<{ id: string; patient_id: string; n: number }>;
  rxOrders: Array<{ id: string; patient_id: string; n: number }>;
}

/** Pure: the derived ids of the given rows, each mapped to its patient. */
export function derivedEntries(rows: OwnerRows): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const p of rows.patients) for (const f of PATIENT_FIELDS) out.push([patientFieldId(p, f), p]);
  for (const v of rows.visits) out.push([bmiObservationId(v.id), v.patient_id]);
  for (const o of rows.medOrders) for (let i = 0; i < o.n; i++) out.push([medOrderLineDerivedId(o.id, i), o.patient_id]);
  for (const o of rows.rxOrders) for (let i = 0; i < o.n; i++) out.push([rxLineId(o.id, i), o.patient_id]);
  return out;
}

async function readOwners(db: IndexDb, since: Date | null): Promise<OwnerRows> {
  const changed = (col: string) =>
    since ? sql`WHERE ${sql.raw(col)} > ${since.toISOString()}::timestamptz` : sql``;
  const [p, v, m, r] = await Promise.all([
    db.execute(sql`SELECT id::text AS id FROM patients ${changed("updated_at")}`),
    db.execute(sql`SELECT id::text AS id, patient_id::text AS patient_id FROM patient_encounters ${changed("updated_at")}`),
    db.execute(sql`SELECT id::text AS id, patient_id::text AS patient_id,
        CASE WHEN json_typeof(medications) = 'array' THEN json_array_length(medications) ELSE 0 END AS n
      FROM med_orders ${changed("updated_at")}`),
    db.execute(sql`SELECT id::text AS id, patient_id::text AS patient_id,
        CASE WHEN json_typeof(prescriptions) = 'array' THEN json_array_length(prescriptions) ELSE 0 END AS n
      FROM rx_orders ${changed("updated_at")}`),
  ]);
  return {
    patients: (p.rows as Array<{ id: string }>).map((x) => x.id),
    visits: v.rows as OwnerRows["visits"],
    medOrders: (m.rows as Array<{ id: string; patient_id: string; n: number | string }>).map((x) => ({ ...x, n: Number(x.n) })),
    rxOrders: (r.rows as Array<{ id: string; patient_id: string; n: number | string }>).map((x) => ({ ...x, n: Number(x.n) })),
  };
}

export class DerivedIndex {
  private map = new Map<string, string>();
  /** Start of the last build or extension (its rows are complete up to here, minus clocks). */
  private builtFrom: Date | null = null;
  private lastRefreshMs = -Infinity;
  private pending: Promise<void> | null = null;

  constructor(private readonly db: IndexDb = appDb) {}

  get size(): number {
    return this.map.size;
  }

  private refresh(now: Date, full: boolean): Promise<void> {
    if (this.pending) return this.pending;
    this.pending = (async () => {
      try {
        const startedAt = new Date();
        const since = full || !this.builtFrom ? null : new Date(this.builtFrom.getTime() - OVERLAP_MS);
        for (const [id, patientId] of derivedEntries(await readOwners(this.db, since))) this.map.set(id, patientId);
        this.builtFrom = startedAt;
        this.lastRefreshMs = now.getTime();
      } finally {
        this.pending = null;
      }
    })();
    return this.pending;
  }

  /** The patient a derived id belongs to, or null. `now` is for the refresh throttle. */
  async lookup(id: string, now: Date = new Date()): Promise<string | null> {
    const key = id.toLowerCase();
    if (!this.builtFrom) await this.refresh(now, true);
    const hit = this.map.get(key);
    if (hit) return hit;
    if (now.getTime() - this.lastRefreshMs < DERIVED_INDEX_REFRESH_MS) return null;
    await this.refresh(now, false);
    return this.map.get(key) ?? null;
  }

  /** Forgets everything (tests). */
  reset(): void {
    this.map.clear();
    this.builtFrom = null;
    this.lastRefreshMs = -Infinity;
  }
}

/** The process's index on the app database. */
export const derivedIndex = new DerivedIndex();
