// apps/web/lib/portal/edits.test.ts
//
// What a patient may change in the portal (lib/portal/edits.ts): details, allergies and
// medicines, the allergy-removal request, and the care team's notice. Pure: no database.
import { describe, expect, test } from "bun:test";
import { NO_KNOWN_ALLERGIES, type ListItemRow } from "@firstline/shared/clinical";
import { CountriesList } from "@firstline/shared/constants";
import { PATIENT_LANGUAGES } from "@firstline/shared/org";
import {
  EDIT_NOTICE_EVERY_MIN,
  PATIENT_EDITABLE_DETAILS,
  PATIENT_TEXT_MAX,
  calendarDay,
  countryChoices,
  countryName,
  editNoticeText,
  mergePhone,
  noticeDue,
  parseDetailsUpdate,
  parseItemUpdate,
  parseNewItem,
  parsePortalPhone,
  patientInitials,
  patientMayChange,
  phoneFormStart,
  planItemChange,
  problemTexts,
  removalRequestClientId,
  removalRequestText,
  toPortalItem,
  type ItemFacts,
} from "./edits";

const long = "x".repeat(PATIENT_TEXT_MAX + 1);

describe("details", () => {
  test("only phone, email, city, country and work are the patient's to change", () => {
    expect([...PATIENT_EDITABLE_DETAILS]).toEqual(["phone", "email", "city", "country", "occupation"]);
  });

  test("a valid change, values tidied", () => {
    expect(
      parseDetailsUpdate({
        phone: "+962 79-123 4567",
        email: " rania@example.test ",
        city: "  Irbid   north ",
        country: "Jordan",
        occupation: "Teacher",
      }),
    ).toEqual({
      ok: true,
      value: {
        phone: { countryCode: "+962", phoneNumber: "791234567" },
        email: "rania@example.test",
        city: "Irbid north",
        country: "Jordan",
        occupation: "Teacher",
      },
    });
  });

  test("an empty text clears a field", () => {
    expect(parseDetailsUpdate({ phone: "", email: "", city: " ", country: "", occupation: "" })).toEqual({
      ok: true,
      value: { phone: null, email: null, city: null, country: null, occupation: null },
    });
  });

  test("name, date of birth, language and unknown fields go through the care team", () => {
    const r = parseDetailsUpdate({ firstName: "X", dob: "2000-01-01", language: "French", city: "Amman", mrn: 1 });
    expect(r).toEqual({
      ok: false,
      problems: { firstName: "askCareTeamField", dob: "askCareTeamField", language: "askCareTeamField", mrn: "askCareTeamField" },
    });
  });

  test("an empty body or a non-object is refused", () => {
    expect(parseDetailsUpdate({}).ok).toBe(false);
    expect(parseDetailsUpdate(null).ok).toBe(false);
    expect(parseDetailsUpdate([]).ok).toBe(false);
    expect(parseDetailsUpdate("city").ok).toBe(false);
  });

  test("each field's own problem", () => {
    expect(parseDetailsUpdate({ phone: "12345" })).toEqual({ ok: false, problems: { phone: "errorPhone" } });
    expect(parseDetailsUpdate({ email: "not-an-address" })).toEqual({ ok: false, problems: { email: "errorEmail" } });
    expect(parseDetailsUpdate({ country: "Atlantis" })).toEqual({ ok: false, problems: { country: "errorCountry" } });
    expect(parseDetailsUpdate({ city: long })).toEqual({ ok: false, problems: { city: "errorTooLong" } });
    expect(parseDetailsUpdate({ occupation: 7 })).toEqual({ ok: false, problems: { occupation: "errorTooLong" } });
    expect(parseDetailsUpdate({ phone: { countryCode: "+962", phoneNumber: "791234567" } })).toEqual({
      ok: false,
      problems: { phone: "errorPhone" },
    });
  });

  test("countries: the staff form's list only, shown in the patient's language", () => {
    for (const c of CountriesList as string[]) expect(parseDetailsUpdate({ country: c }).ok).toBe(true);
    expect(parseDetailsUpdate({ country: "jordan" }).ok).toBe(false);
    expect(countryName("Jordan", "Arabic")).toBe("الأردن");
    expect(countryName("Jordan", "English")).toBe("Jordan");
    expect(countryName("Somewhere else", "French")).toBe("Somewhere else");
    for (const language of PATIENT_LANGUAGES) {
      const choices = countryChoices(language);
      expect(choices.map((c) => c.value)).toEqual(CountriesList as string[]);
      expect(choices.every((c) => c.label.length > 0)).toBe(true);
    }
  });
});

describe("phone numbers", () => {
  test("a code of the staff form's list, then 6 to 10 digits", () => {
    expect(parsePortalPhone("+970 599 123 456")).toEqual({ countryCode: "+970", phoneNumber: "599123456" });
    expect(parsePortalPhone("+20 (10) 1234-5678")).toEqual({ countryCode: "+20", phoneNumber: "1012345678" });
    expect(parsePortalPhone("+1 555.123.4567")).toEqual({ countryCode: "+1", phoneNumber: "5551234567" });
    // Arabic-Indic and Persian digits are read as Western ones.
    expect(parsePortalPhone("+٩٦٢ ٧٩١٢٣٤٥٦٧")).toEqual({ countryCode: "+962", phoneNumber: "791234567" });
    expect(parsePortalPhone("+۹۳ ۷۰۱۲۳۴۵۶۷")).toEqual({ countryCode: "+93", phoneNumber: "701234567" });
  });

  test("refused: no code, an unknown code, letters, too short or too long", () => {
    for (const bad of ["0791234567", "+44 7911123456", "+962 79abc4567", "+962 12345", "+962 12345678901", "+962", ""]) {
      expect(parsePortalPhone(bad)).toBeNull();
    }
  });

  test("the stored object keeps its other keys; null clears it", () => {
    const stored = { countryCode: "+972", phoneNumber: "501234567", telegramChatId: "123" };
    expect(mergePhone(stored, { countryCode: "+962", phoneNumber: "791234567" })).toEqual({
      countryCode: "+962",
      phoneNumber: "791234567",
      telegramChatId: "123",
    });
    // Stored as JSON text (older phone uploads), or nothing at all.
    expect(mergePhone(JSON.stringify(stored), { countryCode: "+1", phoneNumber: "5551234567" })).toEqual({
      countryCode: "+1",
      phoneNumber: "5551234567",
      telegramChatId: "123",
    });
    expect(mergePhone(null, { countryCode: "+1", phoneNumber: "5551234567" })).toEqual({
      countryCode: "+1",
      phoneNumber: "5551234567",
    });
    expect(mergePhone(stored, null)).toBeNull();
  });

  test("the form starts from what Me shows", () => {
    expect(phoneFormStart("+962 791234567")).toEqual({ code: "+962", number: "791234567" });
    expect(phoneFormStart(null)).toEqual({ code: "+972", number: "" });
    expect(phoneFormStart("0791234567")).toEqual({ code: "+972", number: "0791234567" });
    expect(phoneFormStart("+961 12")).toEqual({ code: "+961", number: "12" });
  });
});

describe("allergies and medicines: adding", () => {
  test("an allergy with its reaction, a medicine with its dose", () => {
    expect(parseNewItem({ kind: "allergy", text: " Penicillin ", reaction: "Rash" })).toEqual({
      ok: true,
      value: { kind: "allergy", text: "Penicillin", reaction: "Rash", status: "active" },
    });
    expect(parseNewItem({ kind: "medication", text: "Metformin", doseText: "500 mg twice a day" })).toEqual({
      ok: true,
      value: { kind: "medication", text: "Metformin", doseText: "500 mg twice a day", status: "active" },
    });
    expect(parseNewItem({ kind: "medication", text: "Aspirin", doseText: "" })).toEqual({
      ok: true,
      value: { kind: "medication", text: "Aspirin", status: "active" },
    });
  });

  test("only allergies and medicines; no id, source or status from the browser", () => {
    for (const kind of ["problem", "surgery", "family_history", undefined]) {
      expect(parseNewItem({ kind, text: "x" }).ok).toBe(false);
    }
    expect(parseNewItem({ kind: "allergy", text: "x", id: crypto.randomUUID() })).toEqual({
      ok: false,
      problems: { id: "errorNotAllowed" },
    });
    expect(parseNewItem({ kind: "allergy", text: "x", source: "clinician" }).ok).toBe(false);
    expect(parseNewItem({ kind: "allergy", text: "x", status: "inactive" }).ok).toBe(false);
  });

  test("a reaction only on an allergy, a dose only on a medicine; a name is needed", () => {
    expect(parseNewItem({ kind: "medication", text: "x", reaction: "Rash" })).toEqual({
      ok: false,
      problems: { reaction: "errorNotAllowed" },
    });
    expect(parseNewItem({ kind: "allergy", text: "x", doseText: "1 a day" })).toEqual({
      ok: false,
      problems: { doseText: "errorNotAllowed" },
    });
    expect(parseNewItem({ kind: "allergy", text: "  " })).toEqual({ ok: false, problems: { text: "errorName" } });
    expect(parseNewItem({ kind: "allergy" })).toEqual({ ok: false, problems: { text: "errorName" } });
    expect(parseNewItem({ kind: "allergy", text: long })).toEqual({ ok: false, problems: { text: "errorTooLong" } });
  });
});

const row = (over: Partial<ItemFacts> = {}): ItemFacts => ({
  id: "6f1f0b0e-1111-4222-8333-944455556666",
  kind: "allergy",
  status: "active",
  text: "Penicillin",
  code: null,
  codeSystem: null,
  ...over,
});

describe("allergies and medicines: changing", () => {
  const today = "2026-12-23";

  test("the body: some of name, reaction, dose; a status change alone", () => {
    expect(parseItemUpdate({ text: "Amoxicillin", reaction: "" })).toEqual({
      ok: true,
      value: { text: "Amoxicillin", reaction: null },
    });
    expect(parseItemUpdate({ status: "inactive" })).toEqual({ ok: true, value: { status: "inactive" } });
    expect(parseItemUpdate({ status: "inactive", text: "x" }).ok).toBe(false);
    expect(parseItemUpdate({ status: "entered_in_error" }).ok).toBe(false);
    expect(parseItemUpdate({ status: "active" }).ok).toBe(false);
    expect(parseItemUpdate({}).ok).toBe(false);
    expect(parseItemUpdate({ kind: "medication" }).ok).toBe(false);
    expect(parseItemUpdate({ note: "x" }).ok).toBe(false);
    expect(parseItemUpdate({ text: "" })).toEqual({ ok: false, problems: { text: "errorName" } });
  });

  test("edit the name and reaction of an allergy, the name and dose of a medicine", () => {
    expect(planItemChange(row(), { text: "Amoxicillin", reaction: "Hives" }, today)).toEqual({
      kind: "apply",
      changes: { text: "Amoxicillin", reaction: "Hives" },
    });
    expect(planItemChange(row({ kind: "medication", text: "Metformin" }), { doseText: "1000 mg" }, today)).toEqual({
      kind: "apply",
      changes: { doseText: "1000 mg" },
    });
  });

  test("a dose on an allergy or a reaction on a medicine is refused", () => {
    expect(planItemChange(row(), { doseText: "1" }, today)).toEqual({ kind: "refused", problems: { doseText: "errorNotAllowed" } });
    expect(planItemChange(row({ kind: "medication" }), { reaction: "x" }, today)).toEqual({
      kind: "refused",
      problems: { reaction: "errorNotAllowed" },
    });
  });

  test("stopping a medicine marks it inactive and ends it today", () => {
    expect(planItemChange(row({ kind: "medication" }), { status: "inactive" }, today)).toEqual({
      kind: "apply",
      changes: { status: "inactive", endDate: today },
    });
  });

  test("removing an allergy becomes a request to the care team; nothing is applied", () => {
    expect(planItemChange(row(), { status: "inactive" }, today)).toEqual({ kind: "removal_request" });
  });

  test("problems, other kinds, inactive or removed items and 'no known allergies' stay read only", () => {
    const nka = row({ text: NO_KNOWN_ALLERGIES.text, code: NO_KNOWN_ALLERGIES.code, codeSystem: NO_KNOWN_ALLERGIES.codeSystem });
    for (const r of [
      row({ kind: "problem" }),
      row({ kind: "surgery" }),
      row({ kind: "family_history" }),
      row({ status: "inactive" }),
      row({ status: "entered_in_error" }),
      row({ kind: "medication", status: "inactive" }),
      nka,
    ]) {
      expect(patientMayChange(r)).toBe(false);
      expect(planItemChange(r, { text: "x" }, today)).toEqual({ kind: "not_found" });
      expect(planItemChange(r, { status: "inactive" }, today)).toEqual({ kind: "not_found" });
    }
    // No row: another patient's or an unknown id, the same answer.
    expect(planItemChange(null, { text: "x" }, today)).toEqual({ kind: "not_found" });
    expect(patientMayChange(row())).toBe(true);
    expect(patientMayChange(row({ kind: "medication" }))).toBe(true);
  });

  test("the request's message, in the patient's language, names the allergy", () => {
    expect(removalRequestText("Penicillin", "English")).toBe("I'm not allergic to Penicillin any more.");
    expect(removalRequestText("Penicillin", "French")).toBe("Je ne suis plus allergique à Penicillin.");
    for (const language of PATIENT_LANGUAGES) {
      const text = removalRequestText("Penicillin", language);
      expect(text).toContain("Penicillin");
      expect(text).not.toContain("{");
    }
  });

  test("one request per allergy per day: the same client id for a retry, a new one tomorrow", () => {
    const id = row().id;
    const morning = removalRequestClientId(id, new Date("2026-12-23T08:00:00Z"));
    expect(removalRequestClientId(id, new Date("2026-12-23T20:00:00Z"))).toBe(morning);
    expect(removalRequestClientId(id, new Date("2026-12-24T08:00:00Z"))).not.toBe(morning);
    expect(removalRequestClientId(crypto.randomUUID(), new Date("2026-12-23T08:00:00Z"))).not.toBe(morning);
    // The message store's client-id rule: 8-64 letters, digits, - and _.
    expect(morning).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(calendarDay(new Date("2026-12-23T23:59:59Z"))).toBe("2026-12-23");
  });
});

describe("answers", () => {
  const listRow = (over: Partial<ListItemRow>): ListItemRow => ({
    id: "6f1f0b0e-1111-4222-8333-944455556666",
    patientId: "7f1f0b0e-1111-4222-8333-944455556666",
    kind: "medication",
    text: "Metformin",
    codeSystem: null,
    code: null,
    codeDisplay: null,
    status: "active",
    startDate: null,
    endDate: null,
    note: "staff note",
    source: "patient",
    recordedById: null,
    recordedByName: null,
    createdAt: "2026-12-23T10:00:00.000Z",
    updatedAt: "2026-12-23T10:05:00.000Z",
    relation: null,
    reaction: null,
    severity: null,
    doseText: " 500 mg ",
    ...over,
  });

  test("a changed row as My health shows it, any status, never the note", () => {
    const item = toPortalItem(listRow({ status: "inactive" }), "English");
    expect(item).toEqual({
      id: "6f1f0b0e-1111-4222-8333-944455556666",
      kind: "medication",
      text: "Metformin",
      reaction: null,
      doseText: "500 mg",
      status: "inactive",
      fromPatient: true,
      updatedAt: "2026-12-23T10:05:00.000Z",
    });
    expect(JSON.stringify(item)).not.toContain("staff note");
    expect(toPortalItem(listRow({ kind: "allergy", reaction: "Rash", source: "clinician" }), "English")).toMatchObject({
      reaction: "Rash",
      doseText: null,
      fromPatient: false,
    });
  });

  test("problems are sent back in the patient's language", () => {
    expect(problemTexts("me", { phone: "errorPhone" }, "English").phone).toContain("country code");
    expect(problemTexts("health", { text: "errorName" }, "Spanish")).toEqual({ text: "Escriba un nombre, por favor." });
  });
});

describe("telling the care team", () => {
  test("initials and the part changed, never a value", () => {
    expect(editNoticeText(patientInitials("Rania", "Haddad"), "allergies")).toBe("RH updated their allergies in the portal");
    expect(editNoticeText(patientInitials("رانيا", null), "details")).toBe("ر updated their details in the portal");
    expect(patientInitials(null, " ")).toBe("A patient");
    expect(patientInitials("élise", "o'neil")).toBe("ÉO");
  });

  test("once per patient per 10 minutes of edits", () => {
    const now = new Date("2026-12-23T10:00:00Z");
    expect(EDIT_NOTICE_EVERY_MIN).toBe(10);
    expect(noticeDue(null, now)).toBe(true);
    expect(noticeDue(new Date("2026-12-23T09:51:00Z"), now)).toBe(false);
    expect(noticeDue(new Date("2026-12-23T09:50:00Z"), now)).toBe(true);
    expect(noticeDue(new Date("2026-12-23T10:00:00Z"), now)).toBe(false);
  });
});
