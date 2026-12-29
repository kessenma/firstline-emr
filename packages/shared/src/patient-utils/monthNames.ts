// packages/shared/src/patient-utils/monthNames.ts
//
// Which month names the shared date field shows (open-prs board, PR-Q20: "an admin setting per
// form plus a patient switch"). Per form, an admin picks the default: for Arabic, the Egyptian
// and Gulf names, the Levantine and Iraqi names, the Algerian and Tunisian names or the Moroccan
// names (PR-Q24); for Farsi, the Iranian names or the Afghan Dari names; or numbers only. On the form, the person filling it can switch to the names they
// know. The month's number always stays next to its name, and what a form stores is unchanged.
// Design: docs/features/date-entry/month-name-sets.md.

import { DATE_ENTRY_LOCALES, dateEntryWords, type DateEntryLocale } from './dateEntry';

/** Every set of month names the field can show. `numbers`: the number only. */
export const MONTH_NAME_SETS = [
  'en',
  'ar',
  'ar-levant',
  'ar-dz',
  'ar-ma',
  'fa',
  'fa-af',
  'ps',
  'tr',
  'ur',
  'es',
  'fr',
  'numbers',
] as const;
export type MonthNameSet = (typeof MONTH_NAME_SETS)[number];
export type NamedMonthNameSet = Exclude<MonthNameSet, 'numbers'>;

/**
 * The CLDR locale each set's names come from. The eight intake languages are PR #81's table
 * (dateEntry.ts); the others are CLDR's regional names: Levantine and Iraqi from ar-SY
 * (ar-LB, ar-JO, ar-IQ and ar-PS have the same names), Algerian and Tunisian from ar-DZ (ar-TN
 * has the same names), Moroccan from ar-MA, Afghan Dari from fa-AF.
 */
export const MONTH_NAME_SET_SOURCE: Readonly<Record<NamedMonthNameSet, string>> = {
  en: 'en',
  ar: 'ar',
  'ar-levant': 'ar-SY',
  'ar-dz': 'ar-DZ',
  'ar-ma': 'ar-MA',
  fa: 'fa',
  'fa-af': 'fa-AF',
  ps: 'ps',
  tr: 'tr',
  ur: 'ur',
  es: 'es',
  fr: 'fr',
};

/**
 * The regional sets, as CLDR 48 has them: written out from
 * Intl.DateTimeFormat(`${source}-u-ca-gregory`, { month: "long" }) under Node 26.12.1
 * (ICU 78.3, CLDR 48.0); Bun 1.4.5 gives the same, and monthNames.test.ts compares the table with
 * the runtime's Intl. A table, as in dateEntry.ts, because a phone browser may carry less locale
 * data. No name here was written by hand.
 */
type RegionalMonthNameSet = 'ar-levant' | 'ar-dz' | 'ar-ma' | 'fa-af';
const REGIONAL_MONTHS: Readonly<Record<RegionalMonthNameSet, readonly string[]>> = {
  'ar-levant': ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"],
  'ar-dz': ["جانفي", "فيفري", "مارس", "أفريل", "ماي", "جوان", "جويلية", "أوت", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"],
  'ar-ma': ["يناير", "فبراير", "مارس", "أبريل", "ماي", "يونيو", "يوليوز", "غشت", "شتنبر", "أكتوبر", "نونبر", "دجنبر"],
  'fa-af': ["جنوری", "فبروری", "مارچ", "اپریل", "می", "جون", "جولای", "اگست", "سپتمبر", "اکتوبر", "نومبر", "دسمبر"],
};

export function isMonthNameSet(value: unknown): value is MonthNameSet {
  return typeof value === 'string' && (MONTH_NAME_SETS as readonly string[]).includes(value);
}

/** January to December in a set; null for numbers only. */
export function monthNames(set: MonthNameSet): readonly string[] | null {
  if (set === 'numbers') return null;
  if (set in REGIONAL_MONTHS) return REGIONAL_MONTHS[set as RegionalMonthNameSet];
  return dateEntryWords(set).months;
}

/**
 * The month choices of a set: the number, then the name ("1 · كانون الثاني", PR-Q11), or the
 * number alone for numbers only.
 */
export function monthLabels(set: MonthNameSet): string[] {
  const names = monthNames(set);
  return Array.from({ length: 12 }, (_, i) => (names ? `${i + 1} · ${names[i]}` : String(i + 1)));
}

/**
 * Which three months show a field's choices apart: the first three months in a row in which every
 * two named sets among `sets` differ in at least two of the three. January to March for most
 * fields; May to July for Arabic, where the Moroccan names start like the Egyptian and Gulf ones
 * (يناير / فبراير / مارس) and the Algerian and Tunisian ones differ from them only from May on.
 */
export function monthSampleMonths(sets: readonly MonthNameSet[]): number[] {
  const named = sets.map(monthNames).filter((n): n is readonly string[] => n !== null);
  for (let start = 0; start <= 9; start++) {
    const months = [start, start + 1, start + 2];
    const apart = named.every((a, i) =>
      named.slice(i + 1).every((b) => months.filter((m) => a[m] !== b[m]).length >= 2),
    );
    if (apart) return months;
  }
  return [0, 1, 2];
}

/**
 * How a set is written in the switch: three of its months, the same three for every choice of the
 * field (monthSampleMonths: "يناير / فبراير / مارس…", or "مايو / يونيو / يوليو…" on an Arabic
 * field), so a choice needs no translated words of its own. Numbers only is always "1 / 2 / 3…".
 */
export function monthNameSetSample(set: MonthNameSet, among: readonly MonthNameSet[] = [set]): string {
  const names = monthNames(set);
  if (!names) return '1 / 2 / 3…';
  return `${monthSampleMonths(among).map((m) => names[m]).join(' / ')}…`;
}

/** The field's locale as an intake locale; English for anything else. */
function knownLocale(locale: string | null | undefined): DateEntryLocale {
  return locale && (DATE_ENTRY_LOCALES as readonly string[]).includes(locale)
    ? (locale as DateEntryLocale)
    : 'en';
}

/** The intake languages written right to left. */
const RIGHT_TO_LEFT: readonly DateEntryLocale[] = ['ar', 'fa', 'ps', 'ur'];

/**
 * The text direction of the field's month choices: right to left in Arabic, Farsi, Pashto and
 * Urdu, so "1 · يناير" reads number first and a switch sample's "…" falls at its end.
 */
export function monthNamesDir(locale: string | null | undefined): 'rtl' | 'ltr' {
  return RIGHT_TO_LEFT.includes(knownLocale(locale)) ? 'rtl' : 'ltr';
}

/** The sets a field in `locale` can switch to: the language's own, then numbers only. */
export function monthNameSetChoices(locale: string | null | undefined): MonthNameSet[] {
  const l = knownLocale(locale);
  if (l === 'ar') return ['ar', 'ar-levant', 'ar-dz', 'ar-ma', 'numbers'];
  if (l === 'fa') return ['fa', 'fa-af', 'numbers'];
  return [l, 'numbers'];
}

// ---------------------------------------------------------------------------------------------
// The admin setting, per form

/** Every form with the shared date field (DatePickerFormField's `form` prop). */
export const DATE_FORMS = [
  'patient_intake',
  'new_patient',
  'patient_info',
  'sign_up',
  'profile',
  'rx_valid_till',
] as const;
export type DateForm = (typeof DATE_FORMS)[number];

export function isDateForm(value: unknown): value is DateForm {
  return typeof value === 'string' && (DATE_FORMS as readonly string[]).includes(value);
}

/** What the admin screen calls each form, and the languages its date field can show. */
export const DATE_FORM_TEXT: Readonly<
  Record<DateForm, { label: string; help: string; locales: readonly DateEntryLocale[] }>
> = {
  patient_intake: {
    label: 'Patient intake form',
    help: "Date of birth, in the patient's language",
    locales: DATE_ENTRY_LOCALES,
  },
  new_patient: { label: 'New patient (staff)', help: 'Date of birth', locales: ['en'] },
  patient_info: { label: 'Patient Info in the chart', help: 'Date of birth', locales: ['en'] },
  sign_up: { label: 'Staff sign-up', help: 'Date of birth', locales: ['en'] },
  profile: { label: 'Staff profile', help: 'Date of birth', locales: ['en'] },
  rx_valid_till: { label: 'Prescription', help: 'Valid till', locales: ['en'] },
};

export type MonthShow = 'names' | 'numbers';
export type ArabicMonthNames = 'ar' | 'ar-levant' | 'ar-dz' | 'ar-ma';
export type FarsiMonthNames = 'fa' | 'fa-af';

/** One form's setting. */
export interface FormMonthNames {
  /** "names" (default): number and name. "numbers": the number only. */
  show: MonthShow;
  /**
   * The names an Arabic field shows: Egyptian and Gulf (default), Levantine and Iraqi, Algerian
   * and Tunisian, or Moroccan.
   */
  arabic: ArabicMonthNames;
  /** The names a Farsi field shows: Iranian (default) or Afghan Dari. */
  farsi: FarsiMonthNames;
}

/** Today's behaviour: names, CLDR's default names for Arabic and Farsi. */
export const DEFAULT_FORM_MONTH_NAMES: Readonly<FormMonthNames> = {
  show: 'names',
  arabic: 'ar',
  farsi: 'fa',
};

/** Every form's setting, defaults filled in. */
export type MonthNameSettings = Record<DateForm, FormMonthNames>;

/** What is stored (organization_profile.month_names): only what differs from the defaults. */
export type StoredMonthNames = Partial<Record<DateForm, Partial<FormMonthNames>>>;

/** What POST /api/admin/POST/month-names takes: only the forms and choices to change. */
export type MonthNamesPatch = Partial<Record<DateForm, Partial<FormMonthNames>>>;

/** GET/POST /api/admin/{GET,POST}/month-names */
export interface MonthNamesResponse {
  settings: MonthNameSettings;
}

/** The choices of each part of a form's setting (the admin card's selects; POST accepts only these). */
export const FORM_MONTH_NAME_CHOICES: { readonly [K in keyof FormMonthNames]: readonly FormMonthNames[K][] } = {
  show: ['names', 'numbers'],
  arabic: ['ar', 'ar-levant', 'ar-dz', 'ar-ma'],
  farsi: ['fa', 'fa-af'],
};
const CHOICES = FORM_MONTH_NAME_CHOICES;
const CHOICE_KEYS = Object.keys(CHOICES) as (keyof FormMonthNames)[];

function isChoice<K extends keyof FormMonthNames>(key: K, value: unknown): value is FormMonthNames[K] {
  return (CHOICES[key] as readonly unknown[]).includes(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export const DEFAULT_MONTH_NAME_SETTINGS: Readonly<MonthNameSettings> = Object.fromEntries(
  DATE_FORMS.map((form) => [form, { ...DEFAULT_FORM_MONTH_NAMES }]),
) as MonthNameSettings;

/**
 * The stored value read as every form's setting. Unknown forms and values (junk, or a later
 * version's choices) are dropped and the defaults filled in, so reading never fails.
 */
export function monthNameSettingsOr(value: unknown): MonthNameSettings {
  const stored = isObject(value) ? value : {};
  const out = {} as MonthNameSettings;
  for (const form of DATE_FORMS) {
    const raw = isObject(stored[form]) ? (stored[form] as Record<string, unknown>) : {};
    const setting = { ...DEFAULT_FORM_MONTH_NAMES };
    for (const key of CHOICE_KEYS) {
      if (isChoice(key, raw[key])) (setting as Record<string, unknown>)[key] = raw[key];
    }
    out[form] = setting;
  }
  return out;
}

/** What to store for `settings`: only the choices that differ from the defaults ({} = today). */
export function storedMonthNames(settings: MonthNameSettings): StoredMonthNames {
  const out: StoredMonthNames = {};
  for (const form of DATE_FORMS) {
    const changed: Partial<FormMonthNames> = {};
    for (const key of CHOICE_KEYS) {
      if (settings[form][key] !== DEFAULT_FORM_MONTH_NAMES[key]) {
        (changed as Record<string, unknown>)[key] = settings[form][key];
      }
    }
    if (Object.keys(changed).length > 0) out[form] = changed;
  }
  return out;
}

/** `current` with the patch's choices put in. */
export function mergeMonthNames(current: MonthNameSettings, patch: MonthNamesPatch): MonthNameSettings {
  const out = monthNameSettingsOr(current);
  for (const form of DATE_FORMS) {
    if (patch[form]) out[form] = { ...out[form], ...patch[form] };
  }
  return out;
}

export interface MonthNamesValidation {
  patch: MonthNamesPatch;
  errors: Record<string, string>;
}

/**
 * Checks a POST body `{ <form id>: { show?, arabic?, farsi? } }`. Only what is sent ends up in
 * the patch; an unknown form, choice or value is an error (and the route then writes nothing).
 */
export function validateMonthNames(body: unknown): MonthNamesValidation {
  const patch: MonthNamesPatch = {};
  const errors: Record<string, string> = {};
  if (!isObject(body)) return { patch, errors: { body: 'Expected an object.' } };
  for (const [form, value] of Object.entries(body)) {
    if (!isDateForm(form)) {
      errors[form] = 'No such form.';
      continue;
    }
    if (!isObject(value)) {
      errors[form] = 'Expected an object.';
      continue;
    }
    const change: Partial<FormMonthNames> = {};
    for (const [key, choice] of Object.entries(value)) {
      if (!(CHOICE_KEYS as string[]).includes(key)) {
        errors[`${form}.${key}`] = 'No such setting.';
      } else if (isChoice(key as keyof FormMonthNames, choice)) {
        (change as Record<string, unknown>)[key] = choice;
      } else {
        errors[`${form}.${key}`] = `Choose ${CHOICES[key as keyof FormMonthNames].join(' or ')}.`;
      }
    }
    if (Object.keys(change).length > 0) patch[form] = change;
  }
  if (Object.keys(patch).length === 0 && Object.keys(errors).length === 0) {
    errors.body = 'Nothing to change.';
  }
  return { patch, errors };
}

/** The set a field in `locale` starts with, from its form's setting (defaults when none). */
export function monthNameSetFor(
  locale: string | null | undefined,
  setting: Partial<FormMonthNames> | null | undefined,
): MonthNameSet {
  const s = { ...DEFAULT_FORM_MONTH_NAMES, ...(setting ?? {}) };
  if (s.show === 'numbers') return 'numbers';
  const l = knownLocale(locale);
  if (l === 'ar') return isChoice('arabic', s.arabic) ? s.arabic : 'ar';
  if (l === 'fa') return isChoice('farsi', s.farsi) ? s.farsi : 'fa';
  return l;
}

/**
 * The set the field shows: the one the person filling it switched to, when the field offers it,
 * else the form's default (monthNameSetFor).
 */
export function monthNameSetShown(
  locale: string | null | undefined,
  setting: Partial<FormMonthNames> | null | undefined,
  chosen: MonthNameSet | null | undefined,
): MonthNameSet {
  if (chosen && monthNameSetChoices(locale).includes(chosen)) return chosen;
  return monthNameSetFor(locale, setting);
}

// ---------------------------------------------------------------------------------------------
// A patient's own choice (open-prs board, PR-Q25: "Both: browser on intake, record once they're
// a patient"). On the intake form the switch is kept in the browser, per language, and goes onto
// the patient's record when the form is sent (patients.month_names); null on the record = the
// form's admin default. It applies only where a field offers the set (its language), so staff
// English forms keep English names (PR-Q22).

/**
 * The set a field starts with: the first of the person's choices that the field offers (the
 * switch moved on this page, then the one remembered in this browser for the field's language,
 * then the patient's record), else the form's default (monthNameSetFor).
 */
export function monthNameSetStart(
  locale: string | null | undefined,
  setting: Partial<FormMonthNames> | null | undefined,
  choices: {
    chosen?: MonthNameSet | null;
    remembered?: MonthNameSet | null;
    saved?: MonthNameSet | null;
  },
): MonthNameSet {
  const offered = monthNameSetChoices(locale);
  for (const set of [choices.chosen, choices.remembered, choices.saved]) {
    if (set && offered.includes(set)) return set;
  }
  return monthNameSetFor(locale, setting);
}

/** A stored patient choice read back: a known set, or null (the form's default) for anything else. */
export function patientMonthNamesOr(value: unknown): MonthNameSet | null {
  return isMonthNameSet(value) ? value : null;
}

/**
 * A patient update's `monthNames`: undefined leaves the record as it is, null (or "") puts it
 * back to the form's default, a known set is stored, anything else is refused.
 */
export function readPatientMonthNamesUpdate(
  value: unknown,
): { ok: true; value: MonthNameSet | null | undefined } | { ok: false; error: string } {
  if (value === undefined) return { ok: true, value: undefined };
  if (value === null || value === '') return { ok: true, value: null };
  if (isMonthNameSet(value)) return { ok: true, value };
  return { ok: false, error: `monthNames must be one of ${MONTH_NAME_SETS.join(', ')}, or null.` };
}

/**
 * The choices staff see for a patient's month names (Patient Info): the sets for the patient's
 * language plus numbers only, and the stored one when it belongs to another language (the
 * language changed since), so it can still be seen and put back to the default.
 */
export function patientMonthNameChoices(
  locale: string | null | undefined,
  saved: MonthNameSet | null | undefined,
): MonthNameSet[] {
  const choices = monthNameSetChoices(locale);
  return saved && !choices.includes(saved) ? [...choices, saved] : choices;
}

/** What the admin screen calls each set (English: the admin dashboard is English only). */
export const MONTH_NAME_SET_TEXT: Readonly<Record<MonthNameSet, string>> = {
  en: 'English names',
  ar: 'Egyptian and Gulf names',
  'ar-levant': 'Levantine and Iraqi names',
  'ar-dz': 'Algerian and Tunisian names',
  'ar-ma': 'Moroccan names',
  fa: 'Iranian names',
  'fa-af': 'Afghan Dari names',
  ps: 'Pashto names',
  tr: 'Turkish names',
  ur: 'Urdu names',
  es: 'Spanish names',
  fr: 'French names',
  numbers: 'Numbers only',
};

// ---------------------------------------------------------------------------------------------
// The switch's label

/**
 * The label of the switch under the boxes, in each intake language. The English is the text;
 * every other language is a machine translation no reader of the language has confirmed yet
 * (docs/features/date-entry/translations-to-confirm.md, "The switch's label", where a reader
 * marks a line "confirmed by <name>"; monthNames.test.ts holds the two together).
 */
export const MONTH_NAMES_LABEL: Readonly<Record<DateEntryLocale, string>> = {
  en: 'Month names',
  ar: 'أسماء الأشهر',
  fa: 'نام ماه‌ها',
  ps: 'د میاشتو نومونه',
  tr: 'Ay adları',
  ur: 'مہینوں کے نام',
  es: 'Nombres de los meses',
  fr: 'Noms des mois',
};

/** True while any language's label in translations-to-confirm.md says "not confirmed". */
export const MONTH_NAMES_LABEL_TO_CONFIRM = true;

/** The switch's label in the field's language; English for anything else. */
export function monthNamesLabel(locale: string | null | undefined): string {
  return MONTH_NAMES_LABEL[knownLocale(locale)];
}
