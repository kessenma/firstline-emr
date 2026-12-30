// apps/web/components/adminDashboard/sections/med-orders/medOrdersCsv.ts
// The Med Orders CSV: one line per medication of each order (an order with none keeps
// one line), with the order date as ISO text and every medication field.
import type { MedOrder, Medication } from "@/db/schema/medOrders";

/** The medication fields, in table and CSV order, with their headers. */
export const MEDICATION_FIELDS: { field: keyof Omit<Medication, "_id">; header: string }[] = [
  { field: "diagnosis", header: "Diagnosis" },
  { field: "medication", header: "Medication" },
  { field: "dosage", header: "Dosage" },
  { field: "frequency", header: "Frequency" },
  { field: "quantity", header: "Quantity" },
];

const ORDER_FIELDS: { key: keyof MedOrder; header: string }[] = [
  { key: "orderDate", header: "Order date" },
  { key: "patientId", header: "Patient ID" },
  { key: "patientName", header: "Patient" },
  { key: "patientCity", header: "City" },
  { key: "patientCountry", header: "Country" },
  { key: "patientPhone", header: "Patient phone" },
  { key: "drId", header: "Clinician ID" },
  { key: "prescribingDr", header: "Clinician" },
  { key: "doctorSpecialty", header: "Specialty" },
];

function text(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.join(", ");
  return String(value);
}

/** A cell, quoted when it holds a comma, a quote or a line break. */
function cell(value: unknown): string {
  const s = text(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function medOrdersCsv(orders: MedOrder[]): string {
  const header = [...ORDER_FIELDS.map((f) => f.header), ...MEDICATION_FIELDS.map((f) => f.header)];
  const lines = [header.join(",")];
  for (const order of orders) {
    const orderCells = ORDER_FIELDS.map((f) => cell(order[f.key]));
    const meds: (Medication | null)[] = order.medications?.length ? order.medications : [null];
    for (const med of meds) {
      const medCells = MEDICATION_FIELDS.map((f) => cell(med ? med[f.field] : ""));
      lines.push([...orderCells, ...medCells].join(","));
    }
  }
  return lines.join("\n");
}
