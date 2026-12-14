// lib/fhir/import/mappers/medicationRequest.ts
//
// Incoming MedicationRequest or MedicationStatement → list item `medication` (fhir-mapping.md →
// Import rules: `active` → active, anything else → inactive). Orders and prescriptions from
// another system become medicines too (Q78); this server's own order lines coming back are
// matched to their rows instead.

import type {
  CodeableConcept,
  MedicationRequest,
  MedicationStatement,
} from "fhir/r4";
import type { ImportContext, WriteIntent } from "../../jobs/types";
import { clean } from "../../text";
import { conceptText, pickCoding } from "../codes";
import {
  annotationText,
  authorRef,
  dateOnly,
  fitShort,
  isPartialDate,
  joinNotes,
  listItemIntent,
  PARTIAL_DATE_NOTE,
  precheck,
  skip,
  TEXT_FROM_CODE_NOTE,
} from "./shared";

function medicationConcept(
  resource: MedicationRequest | MedicationStatement,
): CodeableConcept | undefined {
  if (resource.medicationCodeableConcept)
    return resource.medicationCodeableConcept;
  const display = clean(resource.medicationReference?.display);
  return display ? { text: display } : undefined;
}

export function medicationRequestFromFhir(
  resource: MedicationRequest,
  ctx: ImportContext,
): WriteIntent {
  const checked = precheck(resource, resource.subject);
  if (typeof checked !== "string") return checked;
  if (resource.status === "entered-in-error") {
    return skip("MedicationRequest", "entered_in_error", resource.id);
  }
  const concept = medicationConcept(resource);
  const text = conceptText(concept, resource.text);
  if (!text) return skip("MedicationRequest", "no_text", resource.id);
  const coding = pickCoding(concept);
  const dose = fitShort(clean(resource.dosageInstruction?.[0]?.text), "Dose");
  const validity = resource.dispenseRequest?.validityPeriod;

  const notes: string[] = [];
  if (text.from === "code") notes.push(TEXT_FROM_CODE_NOTE);
  if (isPartialDate(validity?.start) || isPartialDate(validity?.end))
    notes.push(PARTIAL_DATE_NOTE);

  const intent = listItemIntent({
    resource,
    ctx,
    patientExternalId: checked,
    kind: "medication",
    text: text.text,
    textFromCode: text.from === "code",
    item: {
      codeSystem: coding?.codeSystem ?? null,
      code: coding?.code ?? null,
      codeDisplay: coding?.codeDisplay ?? null,
      status: resource.status === "active" ? "active" : "inactive",
      startDate: dateOnly(validity?.start),
      endDate: dateOnly(validity?.end),
      doseText: dose.value,
      note: joinNotes(dose.overflow, annotationText(resource.note)),
    },
    author: authorRef(resource.requester, resource.recorder),
    notes,
  });
  // A prescription or medicine order line this server exported, coming back (Q78: other
  // systems' orders become medicines; our own stay what they are).
  if (intent.ownId && resource.intent === "order") intent.ownOrderLine = true;
  return intent;
}

export function medicationStatementFromFhir(
  resource: MedicationStatement,
  ctx: ImportContext,
): WriteIntent {
  const checked = precheck(resource, resource.subject);
  if (typeof checked !== "string") return checked;
  if (resource.status === "entered-in-error") {
    return skip("MedicationStatement", "entered_in_error", resource.id);
  }
  if (resource.status === "not-taken")
    return skip("MedicationStatement", "not_done", resource.id);
  const concept = medicationConcept(resource);
  const text = conceptText(concept, resource.text);
  if (!text) return skip("MedicationStatement", "no_text", resource.id);
  const coding = pickCoding(concept);
  const dose = fitShort(clean(resource.dosage?.[0]?.text), "Dose");
  const start = resource.effectivePeriod?.start ?? resource.effectiveDateTime;
  const end = resource.effectivePeriod?.end;

  const notes: string[] = [];
  if (text.from === "code") notes.push(TEXT_FROM_CODE_NOTE);
  if (isPartialDate(start) || isPartialDate(end)) notes.push(PARTIAL_DATE_NOTE);

  return listItemIntent({
    resource,
    ctx,
    patientExternalId: checked,
    kind: "medication",
    text: text.text,
    textFromCode: text.from === "code",
    item: {
      codeSystem: coding?.codeSystem ?? null,
      code: coding?.code ?? null,
      codeDisplay: coding?.codeDisplay ?? null,
      status:
        resource.status === "active" || resource.status === "intended"
          ? "active"
          : "inactive",
      startDate: dateOnly(start),
      endDate: dateOnly(end),
      doseText: dose.value,
      note: joinNotes(dose.overflow, annotationText(resource.note)),
    },
    author: authorRef(resource.informationSource),
    notes,
  });
}

/** The Mapper interface name (jobs/types.ts → Mapper.fromFhir). */
export { medicationRequestFromFhir as fromFhir };
