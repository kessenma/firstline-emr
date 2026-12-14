// lib/rx/items.ts
// One row per prescribed drug (`rx_order_items`, OpenEMR plan Phase 4, D15), kept equal to the
// `rx_orders.prescriptions` JSON. The patient link, pharmacy page, QR code and phones keep
// reading the JSON; export and send read the rows.
//
// `writeRxItems` is the only writer: every write to `rx_orders.prescriptions` calls it in the same
// transaction. `planRxItems` is pure; the Phase 4 migration fills the table with the same rule in
// SQL, and its test compares the two.

import { and, eq, notInArray, sql } from "drizzle-orm";
import type { db as appDb } from "@/db";
import { rxOrderItems, type NewRxOrderItem } from "@/db/schema";
import { rxLineId } from "@/lib/fhir/ids";
import { recordPatientDeletions } from "@/lib/fhir/api/deletions";

type AppDb = typeof appDb;
/** A transaction handle from `db.transaction`. */
export type RxTx = Parameters<Parameters<AppDb["transaction"]>[0]>[0];

/**
 * Id of the item at `index` of an order's JSON: uuid v5 of `<rx order id>:<index>`. The same id
 * `rxLineId` gave lines in files exported before Phase 4, so those files keep matching.
 */
export function rxItemId(rxOrderId: string, index: number): string {
  return rxLineId(rxOrderId, index);
}

/** The order fields the items are built from. */
export interface RxOrderForItems {
  id: string;
  patientId: string;
  prescriptions: unknown;
}

export type PlannedRxItem = Omit<NewRxOrderItem, "createdAt" | "updatedAt"> & {
  id: string;
  position: number;
  medicationText: string;
};

// ASCII whitespace only, so the migration's SQL (`[ \t\n\r\f\v]`) trims exactly the same way.
const EDGE_SPACE = /^[ \t\n\r\f\v]+|[ \t\n\r\f\v]+$/g;

/** A string field trimmed, or null when missing, not a string, or empty. */
function field(line: Record<string, unknown>, key: string): string | null {
  const v = line[key];
  if (typeof v !== "string") return null;
  const t = v.replace(EDGE_SPACE, "");
  return t === "" ? null : t;
}

/**
 * True for a line that gets no item row: not an object, or no medication, dosage, frequency or
 * diagnosis (after trimming).
 */
export function isEmptyRxLine(raw: unknown): boolean {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return true;
  const line = raw as Record<string, unknown>;
  return (
    field(line, "medication") === null &&
    field(line, "dosage") === null &&
    field(line, "frequency") === null &&
    field(line, "diagnosis") === null
  );
}

/**
 * The lines a route stores: empty lines (see `isEmptyRxLine`) are dropped, so every stored line
 * has an item row at the same position. Not a list → [].
 */
export function storableRxLines<T>(lines: readonly T[] | unknown): T[] {
  return Array.isArray(lines) ? (lines as T[]).filter((l) => !isEmptyRxLine(l)) : [];
}

/**
 * The item rows for an order's JSON. Each line keeps its index as `position` (and so its id).
 * A line that isn't an object, or has no medication, dosage, frequency or diagnosis, gets no
 * row. A line without a medication but with other fields gets `medicationText` "".
 */
export function planRxItems(order: RxOrderForItems): PlannedRxItem[] {
  const lines = Array.isArray(order.prescriptions) ? (order.prescriptions as unknown[]) : [];
  const out: PlannedRxItem[] = [];
  lines.forEach((raw, index) => {
    if (isEmptyRxLine(raw)) return;
    const line = raw as Record<string, unknown>;
    const medication = field(line, "medication");
    const dosage = field(line, "dosage");
    const frequency = field(line, "frequency");
    const diagnosis = field(line, "diagnosis");
    out.push({
      id: rxItemId(order.id, index),
      rxOrderId: order.id,
      patientId: order.patientId,
      position: index,
      medicationText: medication ?? "",
      codeSystem: null,
      code: null,
      codeDisplay: null,
      dosage,
      frequency,
      diagnosisText: diagnosis,
    });
  });
  return out;
}

/**
 * Rewrites an order's items from its JSON, inside the caller's transaction. Rows for lines that
 * are gone are deleted (their ids disappear); remaining rows are updated in place, keeping
 * `created_at`. Codes on a row are kept while its text is unchanged.
 */
export async function writeRxItems(tx: RxTx, order: RxOrderForItems): Promise<PlannedRxItem[]> {
  const planned = planRxItems(order);
  const ids = planned.map((p) => p.id);
  // Lines that are gone were served by the FHIR API: record them first (Phase 7, RD18).
  const gone = await tx
    .select({ id: rxOrderItems.id })
    .from(rxOrderItems)
    .where(
      ids.length
        ? and(eq(rxOrderItems.rxOrderId, order.id), notInArray(rxOrderItems.id, ids))
        : eq(rxOrderItems.rxOrderId, order.id),
    );
  if (gone.length) await recordPatientDeletions(tx, order.patientId, { rxItemIds: gone.map((g) => g.id) });
  await tx
    .delete(rxOrderItems)
    .where(
      ids.length
        ? and(eq(rxOrderItems.rxOrderId, order.id), notInArray(rxOrderItems.id, ids))
        : eq(rxOrderItems.rxOrderId, order.id),
    );
  if (planned.length === 0) return planned;
  await tx
    .insert(rxOrderItems)
    .values(planned)
    .onConflictDoUpdate({
      target: rxOrderItems.id,
      set: {
        medicationText: sql`excluded.medication_text`,
        dosage: sql`excluded.dosage`,
        frequency: sql`excluded.frequency`,
        diagnosisText: sql`excluded.diagnosis_text`,
        codeSystem: sql`CASE WHEN ${rxOrderItems.medicationText} = excluded.medication_text THEN ${rxOrderItems.codeSystem} END`,
        code: sql`CASE WHEN ${rxOrderItems.medicationText} = excluded.medication_text THEN ${rxOrderItems.code} END`,
        codeDisplay: sql`CASE WHEN ${rxOrderItems.medicationText} = excluded.medication_text THEN ${rxOrderItems.codeDisplay} END`,
        updatedAt: sql`now()`,
      },
    });
  return planned;
}
