// packages/shared/src/org/types.ts
//
// The organization that runs this server: its name, contact details, logo and
// colors, plus the legal documents it publishes. One server serves one
// organization; the shared iPhone app reads whichever server it points at.

import type { LegalDocument } from "../legal-content/types";
import type { DemoInfo } from "../demo/types";
import type { UiLanguage } from "../i18n/core";
import {
  DRAFT_PATIENT_LANGUAGE_NAMES,
  isPatientLanguageSwitchedOn,
} from "../constants/patientDraftLanguages";
import type { MonthNameSettings } from "../patient-utils/monthNames";
import type { ProfileSpecialtyField } from "./specialtyFields";
import type { MissionWordKey } from "./workStyle";

/**
 * The 8 languages the patient intake form always offers. English is the base.
 * Draft languages are not in this list: see `ALL_PATIENT_LANGUAGES` and
 * `offeredPatientLanguages()` below.
 */
export const PATIENT_LANGUAGES = [
  "English",
  "Arabic",
  "Farsi",
  "Pashto",
  "Turkish",
  "Urdu",
  "Spanish",
  "French",
] as const;

/**
 * Patient languages that are machine drafts (docs/features/languages, plan D7). Each has an
 * entry in every patient text table, and is offered and served only while the server setting
 * PATIENT_DRAFT_LANGUAGES lists it (`../constants/patientDraftLanguages`).
 */
export const DRAFT_PATIENT_LANGUAGES = DRAFT_PATIENT_LANGUAGE_NAMES;

/** Every language a patient text table holds: the eight, then the drafts. */
export const ALL_PATIENT_LANGUAGES = [...PATIENT_LANGUAGES, ...DRAFT_PATIENT_LANGUAGES] as const;

export type PatientLanguage = (typeof ALL_PATIENT_LANGUAGES)[number];

/**
 * The languages offered right now: the eight, then each draft language that is switched on.
 * With PATIENT_DRAFT_LANGUAGES unset this equals `PATIENT_LANGUAGES`.
 */
export function offeredPatientLanguages(): PatientLanguage[] {
  return ALL_PATIENT_LANGUAGES.filter((l) => isPatientLanguageSwitchedOn(l));
}

/** Legal documents are written in English first; other languages are translations of it. */
export const BASE_LANGUAGE: PatientLanguage = "English";

export const RTL_LANGUAGES: readonly PatientLanguage[] = ["Arabic", "Farsi", "Pashto", "Urdu"];

/** BCP 47 tags, for `lang` attributes and date formatting. */
export const LANGUAGE_TAGS: Record<PatientLanguage, string> = {
  English: "en",
  Arabic: "ar",
  Farsi: "fa",
  Pashto: "ps",
  Turkish: "tr",
  Urdu: "ur",
  Spanish: "es",
  French: "fr",
  German: "de",
};

/** One of the offered languages, exactly spelled. A draft language that is off is not one. */
export function isPatientLanguage(value: unknown): value is PatientLanguage {
  return (
    typeof value === "string" &&
    (ALL_PATIENT_LANGUAGES as readonly string[]).includes(value) &&
    isPatientLanguageSwitchedOn(value)
  );
}

/**
 * Accepts "arabic", "Arabic", "ARABIC"; anything else is English. So is a draft language
 * the server has not switched on: the stored value stays, it is only read as English.
 */
export function toPatientLanguage(value: unknown): PatientLanguage {
  if (typeof value !== "string") return BASE_LANGUAGE;
  const wanted = value.trim().toLowerCase();
  const match = ALL_PATIENT_LANGUAGES.find((l) => l.toLowerCase() === wanted);
  return match && isPatientLanguageSwitchedOn(match) ? match : BASE_LANGUAGE;
}

/** Sizes the server makes from an uploaded logo (square PNGs). */
export const LOGO_SIZES = [512, 192, 180, 64] as const;
export type LogoSize = (typeof LOGO_SIZES)[number];

export const LEGAL_DOCUMENT_KINDS = [
  "staff_terms",
  "staff_privacy",
  "patient_agreement",
  "patient_privacy",
] as const;

export type LegalDocumentKind = (typeof LEGAL_DOCUMENT_KINDS)[number];

export function isLegalDocumentKind(value: unknown): value is LegalDocumentKind {
  return typeof value === "string" && (LEGAL_DOCUMENT_KINDS as readonly string[]).includes(value);
}

/** Staff documents exist in English only; patient documents in every intake language. */
export function isPatientDocument(kind: LegalDocumentKind): boolean {
  return kind === "patient_agreement" || kind === "patient_privacy";
}

export const LEGAL_DOCUMENT_LABELS: Record<LegalDocumentKind, string> = {
  staff_terms: "Staff terms of service",
  staff_privacy: "Staff privacy policy",
  patient_agreement: "Patient agreement",
  patient_privacy: "Patient privacy notice",
};

/** A line the patient ticks before submitting the intake form. */
export interface ConsentCheckbox {
  /** Stable id, kept across languages and versions (e.g. "declare_true"). */
  key: string;
  text: string;
  required: boolean;
}

/**
 * Everything about the organization that can be shown without signing in.
 * Served by GET /api/org/profile and passed to every web page.
 */
export interface PublicOrgProfile {
  /** Null until an admin sets it; show `displayName` instead. */
  name: string | null;
  /** The name to show: `name`, or the product name on a fresh install. */
  displayName: string;
  shortName: string;
  contactEmail: string | null;
  contactPhone: string | null;
  website: string | null;
  /** Hash of the current logo; null when there is none (show the Firstline mark). */
  logoHash: string | null;
  /** Relative URLs per size, with the hash as cache buster. Null when there is no logo. */
  logoUrls: Record<`${LogoSize}`, string> | null;
  primaryColor: string | null;
  secondaryColor: string | null;
  /** Organization colors on patient pages (intake form, prescription, call). */
  brandPatientPages: boolean;
  showPoweredBy: boolean;
  /**
   * Changes whenever the colours or a logo change (`orgThemeVersion()`, Q20). Staff pages and
   * phones follow the colours automatically (Q9); a client rebuilds its theme only when this
   * differs from its cached copy. Absent on older servers.
   */
  themeVersion?: string;
  /** Extra logos (Q8), each only when uploaded: wide (bars, headers) and for dark backgrounds. */
  logoVariants?: { wide?: string; dark?: Record<`${LogoSize}`, string> };
  /** Version ids of the current staff documents; null when only the built-in text exists. */
  staffDocumentVersions: {
    staff_terms: string | null;
    staff_privacy: string | null;
  };
  /**
   * Public addresses of this server's other services, for the iPhone app.
   * Null when the server doesn't set them; the app then guesses from the
   * web address (sync. / livekit.). Absent on older servers.
   */
  services?: {
    powersync: string | null;
    livekit: string | null;
  };
  /**
   * Which offline ICD-10-CM list phones search (Q93): the common codes (default, about 3,900)
   * or the larger list (about 6,000). Both ship in the app; an admin picks one. Absent on older
   * servers: phones use the common list.
   */
  phoneCodeList?: PhoneCodeList;
  /**
   * Phones keep chart, message, media and patient list screens out of screenshots and screen
   * recordings (admin Privacy Settings; default on). Absent on older servers: phones block.
   */
  blockScreenshots?: boolean;
  /**
   * Which month names each form's date field shows by default (admin, Organization Profile;
   * open-prs board PR-Q20), defaults filled in. Absent on older servers: CLDR's default names.
   */
  monthNames?: MonthNameSettings;
  /**
   * Keys of the beta features an admin has switched on (`@firstline/shared/beta-features`).
   * Absent on older servers: every beta feature is then off.
   */
  betaFeatures?: string[];
  /**
   * Draft patient languages the server has switched on (PATIENT_DRAFT_LANGUAGES), by stored
   * name: ["German"]. Absent when none is on, and on older servers: then no draft is offered.
   */
  patientDraftLanguages?: string[];
  /**
   * Languages the server offers to staff (UI_LANGUAGES), as codes with English first:
   * ["en", "ar", "de"]. Absent when English is the only one, and on older servers: a phone
   * then offers English only, whatever its build carries.
   */
  uiLanguages?: UiLanguage[];
  /**
   * Machine-written patient languages an admin switched off (docs/features/languages D23), by
   * stored name: ["Farsi"]. Absent when all are on, and on older servers: then all are on.
   */
  patientLanguagesOff?: string[];
  /**
   * Which Arabic month names dates show (D22): "levant" or "both". Absent for the default
   * Egypt and Gulf names, and on older servers.
   */
  arabicMonthNames?: "levant" | "both";
  /**
   * Keys of the modules that are on (`@firstline/shared/modules`), worked out on the server: the
   * anesthesia record only when surgery and its Beta switch are both on. Read it with
   * `modulesOn` / `isModuleOn`. Absent on older servers: the defaults (surgery on), today's app.
   */
  modules?: string[];
  /**
   * The specialty fields in use, each with the specialties it offers (not retired), in the
   * catalogue's order (`ProfileSpecialtyField` in ./specialtyFields). Pickers read it with
   * `offeredSpecialtyNames`. Absent on older servers (and when the catalogue could not be read):
   * the eight orthopedic names, as before.
   */
  specialtyFields?: ProfileSpecialtyField[];
  /**
   * The organisation's word for "mission" (programs D2), a key of `MISSION_WORD_KEYS`; show it with
   * `missionWord(key, { plural })`. On a demo, a visitor who answered "Telehealth" gets the
   * Telehealth preset's word (org-modules D14). Absent on older servers: Mission.
   */
  missionWord?: MissionWordKey;
  /**
   * Present when this server is a public demo with made-up data. Absent or
   * null everywhere else, and on older servers: treat missing as "not a demo".
   */
  demo?: DemoInfo | null;
  /**
   * The server's data shape number (`DATA_SHAPE` in @firstline/shared/user). An app with a
   * lower number is refused at sign-in. Absent on older servers: treat missing as 1.
   */
  dataShape?: number;
  /**
   * This server's version number (docs/features/versions-and-whats-new/plan.md, D12): "1.2.0" on
   * a release, "1.2.0+12.abc1234" twelve commits after one, "0.0.0-abc1234" before the first
   * release. Read it with `versionLabel` from @firstline/shared/version. Absent on older servers.
   */
  version?: string;
}

/** The offline code lists the phone app carries (Q93). */
export type PhoneCodeList = "common" | "extended";

export const PHONE_CODE_LISTS: readonly PhoneCodeList[] = ["common", "extended"];

/** Kyle, Q93: keep the 3,922 common codes by default. */
export const DEFAULT_PHONE_CODE_LIST: PhoneCodeList = "common";

/**
 * Codes in each list as bundled in the app (scripts/phone-codes/build.ts; a jest test in
 * apps/mobile checks these against the bundled files). Shown in the admin setting.
 */
export const PHONE_CODE_LIST_SIZES: Record<PhoneCodeList, number> = {
  common: 3922,
  extended: 5969,
};

export function isPhoneCodeList(value: unknown): value is PhoneCodeList {
  return value === "common" || value === "extended";
}

/** `value` when it names a list, else the default (common). */
export function phoneCodeListOr(value: unknown): PhoneCodeList {
  return isPhoneCodeList(value) ? value : DEFAULT_PHONE_CODE_LIST;
}

/** A document as shown to a reader. */
export interface PublishedLegalDocument {
  kind: LegalDocumentKind;
  /** Null for the built-in text (nothing published yet). */
  versionId: string | null;
  version: number | null;
  /** Language of the text returned. */
  language: PatientLanguage;
  /** The language asked for. Differs from `language` when falling back to English. */
  requestedLanguage: PatientLanguage;
  content: LegalDocument;
  /** Patient agreement only. */
  checkboxes: ConsentCheckbox[];
  effectiveAt: string | null;
  /**
   * True when the text shown is in a machine-written patient language and no person marked it
   * checked (docs/features/languages D7, Q17): the page shows the machine-translation line
   * next to it, and a consent given on it is stored with `draft_text`. Absent: false.
   */
  draftText?: boolean;
}
