// packages/shared/src/i18n/pluralRules.ts
//
// Plural categories for the three UI languages, written out. The phone's JavaScript engine
// has no Intl.PluralRules (plan finding F5), so the facade never asks for one. A test
// compares this with Intl.PluralRules on Node for 0 to 1200.
//
// No imports and only erasable TypeScript (the review tool loads this file with plain Node).

export type PluralCategory = "zero" | "one" | "two" | "few" | "many" | "other";

/** The categories a language uses, in the order a review file lists them. */
export const PLURAL_CATEGORIES: { [lang: string]: readonly PluralCategory[] } = {
  en: ["one", "other"],
  de: ["one", "other"],
  ar: ["zero", "one", "two", "few", "many", "other"],
};

/** Cardinal plural category of `n` in `lang` ("en", "de", "ar"; a region is ignored). */
export function pluralCategory(lang: string, n: number): PluralCategory {
  const base = lang.toLowerCase().split(/[-_]/)[0];
  const abs = Math.abs(n);
  if (base === "ar") {
    if (!Number.isInteger(abs)) return "other";
    if (abs === 0) return "zero";
    if (abs === 1) return "one";
    if (abs === 2) return "two";
    const mod = abs % 100;
    if (mod >= 3 && mod <= 10) return "few";
    if (mod >= 11 && mod <= 99) return "many";
    return "other";
  }
  // English and German: only the whole number 1 is "one" (1.5 is "other").
  return abs === 1 ? "one" : "other";
}
