// apps/web/components/telegram-patient/patientDirection.ts
//
// The direction and language tag of a patient page, from the patient's language (one of the
// patient languages: "Arabic", "farsi", "German" ...). Patient pages carry their own `dir` and
// `lang`: the document's come from the staff language of whoever uses the browser, and with
// `UI_LANGUAGES` unset the document has none at all (docs/features/languages, seen-patient.md).
//
// A draft language the server has not switched on is read as English, as everywhere else on
// the patient side (`toPatientLanguage`).
import { LANGUAGE_TAGS, RTL_LANGUAGES, toPatientLanguage } from "@firstline/shared/org";

export interface PatientDirection {
  dir: "ltr" | "rtl";
  lang: string;
}

export function patientDirection(language: unknown): PatientDirection {
  const patientLanguage = toPatientLanguage(language);
  return {
    dir: RTL_LANGUAGES.includes(patientLanguage) ? "rtl" : "ltr",
    lang: LANGUAGE_TAGS[patientLanguage],
  };
}

/**
 * Classes for a box that holds fields a patient types into. Each typed line takes the direction
 * of its own first letter, as `dir="auto"` would: a name typed in Latin letters on an Arabic
 * form keeps its order, and Arabic typed on an English form reads right to left. Used where the
 * field itself comes from a shared component that takes no `dir`.
 */
export const TYPED_FIELDS =
  "[&_input:not([dir])]:[unicode-bidi:plaintext] [&_textarea:not([dir])]:[unicode-bidi:plaintext]";

/**
 * For the box that carries the page's `lang`. With `lang="ur"` browsers draw Urdu in its own
 * Nastaliq letters, which climb and hang further than the Arabic letters the pages were drawn
 * with before; under the tight line heights of titles and labels the lines then touch or
 * overlap. Inside an Urdu box every line gets more room. No other language is touched.
 */
export const URDU_LINE_ROOM = "[&:lang(ur)_*]:leading-[1.9]";
