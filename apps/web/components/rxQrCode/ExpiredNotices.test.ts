// The notices a patient and a pharmacist see on a prescription past its valid-till date (Q17).
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Languages } from "@firstline/shared/constants";
import { getPatientRxTranslator, PRESCRIPTION_EXPIRED_MESSAGE } from "@firstline/shared/medications";
import { PatientExpiredNotice, PharmacyExpiredNotice } from "./ExpiredNotices";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("the patient's expired notice", () => {
  test("says plainly that the prescription has expired and whom to ask", () => {
    const html = renderToStaticMarkup(
      React.createElement(PatientExpiredNotice, { t: getPatientRxTranslator(Languages.ENGLISH) }),
    );
    expect(text(html)).toBe(
      "This prescription has expired If you still need this medication, please contact your doctor.",
    );
    expect(html).toContain('role="status"');
  });

  test("in Arabic the English title keeps its own direction, the sentence under it is Arabic", () => {
    const html = renderToStaticMarkup(
      React.createElement(PatientExpiredNotice, { t: getPatientRxTranslator(Languages.ARABIC) }),
    );
    expect(html).toContain('dir="auto"');
    expect(text(html)).toBe(
      "This prescription has expired إذا كنت لا تزال بحاجة إلى هذا الدواء، يرجى الاتصال بطبيبك.",
    );
  });
});

describe("the pharmacist's expired notice", () => {
  test("says not to dispense it, with the valid-till date", () => {
    const html = renderToStaticMarkup(
      React.createElement(PharmacyExpiredNotice, { validTillText: "1/10/2027" }),
    );
    expect(text(html)).toBe(`Expired (valid till 1/10/2027) ${PRESCRIPTION_EXPIRED_MESSAGE}`);
    expect(html).toContain('role="status"');
  });
});
