// apps/web/lib/portal/session/language.ts
//
// The language a signed-out portal page opens in: the `lang` the bot put in the link (a tag such
// as "ar", or a name such as "Arabic"), else the browser's Accept-Language, else English. Once
// signed in, the patient's own language wins (D15).

import {
  LANGUAGE_TAGS,
  PATIENT_LANGUAGES,
  RTL_LANGUAGES,
  toPatientLanguage,
  type PatientLanguage,
} from "@firstline/shared/org";

/** "ar", "Arabic", "arabic" → Arabic; anything unknown → null. */
export function languageFromParam(value: unknown): PatientLanguage | null {
  if (typeof value !== "string" || value.length > 32) return null;
  const v = value.trim().toLowerCase();
  if (!v) return null;
  const byTag = PATIENT_LANGUAGES.find((l) => LANGUAGE_TAGS[l] === v);
  if (byTag) return byTag;
  const byName = PATIENT_LANGUAGES.find((l) => l.toLowerCase() === v);
  return byName ?? null;
}

/** The first of the 8 languages an Accept-Language header asks for (by quality), or null. */
export function languageFromAcceptLanguage(header: string | null | undefined): PatientLanguage | null {
  if (!header) return null;
  const wanted = header
    .slice(0, 512)
    .split(",")
    .map((part, i) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => /^q=([0-9.]+)$/.exec(p.trim())?.[1]).find(Boolean);
      return { base: (tag ?? "").toLowerCase().split("-")[0] ?? "", q: q ? Number(q) : 1, i };
    })
    .filter((w) => w.base && w.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  for (const w of wanted) {
    const match = PATIENT_LANGUAGES.find((l) => LANGUAGE_TAGS[l] === w.base);
    if (match) return match;
  }
  return null;
}

export function pageLanguage(param: unknown, acceptLanguage: string | null | undefined): PatientLanguage {
  return languageFromParam(param) ?? languageFromAcceptLanguage(acceptLanguage) ?? "English";
}

export function isRtl(language: PatientLanguage): boolean {
  return RTL_LANGUAGES.includes(language);
}

export { toPatientLanguage };
