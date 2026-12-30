// apps/mobile/src/utils/admin/orgProfileAdmin.ts
//
// The rules behind the phone's Organization Profile admin section (admin parity M6c), the same
// as the web's (apps/web/components/adminDashboard/sections/organization/
// OrganizationProfileViewModel.ts and OrganizationProfileView.tsx): the details form and its
// field hints, what a save sends, the field errors the route answers, and the settings cards'
// stored values. The organization profile is not synced to phones (admin-api-fixes P3B): the
// section reads the admin route and needs a connection (plan D6). Pure: no React Native imports.

import { phoneCodeListOr, type PhoneCodeList } from '@firstline/shared/org';
import {
  DEFAULT_MISSION_FILE_ACCESS,
  isMissionFileAccess,
  type MissionFileAccess,
} from '@firstline/shared/media';
import {
  DEFAULT_TWO_FACTOR_RESET_POLICY,
  isTwoFactorResetPolicy,
  type TwoFactorResetPolicy,
} from '@firstline/shared/2fa';
import {
  DATE_FORM_TEXT,
  MONTH_NAME_SET_TEXT,
  monthLabels,
  monthSampleMonths,
  type DateForm,
  type FormMonthNames,
  type MonthNameSet,
} from '@firstline/shared/patient-utils';

/** The part of `GET /api/admin/GET/org-profile`'s profile this section shows. */
export interface AdminOrgProfile {
  name: string | null;
  displayName: string;
  shortName: string;
  legalName: string | null;
  address: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  website: string | null;
  showPoweredBy: boolean;
  phoneCodeList: PhoneCodeList;
  missionFileAccess: MissionFileAccess;
  twoFactorResetPolicy: TwoFactorResetPolicy;
  updatedAt: string | null;
  updatedByName: string | null;
}

export interface OrgProfileAnswer {
  profile: AdminOrgProfile;
  /** Published legal documents that still carry details changed since. */
  documentsWithOldDetails: number;
}

export type DetailKey =
  | 'name'
  | 'shortName'
  | 'legalName'
  | 'address'
  | 'contactEmail'
  | 'contactPhone'
  | 'website';

export type DetailsForm = Record<DetailKey, string>;

export interface DetailField {
  key: DetailKey;
  label: string;
  hint?: string;
  keyboard?: 'email-address' | 'phone-pad' | 'url';
  multiline?: boolean;
}

/** The web's fields, labels and hints, in its order. */
export const DETAIL_FIELDS: readonly DetailField[] = [
  {
    key: 'name',
    label: 'Organization name',
    hint: 'What patients and staff see, e.g. on the intake form and in Telegram messages.',
  },
  { key: 'shortName', label: 'Short name', hint: 'Optional. Used where space is tight. Up to 40 characters.' },
  { key: 'legalName', label: 'Legal name', hint: 'Optional. Used in legal documents if it differs from the name.' },
  { key: 'address', label: 'Address', hint: 'Shown in legal documents only.', multiline: true },
  {
    key: 'contactEmail',
    label: 'Contact email',
    hint: 'Shown in legal documents and the footer of patient pages.',
    keyboard: 'email-address',
  },
  { key: 'contactPhone', label: 'Contact phone', hint: 'Shown in the footer of patient pages.', keyboard: 'phone-pad' },
  { key: 'website', label: 'Website', keyboard: 'url' },
];

export const EMPTY_DETAILS: DetailsForm = {
  name: '',
  shortName: '',
  legalName: '',
  address: '',
  contactEmail: '',
  contactPhone: '',
  website: '',
};

const text = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** Reads the route's answer field by field; a missing or odd field reads as its default. */
export function readOrgProfileAnswer(answer: unknown): OrgProfileAnswer {
  const a = (answer && typeof answer === 'object' ? answer : {}) as Record<string, unknown>;
  const p = (a.profile && typeof a.profile === 'object' ? a.profile : {}) as Record<string, unknown>;
  const name = text(p.name);
  const displayName = text(p.displayName) ?? (name || 'Firstline');
  return {
    profile: {
      name,
      displayName,
      shortName: text(p.shortName) ?? displayName,
      legalName: text(p.legalName),
      address: text(p.address),
      contactEmail: text(p.contactEmail),
      contactPhone: text(p.contactPhone),
      website: text(p.website),
      showPoweredBy: typeof p.showPoweredBy === 'boolean' ? p.showPoweredBy : true,
      phoneCodeList: phoneCodeListOr(p.phoneCodeList),
      missionFileAccess: isMissionFileAccess(p.missionFileAccess) ? p.missionFileAccess : DEFAULT_MISSION_FILE_ACCESS,
      twoFactorResetPolicy: isTwoFactorResetPolicy(p.twoFactorResetPolicy)
        ? p.twoFactorResetPolicy
        : DEFAULT_TWO_FACTOR_RESET_POLICY,
      updatedAt: text(p.updatedAt),
      updatedByName: text(p.updatedByName),
    },
    documentsWithOldDetails: count(a.documentsWithOldDetails),
  };
}

/**
 * The form as the web fills it: empty for unset fields, and the short name only when it
 * differs from the name shown (the server falls back to the name).
 */
export function detailsFromProfile(p: AdminOrgProfile): DetailsForm {
  return {
    name: p.name ?? '',
    shortName: p.shortName && p.shortName !== p.displayName ? p.shortName : '',
    legalName: p.legalName ?? '',
    address: p.address ?? '',
    contactEmail: p.contactEmail ?? '',
    contactPhone: p.contactPhone ?? '',
    website: p.website ?? '',
  };
}

/** What Save details sends: every field, an empty one as null (the server then clears it). */
export function detailsBody(details: DetailsForm): Record<DetailKey, string | null> {
  const body = {} as Record<DetailKey, string | null>;
  for (const field of DETAIL_FIELDS) {
    const v = details[field.key];
    body[field.key] = v.trim() === '' ? null : v;
  }
  return body;
}

/** True when the form differs from what is stored. */
export function detailsChanged(details: DetailsForm, stored: AdminOrgProfile | null): boolean {
  if (!stored) return false;
  const was = detailsFromProfile(stored);
  return DETAIL_FIELDS.some(f => details[f.key] !== was[f.key]);
}

/** The field errors of a refused save (`{ message, errors: { field: sentence } }`). */
export function fieldErrorsOf(body: unknown): Record<string, string> {
  const raw = (body as { errors?: unknown } | null | undefined)?.errors;
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'string' && v.trim()) out[k] = v.trim();
  }
  return out;
}

function formatDateTime(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
}

/** "Leave the name empty to show “Firstline”. Last saved 3 Dec 2026, 14:05 by Ada L." */
export function detailsCaption(p: AdminOrgProfile | null): string {
  const base = 'Leave the name empty to show “Firstline”.';
  if (!p?.updatedAt) return base;
  const when = formatDateTime(p.updatedAt);
  if (!when) return base;
  return `${base} Last saved ${when}${p.updatedByName ? ` by ${p.updatedByName}` : ''}.`;
}

/** The "publish again" banner's words, or null when no document carries old details. */
export function republishBannerText(n: number): string | null {
  if (n <= 0) return null;
  return `${n} published legal document${n === 1 ? ' uses' : 's use'} details you have since changed. They keep the old details until you publish them again.`;
}

/** The note after Publish them again. */
export function republishedText(n: number): string {
  return `Published again: ${n} document${n === 1 ? '' : 's'} now use the new details.`;
}

/** 5969 → "5,969" (the web's way, without the device locale). */
export function formatCount(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * A month-name choice as the web's select shows it (MonthNamesCard.tsx `choiceText`): its name,
 * then three months as the form shows them, the same three for every choice of one picker. The
 * months sit in a bidi isolate so Arabic names keep their order inside the English text.
 */
export function monthChoiceText<K extends keyof FormMonthNames>(
  name: K,
  value: FormMonthNames[K],
  among: readonly FormMonthNames[K][],
): string {
  if (name === 'show') {
    return value === 'names'
      ? `Number and name (${monthLabels('en').slice(0, 2).join(', ')}…)`
      : `${MONTH_NAME_SET_TEXT.numbers} (1, 2…)`;
  }
  const set = value as MonthNameSet;
  const labels = monthLabels(set);
  const months = monthSampleMonths(among as readonly MonthNameSet[]).map(m => labels[m]);
  // Arabic-script names are listed with the Arabic comma, read right to left inside the isolate.
  const sample = months.join(/[\u0600-\u06FF]/.test(months[0] ?? '') ? '، ' : ', ');
  return `${MONTH_NAME_SET_TEXT[set]} (\u2068${sample}…\u2069)`;
}

/** What each part of a form's month-name setting is called (the web's select labels). */
export const MONTH_PART_LABEL: Readonly<Record<keyof FormMonthNames, string>> = {
  show: 'Months show',
  arabic: 'In Arabic',
  farsi: 'In Farsi',
};

/** The parts a form's card shows: Arabic and Farsi only for forms that can show them. */
export function monthPartsFor(form: DateForm): (keyof FormMonthNames)[] {
  const locales = DATE_FORM_TEXT[form].locales as readonly string[];
  const parts: (keyof FormMonthNames)[] = ['show'];
  if (locales.includes('ar')) parts.push('arabic');
  if (locales.includes('fa')) parts.push('farsi');
  return parts;
}

/** What each settings card's save note says (the web's toasts). */
export const SAVED_NOTES = {
  details: 'Organization details saved.',
  patientPages: 'Patient page setting saved.',
  phoneCodeList: 'Phones pick up the code list the next time they reach the server.',
  missionFiles: 'Mission file setting saved.',
  twoFactorResets: 'Two-factor reset setting saved.',
  monthNames: 'Forms opened from now on show these month names.',
} as const;

export type OrgSettingsCard = keyof typeof SAVED_NOTES;
