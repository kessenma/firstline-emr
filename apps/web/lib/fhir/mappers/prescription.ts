// lib/fhir/mappers/prescription.ts
//
// One prescription (`rx_orders`) → one MedicationRequest per line of its `prescriptions` JSON
// array: `intent` order, category community (filled at a pharmacy). Lines have no id until
// Phase 4 (D15), so each uses uuid v5 of `<rx_orders.id>:<index>` (`rxLineId`): files only,
// never sent, and it moves if the array is edited (fhir-mapping.md → Ids and identifiers).
// Patient links, pharmacy QR codes and access codes are never read here.

import type { MapperContext } from "../jobs/types";
import type { MedicationRequest, Timestamp } from "./fhirTypes";
import { CATEGORY, normalizeServerUrl } from "../systems";
import { rxLineId } from "../ids";
import { toFhirInstant } from "../dates";
import { clean } from "../text";
import { conceptOf, displayReference, patientReference, resourceMeta } from "./common";
import { UNNAMED_MEDICINE } from "./medOrder";

export interface PrescriptionLineInput {
  diagnosis?: string | null;
  medication?: string | null;
  dosage?: string | null;
  frequency?: string | null;
}

export interface PrescriptionInput {
  id: string;
  patientId: string;
  rxOrderId?: string | null;
  prescribingDr?: string | null;
  prescribedDate?: Timestamp | null;
  validTill?: Timestamp | null;
  prescriptions: PrescriptionLineInput[] | null;
  rxStatus?: string | null;
  cancelledAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

/** Identifier system grouping the lines of one prescription (value = the printed order id). */
export function rxOrderGroupSystem(serverUrl: string): string {
  return `${normalizeServerUrl(serverUrl)}/ns/rx-order`;
}

/** Cancelled → cancelled, completed → completed, anything else → active. */
export function prescriptionStatus(row: Pick<PrescriptionInput, "rxStatus" | "cancelledAt">): MedicationRequest["status"] {
  if (row.cancelledAt) return "cancelled";
  if (row.rxStatus === "completed") return "completed";
  return "active";
}

export function toFhir(row: PrescriptionInput, ctx: MapperContext): MedicationRequest[] {
  const lines = Array.isArray(row.prescriptions) ? row.prescriptions : [];
  const authoredOn = toFhirInstant(row.prescribedDate);
  const validTill = toFhirInstant(row.validTill);
  const requester = displayReference(row.prescribingDr);
  const group = clean(row.rxOrderId) ?? row.id;

  return lines.map((line, index) => {
    const request: MedicationRequest = {
      resourceType: "MedicationRequest",
      id: rxLineId(row.id, index),
      meta: resourceMeta(ctx, row.updatedAt),
      groupIdentifier: { system: rxOrderGroupSystem(ctx.serverUrl), value: group },
      status: prescriptionStatus(row),
      intent: "order",
      category: [conceptOf(CATEGORY.community)],
      medicationCodeableConcept: { text: clean(line?.medication) ?? UNNAMED_MEDICINE },
      subject: patientReference(row.patientId),
    };
    if (authoredOn) request.authoredOn = authoredOn;
    if (requester) request.requester = requester;
    const reason = clean(line?.diagnosis);
    if (reason) request.reasonCode = [{ text: reason }];
    const text = [clean(line?.dosage), clean(line?.frequency)].filter(Boolean).join(", ");
    if (text) request.dosageInstruction = [{ text }];
    if (authoredOn || validTill) {
      request.dispenseRequest = {
        validityPeriod: {
          ...(authoredOn ? { start: authoredOn } : {}),
          ...(validTill ? { end: validTill } : {}),
        },
      };
    }
    return request;
  });
}

// ── Phase 4 input: one MedicationRequest per `rx_order_items` row (P4-0 contract) ──
// P4-B replaces `toFhir` above with a version that reads these rows (ids unchanged: each row's
// id is the `rxLineId` the JSON line had) and adds `encounter` when the order has a visit.
// Input fixture: `__fixtures__/firstline/prescription-items.json`.

/** One `rx_order_items` row as the mapper reads it. */
export interface RxOrderItemInput {
  id: string;
  rxOrderId: string;
  position: number;
  medicationText: string;
  codeSystem?: string | null;
  code?: string | null;
  codeDisplay?: string | null;
  dosage?: string | null;
  frequency?: string | null;
  diagnosisText?: string | null;
}

/** The order with its item rows and optional visit. */
export interface PrescriptionWithItemsInput extends Omit<PrescriptionInput, "prescriptions"> {
  encounterId?: string | null;
  items: RxOrderItemInput[];
}

/** One MedicationRequest per item, in `position` order. */
export function toFhirItems(row: PrescriptionWithItemsInput, ctx: MapperContext): MedicationRequest[] {
  void row;
  void ctx;
  throw new Error("prescription item mapper: not built yet (P4-B)");
}
