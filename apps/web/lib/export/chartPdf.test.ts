import { describe, expect, test } from "bun:test";
import { buildExportPayload } from "./chartPdf";

// Made-up staff and patient. Every staff name and identifier the rows carry is listed here so the
// Anonymous payload can be searched for all of them.
const STAFF = ["Nadia Farouk", "Karim Haddad", "Selma Odeh", "Basil Tarek", "Laith Pharmacist"];
const STAFF_IDS = ["7f000000-0000-4000-8000-000000000001", "7f000000-0000-4000-8000-000000000002"];

const patient = {
  id: "1a000000-0000-4000-8000-000000000001",
  firstName: "Tamer",
  lastName: "Nassif",
  mrn: 4521,
  email: "tamer@example.test",
  phone: { countryCode: "+962", phoneNumber: "790001111" },
  telegramChatId: "880011",
  telegramAccessHash: "hash-1",
  dob: new Date("1990-04-12T00:00:00Z"),
  city: "Irbid",
  hospital: "Sample Field Hospital",
  country: "Jordan",
  language: "Arabic",
  chiefComplaint: "Pain in the left knee",
  occupation: "Teacher",
  triagedBy: { firstName: "Nadia", lastName: "Farouk", email: "nadia@example.test" },
  careTeam: [{ userId: STAFF_IDS[0], firstName: "Karim", lastName: "Haddad", role: "surgeon", isLead: true }],
  coordinatorId: STAFF_IDS[1],
  createdById: STAFF_IDS[1],
  dashboardNotes: "Call Tamer back on Sunday",
  createdAt: new Date("2026-11-01T10:00:00Z"),
  updatedAt: new Date("2026-11-02T10:00:00Z"),
};

const medOrder = {
  id: "2b000000-0000-4000-8000-000000000001",
  prescribingDr: "Karim Haddad",
  drEmail: "karim@example.test",
  drId: STAFF_IDS[0],
  doctorSpecialty: "Trauma",
  patientName: "Tamer Nassif",
  patientPhone: "790001111",
  patientCity: "Irbid",
  orderDate: new Date("2026-11-03T08:00:00Z"),
  medications: [{ medication: "Ibuprofen", dosage: "400 mg", frequency: "3x daily", diagnosis: "Knee pain" }],
};

const rxOrder = {
  id: "3c000000-0000-4000-8000-000000000001",
  rxOrderId: "RX-1",
  prescribingDr: "Selma Odeh",
  drEmail: "selma@example.test",
  drId: STAFF_IDS[0],
  city: "Irbid",
  prescribedDate: new Date("2026-11-04T08:00:00Z"),
  validTill: new Date("2026-12-04T08:00:00Z"),
  rxDispenserName: "Laith Pharmacist",
  rxDispenserContact: "0790002222",
  partialRxNotes: "Gave half to Tamer",
  patientRxUrl: "https://example.test/rx/1",
  pharmacyQrCode: "qr",
  pharmacyQrUrl: "https://example.test/rx/1/pharmacy",
  prescriptions: [{ medication: "Paracetamol", dosage: "1 g", frequency: "as needed", diagnosis: "Pain" }],
};

const note = {
  id: "4d000000-0000-4000-8000-000000000001",
  patientId: patient.id,
  email: "tamer@example.test",
  noteType: "blank",
  date: new Date("2026-11-05T09:00:00Z"),
  authorName: "Basil Tarek",
  authorId: STAFF_IDS[0],
  attendingPhysicianName: "Karim Haddad",
  attendingPhysicianId: STAFF_IDS[0],
  lastEditorId: STAFF_IDS[1],
  lastEditorName: "Selma Odeh",
  content: { noteField: "Knee swelling is down." },
  draft: false,
  createdAt: new Date("2026-11-05T09:00:00Z"),
  updatedAt: new Date("2026-11-05T09:00:00Z"),
};

const thread = {
  chatId: "880011",
  messages: [
    { text: "Hello, this is Tamer Nassif", sender: "patient", timestamp: "2026-11-06T10:00:00Z", type: "text" },
    { text: "Thanks Tamer, see you Thursday", sender: "Nadia Farouk", timestamp: "2026-11-06T11:00:00Z", type: "text" },
    { text: "", sender: "patient", timestamp: "2026-11-06T12:00:00Z", type: "image", mediaUrl: "https://example.test/p.jpg" },
  ],
};

const rows = { patient, medOrders: [medOrder], rxOrders: [rxOrder], notes: [note], telegramThread: thread };

const procedureNote = {
  ...note,
  id: "4d000000-0000-4000-8000-000000000002",
  noteType: "procedure",
  authorName: "Selma Odeh",
  attendingPhysicianName: "Selma Odeh",
  content: {
    attendingPhysician: "Selma Odeh",
    procedureName: "Knee arthroscopy",
    diagnosis: "Meniscus tear",
    notes: "No complications.",
    plan: "Physio in 2 weeks.",
  },
};
const draftNote = {
  ...note,
  id: "4d000000-0000-4000-8000-000000000003",
  draft: true,
  content: { noteField: "Unfinished thought" },
};
const transcript = {
  ...note,
  id: "4d000000-0000-4000-8000-000000000004",
  noteType: "patient_call",
  content: { segments: [{ speaker: "patient", text: "The knee is better", startMs: 0, endMs: 1000 }] },
};

describe("chart PDF notes", () => {
  const withNotes = { ...rows, notes: [procedureNote, draftNote, note, transcript] };

  test("finished notes only, in the order loaded, with their text", () => {
    const full = buildExportPayload(withNotes, "full");
    expect(full.notes.map((n) => n.id)).toEqual([procedureNote.id, note.id, transcript.id]);
    expect(JSON.stringify(full.notes)).not.toContain("Unfinished thought");
    expect(full.notes[0].title).toBe("Procedure note");
    expect(full.notes[0].sections.map((s) => s.heading)).toEqual([
      "Procedure", "Attending physician", "Diagnosis", "Notes", "Plan",
    ]);
    expect(full.notes[1].sections).toEqual([{ heading: "Note", text: "Knee swelling is down." }]);
    expect(full.notes[2].notice).toContain("Machine transcript");
    expect(full.notes[2].sections.at(-1)?.text).toContain("Patient: The knee is better");
  });

  test("Full names the author, and the attending physician when it's someone else", () => {
    const full = buildExportPayload(withNotes, "full");
    expect(full.notes[0]).toMatchObject({ author: "Selma Odeh", attending: null });
    expect(full.notes[1]).toMatchObject({ author: "Basil Tarek", attending: "Karim Haddad" });
  });

  test("Anonymous keeps the note text and leaves out who wrote it", () => {
    const anon = buildExportPayload(withNotes, "anon");
    const text = JSON.stringify(anon.notes);
    for (const name of STAFF) expect(text).not.toContain(name);
    expect(anon.notes.every((n) => n.author === null && n.attending === null)).toBe(true);
    expect(anon.notes[0].sections.map((s) => s.heading)).toEqual(["Procedure", "Diagnosis", "Notes", "Plan"]);
    expect(text).toContain("Knee swelling is down.");
    expect(text).toContain("Knee arthroscopy");
    // The raw row (patient email, staff ids, editors) never reaches the payload.
    expect(text).not.toContain("example.test");
    for (const id of STAFF_IDS) expect(text).not.toContain(id);
  });
});

describe("chart PDF payload", () => {
  test("Full keeps names, staff and Telegram messages", () => {
    const full = buildExportPayload(rows, "full");
    expect(full.patient.firstName).toBe("Tamer");
    expect(full.patient.triagedBy.lastName).toBe("Farouk");
    expect(full.medOrders[0].prescribingDr).toBe("Karim Haddad");
    expect(full.rxOrders[0].prescribingDr).toBe("Selma Odeh");
    expect(full.telegram?.chatId).toBe("880011");
    expect(full.telegram?.messageCount).toBe(3);
    expect(full.telegram?.messages.map((m) => m.text)[0]).toBe("Hello, this is Tamer Nassif");
    expect(full.notes[0].author).toBe("Basil Tarek");
  });

  test("Anonymous leaves out every staff name, the patient's name and the chat ID", () => {
    const anon = buildExportPayload(rows, "anon");
    const text = JSON.stringify(anon);
    for (const name of STAFF) {
      expect(text).not.toContain(name);
      for (const part of name.split(" ")) expect(text).not.toContain(part);
    }
    for (const id of STAFF_IDS) expect(text).not.toContain(id);
    for (const s of ["Tamer", "Nassif", "880011", "790001111", "example.test", "Irbid", "Sample Field Hospital", "4521"]) {
      expect(text).not.toContain(s);
    }
    expect(anon.patient.firstName).toBe("T.");
    expect(anon.patient.lastName).toBe("N.");
    expect(anon.patient.birthYear).toBe(1990);
    expect(anon.patient.careTeam).toEqual([]);
  });

  test("Anonymous keeps a Telegram count only", () => {
    const anon = buildExportPayload(rows, "anon");
    expect(anon.telegram).toEqual({ chatId: null, messageCount: 3, messages: [] });
    expect(buildExportPayload({ ...rows, telegramThread: null }, "anon").telegram).toBeNull();
  });

  test("Anonymous keeps what the docs list: clinical facts, country, language, medicines", () => {
    const anon = buildExportPayload(rows, "anon");
    expect(anon.patient.country).toBe("Jordan");
    expect(anon.patient.language).toBe("Arabic");
    expect(anon.patient.chiefComplaint).toBe("Pain in the left knee");
    expect(anon.patient.occupation).toBe("Teacher");
    expect(anon.medOrders[0].medications[0]).toMatchObject({ medication: "Ibuprofen", dosage: "400 mg", diagnosis: "Knee pain" });
    expect(anon.medOrders[0].orderDate).toBe("2026-11-03T08:00:00.000Z");
    expect(anon.rxOrders[0].prescriptions[0].medication).toBe("Paracetamol");
    expect(anon.rxOrders[0].validTill).toBe("2026-12-04T08:00:00.000Z");
  });
});
