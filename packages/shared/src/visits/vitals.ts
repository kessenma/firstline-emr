// Vital signs and the pre-op lab set, with their codes, so visits work with no code list loaded.
//
// Vital-sign codes are the ones OpenEMR writes (E2 in phase-4-visits.md). Lab codes replace the
// columns of the old `visits` table; each is marked `verify` until P4-F checks it against the
// LOINC file. Ranges are plausibility limits for a warning, never a block.

export const LOINC_SYSTEM = "http://loinc.org";
export const UCUM_SYSTEM = "http://unitsofmeasure.org";

export interface UnitChoice {
  /** UCUM code stored in `patient_observations.unit`. */
  ucum: string;
  /** Short label for forms. */
  label: string;
  /** Values outside [min, max] get a warning. */
  min: number;
  max: number;
}

export interface VitalSignDef {
  key: VitalSignKey;
  code: string;
  /** LOINC display name. */
  display: string;
  /** Label as shown (stored in `patient_observations.text`). */
  label: string;
  /** First unit is the default (metric first, Q74). */
  units: readonly UnitChoice[];
  /** Readings with parts (blood pressure). */
  components?: readonly { key: string; code: string; display: string; unit: UnitChoice }[];
  /** Computed here, exported to files only, never sent to OpenEMR (E2). */
  computed?: boolean;
}

export type VitalSignKey =
  | "temperature"
  | "heart_rate"
  | "respiratory_rate"
  | "blood_pressure"
  | "oxygen_saturation"
  | "height"
  | "weight"
  | "bmi";

const MMHG: UnitChoice = { ucum: "mm[Hg]", label: "mmHg", min: 20, max: 260 };

export const VITAL_SIGNS: Record<VitalSignKey, VitalSignDef> = {
  temperature: {
    key: "temperature",
    code: "8310-5",
    display: "Body temperature",
    label: "Temperature",
    units: [
      { ucum: "Cel", label: "°C", min: 30, max: 45 },
      { ucum: "[degF]", label: "°F", min: 86, max: 113 },
    ],
  },
  heart_rate: {
    key: "heart_rate",
    code: "8867-4",
    display: "Heart rate",
    label: "Pulse",
    units: [{ ucum: "/min", label: "/min", min: 20, max: 250 }],
  },
  respiratory_rate: {
    key: "respiratory_rate",
    code: "9279-1",
    display: "Respiratory rate",
    label: "Respiration",
    units: [{ ucum: "/min", label: "/min", min: 4, max: 80 }],
  },
  blood_pressure: {
    key: "blood_pressure",
    code: "85354-9",
    display: "Blood pressure panel with all children optional",
    label: "Blood pressure",
    units: [MMHG],
    components: [
      {
        key: "systolic",
        code: "8480-6",
        display: "Systolic blood pressure",
        unit: { ...MMHG, min: 50, max: 260 },
      },
      {
        key: "diastolic",
        code: "8462-4",
        display: "Diastolic blood pressure",
        unit: { ...MMHG, min: 20, max: 160 },
      },
    ],
  },
  oxygen_saturation: {
    key: "oxygen_saturation",
    code: "59408-5",
    display: "Oxygen saturation in Arterial blood by Pulse oximetry",
    label: "SpO2",
    units: [{ ucum: "%", label: "%", min: 50, max: 100 }],
  },
  height: {
    key: "height",
    code: "8302-2",
    display: "Body height",
    label: "Height",
    units: [
      { ucum: "cm", label: "cm", min: 30, max: 250 },
      { ucum: "[in_i]", label: "in", min: 12, max: 100 },
    ],
  },
  weight: {
    key: "weight",
    code: "29463-7",
    display: "Body weight",
    label: "Weight",
    units: [
      { ucum: "kg", label: "kg", min: 0.5, max: 350 },
      { ucum: "[lb_av]", label: "lb", min: 1, max: 770 },
    ],
  },
  bmi: {
    key: "bmi",
    code: "39156-5",
    display: "Body mass index (BMI) [Ratio]",
    label: "BMI",
    units: [{ ucum: "kg/m2", label: "kg/m²", min: 10, max: 80 }],
    computed: true,
  },
};

/** The vital sign with this LOINC code, or undefined. */
export function vitalSignByCode(code: string | null | undefined): VitalSignDef | undefined {
  if (!code) return undefined;
  return Object.values(VITAL_SIGNS).find((v) => v.code === code);
}

/** True when `value` in `unit` is outside the plausible range for that vital (warn only). */
export function isOutsideRange(key: VitalSignKey, value: number, unit: string): boolean {
  const def = VITAL_SIGNS[key];
  const choice = def.units.find((u) => u.ucum === unit);
  if (!choice) return false;
  return value < choice.min || value > choice.max;
}

export type LabKey =
  | "hba1c"
  | "albumin"
  | "total_protein"
  | "crp"
  | "esr"
  | "hemoglobin"
  | "hematocrit"
  | "wbc"
  | "platelets"
  | "pt"
  | "ptt"
  | "inr"
  | "alk_phos"
  | "ast"
  | "alt"
  | "type_and_screen"
  | "covid_test"
  | "urinalysis";

export interface LabDef {
  key: LabKey;
  code: string;
  display: string;
  label: string;
  /** `quantity`: value_num + unit; `text`: value_text. */
  valueKind: "quantity" | "text";
  /** Usual UCUM unit for `quantity` labs. */
  unit: string | null;
  /** LOINC code not yet checked against the LOINC file (P4-F). */
  verify: true;
}

const lab = (
  key: LabKey,
  code: string,
  label: string,
  display: string,
  unit: string | null,
): LabDef => ({
  key,
  code,
  display,
  label,
  valueKind: unit === null ? "text" : "quantity",
  unit,
  verify: true,
});

/** The pre-op lab set, in form order. Replaces the lab columns of the old `visits` table. */
export const PRE_OP_LABS: readonly LabDef[] = [
  lab("hba1c", "4548-4", "HbA1c", "Hemoglobin A1c/Hemoglobin.total in Blood", "%"),
  lab("albumin", "1751-7", "Albumin", "Albumin [Mass/volume] in Serum or Plasma", "g/dL"),
  lab("total_protein", "2885-2", "Total protein", "Protein [Mass/volume] in Serum or Plasma", "g/dL"),
  lab("crp", "1988-5", "CRP", "C reactive protein [Mass/volume] in Serum or Plasma", "mg/L"),
  lab("esr", "4537-7", "ESR", "Erythrocyte [Sedimentation Rate] in Blood by Westergren method", "mm/h"),
  lab("hemoglobin", "718-7", "Hemoglobin", "Hemoglobin [Mass/volume] in Blood", "g/dL"),
  lab("hematocrit", "4544-3", "Hematocrit", "Hematocrit [Volume Fraction] of Blood by Automated count", "%"),
  lab("wbc", "6690-2", "WBC", "Leukocytes [#/volume] in Blood by Automated count", "10*3/uL"),
  lab("platelets", "777-3", "Platelets", "Platelets [#/volume] in Blood by Automated count", "10*3/uL"),
  lab("pt", "5902-2", "PT", "Prothrombin time (PT)", "s"),
  lab("ptt", "14979-9", "PTT", "aPTT in Platelet poor plasma by Coagulation assay", "s"),
  lab("inr", "6301-6", "INR", "INR in Platelet poor plasma by Coagulation assay", "{INR}"),
  lab("alk_phos", "6768-6", "Alk phos", "Alkaline phosphatase [Enzymatic activity/volume] in Serum or Plasma", "U/L"),
  lab("ast", "1920-8", "AST", "Aspartate aminotransferase [Enzymatic activity/volume] in Serum or Plasma", "U/L"),
  lab("alt", "1742-6", "ALT", "Alanine aminotransferase [Enzymatic activity/volume] in Serum or Plasma", "U/L"),
  lab("type_and_screen", "882-1", "Type and screen", "ABO and Rh group [Type] in Blood", null),
  lab(
    "covid_test",
    "94500-6",
    "COVID-19 test",
    "SARS-CoV-2 (COVID-19) RNA [Presence] in Respiratory system specimen by NAA with probe detection",
    null,
  ),
  lab("urinalysis", "24356-8", "Urinalysis", "Urinalysis complete panel - Urine", null),
];

export function labByKey(key: LabKey): LabDef {
  const def = PRE_OP_LABS.find((l) => l.key === key);
  if (!def) throw new Error(`Unknown lab: ${key}`);
  return def;
}
