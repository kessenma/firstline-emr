// The printed chart in another language (docs/features/languages/README.md F23: print follows
// the web). Only the hand marks and the label functions are tried here: the build-time marker
// does not run under `bun test`. Made-up patient and staff.
import { afterEach, describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createI18n, setActiveI18n } from "@firstline/shared/i18n";
import type { ListItemRow } from "@firstline/shared/clinical";
import type { EncounterRow, ObservationRow } from "@firstline/shared/visits";
import { buildExportPayload } from "@/lib/export/chartPdf";
import { ExportPatientChartView } from "./ExportPatientChartView";

const patient = {
  id: "1a000000-0000-4000-8000-000000000001",
  firstName: "Tamer",
  lastName: "Nassif",
  mrn: 4521,
  dob: "1990-04-12",
  language: "Arabic",
  priority: "Urgent",
  status: "Pre-Op / Not Cleared",
};

const rows = {
  patient,
  medOrders: [],
  rxOrders: [
    {
      id: "r1",
      rxOrderId: "RX-1",
      prescribingDr: "Selma Odeh",
      prescribedDate: new Date("2026-11-04T08:00:00Z"),
      validTill: new Date("2026-12-04T08:00:00Z"),
      prescriptions: [{ medication: "Paracetamol", dosage: "1 g", frequency: "Every 6 hours", diagnosis: "Pain" }],
    },
  ],
  notes: [
    {
      id: "n1",
      noteType: "subjective",
      date: new Date("2026-11-05T09:00:00Z"),
      authorName: "Basil Tarek",
      content: { subjective: "Knee hurts on stairs" },
      draft: false,
    },
  ],
  telegramThread: null,
};

const base = { createdAt: "2026-11-05T09:30:00Z", updatedAt: "2026-11-05T09:30:00Z", source: "clinician", recordedById: null, recordedByName: null };

const listItem = {
  ...base,
  id: "li1",
  patientId: patient.id,
  kind: "medication",
  text: "Metformin",
  codeSystem: null,
  code: null,
  codeDisplay: null,
  status: "active",
  startDate: null,
  endDate: null,
  note: "Takes it with breakfast.",
  source: "patient",
  relation: null,
  reaction: null,
  severity: null,
  doseText: "500 mg",
} as unknown as ListItemRow;

const encounter = {
  ...base,
  id: "e1",
  patientId: patient.id,
  class: "AMB",
  status: "finished",
  startAt: "2026-11-05T09:30:00Z",
  endAt: null,
  reasonText: null,
  missionId: null,
  videoCallSessionId: null,
  note: null,
} as unknown as EncounterRow;

const lab = {
  ...base,
  id: "o1",
  patientId: patient.id,
  encounterId: "e1",
  category: "laboratory",
  codeSystem: "http://loinc.org",
  code: "718-7",
  codeDisplay: null,
  text: "Hemoglobin",
  valueNum: 13.9,
  unit: "g/dL",
  valueText: null,
  components: null,
  referenceRangeText: "13.5-17.5",
  effectiveAt: "2026-11-05T09:30:00Z",
  status: "final",
  note: null,
} as unknown as ObservationRow;

// A reader's catalog with made-up words, so that a word drawn from it cannot be mistaken.
const CATALOG = {
  "Pre-Op / Not Cleared": "STATUS-WORD",
  "Urgent": "PRIORITY-WORD",
  "Arabic": "LANGUAGE-WORD",
  "From patient": "Source-Word",
  "Hemoglobin": "LAB-WORD",
  "Finished\u241fvisit": "VISIT-STATUS-WORD",
  "SOAP note": "NOTE-TITLE-WORD",
  "Subjective": "HEADING-WORD",
  "Prescriptions": "PART-WORD",
  "{patientName} — Chart Export": "EXPORT-OF {patientName}",
  "Name": "NAME-WORD",
};

function printedHtml(): string {
  const data = {
    ...buildExportPayload(rows, "full"),
    listItems: [listItem],
    visits: { encounters: [encounter], observations: [lab] },
    mode: "full" as const,
  };
  return renderToStaticMarkup(
    React.createElement(ExportPatientChartView, { data, exportDateISO: "2026-12-13T10:00:00Z" }),
  );
}

afterEach(() => {
  setActiveI18n(null);
});

describe("printed chart, a reader of Arabic", () => {
  test("the printed part carries its own language and direction (the print frame has none)", () => {
    setActiveI18n(createI18n("ar", CATALOG));
    const html = printedHtml();
    expect(html).toMatch(/^<div[^>]* lang="ar"/);
    expect(html).toMatch(/^<div[^>]* dir="rtl"/);
    expect(html).toMatch(/^<div[^>]* style="text-align:right"/);
  });

  test("stored values and list labels are drawn in the reader's words; the rows keep their English", () => {
    setActiveI18n(createI18n("ar", CATALOG));
    const html = printedHtml();
    for (const word of [
      "STATUS-WORD", "PRIORITY-WORD", "LANGUAGE-WORD", "[Source-Word]", "LAB-WORD", "VISIT-STATUS-WORD",
      "NOTE-TITLE-WORD", "HEADING-WORD", "PART-WORD", "NAME-WORD",
    ]) {
      expect(html).toContain(word);
    }
    expect(html).toContain("EXPORT-OF");
    expect(html).not.toContain("Pre-Op / Not Cleared");
    expect(patient.status).toBe("Pre-Op / Not Cleared");
    expect(patient.priority).toBe("Urgent");
    expect(patient.language).toBe("Arabic");
    expect(lab.text).toBe("Hemoglobin");
  });

  test("a drug, a dose and a lab value are held left to right, as written", () => {
    setActiveI18n(createI18n("ar", CATALOG));
    const html = printedHtml();
    const held = (text: string) => `<bdi translate="no" dir="ltr">${text}</bdi>`;
    expect(html).toContain(held("Paracetamol"));
    expect(html).toContain(held("1 g"));
    expect(html).toContain(held("13.9 g/dL"));
    // typed text keeps its own direction beside translated words
    expect(html).toContain("<bdi>Every 6 hours</bdi>");
    expect(html).toContain("<bdi>500 mg</bdi>");
    expect(html).toContain("<bdi>Takes it with breakfast.</bdi>");
    // the day of birth cannot be read as the month
    expect(html).not.toContain("4/12/1990");
    // the month in Arabic, from the organization's set (Q21)
    expect(html).toContain("12 أبريل 1990");
  });
});

describe("printed chart, English", () => {
  test("reads as before: left to right, the stored words, the source in small letters", () => {
    const html = printedHtml();
    expect(html).toMatch(/^<div[^>]* lang="en"/);
    expect(html).toMatch(/^<div[^>]* dir="ltr"/);
    expect(html).not.toMatch(/^<div[^>]* style=/);
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(text).toContain("Tamer Nassif — Chart Export");
    expect(text).toContain("Pre-Op / Not Cleared");
    expect(text).toContain("[from patient]");
    expect(text).toContain("Hemoglobin: 13.9 g/dL (range 13.5-17.5)");
    expect(text).toContain("Metformin — 500 mg — Takes it with breakfast.");
    expect(text).toContain("SOAP note · Basil Tarek");
  });
});
