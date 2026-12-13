// lib/fhir/import/mappers/allergyIntolerance.ts
//
// Incoming AllergyIntolerance → list item `allergy`. "No known allergies" is recognised by HL7's
// IPS code or SNOMED 716186003 and becomes Firstline's reserved row. OpenEMR keeps an allergy's
// title only in the narrative (`text.div`, status additional) and sends a data-absent code when
// the allergy isn't coded (`src/Services/FHIR/FhirAllergyIntoleranceService.php`).

import type { AllergyIntolerance } from "fhir/r4";
import type { ImportContext, WriteIntent } from "../../jobs/types";
import {
  NO_KNOWN_ALLERGIES,
  type AllergySeverity,
} from "@firstline/shared/clinical";
import {
  ABSENT_UNKNOWN_IPS,
  NO_KNOWN_ALLERGIES_CODE,
  SNOMED,
} from "../../systems";
import { clean } from "../../text";
import { conceptText, hasCoding, pickCoding } from "../codes";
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

/** SNOMED "No known allergy". Recognised on import; Firstline writes HL7's code. */
export const SNOMED_NO_KNOWN_ALLERGY = "716186003";

const SEVERITIES: readonly AllergySeverity[] = ["mild", "moderate", "severe"];

export function isNoKnownAllergyConcept(resource: AllergyIntolerance): boolean {
  return (
    hasCoding(resource.code, ABSENT_UNKNOWN_IPS, NO_KNOWN_ALLERGIES_CODE) ||
    hasCoding(resource.code, SNOMED, SNOMED_NO_KNOWN_ALLERGY)
  );
}

export function allergyFromFhir(
  resource: AllergyIntolerance,
  ctx: ImportContext,
): WriteIntent {
  const checked = precheck(resource, resource.patient);
  if (typeof checked !== "string") return checked;
  const patientExternalId = checked;

  const verification = resource.verificationStatus?.coding?.[0]?.code;
  if (verification === "entered-in-error") {
    return skip("AllergyIntolerance", "entered_in_error", resource.id);
  }
  if (verification === "refuted")
    return skip("AllergyIntolerance", "refuted", resource.id);

  const clinical = resource.clinicalStatus?.coding?.[0]?.code;
  const status =
    clinical === "inactive" || clinical === "resolved" ? "inactive" : "active";
  const author = authorRef(resource.recorder, resource.asserter);

  if (isNoKnownAllergyConcept(resource)) {
    return listItemIntent({
      resource,
      ctx,
      patientExternalId,
      kind: "allergy",
      text: NO_KNOWN_ALLERGIES.text,
      item: {
        codeSystem: NO_KNOWN_ALLERGIES.codeSystem,
        code: NO_KNOWN_ALLERGIES.code,
        codeDisplay: NO_KNOWN_ALLERGIES.codeDisplay,
        status,
        note: annotationText(resource.note),
      },
      author,
    });
  }

  const text = conceptText(resource.code, resource.text);
  if (!text) return skip("AllergyIntolerance", "no_text", resource.id);
  const coding = pickCoding(resource.code);

  const reaction = resource.reaction?.[0];
  const manifestation = reaction?.manifestation?.[0];
  const reactionText =
    clean(manifestation?.text) ??
    clean(manifestation?.coding?.find((c) => clean(c.display))?.display) ??
    clean(reaction?.description);
  const fittedReaction = fitShort(reactionText, "Reaction");
  const severity = SEVERITIES.includes(reaction?.severity as AllergySeverity)
    ? (reaction!.severity as AllergySeverity)
    : null;

  const notes: string[] = [];
  if (isPartialDate(resource.onsetDateTime)) notes.push(PARTIAL_DATE_NOTE);
  if (text.from === "code") notes.push(TEXT_FROM_CODE_NOTE);

  return listItemIntent({
    resource,
    ctx,
    patientExternalId,
    kind: "allergy",
    text: text.text,
    textFromCode: text.from === "code",
    item: {
      codeSystem: coding?.codeSystem ?? null,
      code: coding?.code ?? null,
      codeDisplay: coding?.codeDisplay ?? null,
      status,
      startDate: dateOnly(resource.onsetDateTime),
      reaction: fittedReaction.value,
      severity,
      note: joinNotes(fittedReaction.overflow, annotationText(resource.note)),
    },
    author,
    notes,
  });
}

/** The Mapper interface name (jobs/types.ts → Mapper.fromFhir). */
export { allergyFromFhir as fromFhir };
