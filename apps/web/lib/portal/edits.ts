// apps/web/lib/portal/edits.ts
//
// What a patient may change of their own chart in the portal, the pure part
// (docs/features/patient-portal/phases/9-patient-edits.md; README → D12, F16, F29, Flow "Patient
// chart edit"). No database here: lib/portal/editWrites.ts reads and writes through the shared
// write helpers and calls these. The portal pages import this file too, so the browser checks a
// form with the same rules the server does (it imports nothing but shared code).
//
//   - Details: phone, e-mail, city, country, work. Name, date of birth and anything else go
//     through the care team ("Ask the care team to change this"); the language has its own route.
//   - Allergies and medicines: add (source `patient`), change the name, the reaction or the dose,
//     stop a medicine. Removing an allergy never removes it: it becomes a message to the care
//     team (R2-Q1). Problems, surgeries, family history and "no known allergies" stay read only.
//   - The care team is told once per patient per 10 minutes of edits, in words without values.

import { NO_KNOWN_ALLERGIES, LIST_ITEM_LIMITS, type ListItemRow } from "@firstline/shared/clinical";
import {
  CountriesList,
  CountriesListArabic,
  CountriesListFarsi,
  CountriesListFrench,
  CountriesListPashto,
  CountriesListSpanish,
  CountriesListTurkish,
  CountriesListUrdu,
  CountryCodesList,
} from "@firstline/shared/constants";
import type { PatientLanguage } from "@firstline/shared/org";
import {
  fillText,
  portalText,
  type PortalErrorBody,
  type PortalListItem,
  type PortalTextKey,
} from "@firstline/shared/patient-portal";
import { isValidEmail } from "@firstline/shared/signup";
import { parsePatientPhone, type PatientPhone } from "@firstline/shared/patient-utils";

// ── Shared limits ────────────────────────────────────────────────────────────────────────────

/** Longest text a patient may give for a detail or a list item's name, reaction or dose. */
export const PATIENT_TEXT_MAX = LIST_ITEM_LIMITS.shortFieldMax;
/** Digits of a phone number after the country code (the staff form keeps at most 10). */
export const PHONE_DIGITS = { min: 6, max: 10 } as const;
/** One notice to the care team per patient per this many minutes of edits. */
export const EDIT_NOTICE_EVERY_MIN = 10;

/**
 * A 400 with the problem of each field in the patient's language (the server fills the words;
 * `PortalErrorBody` plus `fields`, listed for types.ts under "Needs from lead").
 */
export interface PortalEditErrorBody extends PortalErrorBody {
  fields?: Record<string, string>;
}

/** Western digits for Arabic-Indic (٠-٩) and Persian (۰-۹) ones. */
export function westernDigits(value: string): string {
  return value.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d) => {
    const code = d.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

/** Trimmed text with inner runs of white space made one space. */
function tidy(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

// ── Details ──────────────────────────────────────────────────────────────────────────────────

/** The details a patient may change (README → F29, R2-Q4). */
export const PATIENT_EDITABLE_DETAILS = ["phone", "email", "city", "country", "occupation"] as const;
export type PatientEditableDetail = (typeof PATIENT_EDITABLE_DETAILS)[number];

/** Details the patient sees but that only the care team changes. */
export const CARE_TEAM_DETAILS = ["firstName", "lastName", "dob"] as const;

/** Codes the staff form offers, longest first so "+961" wins over a shorter prefix. */
const PHONE_CODES = [...(CountryCodesList as string[])].sort((a, b) => b.length - a.length);
export const PHONE_COUNTRY_CODES: readonly string[] = CountryCodesList as string[];

/**
 * A phone number as the portal form sends it ("+962 791234567": a code of the staff form's list,
 * then 6-10 digits; spaces, dashes, dots and brackets ignored, Arabic-Indic digits accepted).
 * Null when it doesn't read as one.
 */
export function parsePortalPhone(value: string): PatientPhone | null {
  const compact = westernDigits(value).replace(/[\s\-().]/g, "");
  const code = PHONE_CODES.find((c) => compact.startsWith(c));
  if (!code) return null;
  const number = compact.slice(code.length);
  if (!/^\d+$/.test(number) || number.length < PHONE_DIGITS.min || number.length > PHONE_DIGITS.max) return null;
  return { countryCode: code, phoneNumber: number };
}

/**
 * The phone object to store: the new code and number over whatever else the stored object
 * holds (the staff form may keep a Telegram chat id next to them), or null to clear it.
 */
export function mergePhone(stored: unknown, next: PatientPhone | null): Record<string, unknown> | null {
  if (!next) return null;
  const decoded = parsePatientPhone(stored) ? storedObject(stored) : {};
  return { ...decoded, countryCode: next.countryCode, phoneNumber: next.phoneNumber };
}

function storedObject(stored: unknown): Record<string, unknown> {
  let value = stored;
  for (let i = 0; i < 3 && typeof value === "string"; i++) {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  return value && typeof value === "object" && !Array.isArray(value) ? { ...(value as Record<string, unknown>) } : {};
}

/** The detail columns a valid request writes (null clears one). */
export interface DetailChanges {
  phone?: PatientPhone | null;
  email?: string | null;
  city?: string | null;
  country?: string | null;
  occupation?: string | null;
}

/** Why a detail was refused: the `me` text the patient reads. */
export type DetailProblem = Extract<
  PortalTextKey<"me">,
  "errorPhone" | "errorEmail" | "errorCountry" | "errorTooLong" | "askCareTeamField"
>;

export type ParseResult<T, P extends string> =
  | { ok: true; value: T }
  | { ok: false; problems: Record<string, P> };

/**
 * PATCH /api/portal/me's body: some of phone, email, city, country, occupation, each a string
 * ("" clears it). A name, a date of birth or any other field is refused with "ask the care
 * team"; an empty body is refused too.
 */
export function parseDetailsUpdate(body: unknown): ParseResult<DetailChanges, DetailProblem> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, problems: { body: "askCareTeamField" } };
  const problems: Record<string, DetailProblem> = {};
  const out: DetailChanges = {};
  const entries = Object.entries(body as Record<string, unknown>);
  if (entries.length === 0) return { ok: false, problems: { body: "askCareTeamField" } };
  for (const [key, raw] of entries) {
    if (!(PATIENT_EDITABLE_DETAILS as readonly string[]).includes(key)) {
      problems[key] = "askCareTeamField";
      continue;
    }
    const field = key as PatientEditableDetail;
    if (typeof raw !== "string") {
      problems[field] = field === "phone" ? "errorPhone" : field === "email" ? "errorEmail" : field === "country" ? "errorCountry" : "errorTooLong";
      continue;
    }
    const text = tidy(raw);
    if (text.length > PATIENT_TEXT_MAX) {
      problems[field] = "errorTooLong";
      continue;
    }
    switch (field) {
      case "phone": {
        if (text === "") out.phone = null;
        else {
          const phone = parsePortalPhone(text);
          if (phone) out.phone = phone;
          else problems.phone = "errorPhone";
        }
        break;
      }
      case "email":
        if (text === "") out.email = null;
        else if (isValidEmail(text)) out.email = text;
        else problems.email = "errorEmail";
        break;
      case "country":
        // The staff form's list (stored in English); the page shows each in the patient's language.
        if (text === "") out.country = null;
        else if ((CountriesList as string[]).includes(text)) out.country = text;
        else problems.country = "errorCountry";
        break;
      case "city":
        out.city = text === "" ? null : text;
        break;
      case "occupation":
        out.occupation = text === "" ? null : text;
        break;
    }
  }
  return Object.keys(problems).length > 0 ? { ok: false, problems } : { ok: true, value: out };
}

const COUNTRY_LISTS: Partial<Record<PatientLanguage, readonly string[]>> = {
  Arabic: CountriesListArabic,
  Farsi: CountriesListFarsi,
  Pashto: CountriesListPashto,
  Turkish: CountriesListTurkish,
  Urdu: CountriesListUrdu,
  Spanish: CountriesListSpanish,
  French: CountriesListFrench,
};

/** A country of the staff list in the patient's language; any other text as it is. */
export function countryName(country: string, language: PatientLanguage): string {
  const index = (CountriesList as string[]).indexOf(country);
  if (index < 0) return country;
  return COUNTRY_LISTS[language]?.[index] ?? country;
}

/** The countries the form offers: stored value and the patient's word for it. */
export function countryChoices(language: PatientLanguage): { value: string; label: string }[] {
  return (CountriesList as string[]).map((value) => ({ value, label: countryName(value, language) }));
}

/** The code the form starts with when none is stored (the staff form's default). */
export const DEFAULT_PHONE_CODE = "+972";

/** "+962 791234567" as the form starts: the stored code (when it is on the list) and digits. */
export function phoneFormStart(display: string | null): { code: string; number: string } {
  const parsed = display ? parsePortalPhone(display) : null;
  if (parsed) return { code: parsed.countryCode, number: parsed.phoneNumber };
  const compact = westernDigits(display ?? "").replace(/[\s\-().]/g, "");
  const code = PHONE_CODES.find((c) => compact.startsWith(c));
  const digits = (code ? compact.slice(code.length) : compact).replace(/\D/g, "");
  return { code: code ?? DEFAULT_PHONE_CODE, number: digits.slice(0, PHONE_DIGITS.max) };
}

// ── Allergies and medicines ──────────────────────────────────────────────────────────────────

export type EditableKind = "allergy" | "medication";

/** Why a list change was refused: the `health` text the patient reads. */
export type ItemProblem = Extract<PortalTextKey<"health">, "errorName" | "errorTooLong" | "errorNotAllowed">;

export interface NewItem {
  kind: EditableKind;
  text: string;
  reaction?: string | null;
  doseText?: string | null;
  status: "active";
}

function optionalText(
  value: unknown,
  field: string,
  problems: Record<string, ItemProblem>,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") {
    problems[field] = "errorNotAllowed";
    return undefined;
  }
  const text = tidy(value);
  if (text.length > PATIENT_TEXT_MAX) {
    problems[field] = "errorTooLong";
    return undefined;
  }
  return text === "" ? null : text;
}

function nameText(value: unknown, problems: Record<string, ItemProblem>): string | undefined {
  if (typeof value !== "string" || tidy(value) === "") {
    problems.text = "errorName";
    return undefined;
  }
  const text = tidy(value);
  if (text.length > PATIENT_TEXT_MAX) {
    problems.text = "errorTooLong";
    return undefined;
  }
  return text;
}

const CREATE_KEYS = new Set(["kind", "text", "reaction", "doseText"]);
const UPDATE_KEYS = new Set(["text", "reaction", "doseText", "status"]);

/**
 * POST /api/portal/health/items: `{kind: "allergy" | "medication", text, reaction?, doseText?}`.
 * A reaction only on an allergy, a dose only on a medicine; no id from the browser (the server
 * makes it, so a request can never name another patient's row).
 */
export function parseNewItem(body: unknown): ParseResult<NewItem, ItemProblem> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, problems: { body: "errorNotAllowed" } };
  const obj = body as Record<string, unknown>;
  const problems: Record<string, ItemProblem> = {};
  for (const key of Object.keys(obj)) if (!CREATE_KEYS.has(key)) problems[key] = "errorNotAllowed";
  const kind = obj.kind;
  if (kind !== "allergy" && kind !== "medication") {
    problems.kind = "errorNotAllowed";
    return { ok: false, problems };
  }
  const text = nameText(obj.text, problems);
  const reaction = optionalText(obj.reaction, "reaction", problems);
  const doseText = optionalText(obj.doseText, "doseText", problems);
  if (kind !== "allergy" && reaction) problems.reaction = "errorNotAllowed";
  if (kind !== "medication" && doseText) problems.doseText = "errorNotAllowed";
  if (Object.keys(problems).length > 0 || text === undefined) return { ok: false, problems };
  return {
    ok: true,
    value: {
      kind,
      text,
      status: "active",
      ...(kind === "allergy" && reaction ? { reaction } : {}),
      ...(kind === "medication" && doseText ? { doseText } : {}),
    },
  };
}

export interface ItemUpdate {
  text?: string;
  reaction?: string | null;
  doseText?: string | null;
  status?: "inactive";
}

/**
 * PATCH /api/portal/health/items/{id}: `{text?, reaction?, doseText?, status?: "inactive"}`. A
 * status change comes alone (stop a medicine, or ask to remove an allergy). Which fields fit
 * the item is decided by `planItemChange`, once the item is known.
 */
export function parseItemUpdate(body: unknown): ParseResult<ItemUpdate, ItemProblem> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, problems: { body: "errorNotAllowed" } };
  const obj = body as Record<string, unknown>;
  const problems: Record<string, ItemProblem> = {};
  for (const key of Object.keys(obj)) if (!UPDATE_KEYS.has(key)) problems[key] = "errorNotAllowed";
  const out: ItemUpdate = {};
  if (obj.text !== undefined) {
    const text = nameText(obj.text, problems);
    if (text !== undefined) out.text = text;
  }
  const reaction = optionalText(obj.reaction, "reaction", problems);
  if (reaction !== undefined) out.reaction = reaction;
  const doseText = optionalText(obj.doseText, "doseText", problems);
  if (doseText !== undefined) out.doseText = doseText;
  if (obj.status !== undefined) {
    if (obj.status !== "inactive") problems.status = "errorNotAllowed";
    else if (Object.keys(obj).length > 1) problems.status = "errorNotAllowed";
    else out.status = "inactive";
  }
  if (Object.keys(problems).length > 0) return { ok: false, problems };
  if (Object.keys(out).length === 0) return { ok: false, problems: { body: "errorNotAllowed" } };
  return { ok: true, value: out };
}

/** The stored row facts a change depends on. */
export type ItemFacts = Pick<ListItemRow, "id" | "kind" | "status" | "text" | "code" | "codeSystem">;

export function isNoKnownAllergies(row: Pick<ItemFacts, "code" | "codeSystem">): boolean {
  return row.code === NO_KNOWN_ALLERGIES.code && row.codeSystem === NO_KNOWN_ALLERGIES.codeSystem;
}

/** Whether the portal lets the patient change this row at all (the page shows controls then). */
export function patientMayChange(row: ItemFacts): boolean {
  return (row.kind === "allergy" || row.kind === "medication") && row.status === "active" && !isNoKnownAllergies(row);
}

export type ItemPlan =
  /** Not one the patient may change (another patient's, a problem, inactive, "no known allergies"). */
  | { kind: "not_found" }
  | { kind: "refused"; problems: Record<string, ItemProblem> }
  /** Write these changes through updateListItem. */
  | { kind: "apply"; changes: { text?: string; reaction?: string | null; doseText?: string | null; status?: "inactive"; endDate?: string } }
  /** An allergy the patient wants removed: a message to the care team, the item stays. */
  | { kind: "removal_request" };

/** What a patient's change to `row` does. `today` is the calendar day a stopped medicine ends. */
export function planItemChange(row: ItemFacts | null, update: ItemUpdate, today: string): ItemPlan {
  if (!row || !patientMayChange(row)) return { kind: "not_found" };
  if (update.status === "inactive") {
    return row.kind === "allergy" ? { kind: "removal_request" } : { kind: "apply", changes: { status: "inactive", endDate: today } };
  }
  const problems: Record<string, ItemProblem> = {};
  if (update.reaction !== undefined && row.kind !== "allergy") problems.reaction = "errorNotAllowed";
  if (update.doseText !== undefined && row.kind !== "medication") problems.doseText = "errorNotAllowed";
  if (Object.keys(problems).length > 0) return { kind: "refused", problems };
  const changes: { text?: string; reaction?: string | null; doseText?: string | null } = {};
  if (update.text !== undefined) changes.text = update.text;
  if (update.reaction !== undefined) changes.reaction = update.reaction;
  if (update.doseText !== undefined) changes.doseText = update.doseText;
  return { kind: "apply", changes };
}

/** The calendar day (UTC) of `now`, as list items keep dates. */
export function calendarDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/** The message the care team gets instead of a removal, in the patient's language. */
export function removalRequestText(itemText: string, language: PatientLanguage): string {
  return fillText(portalText("health", "removalRequestMessage", language), { item: itemText });
}

/**
 * The client id of a removal request: one message per allergy per day, so a double tap or a
 * retry stores one message (the message store is idempotent per client id).
 */
export function removalRequestClientId(itemId: string, now: Date): string {
  return `allergy-off-${itemId.replace(/-/g, "")}-${calendarDay(now).replace(/-/g, "")}`;
}

/** A row as My health shows it after a change (the same mapping as the read, any status). */
export function toPortalItem(row: ListItemRow, language: PatientLanguage): PortalListItem {
  const kind = row.kind as PortalListItem["kind"];
  const nka = kind === "allergy" && isNoKnownAllergies(row);
  return {
    id: row.id,
    kind,
    text: nka ? portalText("health", "noKnownAllergies", language) : row.text,
    reaction: kind === "allergy" && !nka ? (row.reaction ?? "").trim() || null : null,
    doseText: kind === "medication" ? (row.doseText ?? "").trim() || null : null,
    status: row.status,
    fromPatient: row.source === "patient",
    updatedAt: row.updatedAt,
  };
}

/** Problems as the patient reads them: field → text in their language. */
export function problemTexts<A extends "me" | "health">(
  area: A,
  problems: Record<string, PortalTextKey<A>>,
  language: PatientLanguage,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [field, key] of Object.entries(problems)) out[field] = portalText(area, key, language);
  return out;
}

// ── Telling the care team ────────────────────────────────────────────────────────────────────

export type EditArea = "details" | "allergies" | "medicines";

/** The part of the chart an item belongs to, for the notice. */
export function areaOfKind(kind: EditableKind): EditArea {
  return kind === "allergy" ? "allergies" : "medicines";
}

/** "RH" from a name; "A patient" when there is none. */
export function patientInitials(firstName: string | null | undefined, lastName: string | null | undefined): string {
  const letters = [firstName, lastName]
    .map((part) => (part ?? "").trim())
    .filter(Boolean)
    .map((part) => Array.from(part)[0]!.toLocaleUpperCase());
  return letters.length > 0 ? letters.join("") : "A patient";
}

/** The suffix every edit notice ends with (also how the next edit finds the last notice). */
export const EDIT_NOTICE_SUFFIX = "in the portal";

/**
 * The care team's notice (contract → Events and names): who, roughly, and which part, never a
 * value, so it can travel by push or the staff bot as it is.
 */
export function editNoticeText(initials: string, area: EditArea): string {
  return `${initials} updated their ${area} ${EDIT_NOTICE_SUFFIX}`;
}

/** True when no edit notice went out for this patient in the last 10 minutes. */
export function noticeDue(lastNoticeAt: Date | null, now: Date): boolean {
  if (!lastNoticeAt) return true;
  return now.getTime() - lastNoticeAt.getTime() >= EDIT_NOTICE_EVERY_MIN * 60_000;
}
