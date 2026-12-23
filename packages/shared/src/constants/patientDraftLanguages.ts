// packages/shared/src/constants/patientDraftLanguages.ts
//
// The switch for patient languages that are still machine drafts
// (docs/features/languages, plan D7 and contract.md → Draft state of a language).
//
// A draft language has an entry in every patient text table, but a patient is served in it
// only when the server setting PATIENT_DRAFT_LANGUAGES lists it. Unset, every reader of a
// patient's language answers "English" for it and every language menu leaves it out, so the
// patient side is exactly what it was before the language was added. The stored value
// (`patients.language`) is never changed by this: it is only read as English.
//
// Where the answer comes from:
//   - on a server: the environment, read at each call. Nothing else can switch a draft on.
//   - in a browser, on a phone, in a test: what `setPatientDraftLanguages()` was last given.
//     The web's root layout hands the server's list to the browser (OrgProvider); the phone
//     takes it from the organization profile it fetched or has cached (OrgProfileService),
//     so with no profile, or one without the field, drafts stay off there.
//
// This file imports nothing, so both language lists can use it.

/** Patient languages added as machine drafts. Names as stored in `patients.language`. */
export const DRAFT_PATIENT_LANGUAGE_NAMES = ["German"] as const;

export type DraftPatientLanguageName = (typeof DRAFT_PATIENT_LANGUAGE_NAMES)[number];

/** How the setting may name a draft language: its English name, its own name, its tag. */
const SETTING_WORDS: Readonly<Record<string, DraftPatientLanguageName>> = {
  german: "German",
  deutsch: "German",
  de: "German",
};

const NONE: readonly DraftPatientLanguageName[] = Object.freeze([]);

/** True for a name this feature added (exact spelling: "German"). */
export function isDraftPatientLanguageName(name: unknown): name is DraftPatientLanguageName {
  return typeof name === "string" && (DRAFT_PATIENT_LANGUAGE_NAMES as readonly string[]).includes(name);
}

/**
 * Reads the setting: names or tags, separated by commas, in any case ("German", "de").
 * Words that are not a draft language are ignored, so the setting can never switch on
 * anything but a draft, and never switches off one of the eight languages of before.
 */
export function parsePatientDraftLanguages(setting: unknown): DraftPatientLanguageName[] {
  const words =
    typeof setting === "string" ? setting.split(",") : Array.isArray(setting) ? setting : [];
  const out: DraftPatientLanguageName[] = [];
  for (const word of words) {
    if (typeof word !== "string") continue;
    const name = SETTING_WORDS[word.trim().toLowerCase()];
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

// What the browser, the phone or a test was told. Never used on a web server.
let told: readonly DraftPatientLanguageName[] = NONE;

// Typed here so the file needs no Node or DOM typings; module scope, so nothing is redeclared.
declare const process:
  | { env?: { NEXT_RUNTIME?: string; PATIENT_DRAFT_LANGUAGES?: string } }
  | undefined;

function onWebServer(): boolean {
  return typeof process !== "undefined" && !!process.env && !!process.env.NEXT_RUNTIME;
}

/** The setting as the environment holds it; undefined where there is none (a browser). */
function fromEnvironment(): string | undefined {
  try {
    if (typeof process === "undefined" || !process.env) return undefined;
    const value = process.env.PATIENT_DRAFT_LANGUAGES;
    return typeof value === "string" ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Tells this browser, phone or test which draft languages the server has switched on.
 * Returns false and changes nothing on a web server: there only the environment counts.
 */
export function setPatientDraftLanguages(setting: unknown): boolean {
  if (onWebServer()) return false;
  const next = parsePatientDraftLanguages(setting);
  told = next.length > 0 ? Object.freeze(next) : NONE;
  return true;
}

/** The draft languages switched on right now, in the order of the list above. */
export function switchedOnPatientDraftLanguages(): readonly DraftPatientLanguageName[] {
  const env = fromEnvironment();
  const on = env !== undefined ? parsePatientDraftLanguages(env) : onWebServer() ? NONE : told;
  if (on.length === 0) return NONE;
  return DRAFT_PATIENT_LANGUAGE_NAMES.filter((name) => on.includes(name));
}

/**
 * True when `value` names a draft language ("German", "german", " GERMAN ") that is not
 * switched on. For the readers that look a language up by its name in any case.
 */
export function isDraftPatientLanguageOff(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const wanted = value.trim().toLowerCase();
  const name = DRAFT_PATIENT_LANGUAGE_NAMES.find((n) => n.toLowerCase() === wanted);
  return name !== undefined && !switchedOnPatientDraftLanguages().includes(name);
}

/**
 * May a patient be served in this language? True for every language that is not a draft,
 * and for a draft that is switched on.
 */
export function isPatientLanguageSwitchedOn(name: string): boolean {
  return !isDraftPatientLanguageOff(name);
}
