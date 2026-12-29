// apps/mobile/src/utils/admin/medOrders.ts
//
// Admin → Medical Orders: requests for unavailable medications (`med_orders`), read from the
// phone's local database. An admin's phone receives them through the `medication_orders`
// bucket (apps/powersync-server/config/sync-rules.yaml), which sends five columns only:
// id, patient_id, prescribing_dr, order_date and medications (JSON text). The patient's name
// comes from `patients` (reference_data). There is no status, priority or order type on an
// order anywhere (client schema, sync rules or the server table), so none is shown.
//
// Also the CSV the screen exports: one line per medication, with the order's date. Pure:
// tested in __tests__/medOrders.test.ts.
import type { Medication } from '@firstline/shared/medications';
import { syncTimestamp } from '@firstline/shared/clinical';
import { csvText } from '@firstline/shared/my-cases';

/** The local query: only columns the client schema has and the sync rules send an admin. */
export const MED_ORDERS_SQL = `
  SELECT mo.id, mo.patient_id, mo.prescribing_dr, mo.order_date, mo.medications,
         p.first_name AS patient_first_name, p.last_name AS patient_last_name
  FROM med_orders mo
  LEFT JOIN patients p ON p.id = mo.patient_id
  ORDER BY mo.order_date DESC
`;

export interface MedOrderRow {
  id: string;
  patient_id: string | null;
  prescribing_dr: string | null;
  order_date: string | null;
  medications: string | null;
  patient_first_name: string | null;
  patient_last_name: string | null;
}

export interface AdminMedOrder {
  id: string;
  patientId: string;
  /** Empty when the patient isn't on this phone. */
  patientName: string;
  prescribingDr: string;
  /** ISO text (synced timestamps arrive as `2026-12-13 11:46:22.995Z`); null when missing. */
  orderDate: string | null;
  medications: Medication[];
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** The medications JSON as a list; a malformed value gives an empty list, not an error. */
export function parseMedications(value: unknown): Medication[] {
  let parsed: unknown = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((m): m is Record<string, unknown> => !!m && typeof m === 'object')
    .map((m) => ({
      diagnosis: text(m.diagnosis),
      medication: text(m.medication),
      dosage: text(m.dosage),
      frequency: text(m.frequency),
      quantity: text(typeof m.quantity === 'number' ? String(m.quantity) : m.quantity),
    }));
}

export function medOrderFromRow(row: MedOrderRow): AdminMedOrder {
  return {
    id: row.id,
    patientId: row.patient_id ?? '',
    patientName: [text(row.patient_first_name), text(row.patient_last_name)].filter(Boolean).join(' '),
    prescribingDr: text(row.prescribing_dr),
    orderDate: syncTimestamp(row.order_date),
    medications: parseMedications(row.medications),
  };
}

/** Orders whose patient, prescriber or medication holds the search text. */
export function filterMedOrders(orders: readonly AdminMedOrder[], query: string): AdminMedOrder[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...orders];
  return orders.filter(
    (o) =>
      o.patientName.toLowerCase().includes(q) ||
      o.prescribingDr.toLowerCase().includes(q) ||
      o.medications.some(
        (m) => m.medication.toLowerCase().includes(q) || m.diagnosis.toLowerCase().includes(q),
      ),
  );
}

/** Shown where a patient's name would be when the patient isn't on this phone. */
export const UNKNOWN_PATIENT = 'Patient not on this phone';

/** The order's date and time for the screen. */
export function formatOrderDate(orderDate: string | null): string {
  if (!orderDate) return 'No date';
  const d = new Date(orderDate);
  if (Number.isNaN(d.getTime())) return 'No date';
  return `${d.toLocaleDateString()} at ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

/** `2026-12-13` from an order's date; empty when there is none. */
export function orderDay(orderDate: string | null): string {
  if (!orderDate) return '';
  const d = new Date(orderDate);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

export const MED_ORDERS_CSV_HEADER = [
  'Order date',
  'Patient',
  'Prescribed by',
  'Medication',
  'Dosage',
  'Frequency',
  'Quantity',
  'Diagnosis',
  'Order ID',
] as const;

/** The CSV of these orders: one line per medication (an order without any gets one line). */
export function medOrdersCsv(orders: readonly AdminMedOrder[]): string {
  const lines: (string | null)[][] = [[...MED_ORDERS_CSV_HEADER]];
  for (const o of orders) {
    const day = orderDay(o.orderDate);
    const meds = o.medications.length > 0 ? o.medications : [null];
    for (const m of meds) {
      lines.push([
        day,
        o.patientName,
        o.prescribingDr,
        m?.medication ?? '',
        m?.dosage ?? '',
        m?.frequency ?? '',
        m?.quantity ?? '',
        m?.diagnosis ?? '',
        o.id,
      ]);
    }
  }
  return csvText(lines);
}

/** The file name of an export made at `now`: `medical-orders-2026-12-29.csv`. */
export function medOrdersCsvFileName(now: Date): string {
  return `medical-orders-${now.toISOString().slice(0, 10)}.csv`;
}

export interface SaveCsvDeps {
  platform: string;
  tempDir: string;
  writeFile: (path: string, text: string) => Promise<void>;
  removeFile: (path: string) => Promise<void>;
  /** iPhone: the share sheet with this file. */
  shareFile: (path: string) => Promise<void>;
  /** Android: copy the file into Downloads under this name. */
  saveToDownloads: (path: string, name: string) => Promise<void>;
  /** Fallback: the share sheet with the text. */
  shareText: (text: string) => Promise<void>;
}

/** How the file left the app: a file in the share sheet, a file in Downloads, or as text. */
export type SaveCsvOutcome = 'shared' | 'downloads' | 'text';

/**
 * Writes the CSV to the temporary folder, then the share sheet with the file (iPhone) or a
 * copy in Downloads (Android); the share sheet with the text when that fails. The same steps
 * as backup codes (utils/backupCodesFile.ts). The file is removed afterwards.
 */
export async function saveCsvFile(name: string, csv: string, deps: SaveCsvDeps): Promise<SaveCsvOutcome> {
  const path = `${deps.tempDir.replace(/\/+$/, '')}/${name}`;
  let written = false;
  try {
    await deps.writeFile(path, csv);
    written = true;
    if (deps.platform === 'ios') {
      await deps.shareFile(path);
      return 'shared';
    }
    await deps.saveToDownloads(path, name);
    return 'downloads';
  } catch {
    await deps.shareText(csv);
    return 'text';
  } finally {
    if (written) await deps.removeFile(path).catch(() => {});
  }
}
