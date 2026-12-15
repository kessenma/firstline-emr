// apps/web/lib/intakeFormView.test.ts
import { expect, test } from "bun:test";
import { intakeFormPatientView } from "./intakeFormView";

const record = {
  id: "11111111-1111-4111-8111-111111111111",
  firstName: "Testa",
  lastName: "Example",
  hasSubmittedInfo: true,
  telegramChatId: "900000001",
  dashboardNotes: "a note staff wrote",
  diagnosis: "set by staff",
  priority: "Urgent",
  careTeam: [{ id: "someone" }],
  phone: { countryCode: "+000", phoneNumber: "5550100" },
};

test("returns only what the form shows", () => {
  expect(intakeFormPatientView(record)).toEqual({
    id: record.id,
    firstName: "Testa",
    lastName: "Example",
    hasSubmittedInfo: true,
  });
});

test("a record with nothing filled in yet", () => {
  expect(
    intakeFormPatientView({ id: record.id, firstName: null, hasSubmittedInfo: null }),
  ).toEqual({ id: record.id, firstName: null, lastName: null, hasSubmittedInfo: false });
});
