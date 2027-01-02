// lib/fhir/patient.ts
//
// patients row ⇄ FHIR Patient (fhir-mapping.md → Field rules → Patient).
//
// toFhir builds the resource field by field from an explicit list, so nothing else on the row
// (Telegram ids and access hash above all) can reach the output, even when a whole row is passed.

import type {
  ContactPoint,
  FhirContext,
  FromFhirResult,
  HumanName,
  IncomingIdentifier,
  Patient,
  Timestamp,
} from "./types";
import { IDENTIFIER_TYPE, IDENTIFIER_TYPE_MR, BCP47, mrnSystem, normalizeServerUrl } from "./systems";
import { dobToFhirDate, fhirDateToStoredDob, fromFhirDateTime, toFhirInstant } from "./dates";
import { clean, cleanOrNull } from "./text";
import { formatMrn } from "@firstline/shared/clinical";

/** Gender values Firstline uses: the database's `Male`/`Female` and the phone's two others (F6). */
export type FirstlineGender = "Male" | "Female" | "Other" | "Prefer not to say";

/**
 * The patient fields the mapper reads. A full `patients` row fits this shape; fields not listed
 * here are ignored.
 */
export interface PatientRowInput {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  phone?: { countryCode?: string | null; phoneNumber?: string | null } | null;
  email?: string | null;
  dob?: Timestamp | null;
  gender?: string | null;
  city?: string | null;
  country?: string | null;
  language?: string | null;
  /** Record number (`patients.mrn`), shown and sent padded to six digits. */
  mrn?: number | string | null;
  updatedAt?: Timestamp | null;
}

/** What an incoming Patient becomes, before the import service writes it. */
export interface PatientFromFhir {
  firstName: string | null;
  lastName: string | null;
  dob: Date | null;
  /** Null when the resource says `unknown` or nothing. */
  gender: FirstlineGender | null;
  phone: { countryCode: string; phoneNumber: string } | null;
  email: string | null;
  city: string | null;
  country: string | null;
  language: string | null;
  /** Record number, only when it carries this server's own record-number system. */
  mrn: string | null;
  /** Every other identifier (e.g. OpenEMR's pubpid), for `external_identifiers`. */
  identifiers: IncomingIdentifier[];
  /** `Patient.id` on the other system. */
  sourceId: string | null;
  /** `meta.lastUpdated` on the other system. */
  sourceUpdatedAt: Date | null;
}

// ── Gender ───────────────────────────────────────────────────────────────────────────────────

/** `Male` → male, `Female` → female, any other value → other, empty → unknown. */
export function genderToFhir(gender: string | null | undefined): NonNullable<Patient["gender"]> {
  const value = clean(gender);
  if (!value) return "unknown";
  if (value === "Male") return "male";
  if (value === "Female") return "female";
  return "other";
}

export function genderFromFhir(
  gender: Patient["gender"] | string | null | undefined,
): FirstlineGender | null {
  switch (gender) {
    case "male":
      return "Male";
    case "female":
      return "Female";
    case "other":
      return "Other";
    default:
      return null;
  }
}

// ── Language ─────────────────────────────────────────────────────────────────────────────────

/**
 * Language names Firstline stores (the shared `Languages` list and a few common others), with
 * their BCP-47 tags. A value not listed here travels as text only.
 */
export const LANGUAGE_TAGS: Readonly<Record<string, string>> = {
  english: "en",
  arabic: "ar",
  farsi: "fa",
  persian: "fa",
  dari: "prs",
  pashto: "ps",
  turkish: "tr",
  urdu: "ur",
  spanish: "es",
  french: "fr",
  ukrainian: "uk",
  russian: "ru",
  kurdish: "ku",
  german: "de",
  portuguese: "pt",
  somali: "so",
  tigrinya: "ti",
  amharic: "am",
  hindi: "hi",
  bengali: "bn",
};

export function languageTag(language: string | null | undefined): string | undefined {
  const value = clean(language);
  return value ? LANGUAGE_TAGS[value.toLowerCase()] : undefined;
}

function languageNameForTag(tag: string): string | undefined {
  const base = tag.toLowerCase().split("-")[0];
  const entry = Object.entries(LANGUAGE_TAGS).find(([, t]) => t === base);
  if (!entry) return undefined;
  return entry[0].charAt(0).toUpperCase() + entry[0].slice(1);
}

// ── Phone ────────────────────────────────────────────────────────────────────────────────────

/** `{ countryCode: "+970", phoneNumber: "591234567" }` → `+970 591234567`. */
export function joinPhone(
  phone: { countryCode?: string | null; phoneNumber?: string | null } | null | undefined,
): string | undefined {
  const number = clean(phone?.phoneNumber);
  if (!number) return undefined;
  let code = clean(phone?.countryCode);
  if (code && /^\d+$/.test(code)) code = `+${code}`;
  return code ? `${code} ${number}` : number;
}

/** Reverses `joinPhone`: `+970 591234567` splits at the first space; anything else is all number. */
export function splitPhone(value: string): { countryCode: string; phoneNumber: string } {
  const trimmed = value.trim();
  const m = /^(\+\d{1,4})\s+(.+)$/.exec(trimmed);
  return m
    ? { countryCode: m[1], phoneNumber: m[2].trim() }
    : { countryCode: "", phoneNumber: trimmed };
}

// ── toFhir ───────────────────────────────────────────────────────────────────────────────────

export function patientToFhir(row: PatientRowInput, ctx: FhirContext): Patient {
  const patient: Patient = {
    resourceType: "Patient",
    id: row.id,
    meta: { source: normalizeServerUrl(ctx.serverUrl) },
  };
  const lastUpdated = toFhirInstant(row.updatedAt);
  if (lastUpdated) patient.meta!.lastUpdated = lastUpdated;

  const mrn = typeof row.mrn === "number" ? formatMrn(row.mrn) : clean(row.mrn);
  if (mrn) {
    patient.identifier = [
      {
        use: "usual",
        type: { coding: [{ ...IDENTIFIER_TYPE_MR }] },
        system: mrnSystem(ctx.serverUrl),
        value: mrn,
      },
    ];
  }

  const given = clean(row.firstName);
  const family = clean(row.lastName);
  if (given || family) {
    const name: HumanName = { use: "official" };
    if (family) name.family = family;
    if (given) name.given = [given];
    patient.name = [name];
  }

  const telecom: ContactPoint[] = [];
  const phone = joinPhone(row.phone);
  if (phone) telecom.push({ system: "phone", value: phone });
  const email = clean(row.email);
  if (email) telecom.push({ system: "email", value: email });
  if (telecom.length) patient.telecom = telecom;

  patient.gender = genderToFhir(row.gender);

  const birthDate = dobToFhirDate(row.dob);
  if (birthDate) patient.birthDate = birthDate;

  const city = clean(row.city);
  const country = clean(row.country);
  if (city || country) {
    patient.address = [{ ...(city ? { city } : {}), ...(country ? { country } : {}) }];
  }

  const language = clean(row.language);
  if (language) {
    const tag = languageTag(language);
    patient.communication = [
      {
        language: {
          ...(tag ? { coding: [{ system: BCP47, code: tag }] } : {}),
          text: language,
        },
      },
    ];
  }

  return patient;
}

// ── fromFhir ─────────────────────────────────────────────────────────────────────────────────

function pickName(names: HumanName[] | undefined): HumanName | undefined {
  const current = (names ?? []).filter((n) => n.use !== "old");
  return (
    current.find((n) => n.use === "official") ??
    current.find((n) => n.use === "usual") ??
    current[0]
  );
}

function pickTelecom(
  telecom: ContactPoint[] | undefined,
  system: ContactPoint["system"],
): string | null {
  const candidates = (telecom ?? []).filter((t) => t.system === system && clean(t.value));
  const chosen =
    candidates.find((t) => t.use !== "old" && t.rank === 1) ??
    candidates.find((t) => t.use !== "old") ??
    candidates[0];
  return chosen ? cleanOrNull(chosen.value) : null;
}

export interface PatientFromFhirContext {
  /** This server's address, to recognise its own record numbers coming back. */
  serverUrl?: string;
}

/**
 * An identifier's type code: its HL7 v2-0203 coding (MR, PT, PI, …) when it has one, else the
 * first coding's code. Oracle Health lists its own code set first and the v2-0203 code second.
 */
export function identifierTypeCode(codings: ReadonlyArray<{ system?: string; code?: string }> | undefined): string | null {
  const standard = codings?.find((c) => clean(c.system) === IDENTIFIER_TYPE && clean(c.code));
  return cleanOrNull((standard ?? codings?.[0])?.code);
}

export function patientFromFhir(
  resource: Patient,
  ctx: PatientFromFhirContext = {},
): FromFhirResult<PatientFromFhir> {
  const warnings: string[] = [];
  if (resource.resourceType !== "Patient") throw new Error("patientFromFhir: not a Patient");

  const name = pickName(resource.name);
  let firstName = cleanOrNull(
    (name?.given ?? [])
      .map((g) => g.trim())
      .filter(Boolean)
      .join(" "),
  );
  const lastName = cleanOrNull(name?.family);
  if (!firstName && !lastName && clean(name?.text)) {
    firstName = cleanOrNull(name?.text);
    warnings.push("Name has no given or family part; the whole name was put in the first name.");
  }

  const { date: dob, precision } = fhirDateToStoredDob(resource.birthDate);
  if (resource.birthDate && !dob) {
    warnings.push(
      precision
        ? `Date of birth has only ${precision} precision; left empty.`
        : "Date of birth is not a valid date; left empty.",
    );
  }

  const phoneValue = pickTelecom(resource.telecom, "phone");
  const address = resource.address?.find((a) => a.use === "home") ?? resource.address?.[0];

  const comm = resource.communication?.find((c) => c.preferred) ?? resource.communication?.[0];
  const coding =
    comm?.language.coding?.find((c) => c.system === BCP47 && c.code) ?? comm?.language.coding?.[0];
  const language =
    cleanOrNull(comm?.language.text) ??
    cleanOrNull(coding?.display) ??
    (coding?.code ? (languageNameForTag(coding.code) ?? coding.code) : null);

  const ownMrnSystem = ctx.serverUrl ? mrnSystem(ctx.serverUrl) : null;
  let mrn: string | null = null;
  const identifiers: IncomingIdentifier[] = [];
  for (const id of resource.identifier ?? []) {
    const value = clean(id.value);
    if (!value) continue;
    if (ownMrnSystem && id.system === ownMrnSystem) {
      mrn = value;
      continue;
    }
    identifiers.push({
      system: cleanOrNull(id.system),
      value,
      typeCode: identifierTypeCode(id.type?.coding),
    });
  }

  return {
    value: {
      firstName,
      lastName,
      dob,
      gender: genderFromFhir(resource.gender),
      phone: phoneValue ? splitPhone(phoneValue) : null,
      email: pickTelecom(resource.telecom, "email"),
      city: cleanOrNull(address?.city),
      country: cleanOrNull(address?.country),
      language,
      mrn,
      identifiers,
      sourceId: cleanOrNull(resource.id),
      sourceUpdatedAt: fromFhirDateTime(resource.meta?.lastUpdated),
    },
    warnings,
  };
}
