// lib/patient/chartChanges.test.ts
// The chart change record's pure parts: what counts as a change (diffFields), how a request's
// sign-in names web or phone (staffVia), the actors, and the History's words
// (lib/patient/chartChangeText.ts). No database; the writes are in chartChanges.db.test.ts.
import { describe, expect, test } from "bun:test";
import {
  diffFields,
  IMPORT_ACTOR,
  patientActor,
  recordedValue,
  sameRecordedValue,
  staffActor,
  staffVia,
} from "./chartChanges";
import {
  actionText,
  actorText,
  fieldChangeText,
  fieldLabel,
  historyKey,
  newestActors,
  valueText,
} from "./chartChangeText";
import { diffPatientDetails, PATIENT_DETAIL_FIELDS } from "./patientDetails";
import { RECORDED_ITEM_FIELDS } from "@/lib/clinical/listItems";

const req = (headers: Record<string, string>) => new Request("http://localhost/api/x", { headers });

describe("diffFields", () => {
  test("only the fields that changed, in the order asked, with both values", () => {
    const before = { city: "Amman", phone: { countryCode: "+962", phoneNumber: "1" }, email: "a@x.test" };
    const after = { city: "Zarqa", phone: { countryCode: "+962", phoneNumber: "2" }, email: "a@x.test" };
    expect(diffFields(before, after, ["email", "phone", "city"])).toEqual([
      {
        field: "phone",
        before: { countryCode: "+962", phoneNumber: "1" },
        after: { countryCode: "+962", phoneNumber: "2" },
      },
      { field: "city", before: "Amman", after: "Zarqa" },
    ]);
  });

  test("nothing changed: no fields (so no row)", () => {
    const row = { city: "Amman", dob: new Date("1990-04-02T00:00:00Z"), phone: { a: 1, b: 2 } };
    expect(diffFields(row, { ...row, dob: new Date(row.dob), phone: { b: 2, a: 1 } }, ["city", "dob", "phone"])).toEqual([]);
  });

  test("dates are kept as ISO text and compared by time", () => {
    expect(
      diffFields({ dob: new Date("1990-04-02T00:00:00Z") }, { dob: new Date("1991-04-02T00:00:00Z") }, ["dob"]),
    ).toEqual([{ field: "dob", before: "1990-04-02T00:00:00.000Z", after: "1991-04-02T00:00:00.000Z" }]);
  });

  test("missing, null and empty text are the same; a create has every set field after null", () => {
    expect(diffFields({ note: null }, { note: "" }, ["note"])).toEqual([]);
    expect(diffFields({}, { note: null }, ["note"])).toEqual([]);
    expect(
      diffFields(null, { text: "Made-up latex", status: "active", reaction: null }, ["text", "status", "reaction"]),
    ).toEqual([
      { field: "text", before: null, after: "Made-up latex" },
      { field: "status", before: null, after: "active" },
    ]);
  });

  test("numbers and booleans compare by value", () => {
    expect(diffFields({ heightValue: 170, isPatient: true }, { heightValue: 170, isPatient: false }, ["heightValue", "isPatient"]))
      .toEqual([{ field: "isPatient", before: true, after: false }]);
    expect(sameRecordedValue(0, null)).toBe(false);
    expect(recordedValue(new Date("bad"))).toBeNull();
  });

  test("a date of birth compares by its calendar day and is kept as YYYY-MM-DD", () => {
    // The chart form re-sends the same day as UTC midnight; the seed stored another time.
    expect(
      diffPatientDetails({ dob: new Date("1999-05-14T09:30:00Z") }, { dob: new Date("1999-05-14T00:00:00Z") }),
    ).toEqual([]);
    expect(
      diffPatientDetails({ dob: new Date("1999-05-14T09:30:00Z") }, { dob: new Date("1999-05-15T00:00:00Z") }),
    ).toEqual([{ field: "dob", before: "1999-05-14", after: "1999-05-15" }]);
  });

  test("recorded fields never include ids, times or who recorded a row", () => {
    for (const f of ["id", "createdAt", "updatedAt", "recordedById", "recordedByName", "source", "patientId"]) {
      expect(RECORDED_ITEM_FIELDS as readonly string[]).not.toContain(f);
    }
    for (const f of ["id", "updatedAt", "status", "priority", "hospital", "careTeam", "dashboardNotes", "telegramChatId", "allergies"]) {
      expect(PATIENT_DETAIL_FIELDS as readonly string[]).not.toContain(f);
    }
    for (const f of ["firstName", "lastName", "dob", "phone", "email", "city", "country", "language", "occupation"]) {
      expect(PATIENT_DETAIL_FIELDS as readonly string[]).toContain(f);
    }
  });
});

describe("web or phone", () => {
  test("the web session cookie means web, also with a Bearer header beside it", () => {
    expect(staffVia(req({ cookie: "next-auth.session-token=abc" }))).toBe("web");
    expect(staffVia(req({ cookie: "x=1; __Secure-next-auth.session-token.0=abc" }))).toBe("web");
    expect(staffVia(req({ cookie: "next-auth.session-token=abc", authorization: "Bearer t" }))).toBe("web");
  });

  test("a Bearer token alone means the phone app (PowerSync uploads included)", () => {
    expect(staffVia(req({ authorization: "Bearer t" }))).toBe("phone");
    expect(staffVia(req({ authorization: "bearer t", cookie: "theme=dark" }))).toBe("phone");
  });

  test("neither (never reached by a signed-in route): web", () => {
    expect(staffVia(req({}))).toBe("web");
    expect(staffVia(req({ cookie: "next-auth.session-tokenx=1" }))).toBe("web");
  });

  test("actors", () => {
    expect(staffActor({ userId: "u1", firstName: "Omar", lastName: "Khalil" }, req({ authorization: "Bearer t" })))
      .toEqual({ actor: "staff", via: "phone", userId: "u1", name: "Omar Khalil" });
    // No name in the session: left out, so the write looks it up.
    expect(staffActor({ userId: "u1" }, req({ cookie: "next-auth.session-token=a" })))
      .toEqual({ actor: "staff", via: "web", userId: "u1" });
    expect(patientActor("portal")).toEqual({ actor: "patient", via: "portal", userId: null, name: null });
    expect(IMPORT_ACTOR).toEqual({ actor: "system", via: "import", userId: null, name: null });
    expect(Object.isFrozen(IMPORT_ACTOR)).toBe(true);
  });
});

describe("History words", () => {
  test("labels and values", () => {
    expect(fieldLabel("doseText")).toBe("Dose");
    expect(fieldLabel("somethingNew")).toBe("somethingNew");
    expect(valueText("city", null)).toBe("(empty)");
    expect(valueText("phone", { countryCode: "+962", phoneNumber: "790000111" })).toBe("+962 790000111");
    expect(valueText("status", "entered_in_error")).toBe("removed (entered in error)");
    expect(valueText("isPatient", false)).toBe("No");
    expect(valueText("dob", "1990-04-02")).toBe("April 2, 1990");
    expect(fieldChangeText({ field: "city", before: "Amman", after: "Zarqa" })).toBe("City: Amman → Zarqa");
    expect(actionText("remove")).toBe("Removed");
  });

  test("who: staff with name and role, the patient, an import", () => {
    expect(actorText({ actor: "staff", actorName: "Omar Khalil", roleWord: "Clinician", via: "web" }))
      .toBe("Omar Khalil (Clinician) · web");
    expect(actorText({ actor: "staff", actorName: null, roleWord: null, via: "phone" }))
      .toBe("A staff member · phone app");
    expect(actorText({ actor: "patient", actorName: null, roleWord: null, via: "portal" }))
      .toBe("The patient · patient portal");
    expect(actorText({ actor: "patient", actorName: null, roleWord: null, via: "web" }))
      .toBe("The patient (intake form)");
    expect(actorText({ actor: "system", actorName: null, roleWord: null, via: "import" }))
      .toBe("Import from another system");
  });

  test("the newest actor per item and for the details, from rows newest first", () => {
    const rows = [
      { target: "list_item", targetId: "i1", actor: "patient" as const },
      { target: "patient", targetId: null, actor: "staff" as const },
      { target: "list_item", targetId: "i1", actor: "staff" as const },
      { target: "patient", targetId: null, actor: "patient" as const },
    ];
    const newest = newestActors(rows);
    expect(newest.get("i1")).toBe("patient");
    expect(newest.get("patient")).toBe("staff");
    expect(historyKey({ target: "patient", targetId: null })).toBe("patient");
  });
});
