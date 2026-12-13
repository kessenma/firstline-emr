// lib/fhir/mappers/medOrder.ts
//
// One mission medicine order (`med_orders`) → one MedicationRequest per line of its
// `medications` JSON array: `intent` order, category outpatient (given at the clinic), status
// active (fhir-mapping.md → Medicine orders).
//
// Line ids: the line's own id when it is a uuid. The web route stores lines with `id` (uuid v4);
// the shared type and the demo seed use `_id`, and seeded lines carry "1", "2", … which repeat
// across orders. Such lines get uuid v5 of `<med_orders.id>:line:<index>`, stable while the
// array isn't edited.

import type { MapperContext } from "../jobs/types";
import type { Dosage, MedicationRequest, Timestamp } from "./fhirTypes";
import { CATEGORY, normalizeServerUrl } from "../systems";
import { derivedUuid, isUuid } from "../ids";
import { toFhirInstant } from "../dates";
import { clean } from "../text";
import { conceptOf, displayReference, patientReference, resourceMeta } from "./common";

export interface MedOrderLineInput {
  _id?: string | null;
  id?: string | null;
  diagnosis?: string | null;
  medication?: string | null;
  dosage?: string | null;
  frequency?: string | null;
  quantity?: string | number | null;
}

export interface MedOrderInput {
  id: string;
  patientId: string;
  prescribingDr?: string | null;
  orderDate?: Timestamp | null;
  medications: MedOrderLineInput[] | null;
  updatedAt?: Timestamp | null;
}

/** Shown when a line names no medicine (`medication[x]` is required). */
export const UNNAMED_MEDICINE = "Medicine not named";

/** Identifier system grouping the lines of one order. */
export function medOrderGroupSystem(serverUrl: string): string {
  return `${normalizeServerUrl(serverUrl)}/ns/med-order`;
}

/** The FHIR id of line `index`, unique within the order. */
export function medOrderLineId(
  orderId: string,
  line: MedOrderLineInput,
  index: number,
  taken: ReadonlySet<string> = new Set(),
): string {
  for (const candidate of [line.id, line._id]) {
    const v = typeof candidate === "string" ? candidate.trim().toLowerCase() : "";
    if (v && isUuid(v) && !taken.has(v)) return v;
  }
  return derivedUuid(`${orderId.toLowerCase()}:line:${index}`);
}

function quantityValue(q: string | number | null | undefined): number | undefined {
  if (typeof q === "number") return Number.isFinite(q) && q >= 0 ? q : undefined;
  const t = clean(q ?? undefined);
  return t && /^\d+(\.\d+)?$/.test(t) ? Number(t) : undefined;
}

export function toFhir(row: MedOrderInput, ctx: MapperContext): MedicationRequest[] {
  const lines = Array.isArray(row.medications) ? row.medications : [];
  const taken = new Set<string>();
  const authoredOn = toFhirInstant(row.orderDate);
  const requester = displayReference(row.prescribingDr);

  return lines.map((line, index) => {
    const id = medOrderLineId(row.id, line ?? {}, index, taken);
    taken.add(id);
    const request: MedicationRequest = {
      resourceType: "MedicationRequest",
      id,
      meta: resourceMeta(ctx, row.updatedAt),
      groupIdentifier: { system: medOrderGroupSystem(ctx.serverUrl), value: row.id },
      status: "active",
      intent: "order",
      category: [conceptOf(CATEGORY.outpatient)],
      medicationCodeableConcept: { text: clean(line?.medication) ?? UNNAMED_MEDICINE },
      subject: patientReference(row.patientId),
    };
    if (authoredOn) request.authoredOn = authoredOn;
    if (requester) request.requester = requester;
    const reason = clean(line?.diagnosis);
    if (reason) request.reasonCode = [{ text: reason }];

    const quantity = quantityValue(line?.quantity);
    const quantityText = quantity === undefined ? clean(String(line?.quantity ?? "")) : undefined;
    const text = [clean(line?.dosage), clean(line?.frequency), quantityText && `quantity ${quantityText}`]
      .filter(Boolean)
      .join(", ");
    if (text) request.dosageInstruction = [{ text } satisfies Dosage];
    if (quantity !== undefined) request.dispenseRequest = { quantity: { value: quantity } };
    return request;
  });
}
