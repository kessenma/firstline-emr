// apps/web/lib/patientDraftLanguages.ts
//
// The server setting PATIENT_DRAFT_LANGUAGES (docs/features/languages, plan D7): which draft
// patient languages (today: German) this server offers to patients. Unset means none, and
// then every patient page, language menu and bot text is what it was before German existed.
//
// The rule itself is in @firstline/shared/constants/patientDraftLanguages, which reads the
// same variable wherever shared code runs on the server. This file is how the web hands the
// answer to the browser: a field of the organization profile, present only when a draft is on.
import {
  parsePatientDraftLanguages,
  switchedOnPatientDraftLanguages,
} from "@firstline/shared/constants/patientDraftLanguages";

/**
 * The draft patient languages switched on, by stored name: [] or ["German"]. The setting when
 * it is set; else the admin's switch, on by default (D23, Kyle's Q3). Call after the
 * organization profile was read (getOrgProfile), which hands the switches over.
 */
export function patientDraftLanguagesOn(): string[] {
  const env = process.env.PATIENT_DRAFT_LANGUAGES;
  if (typeof env === "string") return parsePatientDraftLanguages(env);
  return [...switchedOnPatientDraftLanguages()];
}

/** For the organization profile: nothing at all while no draft language is on. */
export function patientDraftProfileField(): { patientDraftLanguages?: string[] } {
  const on = patientDraftLanguagesOn();
  return on.length > 0 ? { patientDraftLanguages: on } : {};
}
