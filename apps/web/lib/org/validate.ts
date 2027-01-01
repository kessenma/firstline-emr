// apps/web/lib/org/validate.ts
//
// Checks for what an admin sends to the Organization profile section. Pure, so
// it is unit-tested without a database.

import { isPhoneCodeList, normalizeHex } from "@firstline/shared/org";
import { isMissionFileAccess } from "@firstline/shared/media";
import { isTwoFactorResetPolicy } from "@firstline/shared/2fa";
import { isArabicMonthNames } from "@firstline/shared/i18n";
import { MACHINE_WRITTEN_PATIENT_LANGUAGES, parsePatientLanguagesOff } from "@firstline/shared/constants/patientDraftLanguages";
import type { OrgProfilePatch } from "./profile";

export interface ValidationResult {
  patch: OrgProfilePatch;
  errors: Record<string, string>;
}

const TEXT_FIELDS = {
  name: 200,
  shortName: 40,
  legalName: 200,
  address: 1000,
  contactEmail: 320,
  contactPhone: 50,
  website: 500,
} as const;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^[+()\d\s.\-\/]{3,50}$/;

/**
 * Only keys present in `body` end up in the patch, so a form can save one
 * group of fields without clearing the others. Empty strings become null.
 */
export function validateProfileInput(body: unknown): ValidationResult {
  const patch: OrgProfilePatch = {};
  const errors: Record<string, string> = {};
  if (!body || typeof body !== "object") return { patch, errors: { body: "Expected an object." } };
  const input = body as Record<string, unknown>;

  for (const [key, max] of Object.entries(TEXT_FIELDS) as [keyof typeof TEXT_FIELDS, number][]) {
    if (!(key in input)) continue;
    const raw = input[key];
    if (raw !== null && typeof raw !== "string") {
      errors[key] = "Must be text.";
      continue;
    }
    // Collapse whitespace except in the address, which is multi-line.
    const value =
      raw === null
        ? null
        : key === "address"
          ? raw.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim()).join("\n").trim()
          : raw.replace(/\s+/g, " ").trim();
    if (value && value.length > max) {
      errors[key] = `Keep it under ${max} characters.`;
      continue;
    }
    if (value && key === "contactEmail" && !EMAIL.test(value)) {
      errors[key] = "Enter an email address like team@clinic.org.";
      continue;
    }
    if (value && key === "contactPhone" && !PHONE.test(value)) {
      errors[key] = "Use digits, spaces and + ( ) - only.";
      continue;
    }
    if (value && key === "website") {
      let ok = false;
      try {
        const url = new URL(value.includes("://") ? value : `https://${value}`);
        ok = url.protocol === "https:" || url.protocol === "http:";
        if (ok) {
          patch.website = url.toString().replace(/\/$/, "");
          continue;
        }
      } catch {
        ok = false;
      }
      errors[key] = "Enter a web address like clinic.org.";
      continue;
    }
    patch[key] = value || null;
  }

  for (const key of ["primaryColor", "secondaryColor"] as const) {
    if (!(key in input)) continue;
    const raw = input[key];
    if (raw === null || raw === "") {
      patch[key] = null;
      continue;
    }
    const hex = typeof raw === "string" ? normalizeHex(raw) : null;
    if (!hex) errors[key] = "Use a color like #1e3a8a.";
    else patch[key] = hex;
  }

  // brandPatientPages, showPoweredBy; and the switch that lets a mission's anesthesia lead change
  // the drug list and the case templates (anesthesia round 2, D22; off until an admin turns it on).
  for (const key of ["brandPatientPages", "showPoweredBy", "anesthesiaLeadsEditLists"] as const) {
    if (!(key in input)) continue;
    if (typeof input[key] !== "boolean") errors[key] = "Must be on or off.";
    else patch[key] = input[key] as boolean;
  }

  // Which offline code list phones search (Q93).
  if ("phoneCodeList" in input) {
    if (isPhoneCodeList(input.phoneCodeList)) patch.phoneCodeList = input.phoneCodeList;
    else errors.phoneCodeList = "Pick the common list or the larger list.";
  }

  if ("missionFileAccess" in input) {
    if (isMissionFileAccess(input.missionFileAccess)) patch.missionFileAccess = input.missionFileAccess;
    else errors.missionFileAccess = "Choose one of the options.";
  }

  if ("twoFactorResetPolicy" in input) {
    if (isTwoFactorResetPolicy(input.twoFactorResetPolicy)) {
      patch.twoFactorResetPolicy = input.twoFactorResetPolicy;
    } else {
      errors.twoFactorResetPolicy = "Choose one of the options.";
    }
  }

  // Which Arabic month names dates show (docs/features/languages D22).
  if ("arabicMonthNames" in input) {
    if (isArabicMonthNames(input.arabicMonthNames)) patch.arabicMonthNames = input.arabicMonthNames;
    else errors.arabicMonthNames = "Choose one of the options.";
  }

  // Machine-written patient languages switched off (D23): only those names, nothing else.
  if ("patientLanguagesOff" in input) {
    const raw = input.patientLanguagesOff;
    const known = MACHINE_WRITTEN_PATIENT_LANGUAGES as readonly string[];
    if (Array.isArray(raw) && raw.every((v) => typeof v === "string" && known.includes(v))) {
      patch.patientLanguagesOff = parsePatientLanguagesOff(raw);
    } else {
      errors.patientLanguagesOff = "Only machine-written patient languages can be switched off.";
    }
  }

  return { patch, errors };
}
