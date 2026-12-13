// List items a patient sends through the Telegram intake form (OpenEMR plan, P1-C).
// Pure: the route reads the patient's existing rows and passes them in.

import {
  NO_KNOWN_ALLERGIES,
  LIST_ITEM_LIMITS,
  isLegacyNoAllergy,
  legacyTextToItems,
  normalizeLine,
  type LegacyComparableItem,
  type ListItemInput,
} from "@firstline/shared/clinical";

/** Most entries a patient can send per list. The endpoint is public (token-protected). */
export const INTAKE_MAX_ENTRIES = 30;
/** Longest entry the form accepts. */
export const INTAKE_ENTRY_MAX = LIST_ITEM_LIMITS.shortFieldMax;

export interface IntakeListAnswers {
  /** Patient picked "No allergies". */
  noKnownAllergies: boolean;
  allergies: string[];
  medications: string[];
}

/** Trims, drops empties, entries that are too long, and repeats (compared case-folded). */
export function cleanEntries(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== "string") continue;
    const text = entry.trim().replace(/\s+/g, " ");
    if (!text || text.length > INTAKE_ENTRY_MAX) continue;
    const key = normalizeLine(text);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= INTAKE_MAX_ENTRIES) break;
  }
  return out;
}

/**
 * Reads the list answers from a form body. The current form sends `allergyItems`,
 * `medicationItems` and `noKnownAllergies`. A page loaded before this change sends the old
 * `allergies` / `currentMeds` text; that text is split the same way old records were.
 */
export function readIntakeListAnswers(body: Record<string, unknown> | null | undefined): IntakeListAnswers {
  const b = body ?? {};
  const hasNewShape =
    Array.isArray(b.allergyItems) || Array.isArray(b.medicationItems) || typeof b.noKnownAllergies === "boolean";

  if (hasNewShape) {
    const allergies = cleanEntries(b.allergyItems);
    // "No allergies" typed as an entry means the same as the button.
    const typedNka = allergies.some(isLegacyNoAllergy);
    return {
      noKnownAllergies: b.noKnownAllergies === true || typedNka,
      allergies: allergies.filter((a) => !isLegacyNoAllergy(a)),
      medications: cleanEntries(b.medicationItems),
    };
  }

  const allergyDrafts = legacyTextToItems("allergies", typeof b.allergies === "string" ? b.allergies : "");
  const medDrafts = legacyTextToItems("current_meds", typeof b.currentMeds === "string" ? b.currentMeds : "");
  return {
    noKnownAllergies: allergyDrafts.some((d) => d.code === NO_KNOWN_ALLERGIES.code),
    allergies: cleanEntries(allergyDrafts.filter((d) => d.code !== NO_KNOWN_ALLERGIES.code).map((d) => d.text)),
    medications: cleanEntries(medDrafts.map((d) => d.text)),
  };
}

/**
 * The rows to create for a submission, leaving out what the patient's list already has
 * (same text in any status, compared case-folded), so a repeat submission adds nothing.
 * "No known allergies" is only added when the patient lists no allergies and the record has
 * no active allergy; a recorded allergy is never contradicted by a patient's "No".
 */
export function intakeListItems(
  answers: IntakeListAnswers,
  existing: readonly LegacyComparableItem[],
): ListItemInput[] {
  const out: ListItemInput[] = [];
  const known = (kind: "allergy" | "medication") =>
    new Set(existing.filter((i) => i.kind === kind).map((i) => normalizeLine(i.text)));

  const knownAllergies = known("allergy");
  for (const text of answers.allergies) {
    if (knownAllergies.has(normalizeLine(text))) continue;
    out.push({ kind: "allergy", text });
  }

  const knownMeds = known("medication");
  for (const text of answers.medications) {
    if (knownMeds.has(normalizeLine(text))) continue;
    out.push({ kind: "medication", text, status: "active" });
  }

  if (answers.noKnownAllergies && answers.allergies.length === 0) {
    // Any active allergy row, including an existing "no known allergies" row, means skip.
    const hasActiveAllergy = existing.some((i) => i.kind === "allergy" && i.status === "active");
    if (!hasActiveAllergy) {
      out.push({
        kind: "allergy",
        text: NO_KNOWN_ALLERGIES.text,
        codeSystem: NO_KNOWN_ALLERGIES.codeSystem,
        code: NO_KNOWN_ALLERGIES.code,
        codeDisplay: NO_KNOWN_ALLERGIES.codeDisplay,
      });
    }
  }
  return out;
}
