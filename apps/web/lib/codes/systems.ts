// lib/codes/systems.ts
//
// Code lists Firstline ships or can load into `code_concepts` (OpenEMR plan, D16).
//
// No `@/` imports in lib/codes: the migrate image runs scripts/load-codes.ts without the web
// app's tsconfig paths, so these files import each other relatively and nothing else.

/** ICD-10-CM, the edition OpenEMR loads (O12). Same value as `ICD10_CM` in lib/fhir/systems.ts. */
export const ICD10CM_SYSTEM = "http://hl7.org/fhir/sid/icd-10-cm";

export interface CodeList {
  /** Name used on the command line: `load-codes.ts <name> [file]`. */
  name: string;
  system: string;
  /** Fiscal-year edition of the copy in data/codes/. */
  edition: string;
  /** File under apps/web/data/codes/ that a new install loads. */
  bundledFile: string;
}

export const CODE_LISTS: Record<string, CodeList> = {
  icd10cm: {
    name: "icd10cm",
    system: ICD10CM_SYSTEM,
    edition: "2027",
    bundledFile: "icd10cm-2027.tsv.gz",
  },
};
