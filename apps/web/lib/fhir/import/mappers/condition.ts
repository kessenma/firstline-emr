// lib/fhir/import/mappers/condition.ts
//
// Incoming Condition → list item `problem` (fhir-mapping.md → Import rules). A problem-list item
// or a Condition without a category becomes a problem; other categories (encounter-diagnosis,
// health-concern) are kept as problems with the category in the note. A visit diagnosis also
// gets its visit's date in the note (the planner adds it when the visit is known).
//
// OpenEMR 8.6.0 sends problems with `code.text` only (V18); 7.0.0 sends an ICD-10 coding with
// the bare OID system and no text (V8). Both are normal and carry no per-row warning.

import type { Condition } from "fhir/r4";
import type { ImportContext, WriteIntent } from "../../jobs/types";
import { conceptText, pickCoding } from "../codes";
import {
  annotationText,
  authorRef,
  dateOnly,
  encounterRef,
  isPartialDate,
  joinNotes,
  listItemIntent,
  PARTIAL_DATE_NOTE,
  precheck,
  skip,
  TEXT_FROM_CODE_NOTE,
} from "./shared";

const ACTIVE = new Set(["active", "recurrence", "relapse"]);
const INACTIVE = new Set(["inactive", "remission", "resolved"]);

function categoryLabel(resource: Condition): string | null {
  const categories = resource.category ?? [];
  if (!categories.length) return null;
  const codes = categories.flatMap((c) => (c.coding ?? []).map((x) => x.code));
  if (codes.includes("problem-list-item")) return null;
  const first = categories[0];
  return (
    first.text?.trim() ||
    first.coding?.[0]?.display?.trim() ||
    first.coding?.[0]?.code?.trim() ||
    null
  );
}

export function conditionFromFhir(
  resource: Condition,
  ctx: ImportContext,
): WriteIntent {
  const checked = precheck(resource, resource.subject);
  if (typeof checked !== "string") return checked;
  const patientExternalId = checked;

  const verification = resource.verificationStatus?.coding?.[0]?.code;
  if (verification === "entered-in-error")
    return skip("Condition", "entered_in_error", resource.id);
  if (verification === "refuted")
    return skip("Condition", "refuted", resource.id);

  const text = conceptText(resource.code, resource.text);
  if (!text) return skip("Condition", "no_text", resource.id);
  const coding = pickCoding(resource.code);

  const clinical = resource.clinicalStatus?.coding?.[0]?.code;
  const abatement = resource.abatementDateTime ?? resource.abatementPeriod?.end;
  // Unknown clinical status reads as active; without one, a resolved date means inactive.
  const status: "active" | "inactive" = clinical
    ? INACTIVE.has(clinical) && !ACTIVE.has(clinical)
      ? "inactive"
      : "active"
    : abatement || resource.abatementString
      ? "inactive"
      : "active";

  const onset = resource.onsetDateTime ?? resource.onsetPeriod?.start;
  const notes: string[] = [];
  if (isPartialDate(onset) || isPartialDate(abatement))
    notes.push(PARTIAL_DATE_NOTE);
  if (text.from === "code") notes.push(TEXT_FROM_CODE_NOTE);

  const category = categoryLabel(resource);
  const note = joinNotes(
    category ? `Category: ${category}` : null,
    resource.onsetString ? `Onset: ${resource.onsetString}` : null,
    resource.abatementString ? `Resolved: ${resource.abatementString}` : null,
    annotationText(resource.note),
  );

  const intent = listItemIntent({
    resource,
    ctx,
    patientExternalId,
    kind: "problem",
    text: text.text,
    textFromCode: text.from === "code",
    item: {
      codeSystem: coding?.codeSystem ?? null,
      code: coding?.code ?? null,
      codeDisplay: coding?.codeDisplay ?? null,
      status,
      startDate: dateOnly(onset),
      endDate: dateOnly(abatement),
      note,
    },
    author: authorRef(resource.recorder, resource.asserter),
    notes,
  });
  const visit = encounterRef(resource.encounter);
  if (visit && isEncounterDiagnosis(resource)) intent.encounterExternalId = visit;
  return intent;
}

function isEncounterDiagnosis(resource: Condition): boolean {
  return (resource.category ?? []).some((c) =>
    (c.coding ?? []).some((x) => x.code === "encounter-diagnosis"),
  );
}

/** The Mapper interface name (jobs/types.ts → Mapper.fromFhir). */
export { conditionFromFhir as fromFhir };
