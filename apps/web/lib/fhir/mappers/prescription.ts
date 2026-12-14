// lib/fhir/mappers/prescription.ts
//
// A prescription (`rx_orders`) → one MedicationRequest per prescribed drug: `intent` order,
// category community (filled at a pharmacy). Since Phase 4 each drug is a row (`rx_order_items`,
// D15) whose id is uuid v5 of `<rx order id>:<index>` (`rxLineId`), the id files exported from
// the JSON array before Phase 4 already used, so those files keep matching (fhir-mapping.md →
// Ids and identifiers, Prescriptions). Patient links, pharmacy QR codes and access codes are
// never read here.

import type { MapperContext } from "../jobs/types";
import type { MedicationRequest, Timestamp } from "./fhirTypes";
import { CATEGORY, normalizeServerUrl } from "../systems";
import { rxLineId } from "../ids";
import { toFhirInstant } from "../dates";
import { clean } from "../text";
import { codingOf, conceptOf, displayReference, patientReference, resourceMeta } from "./common";
import { encounterReference } from "./encounter";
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

/**
 * One MedicationRequest per item, in `position` order, with the item's id. `encounter` when the
 * order has a visit; the drug's coding when the item is coded (text as typed always kept).
 */
export function toFhirItems(row: PrescriptionWithItemsInput, ctx: MapperContext): MedicationRequest[] {
  const authoredOn = toFhirInstant(row.prescribedDate);
  const validTill = toFhirInstant(row.validTill);
  const requester = displayReference(row.prescribingDr);
  const group = clean(row.rxOrderId) ?? row.id;
  const encounterId = clean(row.encounterId);

  return row.items
    .slice()
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
    .map((item) => {
      const coding = codingOf(item.codeSystem, item.code, item.codeDisplay);
      const request: MedicationRequest = {
        resourceType: "MedicationRequest",
        id: item.id,
        meta: resourceMeta(ctx, row.updatedAt),
        groupIdentifier: { system: rxOrderGroupSystem(ctx.serverUrl), value: group },
        status: prescriptionStatus(row),
        intent: "order",
        category: [conceptOf(CATEGORY.community)],
        medicationCodeableConcept: {
          ...(coding ? { coding: [coding] } : {}),
          text: clean(item.medicationText) ?? UNNAMED_MEDICINE,
        },
        subject: patientReference(row.patientId),
      };
      if (encounterId) request.encounter = encounterReference(encounterId);
      if (authoredOn) request.authoredOn = authoredOn;
      if (requester) request.requester = requester;
      const reason = clean(item.diagnosisText);
      if (reason) request.reasonCode = [{ text: reason }];
      const text = [clean(item.dosage), clean(item.frequency)].filter(Boolean).join(", ");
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

// ASCII whitespace only, as planRxItems trims (and the Phase 4 migration's SQL).
const EDGE_SPACE = /^[ \t\n\r\f\v]+|[ \t\n\r\f\v]+$/g;

function jsonField(line: Record<string, unknown>, key: string): string | null {
  const v = line[key];
  if (typeof v !== "string") return null;
  const t = v.replace(EDGE_SPACE, "");
  return t === "" ? null : t;
}

/**
 * Item inputs read straight from the order's JSON, for callers without the rows (tests, a
 * restore of an old backup before its rows are rebuilt). Same rule as `planRxItems` in
 * lib/rx/items.ts: each line keeps its index (and so its id); a line with nothing in it gets no
 * item.
 */
export function itemsFromJson(row: Pick<PrescriptionInput, "id" | "prescriptions">): RxOrderItemInput[] {
  const lines: unknown[] = Array.isArray(row.prescriptions) ? row.prescriptions : [];
  const out: RxOrderItemInput[] = [];
  lines.forEach((raw, index) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
    const line = raw as Record<string, unknown>;
    const medication = jsonField(line, "medication");
    const dosage = jsonField(line, "dosage");
    const frequency = jsonField(line, "frequency");
    const diagnosis = jsonField(line, "diagnosis");
    if (medication === null && dosage === null && frequency === null && diagnosis === null) return;
    out.push({
      id: rxLineId(row.id, index),
      rxOrderId: row.id,
      position: index,
      medicationText: medication ?? "",
      dosage,
      frequency,
      diagnosisText: diagnosis,
    });
  });
  return out;
}

/** The order from its JSON lines (no rows at hand): `toFhirItems` over `itemsFromJson`. */
export function toFhir(row: PrescriptionInput & { encounterId?: string | null }, ctx: MapperContext): MedicationRequest[] {
  return toFhirItems({ ...row, items: itemsFromJson(row) }, ctx);
}
