// lib/fhir/import/codes.ts
//
// Reading codes and text out of incoming resources (fhir-mapping.md → Import rules).
//
// - ICD-10 arrives as `http://hl7.org/fhir/sid/icd-10-cm`, `http://hl7.org/fhir/sid/icd-10`, or
//   the ICD-10-CM OID (`urn:oid:2.16.840.1.113883.6.90`, or bare `2.16.840.1.113883.6.90` from
//   OpenEMR 7.0.0, V8). All are stored as ICD-10-CM, the edition OpenEMR loads (O12).
// - Every other system is kept exactly as sent, including systems that aren't URIs.
// - `data-absent-reason` codings say "no code"; they are never stored as a code.

import type { CodeableConcept, Coding, Narrative } from "fhir/r4";
import { ICD10, ICD10_CM, RXNORM, SNOMED } from "../systems";
import { clean } from "../text";

export const ICD10_CM_OID = "2.16.840.1.113883.6.90";
export const DATA_ABSENT_REASON =
  "http://terminology.hl7.org/CodeSystem/data-absent-reason";

/** Systems that mean ICD-10-CM on import. */
export const ICD10_IMPORT_SYSTEMS: readonly string[] = [
  ICD10_CM,
  ICD10,
  `urn:oid:${ICD10_CM_OID}`,
  ICD10_CM_OID,
];

/** The system to store for an incoming coding's system. */
export function normalizeCodeSystem(
  system: string | null | undefined,
): string | null {
  const value = clean(system);
  if (!value) return null;
  if (ICD10_IMPORT_SYSTEMS.includes(value)) return ICD10_CM;
  return value;
}

function isAbsent(coding: Coding): boolean {
  const system = clean(coding.system);
  return system === DATA_ABSENT_REASON || system === "DataAbsentReason";
}

export interface PickedCode {
  codeSystem: string;
  code: string;
  /** As sent; null when empty. */
  codeDisplay: string | null;
}

/** Order of preference when a concept carries several codings. */
const PREFERRED_SYSTEMS = [ICD10_CM, RXNORM, SNOMED];

/**
 * The one coding to store: ICD-10-CM first, then RxNorm, then SNOMED, then the first other
 * coding that has both a system and a code. Codings without a system are skipped (the code
 * would be meaningless later).
 */
export function pickCoding(
  concept: CodeableConcept | null | undefined,
): PickedCode | null {
  const usable: PickedCode[] = [];
  for (const coding of concept?.coding ?? []) {
    if (!coding || isAbsent(coding)) continue;
    const codeSystem = normalizeCodeSystem(coding.system);
    const code = clean(coding.code);
    if (!codeSystem || !code) continue;
    usable.push({
      codeSystem,
      code,
      codeDisplay: clean(coding.display) ?? null,
    });
  }
  if (!usable.length) return null;
  for (const system of PREFERRED_SYSTEMS) {
    const hit = usable.find((c) => c.codeSystem === system);
    if (hit) return hit;
  }
  return usable[0];
}

/** True when a concept carries a given code in a given system (after normalising the system). */
export function hasCoding(
  concept: CodeableConcept | null | undefined,
  system: string,
  code: string,
): boolean {
  return (concept?.coding ?? []).some(
    (c) => normalizeCodeSystem(c.system) === system && clean(c.code) === code,
  );
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** Plain text of a narrative `div` (tags removed, entities decoded, whitespace collapsed). */
export function narrativeText(
  narrative: Narrative | null | undefined,
): string | undefined {
  const div = narrative?.div;
  if (!div) return undefined;
  const text = div
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const n =
          e[1] === "x" || e[1] === "X"
            ? parseInt(e.slice(2), 16)
            : parseInt(e.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n <= 0x10ffff
          ? String.fromCodePoint(n)
          : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, " ")
    .trim();
  return text || undefined;
}

export interface ConceptText {
  text: string;
  /** Where the text came from; `code` means only the bare code was available. */
  from: "text" | "display" | "narrative" | "code";
}

/**
 * The text to store for a concept: `code.text`, else a coding display, else the resource's
 * narrative (OpenEMR puts an allergy's title only there), else the code itself.
 */
export function conceptText(
  concept: CodeableConcept | null | undefined,
  narrative?: Narrative | null,
): ConceptText | null {
  const text = clean(concept?.text);
  if (text) return { text, from: "text" };
  for (const coding of concept?.coding ?? []) {
    if (!coding || isAbsent(coding)) continue;
    const display = clean(coding.display);
    if (display) return { text: display, from: "display" };
  }
  // A generated narrative summarises the whole resource; only a hand-made one is a title.
  const fromNarrative =
    narrative?.status === "generated" ? undefined : narrativeText(narrative);
  if (fromNarrative && fromNarrative.length <= 500)
    return { text: fromNarrative, from: "narrative" };
  const picked = pickCoding(concept);
  if (picked) return { text: picked.code, from: "code" };
  return null;
}
