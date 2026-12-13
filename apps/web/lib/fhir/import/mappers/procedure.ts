// lib/fhir/import/mappers/procedure.ts
//
// Incoming Procedure → list item `surgery`. OpenEMR exports a surgery-list entry as a Procedure
// without its title unless the entry is coded (`src/Services/FHIR/Procedure/
// FhirProcedureSurgeryService.php`; both fixture folders show it). Such a surgery is kept with a
// placeholder text and its date, so the chart still shows that something was done then.

import type { Procedure } from "fhir/r4";
import type { ImportContext, WriteIntent } from "../../jobs/types";
import { conceptText, pickCoding } from "../codes";
import {
  annotationText,
  authorRef,
  dateOnly,
  isPartialDate,
  listItemIntent,
  NO_NAME_NOTE,
  PARTIAL_DATE_NOTE,
  precheck,
  skip,
  TEXT_FROM_CODE_NOTE,
} from "./shared";

export const UNNAMED_SURGERY_TEXT = "Surgery (name not in the file)";

export function procedureFromFhir(
  resource: Procedure,
  ctx: ImportContext,
): WriteIntent {
  const checked = precheck(resource, resource.subject);
  if (typeof checked !== "string") return checked;
  if (resource.status === "entered-in-error") {
    return skip("Procedure", "entered_in_error", resource.id);
  }
  if (resource.status === "not-done")
    return skip("Procedure", "not_done", resource.id);

  const found = conceptText(resource.code, resource.text);
  const coding = pickCoding(resource.code);
  const performed =
    resource.performedDateTime ?? resource.performedPeriod?.start;
  // Nothing to show without a name or a date.
  if (!found && !performed) return skip("Procedure", "no_text", resource.id);

  const notes: string[] = [];
  if (!found) notes.push(NO_NAME_NOTE);
  else if (found.from === "code") notes.push(TEXT_FROM_CODE_NOTE);
  if (isPartialDate(performed)) notes.push(PARTIAL_DATE_NOTE);

  return listItemIntent({
    resource,
    ctx,
    patientExternalId: checked,
    kind: "surgery",
    text: found?.text ?? UNNAMED_SURGERY_TEXT,
    textFromCode: found?.from === "code",
    item: {
      codeSystem: coding?.codeSystem ?? null,
      code: coding?.code ?? null,
      codeDisplay: coding?.codeDisplay ?? null,
      status: "active",
      startDate: dateOnly(performed),
      note: annotationText(resource.note),
    },
    author: authorRef(
      ...(resource.performer ?? []).map((p) => p.actor),
      resource.recorder,
    ),
    notes,
  });
}

/** The Mapper interface name (jobs/types.ts → Mapper.fromFhir). */
export { procedureFromFhir as fromFhir };
