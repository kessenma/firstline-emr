import {
  isPatientLanguageSwitchedOn,
  patientLanguagesOff,
  switchedOnPatientDraftLanguages,
} from './patientDraftLanguages';

/**
 * Every language a patient text table has an entry for. `GERMAN` is a machine draft
 * (docs/features/languages): it is in this enum so that every `Record<Languages, …>` table
 * must hold it, but it is in none of the `LanguagesList…` constants below and
 * `normalizeLanguage()` reads it as English until the server switches it on
 * (`./patientDraftLanguages`).
 */
export enum Languages {
  ENGLISH = 'English',
  ARABIC = 'Arabic',
  FARSI = 'Farsi',
  PASHTO = 'Pashto',
  TURKISH = 'Turkish',
  URDU = 'Urdu',
  SPANISH = 'Spanish',
  FRENCH = 'French',
  GERMAN = 'German',
}

/** Enum keys of the draft languages. They are left out of every `LanguagesList…` constant. */
const DRAFT_LANGUAGE_KEYS: ReadonlySet<string> = new Set(['GERMAN']);

/** The values of a language-name enum, without the draft languages: the eight of before. */
function withoutDrafts<T extends string>(names: Record<string, T>): T[] {
  return Object.keys(names)
    .filter((key) => !DRAFT_LANGUAGE_KEYS.has(key))
    .map((key) => names[key]);
}

/**
 * The eight languages every server offers. Not the draft languages: a menu that may offer
 * them calls `offeredLanguagesList()`.
 */
export const LanguagesList: Languages[] = withoutDrafts(Languages);

/**
 * The languages a menu offers right now: the eight without those an admin switched off (D23),
 * then each added draft language that is switched on (German).
 */
export function offeredLanguagesList(): Languages[] {
  const drafts = switchedOnPatientDraftLanguages() as readonly string[];
  const off = patientLanguagesOff() as readonly string[];
  const base = off.length === 0 ? LanguagesList : LanguagesList.filter((l) => !off.includes(l));
  if (drafts.length === 0) return base;
  return [...base, ...Object.values(Languages).filter((l) => drafts.includes(l))];
}

/** True for one of the eight, and for a draft language that is switched on. */
export function isOfferedLanguage(language: unknown): language is Languages {
  return (
    typeof language === 'string' &&
    (Object.values(Languages) as string[]).includes(language) &&
    isPatientLanguageSwitchedOn(language)
  );
}

export enum LanguagesArabic {
  ENGLISH = 'إنجليزي',
  ARABIC = 'العربية',
  FARSI = 'الفارسية',
  PASHTO = 'البشتو',
  TURKISH = 'التركية',
  URDU = 'الأردية',
  SPANISH = 'الإسبانية',
  FRENCH = 'الفرنسية',
  GERMAN = 'الألمانية',
}

export const LanguagesListArabic = withoutDrafts(LanguagesArabic);

export enum LanguagesFarsi {
  ENGLISH = 'انگلیسی',
  ARABIC = 'عربی',
  FARSI = 'فارسی',
  PASHTO = 'پشتو',
  TURKISH = 'ترکی',
  URDU = 'اردو',
  SPANISH = 'اسپانیایی',
  FRENCH = 'فرانسوی',
  GERMAN = 'آلمانی',
}

export const LanguagesListFarsi = withoutDrafts(LanguagesFarsi);

export enum LanguagesPashto {
  ENGLISH = 'انګلیسي',
  ARABIC = 'عربي',
  FARSI = 'فارسي',
  PASHTO = 'پښتو',
  TURKISH = 'ترکی',
  URDU = 'اردو',
  SPANISH = 'هسپانیه ایی',
  FRENCH = 'فرانسوي',
  GERMAN = 'الماني',
}

export const LanguagesListPashto = withoutDrafts(LanguagesPashto);

export enum LanguagesTurkish {
  ENGLISH = 'İngilizce',
  ARABIC = 'Arapça',
  FARSI = 'Farsça',
  PASHTO = 'Peştuca',
  TURKISH = 'Türkçe',
  URDU = 'Urduca',
  SPANISH = 'İspanyolca',
  FRENCH = 'Fransızca',
  GERMAN = 'Almanca',
}

export const LanguagesListTurkish = withoutDrafts(LanguagesTurkish);

export enum LanguagesUrdu {
  ENGLISH = 'انگریزی',
  ARABIC = 'عربی',
  FARSI = 'فارسی',
  PASHTO = 'پشتو',
  TURKISH = 'ترکی',
  URDU = 'اردو',
  SPANISH = 'ہسپانوی',
  FRENCH = 'فرانسیسی',
  GERMAN = 'جرمن',
}

export const LanguagesListUrdu = withoutDrafts(LanguagesUrdu);

export enum LanguagesSpanish {
  ENGLISH = 'Inglés',
  ARABIC = 'Árabe',
  FARSI = 'Persa',
  PASHTO = 'Pastún',
  TURKISH = 'Turco',
  URDU = 'Urdu',
  SPANISH = 'Español',
  FRENCH = 'Francés',
  GERMAN = 'Alemán',
}

export const LanguagesListSpanish = withoutDrafts(LanguagesSpanish);

export enum LanguagesFrench {
  ENGLISH = 'Anglais',
  ARABIC = 'Arabe',
  FARSI = 'Persan',
  PASHTO = 'Pachtoune',
  TURKISH = 'Turc',
  URDU = 'Ourdou',
  SPANISH = 'Espagnol',
  FRENCH = 'Français',
  GERMAN = 'Allemand',
}

export const LanguagesListFrench = withoutDrafts(LanguagesFrench);

/** The language names in German. A machine draft, like every German patient text. */
export enum LanguagesGerman {
  ENGLISH = 'Englisch',
  ARABIC = 'Arabisch',
  FARSI = 'Persisch',
  PASHTO = 'Paschtu',
  TURKISH = 'Türkisch',
  URDU = 'Urdu',
  SPANISH = 'Spanisch',
  FRENCH = 'Französisch',
  GERMAN = 'Deutsch',
}

export const LanguagesListGerman = withoutDrafts(LanguagesGerman);

export type SupportedLanguage = `${Languages}`;

/**
 * Languages written right-to-left.
 *
 * Lives here rather than next to any one component because the same set is
 * needed on web and mobile, and by both patient-facing and staff-facing UI.
 * Previously it was copy-pasted per call site, which is how a set like this
 * quietly drifts.
 */
export const RTL_LANGUAGES: ReadonlySet<Languages> = new Set([
  Languages.ARABIC,
  Languages.FARSI,
  Languages.PASHTO,
  Languages.URDU,
]);

/** Whether text in this language should render right-to-left. */
export function isRtlLanguage(
  language: Languages | SupportedLanguage | string | null | undefined,
): boolean {
  return RTL_LANGUAGES.has(language as Languages);
}

const LANGUAGE_ALIASES: Record<string, Languages> = {
  english: Languages.ENGLISH,
  en: Languages.ENGLISH,
  arabic: Languages.ARABIC,
  ar: Languages.ARABIC,
  farsi: Languages.FARSI,
  fa: Languages.FARSI,
  persian: Languages.FARSI,
  pashto: Languages.PASHTO,
  ps: Languages.PASHTO,
  turkish: Languages.TURKISH,
  tr: Languages.TURKISH,
  urdu: Languages.URDU,
  ur: Languages.URDU,
  spanish: Languages.SPANISH,
  es: Languages.SPANISH,
  french: Languages.FRENCH,
  fr: Languages.FRENCH,
  german: Languages.GERMAN,
  de: Languages.GERMAN,
};

/**
 * Coerce whatever is stored in `patients.language` — a free-text varchar — into
 * a known language, defaulting to English.
 *
 * Accepts full names in any casing and ISO 639-1 codes, because the column has
 * accumulated both over time depending on which form wrote it.
 *
 * Every reader of a patient's language goes through here (or `toPatientLanguage` in
 * `../org/types`), which is why the draft switch sits here and not at the call sites.
 */
export function normalizeLanguage(language?: string | null): Languages {
  if (!language) return Languages.ENGLISH;
  const known = LANGUAGE_ALIASES[language.toLowerCase().trim()] || Languages.ENGLISH;
  // A draft language that the server has not switched on is read as English. The stored
  // value is left as it is, so the patient gets the language once it is switched on.
  return isPatientLanguageSwitchedOn(known) ? known : Languages.ENGLISH;
}

/**
 * Display language → BCP-47 tag, for speech recognition.
 *
 * `patients.language` stores an English display name (varchar(100)), not a
 * locale, so anything asking the OS to transcribe a patient has to translate it
 * first. Pashto (ps) and Farsi (fa) are listed for completeness — whether the
 * device can actually transcribe them must be queried at runtime, never
 * assumed. Transcribing an unsupported language does not fail loudly; it
 * produces fluent nonsense, which in a medical record is worse than nothing.
 */
export const LANGUAGE_TO_BCP47: Record<string, string> = {
  English: 'en-US',
  Arabic: 'ar-SA',
  Farsi: 'fa-IR',
  Pashto: 'ps-AF',
  Turkish: 'tr-TR',
  Urdu: 'ur-PK',
  Spanish: 'es-ES',
  French: 'fr-FR',
};

/** Falls back to English for unknown or absent values. */
export function languageToBcp47(language: string | null | undefined): string {
  if (!language) return 'en-US';
  return LANGUAGE_TO_BCP47[language] ?? 'en-US';
}
