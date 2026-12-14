// lib/visits/legacy.ts
// Rows of the old `visits` table (one column per lab) → one in-person visit plus one observation
// per filled column. The Phase 4 migration does the same in SQL (expected to find no rows
// anywhere); its test computes the expected rows with this planner. Lab report files
// (`file_upload_urls`) are not carried (Q84).

import { derivedUuid } from "@/lib/fhir/ids";
import {
  LOINC_SYSTEM,
  VITAL_SIGNS,
  labByKey,
  type LabKey,
  type ObservationCategory,
  type ObservationComponent,
} from "@firstline/shared/visits";

/** An old `visits` row as node-pg returns it (snake_case, `real` as number). */
export interface LegacyVisitRow {
  id: string;
  patient_id: string;
  visit_date: Date | string;
  temp: number | null;
  blood_pressure: string | null;
  hba1c: number | null;
  albumin: number | null;
  s_protein: number | null;
  crp: number | null;
  esr: number | null;
  hgb_hct: number | null;
  wbc: number | null;
  platelets: number | null;
  pt: number | null;
  ptt: number | null;
  inr: number | null;
  alk_phos: number | null;
  ast: number | null;
  alt: number | null;
  type_and_screen: string | null;
  covid_test: "pos" | "neg" | null;
  urinalysis: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

type ColumnKind = "number" | "text" | "blood_pressure" | "covid";

export interface LegacyColumnDef {
  column: keyof LegacyVisitRow;
  kind: ColumnKind;
  category: ObservationCategory;
  /** Null for `hgb_hct`: one number that may be either, so it stays uncoded. */
  code: string | null;
  codeDisplay: string | null;
  text: string;
}

const labCol = (column: keyof LegacyVisitRow, key: LabKey, kind: ColumnKind = "number"): LegacyColumnDef => {
  const def = labByKey(key);
  return { column, kind, category: "laboratory", code: def.code, codeDisplay: def.display, text: def.label };
};

/** Old columns in table order. The migration's SQL lists the same columns, codes and labels. */
export const LEGACY_VISIT_COLUMNS: readonly LegacyColumnDef[] = [
  {
    column: "temp",
    kind: "number",
    category: "vital_signs",
    code: VITAL_SIGNS.temperature.code,
    codeDisplay: VITAL_SIGNS.temperature.display,
    text: VITAL_SIGNS.temperature.label,
  },
  {
    column: "blood_pressure",
    kind: "blood_pressure",
    category: "vital_signs",
    code: VITAL_SIGNS.blood_pressure.code,
    codeDisplay: VITAL_SIGNS.blood_pressure.display,
    text: VITAL_SIGNS.blood_pressure.label,
  },
  labCol("hba1c", "hba1c"),
  labCol("albumin", "albumin"),
  labCol("s_protein", "total_protein"),
  labCol("crp", "crp"),
  labCol("esr", "esr"),
  { column: "hgb_hct", kind: "number", category: "laboratory", code: null, codeDisplay: null, text: "Hgb/Hct" },
  labCol("wbc", "wbc"),
  labCol("platelets", "platelets"),
  labCol("pt", "pt"),
  labCol("ptt", "ptt"),
  labCol("inr", "inr"),
  labCol("alk_phos", "alk_phos"),
  labCol("ast", "ast"),
  labCol("alt", "alt"),
  labCol("type_and_screen", "type_and_screen", "text"),
  labCol("covid_test", "covid_test", "covid"),
  labCol("urinalysis", "urinalysis", "text"),
];

export interface PlannedLegacyEncounter {
  /** The old visit's id. */
  id: string;
  patientId: string;
  class: "AMB";
  status: "finished";
  source: "legacy_visits";
  startAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface PlannedLegacyObservation {
  /** uuid v5 of `<visit id>:legacy-visit:<column>`. */
  id: string;
  patientId: string;
  encounterId: string;
  category: ObservationCategory;
  codeSystem: string | null;
  code: string | null;
  codeDisplay: string | null;
  text: string;
  valueNum: number | null;
  unit: string | null;
  valueText: string | null;
  components: ObservationComponent[] | null;
  effectiveAt: Date;
  status: "final";
  source: "legacy_visits";
}

// ASCII whitespace only, matching the migration's `[ \t\n\r\f\v]`.
const EDGE_SPACE = /^[ \t\n\r\f\v]+|[ \t\n\r\f\v]+$/g;
const BP = /^([0-9]{2,3}(?:\.[0-9]+)?)[ \t]*\/[ \t]*([0-9]{2,3}(?:\.[0-9]+)?)$/;
const MMHG = "mm[Hg]";

export function legacyObservationId(visitId: string, column: string): string {
  return derivedUuid(`${visitId.toLowerCase()}:legacy-visit:${column}`);
}

/** Systolic and diastolic as components when the text reads like `120/80`, else null. */
export function parseBloodPressure(text: string): ObservationComponent[] | null {
  const m = BP.exec(text);
  if (!m) return null;
  const [systolic, diastolic] = VITAL_SIGNS.blood_pressure.components ?? [];
  return [
    { code: systolic.code, value: Number(m[1]), unit: MMHG },
    { code: diastolic.code, value: Number(m[2]), unit: MMHG },
  ];
}

/** One old row → its visit and observations (none for an empty column). */
export function planLegacyVisit(row: LegacyVisitRow): {
  encounter: PlannedLegacyEncounter;
  observations: PlannedLegacyObservation[];
} {
  const at = new Date(row.visit_date);
  const encounter: PlannedLegacyEncounter = {
    id: row.id,
    patientId: row.patient_id,
    class: "AMB",
    status: "finished",
    source: "legacy_visits",
    startAt: at,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
  const observations: PlannedLegacyObservation[] = [];
  for (const def of LEGACY_VISIT_COLUMNS) {
    const raw = row[def.column];
    if (raw === null || raw === undefined) continue;
    let valueNum: number | null = null;
    let valueText: string | null = null;
    let components: ObservationComponent[] | null = null;
    if (def.kind === "number") {
      if (typeof raw !== "number" || !Number.isFinite(raw)) continue;
      valueNum = raw;
    } else if (def.kind === "covid") {
      valueText = raw === "pos" ? "Positive" : raw === "neg" ? "Negative" : null;
      if (valueText === null) continue;
    } else {
      const t = String(raw).replace(EDGE_SPACE, "");
      if (t === "") continue;
      if (def.kind === "blood_pressure") components = parseBloodPressure(t);
      if (!components) valueText = t;
    }
    observations.push({
      id: legacyObservationId(row.id, def.column),
      patientId: row.patient_id,
      encounterId: row.id,
      category: def.category,
      codeSystem: def.code ? LOINC_SYSTEM : null,
      code: def.code,
      codeDisplay: def.codeDisplay,
      text: def.text,
      valueNum,
      unit: null,
      valueText,
      components,
      effectiveAt: at,
      status: "final",
      source: "legacy_visits",
    });
  }
  return { encounter, observations };
}
