// packages/shared/src/patient-portal/texts/text.ts
//
// The shape of a portal text file and the helper that fills placeholders
// (docs/features/patient-portal/contract.md → Texts).

import type { PatientLanguage } from "../../org/types";

/** One text in every language: English always, the others once translated. */
export type PortalTextEntry = { English: string } & Partial<Record<PatientLanguage, string>>;

/** One area file: its texts, the keys still waiting for translations, the languages read. */
export interface PortalTextArea<K extends string = string> {
  texts: Record<K, PortalTextEntry>;
  /** Keys that may fall back to English for now (only these). */
  untranslated: readonly K[];
  /** Languages a native speaker has read; ["English"] until then. */
  reviewed: readonly PatientLanguage[];
}

/** Placeholders a text uses, sorted and without repeats: `{clinic}` → ["clinic"]. */
export function placeholdersOf(text: string): string[] {
  return [...new Set([...text.matchAll(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g)].map((m) => m[1]!))].sort();
}

/**
 * Fills `{name}` placeholders with `values`. A placeholder without a value stays as it is, so a
 * missing value shows up in a test instead of disappearing.
 */
export function fillText(text: string, values: Record<string, string | number> = {}): string {
  return text.replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : whole,
  );
}
