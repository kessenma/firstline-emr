// packages/shared/src/org/privacySettings.ts
//
// Organisation settings an admin sets in the "Privacy Settings" admin section:
// how much a phone push about a patient says, whether phones block screenshots of
// patient screens, and whether a patient's care-team lead may delete the patient
// as well as admins. Stored on the organisation profile row; the phone learns
// `blockScreenshots` from GET /api/org/profile. Pure, so the web and the phone
// share the wording and the checks.

/** How much a push about a patient says (the same levels as the staff bot's). */
export type PushDetailLevel = "minimal" | "standard" | "full";

export const PUSH_DETAIL_LEVELS: readonly PushDetailLevel[] = ["minimal", "standard", "full"];

/** Default: "New patient message", no patient name and no message text. */
export const DEFAULT_PUSH_DETAIL_LEVEL: PushDetailLevel = "minimal";

/** Default: chart, message thread and media screens can't be captured. */
export const DEFAULT_BLOCK_SCREENSHOTS = true;

/** Default: only admins delete a patient for good. */
export const DEFAULT_LEADS_DELETE_PATIENTS = false;

export function isPushDetailLevel(value: unknown): value is PushDetailLevel {
  return value === "minimal" || value === "standard" || value === "full";
}

/** `value` when it names a level, else the default (minimal). */
export function pushDetailLevelOr(value: unknown): PushDetailLevel {
  return isPushDetailLevel(value) ? value : DEFAULT_PUSH_DETAIL_LEVEL;
}

export interface OrgPrivacySettings {
  pushDetailLevel: PushDetailLevel;
  blockScreenshots: boolean;
  leadsDeletePatients: boolean;
}

export const DEFAULT_PRIVACY_SETTINGS: OrgPrivacySettings = {
  pushDetailLevel: DEFAULT_PUSH_DETAIL_LEVEL,
  blockScreenshots: DEFAULT_BLOCK_SCREENSHOTS,
  leadsDeletePatients: DEFAULT_LEADS_DELETE_PATIENTS,
};

/** GET/POST /api/admin/{GET,POST}/privacy-settings */
export interface PrivacySettingsResponse {
  settings: OrgPrivacySettings;
}

export const PUSH_DETAIL_TEXT: Record<PushDetailLevel, { label: string; help: string }> = {
  minimal: {
    label: "Minimal",
    help: "Only what happened, e.g. \"New patient message\". No patient name, no message text.",
  },
  standard: {
    label: "Standard",
    help: "What happened and which colleague. No patient name, no message text.",
  },
  full: {
    label: "Full",
    help:
      "The patient's name and the message itself. Shown on the lock screen unless the phone " +
      "hides notification content.",
  },
};

export const BLOCK_SCREENSHOTS_TEXT = {
  label: "Block screenshots of patient screens",
  help:
    "Charts, anesthesia records, messages, the photo viewer and lists of patients (the patient " +
    "list and its search, notifications, patient sections in Admin). Android phones refuse " +
    "screenshots and screen recording there. iPhones can't refuse a screenshot: the app covers " +
    "those screens while the screen is recorded or shared, and after a screenshot asks the " +
    "person to delete it.",
} as const;

export const LEADS_DELETE_TEXT = {
  label: "Care team leads may delete patients",
  help:
    "Off: only admins delete a patient for good, with their files and Telegram conversation. " +
    "On: the lead of the patient's care team may too. Everyone else discharges or archives.",
} as const;

export interface PrivacySettingsValidation {
  patch: Partial<OrgPrivacySettings>;
  errors: Record<string, string>;
}

/** Only keys present in `body` end up in the patch. */
export function validatePrivacySettings(body: unknown): PrivacySettingsValidation {
  const patch: Partial<OrgPrivacySettings> = {};
  const errors: Record<string, string> = {};
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { patch, errors: { body: "Expected an object." } };
  }
  const input = body as Record<string, unknown>;
  if ("pushDetailLevel" in input) {
    if (isPushDetailLevel(input.pushDetailLevel)) patch.pushDetailLevel = input.pushDetailLevel;
    else errors.pushDetailLevel = "Choose minimal, standard or full.";
  }
  for (const key of ["blockScreenshots", "leadsDeletePatients"] as const) {
    if (!(key in input)) continue;
    if (typeof input[key] === "boolean") patch[key] = input[key] as boolean;
    else errors[key] = "Must be on or off.";
  }
  if (Object.keys(patch).length === 0 && Object.keys(errors).length === 0) {
    errors.body = "Nothing to change.";
  }
  return { patch, errors };
}
