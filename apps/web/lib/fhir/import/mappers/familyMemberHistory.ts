// lib/fhir/import/mappers/familyMemberHistory.ts
//
// Incoming FamilyMemberHistory → list item `family_history` (from other systems; OpenEMR has
// none, O5). One resource names one relative; several conditions are joined into one item.

import type { FamilyMemberHistory } from "fhir/r4";
import type { ImportContext, WriteIntent } from "../../jobs/types";
import { clean } from "../../text";
import { conceptText, pickCoding } from "../codes";
import {
  annotationText,
  fitShort,
  joinNotes,
  listItemIntent,
  precheck,
  skip,
  TEXT_FROM_CODE_NOTE,
} from "./shared";

export function familyMemberHistoryFromFhir(
  resource: FamilyMemberHistory,
  ctx: ImportContext,
): WriteIntent {
  const checked = precheck(resource, resource.patient);
  if (typeof checked !== "string") return checked;
  if (resource.status === "entered-in-error") {
    return skip("FamilyMemberHistory", "entered_in_error", resource.id);
  }

  const conditions = (resource.condition ?? [])
    .map((c) => ({ text: conceptText(c.code), note: annotationText(c.note) }))
    .filter(
      (
        c,
      ): c is {
        text: NonNullable<ReturnType<typeof conceptText>>;
        note: string | null;
      } => !!c.text,
    );
  if (!conditions.length)
    return skip("FamilyMemberHistory", "no_text", resource.id);

  const relationText =
    clean(resource.relationship?.text) ??
    clean(
      resource.relationship?.coding?.find((c) => clean(c.display))?.display,
    ) ??
    clean(resource.relationship?.coding?.[0]?.code) ??
    clean(resource.name);
  const relation = fitShort(relationText, "Relation");
  // A code only makes sense when the item names exactly one condition.
  const coding =
    conditions.length === 1 ? pickCoding(resource.condition?.[0]?.code) : null;
  const fromCode =
    conditions.length === 1 && conditions[0].text.from === "code";

  return listItemIntent({
    resource,
    ctx,
    patientExternalId: checked,
    kind: "family_history",
    text: conditions.map((c) => c.text.text).join("; "),
    textFromCode: fromCode,
    item: {
      codeSystem: coding?.codeSystem ?? null,
      code: coding?.code ?? null,
      codeDisplay: coding?.codeDisplay ?? null,
      status: "active",
      relation: relation.value,
      note: joinNotes(
        relation.overflow,
        ...conditions.map((c) => c.note),
        annotationText(resource.note),
      ),
    },
    author: null,
    notes: fromCode ? [TEXT_FROM_CODE_NOTE] : [],
  });
}

/** The Mapper interface name (jobs/types.ts → Mapper.fromFhir). */
export { familyMemberHistoryFromFhir as fromFhir };
