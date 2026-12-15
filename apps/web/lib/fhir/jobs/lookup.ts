// lib/fhir/jobs/lookup.ts
//
// Turning what an admin types on the command line into ids (OpenEMR plan, Phase 8 → Routes):
// a patient by id or record number, a mission by id or exact name. Used by
// `GET /api/admin/data-exchange/lookup` and `…/patients/{ref}/bundle`. Reads only: no log row,
// and nothing but ids and mission names leaves (no patient content).

import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { missions, patients } from "@/db/schema";
import type { LookupResponse } from "@firstline/shared/cli";
import { JobApiError } from "./service";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Record numbers are shown padded to six digits ("000068"); up to nine digits fit an integer. */
const MRN_RE = /^\d{1,9}$/;

export const LOOKUP_LIMITS = { patients: 200, missions: 20, nameMax: 255 } as const;

export type PatientRef = { kind: "id"; id: string } | { kind: "mrn"; mrn: number };

/** A patient id or record number as typed, or null when it is neither. */
export function parsePatientRef(ref: string): PatientRef | null {
  const s = ref.trim();
  if (UUID_RE.test(s)) return { kind: "id", id: s.toLowerCase() };
  if (MRN_RE.test(s)) {
    const mrn = Number(s);
    return mrn > 0 ? { kind: "mrn", mrn } : null;
  }
  return null;
}

/** What the lookup reads; replaceable in tests. */
export interface LookupStore {
  patientIdsByIds(ids: string[]): Promise<string[]>;
  patientIdsByMrns(mrns: number[]): Promise<Array<{ id: string; mrn: number }>>;
  missionsByIds(ids: string[]): Promise<Array<{ id: string; name: string }>>;
  missionsByNames(names: string[]): Promise<Array<{ id: string; name: string }>>;
}

export const dbLookupStore: LookupStore = {
  async patientIdsByIds(ids) {
    if (!ids.length) return [];
    const rows = await db.select({ id: patients.id }).from(patients).where(inArray(patients.id, ids));
    return rows.map((r) => r.id);
  },
  async patientIdsByMrns(mrns) {
    if (!mrns.length) return [];
    const rows = await db
      .select({ id: patients.id, mrn: patients.mrn })
      .from(patients)
      .where(inArray(patients.mrn, mrns));
    return rows.filter((r): r is { id: string; mrn: number } => typeof r.mrn === "number");
  },
  async missionsByIds(ids) {
    if (!ids.length) return [];
    return db.select({ id: missions.id, name: missions.name }).from(missions).where(inArray(missions.id, ids));
  },
  async missionsByNames(names) {
    if (!names.length) return [];
    return db.select({ id: missions.id, name: missions.name }).from(missions).where(inArray(missions.name, names));
  },
};

/** One patient by id or record number; null when there is none. 400 for anything else. */
export async function resolvePatientRef(ref: string, store: LookupStore = dbLookupStore): Promise<string | null> {
  const parsed = parsePatientRef(ref);
  if (!parsed) throw new JobApiError(400, "Give a patient id or record number");
  if (parsed.kind === "id") return (await store.patientIdsByIds([parsed.id]))[0] ?? null;
  return (await store.patientIdsByMrns([parsed.mrn]))[0]?.id ?? null;
}

/** The answer of GET /lookup for the given `patient` and `mission` values. */
export async function lookup(
  query: { patients: string[]; missions: string[] },
  store: LookupStore = dbLookupStore,
): Promise<LookupResponse> {
  if (query.patients.length > LOOKUP_LIMITS.patients) {
    throw new JobApiError(400, `Look up at most ${LOOKUP_LIMITS.patients} patients at once`);
  }
  if (query.missions.length > LOOKUP_LIMITS.missions) {
    throw new JobApiError(400, `Look up at most ${LOOKUP_LIMITS.missions} missions at once`);
  }

  const parsed = query.patients.map((ref) => ({ ref, p: parsePatientRef(ref) }));
  const bad = parsed.filter((x) => !x.p).map((x) => x.ref);
  if (bad.length) throw new JobApiError(400, "Give patient ids or record numbers", bad.slice(0, 5));
  const ids = parsed.flatMap((x) => (x.p?.kind === "id" ? [x.p.id] : []));
  const mrns = parsed.flatMap((x) => (x.p?.kind === "mrn" ? [x.p.mrn] : []));
  const [foundIds, foundMrns] = await Promise.all([store.patientIdsByIds(ids), store.patientIdsByMrns(mrns)]);
  const idSet = new Set(foundIds);
  const byMrn = new Map(foundMrns.map((r) => [r.mrn, r.id]));
  const patientAnswers = parsed.map(({ ref, p }) => ({
    ref,
    id: p!.kind === "id" ? (idSet.has(p!.id) ? p!.id : null) : (byMrn.get(p!.mrn) ?? null),
  }));

  const names = query.missions.map((m) => m.trim()).filter((m) => m.length > 0);
  if (names.some((n) => n.length > LOOKUP_LIMITS.nameMax)) throw new JobApiError(400, "Mission name too long");
  const missionIds = names.filter((n) => UUID_RE.test(n)).map((n) => n.toLowerCase());
  const missionNames = names.filter((n) => !UUID_RE.test(n));
  const [byId, byName] = await Promise.all([store.missionsByIds(missionIds), store.missionsByNames(missionNames)]);
  const missionAnswers = names.map((name) => ({
    name,
    matches: UUID_RE.test(name)
      ? byId.filter((m) => m.id === name.toLowerCase())
      : byName.filter((m) => m.name === name),
  }));

  return { missions: missionAnswers, patients: patientAnswers };
}
