// packages/shared/src/constants/patientDraftLanguages.ts
//
// The switches for patient languages that are machine drafts
// (docs/features/languages, plan D7 and D23, contract.md → Draft state of a language).
//
// Machine-written patient languages (Kyle's answers to Q3 and Q4): German, which this feature
// added, and Farsi, Pashto, Turkish, Urdu, Spanish and French, which were there before but
// were never read by a person. Only English and Arabic have been read. Each machine-written
// language has an admin switch, ON by default (`organization_profile.patient_languages_off`
// lists those switched off). A language switched off is read as English for patients and left
// out of menus; the stored value (`patients.language`) is never changed.
//
// German, the added draft, also keeps its server setting: when PATIENT_DRAFT_LANGUAGES is set
// (even empty) it alone decides German, as before. Unset, the admin switch decides.
//
// Where the answer comes from:
//   - on a web server: the environment for German when it is set; else the admin's list, which
//     the organization profile hands over each time it is read (`setPatientLanguagesOff`).
//   - in a browser, on a phone, in a test: what `setPatientDraftLanguages()` and
//     `setPatientLanguagesOff()` were last given. The web's root layout hands the server's
//     answers to the browser (OrgProvider); the phone takes them from the organization profile
//     it fetched or has cached (OrgProfileService). With no profile German stays off and the
//     six stay on, as they were before.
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

/**
 * Patient languages whose texts a machine wrote and no person has read (Q4). Their patient
 * pages carry the machine-translation line (`patientMachineLine`), and each has an admin
 * switch, on by default. Names as stored in `patients.language`.
 */
export const MACHINE_WRITTEN_PATIENT_LANGUAGES = [
  "German",
  "Farsi",
  "Pashto",
  "Turkish",
  "Urdu",
  "Spanish",
  "French",
] as const;

export type MachineWrittenPatientLanguage = (typeof MACHINE_WRITTEN_PATIENT_LANGUAGES)[number];

/** The machine-written language a value names ("farsi", " Farsi "), or null. */
function machineNameOf(value: unknown): MachineWrittenPatientLanguage | null {
  if (typeof value !== "string") return null;
  const wanted = value.trim().toLowerCase();
  return MACHINE_WRITTEN_PATIENT_LANGUAGES.find((n) => n.toLowerCase() === wanted) ?? null;
}

/** True for a patient language a machine wrote (German and the six), in any case. */
export function isMachineWrittenPatientLanguage(value: unknown): value is MachineWrittenPatientLanguage {
  return machineNameOf(value) !== null;
}

/** Reads an admin's list of switched-off languages: known names only, each once, in list order. */
export function parsePatientLanguagesOff(value: unknown): MachineWrittenPatientLanguage[] {
  const words = Array.isArray(value) ? value : [];
  const named = new Set(words.map(machineNameOf).filter((n): n is MachineWrittenPatientLanguage => n !== null));
  return MACHINE_WRITTEN_PATIENT_LANGUAGES.filter((n) => named.has(n));
}

// The languages an admin switched off. One organization per server, so one list per process:
// the web server's organization profile sets it each time it reads the row; a browser or a
// phone sets it from the public profile.
let switchedOff: readonly MachineWrittenPatientLanguage[] = Object.freeze([]);

/** Hands over the admin's list (`organization_profile.patient_languages_off`). */
export function setPatientLanguagesOff(value: unknown): void {
  switchedOff = Object.freeze(parsePatientLanguagesOff(value));
}

/** The machine-written languages an admin switched off. Empty: all are on. */
export function patientLanguagesOff(): readonly MachineWrittenPatientLanguage[] {
  return switchedOff;
}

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

/** On a web server with the setting unset: the added drafts the admin has not switched off. */
function onByAdmin(): readonly DraftPatientLanguageName[] {
  return DRAFT_PATIENT_LANGUAGE_NAMES.filter((name) => !(switchedOff as readonly string[]).includes(name));
}

/** The draft languages switched on right now, in the order of the list above. */
export function switchedOnPatientDraftLanguages(): readonly DraftPatientLanguageName[] {
  const env = fromEnvironment();
  const on = env !== undefined ? parsePatientDraftLanguages(env) : onWebServer() ? onByAdmin() : told;
  if (on.length === 0) return NONE;
  return DRAFT_PATIENT_LANGUAGE_NAMES.filter((name) => on.includes(name));
}

/**
 * True when `value` names a draft language ("German", "german", " GERMAN ") that is not
 * switched on, or a machine-written language the admin switched off. For the readers that
 * look a language up by its name in any case.
 */
export function isDraftPatientLanguageOff(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const wanted = value.trim().toLowerCase();
  const name = DRAFT_PATIENT_LANGUAGE_NAMES.find((n) => n.toLowerCase() === wanted);
  if (name !== undefined) return !switchedOnPatientDraftLanguages().includes(name);
  const machine = machineNameOf(value);
  return machine !== null && switchedOff.includes(machine);
}

/**
 * May a patient be served in this language? True for every language that is not a draft,
 * and for a draft that is switched on.
 */
export function isPatientLanguageSwitchedOn(name: string): boolean {
  return !isDraftPatientLanguageOff(name);
}
