// apps/mobile/src/utils/orgProfile.ts
//
// Pure helpers for the organization profile the app reads from whichever server
// it points at (GET /api/org/profile, plan D12). No React Native imports here so
// it stays unit-testable; the fetching and caching live in services/OrgProfileService.
//
// Hermes note: RN's URL polyfill lacks hostname/searchParams, so URLs are handled
// with regexes.

import {
  isMissionWordKey,
  isPhoneCodeList,
  type ProfileSpecialty,
  type ProfileSpecialtyField,
  type PublicOrgProfile,
} from '@firstline/shared/org';
import {
  isDraftPatientLanguageName,
  type DraftPatientLanguageName,
  MACHINE_WRITTEN_PATIENT_LANGUAGES,
  type MachineWrittenPatientLanguage,
} from '@firstline/shared/constants/patientDraftLanguages';
import { isUiLanguage, type UiLanguage } from '@firstline/shared/i18n';
import {
  DEMO_NOTICE,
  isDemoProfile,
  isDemoSetup,
  type DemoEntryInfo,
  type DemoEntryKind,
  type DemoInfo,
  type DemoRole,
} from '@firstline/shared/demo';
import { usableAddress } from './encryptedTransport';

/** The product name, shown when no server is chosen or the server has no profile. */
export const FIRSTLINE_NAME = 'Firstline';

/** The logo size the app downloads and shows (80 pt at 3x needs about 240 px). */
export const APP_LOGO_SIZE = '512' as const;

const LOGO_SIZE_KEYS = ['64', '180', '192', '512'] as const;

/**
 * A stable key for a server address, so `https://Clinic.org/`, `https://clinic.org`
 * and `https://clinic.org:443` share one cache entry. Scheme and host are lower-cased,
 * default ports and trailing slashes dropped; the path (if any) is kept as typed.
 * Returns '' for something that isn't an http(s) URL.
 */
export function normalizeServerKey(baseUrl: string | null | undefined): string {
  if (!baseUrl) return '';
  const match = baseUrl
    .trim()
    .match(/^(https?):\/\/([^/?#]+)([^?#]*)/i);
  if (!match) return '';
  const scheme = match[1].toLowerCase();
  let host = match[2].toLowerCase();
  // Drop credentials if someone typed user:pass@host.
  host = host.replace(/^[^@]*@/, '');
  if ((scheme === 'https' && host.endsWith(':443')) || (scheme === 'http' && host.endsWith(':80'))) {
    host = host.replace(/:\d+$/, '');
  }
  const path = match[3].replace(/\/+$/, '');
  return `${scheme}://${host}${path}`;
}

/** MMKV key for one server's cached profile. */
export function orgProfileStorageKey(serverKey: string): string {
  return `@fajr_emr:orgProfile:${serverKey}`;
}

/** File name for a server's cached logo. Safe for any file system; changes with the hash. */
export function logoCacheFileName(serverKey: string, hash: string): string {
  const safe = (s: string) => s.replace(/^https?:\/\//, '').replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 80);
  return `org-logo_${safe(serverKey)}_${safe(hash)}.png`;
}

/** Absolute URL for a path the server returned (`/api/org/logo/512?v=…`). */
export function resolveServerUrl(baseUrl: string, pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const base = baseUrl.trim().replace(/\/+$/, '');
  return `${base}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
}

/**
 * Where the app asks for the profile. The server lets clients keep its answer for a minute
 * (`Cache-Control: max-age=60`), and the phone's HTTP cache then answers instead of the server:
 * a beta feature an admin has just switched would stay as it was until that minute is over. The
 * app keeps its own copy of the profile, so it always asks the server itself: the changing
 * `fresh` value makes the address one no cache has an answer for. The server ignores it.
 */
export function orgProfileFetchUrl(baseUrl: string, nowMs: number): string {
  return resolveServerUrl(baseUrl, `/api/org/profile?fresh=${Math.round(nowMs)}`);
}

/** Sent with that request, for a cache between the phone and the server that looks at headers. */
export const ORG_PROFILE_FETCH_HEADERS: Readonly<Record<string, string>> = {
  Accept: 'application/json',
  'Cache-Control': 'no-cache',
  Pragma: 'no-cache',
};

/**
 * The headers of the profile request. On a demo server, a signed-in visitor's own session goes
 * with it (Bearer): the server then sends that visitor's profile, narrowed by their answer to
 * "Surgical missions or telehealth?" (`modules`, `specialtyFields`) and saying the answer
 * (`demo.setup`, org-modules D14). Every other server gets the request as before, without a
 * token: its answer is the same for everyone.
 */
export function orgProfileFetchHeaders(onDemo: boolean, token: string | null | undefined): Record<string, string> {
  return onDemo && token ? { ...ORG_PROFILE_FETCH_HEADERS, Authorization: `Bearer ${token}` } : { ...ORG_PROFILE_FETCH_HEADERS };
}

/**
 * The profile with its list of beta features replaced by what the server has just answered to
 * this phone's own switch (the keys that are on). Everything else is kept.
 */
export function withBetaFeatures(profile: PublicOrgProfile, enabledKeys: readonly string[]): PublicOrgProfile {
  return { ...profile, betaFeatures: [...enabledKeys] };
}

/**
 * The logo route redirects to the Firstline icon (/icon.png) when the logo is missing or
 * storage is down. True when a response ended up somewhere other than the logo route,
 * so that image isn't cached as the organization's logo. An empty URL (unknown) is trusted.
 */
export function isLogoFallbackUrl(finalUrl: string | null | undefined): boolean {
  if (!finalUrl) return false;
  return !/\/api\/org\/logo\/\d+/.test(finalUrl);
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);

/**
 * Check a /api/org/profile body and fill gaps. Returns null when it isn't a profile at all
 * (e.g. an HTML error page with a 200), so callers keep what they had.
 */
export function parseOrgProfile(json: unknown): PublicOrgProfile | null {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
  const o = json as Record<string, unknown>;
  if (!('displayName' in o) && !('name' in o)) return null;

  const name = str(o.name);
  const displayName = str(o.displayName) ?? name ?? FIRSTLINE_NAME;

  let logoUrls: PublicOrgProfile['logoUrls'] = null;
  const logoHash = str(o.logoHash);
  if (logoHash && o.logoUrls && typeof o.logoUrls === 'object') {
    const raw = o.logoUrls as Record<string, unknown>;
    if (LOGO_SIZE_KEYS.every((k) => typeof raw[k] === 'string')) {
      logoUrls = {
        '64': raw['64'] as string,
        '180': raw['180'] as string,
        '192': raw['192'] as string,
        '512': raw['512'] as string,
      };
    }
  }

  const versions =
    o.staffDocumentVersions && typeof o.staffDocumentVersions === 'object'
      ? (o.staffDocumentVersions as Record<string, unknown>)
      : {};

  const services = parseServerServices(o.services);
  const demo = parseDemoInfo(o.demo);
  const uiLanguages = parseUiLanguages(o.uiLanguages);
  const patientDraftLanguages = parsePatientDraftLanguageNames(o.patientDraftLanguages);
  const patientLanguagesOff = parsePatientLanguagesOffNames(o.patientLanguagesOff);

  return {
    name,
    displayName,
    shortName: str(o.shortName) ?? displayName,
    contactEmail: str(o.contactEmail),
    contactPhone: str(o.contactPhone),
    website: str(o.website),
    logoHash: logoUrls ? logoHash : null,
    logoUrls,
    primaryColor: str(o.primaryColor),
    secondaryColor: str(o.secondaryColor),
    brandPatientPages: o.brandPatientPages === true,
    showPoweredBy: o.showPoweredBy !== false,
    // What the phone's organization colours are rebuilt on (design-system Phase 9, Q20).
    ...(typeof o.themeVersion === 'string' && /^[0-9a-z]{1,32}$/i.test(o.themeVersion)
      ? { themeVersion: o.themeVersion }
      : {}),
    staffDocumentVersions: {
      staff_terms: str(versions.staff_terms),
      staff_privacy: str(versions.staff_privacy),
    },
    ...(services ? { services } : {}),
    // Offline code list for phones (Q93); absent on older servers (the common list then).
    ...(isPhoneCodeList(o.phoneCodeList) ? { phoneCodeList: o.phoneCodeList } : {}),
    // Screenshot blocking on patient screens (admin Privacy Settings); absent on older
    // servers, which phones read as "block".
    ...(typeof o.blockScreenshots === 'boolean' ? { blockScreenshots: o.blockScreenshots } : {}),
    ...(demo ? { demo } : {}),
    // Beta features the organization switched on (anesthesia plan, D21). Absent on a server
    // from before that work, which reads as "all off".
    ...(Array.isArray(o.betaFeatures)
      ? { betaFeatures: o.betaFeatures.filter((k): k is string => typeof k === 'string') }
      : {}),
    // The modules that are on (org-modules plan, D2), read only through hooks/useModule.ts.
    // Absent on a server from before that work, which reads as the defaults (surgery on).
    ...(Array.isArray(o.modules)
      ? { modules: o.modules.filter((k): k is string => typeof k === 'string') }
      : {}),
    // The specialty fields in use and their names (org-modules plan, D7): what every specialty
    // picker offers, offline too (hooks/useSpecialtyChoices.ts). Absent on a server from before
    // that work, which reads as the eight orthopedic names.
    ...(parseSpecialtyFields(o.specialtyFields) ?? {}),
    // The organisation's word for "mission" (programs D2; Program for a telehealth demo
    // visitor), read through hooks/useMissionPhrases.ts. Absent or unknown reads as Mission.
    ...(isMissionWordKey(o.missionWord) ? { missionWord: o.missionWord } : {}),
    // The server's data shape number (utils/dataShape.ts). Absent on a server from before the
    // number, which reads as 1; anything that is not a whole number of 1 or more is left out.
    ...(typeof o.dataShape === 'number' && Number.isSafeInteger(o.dataShape) && o.dataShape >= 1
      ? { dataShape: o.dataShape }
      : {}),
    // The staff languages the server offers (docs/features/languages). Absent on a server
    // that offers English only or is from before the field: the app then offers English only.
    ...(uiLanguages ? { uiLanguages } : {}),
    // Draft patient languages the server has switched on. Absent: none is on.
    ...(patientDraftLanguages ? { patientDraftLanguages } : {}),
    // Machine-written patient languages an admin switched off (D23). Absent: all on.
    ...(patientLanguagesOff ? { patientLanguagesOff } : {}),
    // The organization's Arabic month names (D22). Absent: Egypt and Gulf.
    ...(o.arabicMonthNames === 'levant' || o.arabicMonthNames === 'both'
      ? { arabicMonthNames: o.arabicMonthNames }
      : {}),
  };
}

// The two language fields come from whichever server the phone points at, or from a cached
// copy that may be damaged. A list is looked at up to this many entries, then cut.
const MAX_LANGUAGE_ENTRIES = 20;

/** The entries of `v` that `known` accepts, each once, in their order; undefined when there is none. */
function knownEntries<T>(v: unknown, known: (entry: unknown) => entry is T): T[] | undefined {
  try {
    if (!Array.isArray(v)) return undefined;
    const out: T[] = [];
    const count = Math.min(v.length, MAX_LANGUAGE_ENTRIES);
    for (let i = 0; i < count; i += 1) {
      const entry: unknown = v[i];
      if (known(entry) && !out.includes(entry)) out.push(entry);
    }
    return out.length > 0 ? out : undefined;
  } catch {
    // Nothing a server can send gets here; a value that fails when it is read offers nothing.
    return undefined;
  }
}

/**
 * `uiLanguages` of a profile: the staff languages the server offers. Only this app's own
 * codes are kept (`en`, `ar`, `de`, written exactly so), each once, in the server's order.
 * Anything else is dropped: other codes, other spellings, values that are not text. Undefined
 * when the field is absent, is not a list, or holds none of our codes: the app then offers
 * English only. What is kept here still has to be in this build to be offered
 * (i18n/language.ts → offeredOnPhone).
 */
export function parseUiLanguages(v: unknown): UiLanguage[] | undefined {
  return knownEntries(v, isUiLanguage);
}

/**
 * `patientDraftLanguages` of a profile: the draft patient languages the server has switched
 * on, by the name they are stored under (today only "German", written exactly so). Anything
 * else is dropped, so a profile can switch on a draft language and nothing more. Undefined
 * when the field is absent, is not a list, or names no draft language: none is on.
 */
export function parsePatientDraftLanguageNames(v: unknown): DraftPatientLanguageName[] | undefined {
  return knownEntries(v, isDraftPatientLanguageName);
}

/**
 * `patientLanguagesOff` of a profile: machine-written patient languages an admin switched off,
 * by stored name, written exactly so. Anything else is dropped, so a profile can only switch
 * off one of those, never one read by a person. Undefined when none: all are on.
 */
export function parsePatientLanguagesOffNames(v: unknown): MachineWrittenPatientLanguage[] | undefined {
  return knownEntries(v, (e): e is MachineWrittenPatientLanguage =>
    typeof e === 'string' && (MACHINE_WRITTEN_PATIENT_LANGUAGES as readonly string[]).includes(e),
  );
}

/**
 * The profile's `specialtyFields`, rebuilt field by field (`ProfileSpecialtyField` in
 * @firstline/shared/org). Undefined when the server sent none or not a list: the pickers then
 * offer the eight orthopedic names. A field without a key or name, and a specialty without a
 * name, are left out; an empty list stays empty (nothing in use).
 */
export function parseSpecialtyFields(v: unknown): { specialtyFields: ProfileSpecialtyField[] } | undefined {
  if (!Array.isArray(v)) return undefined;
  const fields: ProfileSpecialtyField[] = [];
  for (const raw of v) {
    if (!raw || typeof raw !== 'object') continue;
    const f = raw as Record<string, unknown>;
    if (typeof f.key !== 'string' || typeof f.name !== 'string' || !f.key || !f.name) continue;
    const specialties: ProfileSpecialty[] = [];
    for (const rs of Array.isArray(f.specialties) ? f.specialties : []) {
      if (!rs || typeof rs !== 'object') continue;
      const s = rs as Record<string, unknown>;
      if (typeof s.name !== 'string' || s.name.trim() === '') continue;
      specialties.push({
        id: typeof s.id === 'string' ? s.id : '',
        key: typeof s.key === 'string' ? s.key : '',
        name: s.name,
        onPatients: s.onPatients !== false,
      });
    }
    fields.push({ key: f.key, name: f.name, beta: f.beta === true, specialties });
  }
  return { specialtyFields: fields };
}

const DEMO_ROLES: readonly DemoRole[] = ['admin', 'doctor', 'triage'];

/** A patient or mission id as the server writes one (a uuid). */
const PATIENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isPatientId = (v: unknown): v is string => typeof v === 'string' && PATIENT_ID.test(v);
const MAX_LEFT_OUT_PATIENTS = 5000;
const MAX_LEFT_OUT_MISSIONS = 100;

/**
 * The `demo` block of a profile (docs/features/demo-mode-contract.md, section 1). Undefined
 * when the server isn't a demo: the field is absent (every older server), null, or not the
 * shape the contract describes. Roles this app version doesn't know are left out.
 */
export function parseDemoInfo(v: unknown): DemoInfo | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const roles = o.roles;
  if (!Array.isArray(roles)) return undefined;
  const entry = parseDemoEntry(o.entry);
  const setups = Array.isArray(o.setups) ? o.setups.filter(isDemoSetup) : [];
  return {
    roles: DEMO_ROLES.filter((role) => roles.includes(role)),
    notice: str(o.notice)?.trim() || DEMO_NOTICE,
    // The choices the entry asks about; older servers don't send them and get the two buttons.
    ...(entry ? { entry } : {}),
    // "Surgical missions or telehealth?" (org-modules D14): the answers the entry may send, and
    // (only in the profile a visitor's own session reads) their answer, null while not asked.
    // A missing `setup` key means "not a visitor's session": the banner then shows no switch.
    ...(setups.length > 0 ? { setups } : {}),
    ...('setup' in o ? { setup: isDemoSetup(o.setup) ? o.setup : null } : {}),
    // The seed copies a telehealth visitor's lists leave out (@firstline/shared/demo,
    // setupPatients.ts); only in that visitor's own profile. Ids only, at most a few thousand.
    ...(Array.isArray(o.leftOutPatients)
      ? { leftOutPatients: o.leftOutPatients.filter(isPatientId).slice(0, MAX_LEFT_OUT_PATIENTS) }
      : {}),
    // The seeded (surgical) missions the same visitor's lists leave out (@firstline/shared/demo,
    // setupMissions.ts); only in that visitor's own profile. Ids only.
    ...(Array.isArray(o.leftOutMissions)
      ? { leftOutMissions: o.leftOutMissions.filter(isPatientId).slice(0, MAX_LEFT_OUT_MISSIONS) }
      : {}),
  };
}

/** A role word as a server writes one: short, lower case. Which words exist is the server's list. */
const ROLE_WORD = /^[a-z][a-z0-9_-]{0,31}$/;
const MAX_ENTRY_KINDS = 12;
const MAX_KIND_SPECIALTIES = 60;
const MAX_ENTRY_TEXT = 80;

const shortText = (v: unknown): string | undefined => {
  const text = str(v)?.trim();
  return text && text.length <= MAX_ENTRY_TEXT ? text : undefined;
};

/**
 * `demo.entry` of a profile (docs/features/specialties-and-demo-entry, "What the server
 * offers"): the kinds of account the demo's entry asks about. The server words every kind and
 * the app shows it as it is, so a kind is kept whatever its role word says; what is not a kind
 * is left out, and a word is listed once. Undefined when nothing usable is there: the sign-in
 * panel then shows its two buttons.
 */
export function parseDemoEntry(v: unknown): DemoEntryInfo | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.kinds)) return undefined;
  const kinds: DemoEntryKind[] = [];
  for (const raw of o.kinds.slice(0, MAX_ENTRY_KINDS)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const kind = raw as Record<string, unknown>;
    const role = typeof kind.role === 'string' && ROLE_WORD.test(kind.role) ? (kind.role as DemoRole) : null;
    const label = shortText(kind.label);
    if (!role || !label || kinds.some((kept) => kept.role === role)) continue;
    const field = shortText(kind.field);
    const names = Array.isArray(kind.specialties)
      ? Array.from(
          new Set(kind.specialties.map(shortText).filter((name): name is string => !!name)),
        ).slice(0, MAX_KIND_SPECIALTIES)
      : [];
    const forSetup = parseKindForSetup(kind.forSetup);
    kinds.push({
      role,
      label,
      ...(field ? { field } : {}),
      ...(names.length > 0 ? { specialties: names } : {}),
      ...(kind.beta === true ? { beta: true } : {}),
      ...(forSetup ? { forSetup } : {}),
    });
  }
  if (kinds.length === 0) return undefined;
  const guides: Partial<Record<DemoRole, string>> = {};
  if (o.guides && typeof o.guides === 'object' && !Array.isArray(o.guides)) {
    for (const [word, address] of Object.entries(o.guides as Record<string, unknown>)) {
      if (ROLE_WORD.test(word) && typeof address === 'string' && /^https:\/\/[^\s]{1,300}$/.test(address)) {
        guides[word as DemoRole] = address;
      }
    }
  }
  return { kinds, guides };
}

/** The names of one list of specialties a server sends: short texts, each once, at most a few dozen. */
function entryNames(v: unknown): string[] {
  return Array.isArray(v)
    ? Array.from(new Set(v.map(shortText).filter((name): name is string => !!name))).slice(0, MAX_KIND_SPECIALTIES)
    : [];
}

/**
 * A kind's `forSetup` (what it offers instead for an answer to "Surgical missions or
 * telehealth?": a telehealth clinician's Medicine names). Kept per known answer with a field or
 * names; undefined when nothing usable is there.
 */
function parseKindForSetup(v: unknown): DemoEntryKind['forSetup'] | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: NonNullable<DemoEntryKind['forSetup']> = {};
  for (const [setup, raw] of Object.entries(v as Record<string, unknown>)) {
    if (!isDemoSetup(setup) || !raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const o = raw as Record<string, unknown>;
    const field = shortText(o.field);
    const names = entryNames(o.specialties);
    if (!field && names.length === 0) continue;
    out[setup] = { ...(field ? { field } : {}), ...(names.length > 0 ? { specialties: names } : {}) };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * The one place the app decides "is this server a demo?": from the profile the server sent,
 * never from its address or the build. Null means not a demo.
 */
export function demoInfoOf(profile: PublicOrgProfile | null | undefined): DemoInfo | null {
  return isDemoProfile(profile) ? profile.demo : null;
}

/**
 * A service address the server advertises: http(s) or ws(s), no spaces; else null. A release
 * build drops plain http:// and ws:// addresses (utils/encryptedTransport.ts), so the app
 * falls back to the address it derives from the server's own https address.
 */
function serviceUrl(v: unknown, schemes: RegExp): string | null {
  const s = str(v)?.trim();
  if (!s || /\s/.test(s) || !schemes.test(s)) return null;
  return usableAddress(s.replace(/\/+$/, ''));
}

/**
 * The `services` block of a profile (plan D4): the server's public PowerSync and LiveKit
 * addresses. Undefined when absent (older servers); each address null when unset or unusable.
 */
export function parseServerServices(
  v: unknown,
): { powersync: string | null; livekit: string | null } | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  return {
    powersync: serviceUrl(o.powersync, /^https?:\/\/[^/]/i),
    livekit: serviceUrl(o.livekit, /^(wss?|https?):\/\/[^/]/i),
  };
}

/** What a profile request means for the cache. */
export type ProfileFetchOutcome =
  /** Use and store this profile. */
  | { kind: 'profile'; profile: PublicOrgProfile }
  /** The server has no profile endpoint (older server): show Firstline, forget the cache. */
  | { kind: 'none' }
  /** Network or server trouble: keep whatever is cached. */
  | { kind: 'error' };

export function interpretProfileResponse(status: number, json: unknown): ProfileFetchOutcome {
  if (status === 404) return { kind: 'none' };
  if (status < 200 || status >= 300) return { kind: 'error' };
  const profile = parseOrgProfile(json);
  return profile ? { kind: 'profile', profile } : { kind: 'error' };
}

/** What is stored per server address. `profile: null` means "this server has none". */
export interface CachedOrgProfile {
  profile: PublicOrgProfile | null;
  /** Logo file name in the app's document directory, for `logoHash`. */
  logoFile: string | null;
  logoHash: string | null;
  fetchedAt: number;
}

export function parseCachedOrgProfile(raw: string | null | undefined): CachedOrgProfile | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (!o || typeof o !== 'object') return null;
    const profile = o.profile === null ? null : parseOrgProfile(o.profile);
    if (o.profile !== null && !profile) return null;
    return {
      profile,
      logoFile: str(o.logoFile),
      logoHash: str(o.logoHash),
      fetchedAt: typeof o.fetchedAt === 'number' ? o.fetchedAt : 0,
    };
  } catch {
    return null;
  }
}

/** True when the organization has set its own name (not the Firstline fallback). */
export function hasOrgName(profile: PublicOrgProfile | null | undefined): boolean {
  return !!profile?.name && profile.name.trim().toLowerCase() !== FIRSTLINE_NAME.toLowerCase();
}

/**
 * Whether chart, message and media screens keep out of screenshots (services/secureScreen.ts):
 * yes unless the organisation switched it off. No profile, or an older server: yes.
 */
export function blocksScreenshots(profile: PublicOrgProfile | null | undefined): boolean {
  return profile?.blockScreenshots !== false;
}
