// Med Orders: each medication column shows its own field of the stored medication
// (medication, dosage, frequency, quantity; diagnosis only in Diagnosis), and the CSV
// carries the order date and every medication field.
import { describe, expect, mock, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

/** One order as GET /api/admin/GET/med-orders sends it, every field different. */
const order = {
  id: "bbbbbbbb-0000-4000-8000-000000000001",
  orderDate: "2026-11-02T08:30:00.000Z",
  patientId: "bbbbbbbb-0000-4000-8000-000000000002",
  patientName: "Rana Khoury",
  patientCity: "Irbid",
  patientCountry: "Jordan",
  patientPhone: "+962 7 0000 0000",
  drId: "bbbbbbbb-0000-4000-8000-000000000003",
  prescribingDr: "Dr Sami Aziz",
  doctorSpecialty: "Orthopedics",
  medications: [
    { _id: "m1", diagnosis: "Tibia fracture", medication: "Paracetamol", dosage: "500 mg", frequency: "Three times a day", quantity: "21" },
    { _id: "m2", diagnosis: "Wound infection", medication: "Amoxicillin", dosage: "250 mg", frequency: "Twice a day", quantity: "14" },
  ],
};

mock.module("./MedOrderViewModel", () => ({
  useMedOrdersViewModel: () => ({
    medOrders: [order],
    loadingMedOrders: false,
    hasMoreMedOrders: false,
    nextMedOrders: () => {},
  }),
}));

describe("Med Orders table", () => {
  test("medication columns show medication, dosage, frequency and quantity", async () => {
    const { default: View } = await import("./MedOrdersView");
    const html = renderToStaticMarkup(React.createElement(View));
    for (const text of ["Paracetamol", "500 mg", "Three times a day", ">21<", "Amoxicillin", "250 mg", "Twice a day", ">14<"]) {
      expect(html).toContain(text);
    }
    // The diagnosis shows once per medication (its own column), not in four more.
    expect(html.split("Tibia fracture").length - 1).toBe(1);
  });
});

describe("Med Orders CSV", () => {
  test("has the order date and one line per medication with every field", async () => {
    const { medOrdersCsv } = await import("./medOrdersCsv");
    const csv = medOrdersCsv([order as never]);
    const [header, ...lines] = csv.split("\n");
    expect(header).toBe(
      "Order date,Patient ID,Patient,City,Country,Patient phone,Clinician ID,Clinician,Specialty,Diagnosis,Medication,Dosage,Frequency,Quantity",
    );
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("2026-11-02T08:30:00.000Z");
    expect(lines[0]).toContain("Tibia fracture,Paracetamol,500 mg,Three times a day,21");
    expect(lines[1]).toContain("Wound infection,Amoxicillin,250 mg,Twice a day,14");
  });

  test("quotes cells with commas, quotes or line breaks", async () => {
    const { medOrdersCsv } = await import("./medOrdersCsv");
    const tricky = {
      ...order,
      patientName: 'Khoury, "Rana"',
      medications: [{ ...order.medications[0], frequency: "Morning\nand night" }],
    };
    const line = medOrdersCsv([tricky as never]).split("\n").slice(1).join("\n");
    expect(line).toContain('"Khoury, ""Rana"""');
    expect(line).toContain('"Morning\nand night"');
  });

  test("an order with no medications still has its line", async () => {
    const { medOrdersCsv } = await import("./medOrdersCsv");
    const lines = medOrdersCsv([{ ...order, medications: [] } as never]).split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[1].endsWith(",,,,,")).toBe(true);
  });
});
