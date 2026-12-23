// apps/web/lib/portal/documentsRules.test.ts
//
// What a portal patient sees of prescriptions, visits and their list items
// (docs/features/patient-portal/phases/7-documents-and-health.md). Pure, no database.
import { describe, expect, test } from "bun:test";
import { NO_KNOWN_ALLERGIES } from "@firstline/shared/clinical";
import { PATIENT_LANGUAGES } from "@firstline/shared/org";
import { portalText } from "@firstline/shared/patient-portal";
import {
  DOCUMENT_PAGES,
  PRESCRIPTION_STATUS_TEXT,
  VISIT_KIND_TEXT,
  formatReading,
  intakeFormPath,
  intakeLines,
  pharmacyQrToShow,
  prescriptionItems,
  prescriptionStatus,
  readingLabel,
  toPortalHealth,
  toPortalPrescription,
  toPortalPrescriptionDetail,
  toPortalVisits,
  unitLabel,
  type EncounterFacts,
  type ListItemFacts,
  type ObservationFacts,
  type RxOrderFacts,
} from "./documentsRules";

// A made-up QR payload: the shape the patient page checks, nothing more.
const QR = ["data:image/png;base64", "AAAA"].join(",");

const order = (over: Partial<RxOrderFacts> = {}): RxOrderFacts => ({
  id: "11111111-1111-4111-8111-111111111111",
  rxStatus: "not reviewed",
  submitted: false,
  cancelledAt: null,
  prescribedDate: new Date("2026-12-01T10:00:00Z"),
  validTill: new Date("2027-01-01T10:00:00Z"),
  patientLinkSentAt: new Date("2026-12-01T11:00:00Z"),
  prescribingDr: " Dr. Test ",
  doctorSpecialty: "General",
  city: "Testville",
  prescriptions: [
    { medication: "Amoxicillin 500 mg", dosage: "1 tablet", frequency: "3 times a day", diagnosis: "Infection" },
    { medication: "Paracetamol", dosage: "500 mg", frequency: "when needed", diagnosis: "" },
  ],
  pharmacyQrCode: QR,
  ...over,
});

describe("prescriptions", () => {
  test("status words: cancelled wins, completed or dispensed is collected, partly filled, else ready", () => {
    expect(prescriptionStatus(order())).toBe("ready");
    expect(prescriptionStatus(order({ rxStatus: null }))).toBe("ready");
    expect(prescriptionStatus(order({ rxStatus: "declined" }))).toBe("ready");
    expect(prescriptionStatus(order({ rxStatus: "partially filled" }))).toBe("partly_collected");
    expect(prescriptionStatus(order({ rxStatus: "completed", submitted: true }))).toBe("collected");
    expect(prescriptionStatus(order({ submitted: true }))).toBe("collected");
    expect(prescriptionStatus(order({ rxStatus: "partially filled", cancelledAt: new Date() }))).toBe("cancelled");
    expect(prescriptionStatus(order({ rxStatus: "completed", cancelledAt: "2026-12-02T00:00:00Z" }))).toBe("cancelled");
  });

  test("every status has a text in all eight languages", () => {
    for (const key of Object.values(PRESCRIPTION_STATUS_TEXT)) {
      for (const language of PATIENT_LANGUAGES) expect(portalText("documents", key, language).length).toBeGreaterThan(0);
    }
  });

  test("the QR shows while the prescription can still be taken to a pharmacy, as on the patient page", () => {
    expect(pharmacyQrToShow(order())).toBe(QR);
    expect(pharmacyQrToShow(order({ rxStatus: "partially filled" }))).toBe(QR);
    expect(pharmacyQrToShow(order({ rxStatus: "declined" }))).toBe(QR);
    expect(pharmacyQrToShow(order({ rxStatus: "completed", submitted: true }))).toBeNull();
    expect(pharmacyQrToShow(order({ cancelledAt: new Date() }))).toBeNull();
    expect(pharmacyQrToShow(order({ pharmacyQrCode: null }))).toBeNull();
    expect(pharmacyQrToShow(order({ pharmacyQrCode: "https://example.test/qr.png" }))).toBeNull();
  });

  test("drug lines as written; odd JSON is dropped, not thrown on", () => {
    expect(prescriptionItems(order().prescriptions)).toEqual([
      { medicine: "Amoxicillin 500 mg", dose: "1 tablet", frequency: "3 times a day", diagnosis: "Infection" },
      { medicine: "Paracetamol", dose: "500 mg", frequency: "when needed", diagnosis: "" },
    ]);
    expect(prescriptionItems(null)).toEqual([]);
    expect(prescriptionItems("nope")).toEqual([]);
    expect(prescriptionItems([null, 3, {}, { medication: "X" }])).toEqual([
      { medicine: "X", dose: "", frequency: "", diagnosis: "" },
    ]);
  });

  test("the list row carries no QR, no access state and no patient details", () => {
    const row = toPortalPrescription(order());
    expect(row).toEqual({
      id: "11111111-1111-4111-8111-111111111111",
      status: "ready",
      prescribedAt: "2026-12-01T10:00:00.000Z",
      validUntil: "2027-01-01T10:00:00.000Z",
      sentAt: "2026-12-01T11:00:00.000Z",
      prescriber: "Dr. Test",
      medicines: ["Amoxicillin 500 mg", "Paracetamol"],
    });
  });

  test("the detail adds lines, prescriber details and the QR, and nothing about the access code", () => {
    const detail = toPortalPrescriptionDetail(order());
    expect(detail.pharmacyQr).toBe(QR);
    expect(detail.specialty).toBe("General");
    expect(detail.items).toHaveLength(2);
    expect(detail.cancelledAt).toBeNull();
    const keys = Object.keys(detail).join(" ").toLowerCase();
    for (const word of ["code", "hash", "salt", "opened", "lock", "dob", "name"]) expect(keys).not.toContain(word);
    expect(toPortalPrescriptionDetail(order({ cancelledAt: new Date("2026-12-03T00:00:00Z") })).cancelledAt).toBe(
      "2026-12-03T00:00:00.000Z",
    );
  });
});

describe("visits", () => {
  const visit = (over: Partial<EncounterFacts> = {}): EncounterFacts => ({
    id: "v1",
    class: "AMB",
    status: "finished",
    startAt: "2026-12-10T09:00:00.000Z",
    reasonText: " Cough ",
    recordedByName: "Dr. Test",
    ...over,
  });
  const obs = (over: Partial<ObservationFacts> = {}): ObservationFacts => ({
    encounterId: "v1",
    category: "vital_signs",
    status: "final",
    code: "8310-5",
    text: "Temperature",
    valueNum: 37.2,
    valueText: null,
    unit: "Cel",
    components: null,
    ...over,
  });

  test("a summary: date, kind, reason, clinician and that visit's vital signs, in the given order", () => {
    const out = toPortalVisits(
      [visit({ id: "v2", class: "VR", startAt: "2026-12-12T09:00:00.000Z" }), visit()],
      [obs(), obs({ encounterId: "v2", code: "29463-7", text: "Weight", valueNum: 70, unit: "kg" })],
    );
    expect(out.map((v) => v.id)).toEqual(["v2", "v1"]);
    expect(out[1]).toEqual({
      id: "v1",
      date: "2026-12-10T09:00:00.000Z",
      kind: "AMB",
      reason: "Cough",
      clinician: "Dr. Test",
      readings: [{ code: "8310-5", label: "Temperature", valueNum: 37.2, valueText: null, unit: "Cel", components: null }],
    });
  });

  test("never the note, never lab results, never removed visits or readings", () => {
    const withNote = { ...visit(), note: "private clinical note" } as EncounterFacts;
    const out = toPortalVisits(
      [withNote, visit({ id: "gone", status: "entered_in_error" })],
      [
        obs({ category: "laboratory", code: "718-7", text: "Hemoglobin", valueNum: 13, unit: "g/dL" }),
        obs({ status: "entered_in_error" }),
        obs({ encounterId: null }),
        obs({ encounterId: "gone" }),
        obs({ valueNum: null }),
      ],
    );
    expect(out).toHaveLength(1);
    expect(out[0]!.readings).toEqual([]);
    expect(JSON.stringify(out)).not.toContain("private clinical note");
    expect(Object.keys(out[0]!)).not.toContain("note");
  });

  test("readings keep their units as stored", () => {
    expect(formatReading({ valueNum: 37.2, valueText: null, unit: "Cel", components: null })).toBe("37.2 °C");
    expect(formatReading({ valueNum: 99.1, valueText: null, unit: "[degF]", components: null })).toBe("99.1 °F");
    expect(formatReading({ valueNum: 154, valueText: null, unit: "[lb_av]", components: null })).toBe("154 lb");
    expect(formatReading({ valueNum: 98, valueText: null, unit: "%", components: null })).toBe("98%");
    expect(formatReading({ valueNum: 72, valueText: null, unit: "/min", components: null })).toBe("72 /min");
    expect(
      formatReading({
        valueNum: null,
        valueText: null,
        unit: "mm[Hg]",
        components: [
          { code: "8480-6", value: 120, unit: "mm[Hg]" },
          { code: "8462-4", value: 80, unit: "mm[Hg]" },
        ],
      }),
    ).toBe("120/80 mmHg");
    expect(formatReading({ valueNum: 5, valueText: null, unit: "odd-unit", components: null })).toBe("5 odd-unit");
    expect(formatReading({ valueNum: null, valueText: " high ", unit: null, components: null })).toBe("high");
    expect(formatReading({ valueNum: null, valueText: null, unit: "Cel", components: [] })).toBeNull();
    expect(unitLabel(null)).toBe("");
  });

  test("labels: the portal's own word for a known vital sign, else the stored one", () => {
    expect(readingLabel({ code: "8310-5", label: "Temperature" }, "French")).toBe("Température");
    expect(readingLabel({ code: "8867-4", label: "Pulse" }, "English")).toBe("Pulse");
    expect(readingLabel({ code: null, label: "Pain score" }, "Arabic")).toBe("Pain score");
  });

  test("every visit kind has a text", () => {
    for (const key of Object.values(VISIT_KIND_TEXT)) expect(portalText("documents", key, "Urdu").length).toBeGreaterThan(0);
  });
});

describe("my health", () => {
  const item = (over: Partial<ListItemFacts> = {}): ListItemFacts => ({
    id: crypto.randomUUID(),
    kind: "allergy",
    text: "Penicillin",
    code: null,
    codeSystem: null,
    status: "active",
    reaction: "Rash",
    doseText: null,
    source: "clinician",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...over,
  });

  test("active allergies, medicines and problems; inactive, removed and other kinds hidden", () => {
    const rows = [
      item({ text: "Penicillin" }),
      item({ text: "Old allergy", status: "inactive" }),
      item({ text: "Removed allergy", status: "entered_in_error" }),
      item({ kind: "medication", text: "Metformin", doseText: " 500 mg twice a day ", reaction: "x" }),
      item({ kind: "medication", text: "Stopped med", status: "inactive" }),
      item({ kind: "problem", text: "Diabetes", reaction: "x" }),
      item({ kind: "surgery", text: "Appendectomy" }),
      item({ kind: "family_history", text: "Father: heart disease" }),
    ];
    const out = toPortalHealth(rows, "English");
    expect(out.allergies.map((i) => i.text)).toEqual(["Penicillin"]);
    expect(out.allergies[0]!.reaction).toBe("Rash");
    expect(out.medications.map((i) => [i.text, i.doseText, i.reaction])).toEqual([["Metformin", "500 mg twice a day", null]]);
    expect(out.problems.map((i) => [i.text, i.reaction, i.doseText])).toEqual([["Diabetes", null, null]]);
  });

  test("\"no known allergies\" shows in the patient's language, without a reaction", () => {
    const nka = item({ text: NO_KNOWN_ALLERGIES.text, code: NO_KNOWN_ALLERGIES.code, codeSystem: NO_KNOWN_ALLERGIES.codeSystem, reaction: "x" });
    expect(toPortalHealth([nka], "Spanish").allergies[0]).toMatchObject({ text: "Sin alergias conocidas", reaction: null });
    expect(toPortalHealth([nka], "English").allergies[0]!.text).toBe("No known allergies");
  });

  test("items the patient added are marked", () => {
    const out = toPortalHealth([item({ source: "patient" }), item({ source: "clinician" }), item({ source: "import" })], "English");
    expect(out.allergies.map((i) => i.fromPatient)).toEqual([true, false, false]);
  });
});

describe("addresses", () => {
  test("the intake form's own page and this phase's pages", () => {
    expect(intakeFormPath("abc123")).toBe("/telegram-patient/abc123");
    expect(intakeFormPath("a/b?c")).toBe("/telegram-patient/a%2Fb%3Fc");
    expect(DOCUMENT_PAGES.prescription("x/y")).toBe("/portal/documents/prescriptions/x%2Fy");
    expect(DOCUMENT_PAGES.health).toBe("/portal/health");
  });
});

describe("health questions card", () => {
  const at = "2026-12-20T10:00:00.000Z";
  const keys = (i: Parameters<typeof intakeLines>[0]) => intakeLines(i).map((l) => l.key);

  test("never \"not had this form yet\" next to \"you have sent your answers\"", () => {
    expect(keys({ sentAt: null, submittedAt: null, answered: true })).toEqual(["intakeAnswered"]);
    expect(keys({ sentAt: null, submittedAt: at, answered: true })).toEqual(["intakeAnsweredOn"]);
  });

  test("the other cases keep their lines", () => {
    expect(keys({ sentAt: null, submittedAt: null, answered: false })).toEqual(["intakeNotSent"]);
    expect(keys({ sentAt: at, submittedAt: null, answered: false })).toEqual(["intakeSentOn"]);
    expect(keys({ sentAt: at, submittedAt: at, answered: true })).toEqual(["intakeSentOn", "intakeAnsweredOn"]);
    expect(intakeLines({ sentAt: at, submittedAt: null, answered: true })).toEqual([
      { key: "intakeSentOn", date: at },
      { key: "intakeAnswered" },
    ]);
  });
});
