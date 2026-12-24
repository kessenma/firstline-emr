import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ListItemRow } from "@firstline/shared/clinical";
import type { EncounterRow, ObservationRow } from "@firstline/shared/visits";
import { buildExportPayload } from "@/lib/export/chartPdf";
import { ExportPatientChartView } from "./ExportPatientChartView";

// Made-up patient and staff. The printed Anonymous text must hold none of the staff names, the
// patient's name or the Telegram chat ID, in any part.
const STAFF_NAMES = ["Nadia", "Farouk", "Karim", "Haddad", "Selma", "Odeh", "Basil", "Tarek", "Rami", "Saleh"];

const patient = {
  id: "1a000000-0000-4000-8000-000000000001",
  firstName: "Tamer",
  lastName: "Nassif",
  mrn: 4521,
  telegramChatId: "880011",
  dob: new Date("1990-04-12T00:00:00Z"),
  city: "Irbid",
  hospital: "Sample Field Hospital",
  country: "Jordan",
  language: "Arabic",
  chiefComplaint: "Pain in the left knee",
  specialties: ["Trauma"],
  triagedBy: { firstName: "Nadia", lastName: "Farouk" },
  careTeam: [{ firstName: "Karim", lastName: "Haddad", role: "surgeon", isLead: true }],
  coordinatorId: "7f000000-0000-4000-8000-000000000002",
  bmi: "24.9",
};

const rows = {
  patient,
  medOrders: [
    {
      id: "m1",
      prescribingDr: "Karim Haddad",
      orderDate: new Date("2026-11-03T08:00:00Z"),
      medications: [{ medication: "Ibuprofen", dosage: "400 mg", frequency: "3x daily", diagnosis: "Knee pain" }],
    },
  ],
  rxOrders: [
    {
      id: "r1",
      rxOrderId: "RX-1",
      prescribingDr: "Selma Odeh",
      prescribedDate: new Date("2026-11-04T08:00:00Z"),
      validTill: new Date("2026-12-04T08:00:00Z"),
      prescriptions: [{ medication: "Paracetamol", dosage: "1 g", frequency: "as needed", diagnosis: "Pain" }],
    },
  ],
  notes: [
    {
      id: "n1",
      noteType: "subjective",
      date: new Date("2026-11-05T09:00:00Z"),
      authorName: "Basil Tarek",
      attendingPhysicianName: "Karim Haddad",
      content: { subjective: "Knee hurts on stairs", assessment: "Likely meniscus tear" },
      draft: false,
      encounterId: "e1",
    },
    {
      id: "n2",
      noteType: "blank",
      date: new Date("2026-11-06T09:00:00Z"),
      authorName: "Selma Odeh",
      content: { noteField: "Draft text not finished" },
      draft: true,
    },
  ],
  telegramThread: {
    chatId: "880011",
    messages: [
      { text: "Hello, this is Tamer Nassif", sender: "patient", timestamp: "2026-11-06T10:00:00Z", type: "text" },
      { text: "See you Thursday", sender: "Nadia Farouk", timestamp: "2026-11-06T11:00:00Z", type: "text" },
      { text: "Thanks", sender: "patient", timestamp: "2026-11-06T12:00:00Z", type: "text" },
    ],
  },
};

const listItem = (over: Partial<ListItemRow>): ListItemRow => ({
  id: "li1",
  patientId: patient.id,
  kind: "problem",
  text: "Knee osteoarthritis",
  codeSystem: null,
  code: null,
  codeDisplay: null,
  status: "active",
  startDate: null,
  endDate: null,
  note: "Told by Tamer's brother Rami Saleh",
  source: "clinician",
  recordedById: null,
  recordedByName: "Basil Tarek",
  createdAt: "2026-11-01T10:00:00Z",
  updatedAt: "2026-11-01T10:00:00Z",
  relation: null,
  reaction: null,
  severity: null,
  doseText: null,
  ...over,
});

const encounter: EncounterRow = {
  id: "e1",
  patientId: patient.id,
  class: "AMB",
  status: "finished",
  startAt: "2026-11-05T09:30:00Z",
  endAt: null,
  reasonText: "Follow-up for Tamer Nassif",
  missionId: null,
  videoCallSessionId: null,
  source: "clinician",
  recordedById: null,
  recordedByName: "Basil Tarek",
  note: "Seen with Rami Saleh",
  createdAt: "2026-11-05T09:30:00Z",
  updatedAt: "2026-11-05T09:30:00Z",
};

const observation: ObservationRow = {
  id: "o1",
  patientId: patient.id,
  encounterId: "e1",
  category: "vital_signs",
  codeSystem: "http://loinc.org",
  code: "8310-5",
  codeDisplay: null,
  text: "Body temperature",
  valueNum: 37.2,
  unit: "Cel",
  valueText: null,
  components: null,
  referenceRangeText: null,
  effectiveAt: "2026-11-05T09:30:00Z",
  status: "final",
  note: null,
  source: "clinician",
  recordedById: null,
  recordedByName: "Basil Tarek",
  createdAt: "2026-11-05T09:30:00Z",
  updatedAt: "2026-11-05T09:30:00Z",
};

function printed(mode: "full" | "anon"): string {
  const data = {
    ...buildExportPayload(rows, mode),
    listItems: [listItem({})],
    visits: { encounters: [encounter], observations: [observation] },
    mode,
  };
  const html = renderToStaticMarkup(
    React.createElement(ExportPatientChartView, { data, exportDateISO: "2026-12-13T10:00:00Z" }),
  );
  return html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
}

describe("printed chart", () => {
  test("Full prints staff, Telegram messages, the visit reason and note, list notes", () => {
    const text = printed("full");
    for (const s of ["Tamer Nassif", "Karim Haddad", "Selma Odeh", "Nadia Farouk", "Basil Tarek", "880011",
      "Hello, this is Tamer Nassif", "Follow-up for Tamer Nassif", "Seen with Rami Saleh", "Rami Saleh"]) {
      expect(text).toContain(s);
    }
  });

  test("Notes print the finished notes (not drafts); Full names the author", () => {
    const full = printed("full");
    expect(full).not.toContain("No notes");
    expect(full).toContain("SOAP note · Basil Tarek");
    expect(full).toContain("Attending physician: Karim Haddad");
    expect(full).toContain("Knee hurts on stairs");
    expect(full).not.toContain("Draft text not finished");
    const anon = printed("anon");
    expect(anon).toContain("SOAP note");
    expect(anon).toContain("Likely meniscus tear");
    expect(anon).not.toContain("Draft text not finished");
  });

  test("Anonymous prints no staff name, patient name or chat ID in any part", () => {
    const text = printed("anon");
    for (const s of [...STAFF_NAMES, "Tamer", "Nassif", "880011", "Irbid", "Sample Field Hospital", "004521"]) {
      expect(text).not.toContain(s);
    }
    expect(text).not.toContain("Prescribing Dr");
    expect(text).not.toContain("Triaged By");
    expect(text).not.toContain("Coordinator");
    expect(text).not.toContain("See you Thursday");
  });

  test("a note names its visit (date and kind) and the typed BMI sits beside the worked-out one", () => {
    for (const mode of ["full", "anon"] as const) {
      const text = printed(mode);
      // Q12: English shows the month by name too ("5 Nov 2026")
      expect(text).toMatch(/Visit: \d+ Nov 2026 · In person/);
      expect(text).toContain("BMI (typed): 24.9");
      expect(text).toContain("BMI (worked out): needs height and weight in one visit");
    }
    // The visit reason (free text) stays out of the note's visit line in both.
    expect(printed("full")).not.toMatch(/Visit: [^·]+· In person · Follow-up/);
  });

  test("Anonymous keeps clinical facts and a Telegram count", () => {
    const text = printed("anon");
    for (const s of ["T. N.", "1990", "Jordan", "Arabic", "Pain in the left knee", "Knee osteoarthritis",
      "Ibuprofen", "Paracetamol", "Body temperature", "37.2", "3 Telegram messages"]) {
      expect(text).toContain(s);
    }
  });

  test("a prescription tied to a printed visit prints inside it; others under Prescriptions (Q125)", () => {
    const tied = {
      id: "r2",
      rxOrderId: "RX-2",
      prescribingDr: "Selma Odeh",
      prescribedDate: new Date("2026-11-05T09:40:00Z"),
      encounterId: "e1",
      prescriptions: [{ medication: "Made-up amoxicillin 500 mg", dosage: "1 capsule", frequency: "three times a day" }],
    };
    for (const mode of ["full", "anon"] as const) {
      const data = {
        ...buildExportPayload({ ...rows, rxOrders: [...rows.rxOrders, tied] }, mode),
        listItems: [],
        visits: { encounters: [encounter], observations: [observation] },
        mode,
      };
      const html = renderToStaticMarkup(React.createElement(ExportPatientChartView, { data, exportDateISO: "2026-12-13T10:00:00Z" }));
      const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      const visitsPart = text.slice(text.indexOf("Visits, Vitals"), text.indexOf(" Notes "));
      const rxPart = text.slice(text.lastIndexOf(" Prescriptions "));
      expect(visitsPart).toContain("Made-up amoxicillin 500 mg — 1 capsule — three times a day");
      expect(visitsPart).not.toContain("Paracetamol");
      expect(rxPart).toContain("Paracetamol");
      expect(rxPart).not.toContain("amoxicillin");
      if (mode === "anon") {
        for (const s of [...STAFF_NAMES, "Tamer", "Nassif", "RX-1", "RX-2"]) expect(text).not.toContain(s);
      } else expect(visitsPart).toContain("Prescribing Dr: Selma Odeh");
    }
  });

  test("without the visits part, a tied prescription prints under Prescriptions", () => {
    const tied = { id: "r2", encounterId: "e1", prescriptions: [{ medication: "Made-up amoxicillin 500 mg" }] };
    const data = {
      ...buildExportPayload({ ...rows, rxOrders: [tied] }, "full"),
      listItems: [],
      visits: { encounters: [encounter], observations: [observation] },
      included: { sections: ["patient", "rxOrders"], fields: ["name"] },
      mode: "full" as const,
    };
    const text = renderToStaticMarkup(React.createElement(ExportPatientChartView, { data, exportDateISO: "2026-12-13T10:00:00Z" }))
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ");
    expect(text).toContain("Made-up amoxicillin 500 mg");
    expect(text).toMatch(/Visit: \d+ Nov 2026 · In person/);
  });
});
