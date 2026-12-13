// What the web create-patient form and CSV upload send as list items (OpenEMR plan, P1-C).
// Pure, so it is unit-tested; the forms POST the result to /api/patient/{id}/list-items.

import {
  NO_KNOWN_ALLERGIES,
  isLegacyNoAllergy,
  legacyTextToItems,
  normalizeLine,
  splitLegacyText,
  type ListItemInput,
  type ListItemKind,
} from "@firstline/shared/clinical";

/** Allergy question: not answered, "Yes" (with a list), or "No allergies". */
export type AllergyAnswer = "" | "yes" | "none";

export function noKnownAllergiesItem(): ListItemInput {
  return {
    kind: "allergy",
    text: NO_KNOWN_ALLERGIES.text,
    codeSystem: NO_KNOWN_ALLERGIES.codeSystem,
    code: NO_KNOWN_ALLERGIES.code,
    codeDisplay: NO_KNOWN_ALLERGIES.codeDisplay,
  };
}

/** Trimmed, non-empty entries with repeats removed (compared case-folded), in order. */
export function uniqueEntries(entries: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of entries) {
    const text = raw.trim();
    if (!text) continue;
    const key = normalizeLine(text);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

function entriesOf(kind: ListItemKind, entries: readonly string[] | undefined): ListItemInput[] {
  return uniqueEntries(entries ?? []).map((text) =>
    kind === "medication" ? { kind, text, status: "active" as const } : { kind, text },
  );
}

export interface ListFormValues {
  medications?: string[];
  allergyAnswer?: AllergyAnswer;
  allergies?: string[];
  problems?: string[];
  surgeries?: string[];
}

/** List items for a patient created on the web form. */
export function formListItems(values: ListFormValues): ListItemInput[] {
  const items: ListItemInput[] = [
    ...entriesOf("problem", values.problems),
    ...entriesOf("surgery", values.surgeries),
    ...entriesOf("medication", values.medications),
  ];
  if (values.allergyAnswer === "none") {
    items.push(noKnownAllergiesItem());
  } else if (values.allergyAnswer === "yes") {
    const typed = uniqueEntries(values.allergies ?? []);
    // "No allergies" typed into the list means the same as the button.
    if (typed.length > 0 && typed.every(isLegacyNoAllergy)) {
      items.push(noKnownAllergiesItem());
    } else {
      items.push(...entriesOf("allergy", typed.filter((t) => !isLegacyNoAllergy(t))));
    }
  }
  return items;
}

/**
 * Draft rows keep text (plan F11): one entry per line, and "No allergies" for the
 * no-known-allergies answer, the same strings the old form wrote.
 */
export function entriesToDraftText(entries: readonly string[]): string {
  return uniqueEntries(entries).join("\n");
}

export function allergiesToDraftText(answer: AllergyAnswer, entries: readonly string[]): string {
  if (answer === "none") return NO_KNOWN_ALLERGIES.legacyText;
  if (answer === "yes") return entriesToDraftText(entries);
  return "";
}

/** Reads a draft's text back into the form's lists. */
export function draftTextToEntries(text: string | null | undefined): string[] {
  return splitLegacyText(text);
}

export function draftTextToAllergies(text: string | null | undefined): {
  answer: AllergyAnswer;
  entries: string[];
} {
  const lines = splitLegacyText(text);
  if (lines.length === 0) return { answer: "", entries: [] };
  if (lines.every(isLegacyNoAllergy)) return { answer: "none", entries: [] };
  return { answer: "yes", entries: lines.filter((l) => !isLegacyNoAllergy(l)) };
}

/** A CSV cell meaning "takes no medicines" (the template's own example uses "None"). */
const NO_MEDICATION_CELLS = ["none", "no", "nil", "n/a", "na", "-"];

/**
 * CSV cells stay text for the person filling the sheet; each cell is split with
 * splitLegacyText (newline and ";"). "No allergies" / "None" in the allergies column is the
 * no-known-allergies row; "None" in the medicines column means no rows.
 */
export function csvRowListItems(row: { currentMeds?: string; allergies?: string }): ListItemInput[] {
  const items: ListItemInput[] = [];
  const meds = (row.currentMeds ?? "").trim();
  if (!NO_MEDICATION_CELLS.includes(normalizeLine(meds))) {
    for (const d of legacyTextToItems("current_meds", meds)) {
      items.push({ kind: "medication", text: d.text, status: "active" });
    }
  }
  let nka = false;
  for (const d of legacyTextToItems("allergies", row.allergies ?? "")) {
    if (d.code === NO_KNOWN_ALLERGIES.code) nka = true;
    else items.push({ kind: "allergy", text: d.text });
  }
  // "No allergies; Penicillin" contradicts itself: keep the allergy, drop the "no".
  if (nka && !items.some((i) => i.kind === "allergy")) items.push(noKnownAllergiesItem());
  return items;
}

/** Sends list items for a patient. Throws with the server's message on failure. */
export async function postListItems(patientId: string, items: ListItemInput[]): Promise<void> {
  if (items.length === 0) return;
  const res = await fetch(`/api/patient/${patientId}/list-items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const detail = Array.isArray(body?.errors) ? body.errors.join("; ") : body?.error || body?.message;
    throw new Error(detail || `Saving the lists failed (${res.status})`);
  }
}
