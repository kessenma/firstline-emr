// lib/codes/systems.ts
//
// Code lists Firstline ships or can load into `code_concepts` (OpenEMR plan, D16).
//
// No `@/` imports in lib/codes: the migrate image runs scripts/load-codes.ts without the web
// app's tsconfig paths, so these files import each other relatively and nothing else.

/** ICD-10-CM, the edition OpenEMR loads (O12). Same value as `ICD10_CM` in lib/fhir/systems.ts. */
export const ICD10CM_SYSTEM = "http://hl7.org/fhir/sid/icd-10-cm";
/** LOINC. Same value as `LOINC` in lib/fhir/systems.ts and `LOINC_SYSTEM` in shared visits. */
export const LOINC_SYSTEM = "http://loinc.org";
/** RxNorm. Same value as `RXNORM` in lib/fhir/systems.ts. */
export const RXNORM_SYSTEM = "http://www.nlm.nih.gov/research/umls/rxnorm";

export type CodeListName = "icd10cm" | "loinc" | "rxnorm";

export interface CodeList {
  /** Name used on the command line (`load-codes.ts <name> [file]`) and by the search route. */
  name: CodeListName;
  system: string;
  /** Edition of the copy in data/codes/: fiscal year, LOINC version or RxNorm release date. */
  edition: string;
  /** File under apps/web/data/codes/ that a new install loads. */
  bundledFile: string;
}

export const CODE_LISTS: Record<CodeListName, CodeList> = {
  icd10cm: {
    name: "icd10cm",
    system: ICD10CM_SYSTEM,
    edition: "2027",
    bundledFile: "icd10cm-2027.tsv.gz",
  },
  loinc: {
    name: "loinc",
    system: LOINC_SYSTEM,
    edition: "2.83",
    bundledFile: "loinc-2.83-subset.tsv.gz",
  },
  rxnorm: {
    name: "rxnorm",
    system: RXNORM_SYSTEM,
    edition: "2026-12-07",
    bundledFile: "rxnorm-prescribable-2026-12-07.tsv.gz",
  },
};

/** The list for a name (`loinc`) or a system URI (`http://loinc.org`), else undefined. */
export function findCodeList(nameOrSystem: string | null | undefined): CodeList | undefined {
  const key = (nameOrSystem ?? "").trim();
  if (!key) return undefined;
  const lower = key.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(CODE_LISTS, lower)) {
    return CODE_LISTS[lower as CodeListName];
  }
  return Object.values(CODE_LISTS).find((l) => l.system === key);
}
