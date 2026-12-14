// lib/fhir/import/mappers/encounter.ts
//
// Incoming Encounter → a visit (`patient_encounters`, source import; fhir-mapping.md → Import
// rules). Class kept when Firstline lists it (AMB, VR, HH, FLD), else in person with the kind in
// the visit's note; reason text from `reasonCode`; the participant's name becomes the visit's
// author (`recorded_by_name`). OpenEMR 8.6.0 sends class AMB, a reason text and no participant.

import type { Encounter } from "fhir/r4";
import {
  ENCOUNTER_CLASSES,
  VISIT_LIMITS,
  type EncounterClass,
  type EncounterStatus,
} from "@firstline/shared/visits";
import type { ImportContext } from "../../jobs/types";
import { clean, cutText } from "../../text";
import {
  authorRef,
  CUT_TEXT_NOTE,
  instantOf,
  joinNotes,
  OTHER_CLASS_NOTE,
  ownIdOf,
  precheck,
  skip,
  type EncounterIntent,
  type SkipIntent,
} from "./shared";

/** FHIR Encounter.status → Firstline status (entered-in-error is skipped before this). */
function statusOf(status: Encounter["status"]): Exclude<EncounterStatus, "entered_in_error"> {
  switch (status) {
    case "planned":
      return "planned";
    case "arrived":
    case "triaged":
    case "in-progress":
    case "onleave":
      return "in_progress";
    case "cancelled":
      return "cancelled";
    default:
      // finished, unknown: a visit in another system's record happened.
      return "finished";
  }
}

/** Text of a list of concepts: each one's text, else its first coding display, joined. */
function conceptsText(list: Array<{ text?: string; coding?: Array<{ display?: string; code?: string }> }> | undefined): string | null {
  const parts = (list ?? [])
    .map((c) => clean(c.text) ?? clean(c.coding?.find((x) => clean(x.display))?.display))
    .filter((t): t is string => !!t);
  return parts.length ? [...new Set(parts)].join("; ") : null;
}

function fit(value: string | null, max: number, notes: string[]): string | null {
  if (!value) return null;
  const { head, rest } = cutText(value, max, { ellipsis: "…" });
  if (rest && !notes.includes(CUT_TEXT_NOTE)) notes.push(CUT_TEXT_NOTE);
  return head;
}

export function encounterFromFhir(
  resource: Encounter,
  ctx: ImportContext,
): EncounterIntent | SkipIntent {
  const checked = precheck(resource, resource.subject);
  if (typeof checked !== "string") return checked;
  if (resource.status === "entered-in-error")
    return skip("Encounter", "entered_in_error", resource.id);

  const startAt = instantOf(resource.period?.start) ?? instantOf(resource.period?.end);
  if (!startAt) return skip("Encounter", "no_date", resource.id);
  const endAt = resource.period?.start ? instantOf(resource.period?.end) : null;

  const notes: string[] = [];
  const classCode = clean(resource.class?.code);
  const known = (ENCOUNTER_CLASSES as readonly string[]).includes(classCode ?? "");
  const cls: EncounterClass = known ? (classCode as EncounterClass) : "AMB";
  const classNote =
    !known && classCode
      ? `Kind of visit in the other system: ${clean(resource.class?.display) ?? classCode}`
      : null;
  if (classNote) notes.push(OTHER_CLASS_NOTE);

  const type = conceptsText(resource.type);
  const participant = (resource.participant ?? []).find((p) => p.individual);
  const author = authorRef(participant?.individual);

  const intent: EncounterIntent = {
    kind: "encounter",
    resourceType: "Encounter",
    externalId: resource.id!,
    patientExternalId: checked,
    encounter: {
      class: cls,
      status: statusOf(resource.status),
      startAt,
      endAt: endAt && endAt >= startAt ? endAt : null,
      reasonText: fit(conceptsText(resource.reasonCode), VISIT_LIMITS.reasonMax, notes),
      note: fit(
        joinNotes(classNote, type ? `Type: ${type}` : null),
        VISIT_LIMITS.noteMax,
        notes,
      ),
    },
    warnings: [],
  };
  if (author?.externalId) intent.authorExternalId = author.externalId;
  if (author?.display) intent.authorDisplay = author.display;
  if (notes.length) intent.notes = notes;
  const own = ownIdOf(resource, ctx);
  if (own) intent.ownId = own;
  return intent;
}

/** The Mapper interface name (jobs/types.ts → Mapper.fromFhir). */
export { encounterFromFhir as fromFhir };
