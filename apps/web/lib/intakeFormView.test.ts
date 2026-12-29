// apps/web/lib/intakeFormView.test.ts
import { expect, test } from "bun:test";
import { intakeFormAlreadySent, intakeFormPatientView } from "./intakeFormView";

test("a form counts as sent once its link is used or the details are in", () => {
  expect(intakeFormAlreadySent({ tokenSubmitted: false, hasSubmittedInfo: false })).toBe(false);
  expect(intakeFormAlreadySent({ tokenSubmitted: null, hasSubmittedInfo: null })).toBe(false);
  expect(intakeFormAlreadySent({})).toBe(false);
  expect(intakeFormAlreadySent({ tokenSubmitted: true, hasSubmittedInfo: false })).toBe(true);
  expect(intakeFormAlreadySent({ tokenSubmitted: false, hasSubmittedInfo: true })).toBe(true);
});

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
  monthNames: "ar-levant",
};

test("returns only what the form shows", () => {
  expect(intakeFormPatientView(record)).toEqual({
    id: record.id,
    firstName: "Testa",
    lastName: "Example",
    hasSubmittedInfo: true,
    monthNames: "ar-levant",
  });
});

test("a record with nothing filled in yet", () => {
  expect(
    intakeFormPatientView({ id: record.id, firstName: null, hasSubmittedInfo: null }),
  ).toEqual({ id: record.id, firstName: null, lastName: null, hasSubmittedInfo: false, monthNames: null });
});

test("month names the form doesn't know are sent as the default (null)", () => {
  expect(intakeFormPatientView({ id: record.id, monthNames: "xx" }).monthNames).toBeNull();
});
