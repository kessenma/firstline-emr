// On the patient prescription page a value a clinician typed stays one left-to-right run.
//
// The page reads right to left in Arabic, Farsi, Urdu and Pashto. In such a line the browser
// moves a leading number behind what follows it: "40 mg" showed as "mg 40", "3 times daily" as
// "times daily 3". Each value now sits in its own <bdi dir="ltr">.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Table } from "@/components/ui/Table/Table";
import { Languages } from "@firstline/shared/constants";
import { getPatientRxTranslator, isRtlLanguage } from "@firstline/shared/medications";
import { ClinicalValue, patientPrescriptionColumns } from "./ClinicalValue";
import { prescriptionColumns } from "./prescriptionTable";

const lines = [
  { diagnosis: "DVT prophylaxis", medication: "Enoxaparin", dosage: "40 mg", frequency: "Once daily" },
  { diagnosis: "2 cm wound, left leg", medication: "Amoxicillin 500 mg", dosage: "2 tablets", frequency: "3 times daily" },
  { diagnosis: "", medication: "Paracetamol", dosage: "1 g", frequency: "Every 6 hours" },
];

const RIGHT_TO_LEFT = [Languages.ARABIC, Languages.FARSI, Languages.URDU, Languages.PASHTO];

/** The table as the patient page draws it, inside a card that reads in the language's direction. */
function patientTable(language: Languages): string {
  const t = getPatientRxTranslator(language);
  const columns = patientPrescriptionColumns({
    medication: t("medication"),
    dosage: t("dosage"),
    frequency: t("frequency"),
    diagnosis: t("diagnosis"),
  });
  return renderToStaticMarkup(
    React.createElement(
      "div",
      { dir: isRtlLanguage(language) ? "rtl" : "ltr" },
      React.createElement(Table, { data: lines, columns }),
    ),
  );
}

/** The inside of every body cell, in reading order of the source. */
function cells(html: string): string[] {
  const body = html.slice(html.indexOf("<tbody"));
  return [...body.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((m) => m[1]);
}

describe("a clinical value on the patient prescription page", () => {
  test("is one left-to-right element", () => {
    expect(renderToStaticMarkup(React.createElement(ClinicalValue, null, "40 mg"))).toBe('<bdi dir="ltr">40 mg</bdi>');
  });

  test("in Arabic, each dose, drug, frequency and diagnosis sits whole in such an element", () => {
    const html = patientTable(Languages.ARABIC);
    expect(html.startsWith('<div dir="rtl">')).toBe(true);
    expect(cells(html)).toEqual([
      '<bdi dir="ltr">Enoxaparin</bdi>',
      '<bdi dir="ltr">40 mg</bdi>',
      '<bdi dir="ltr">Once daily</bdi>',
      '<bdi dir="ltr">DVT prophylaxis</bdi>',
      '<bdi dir="ltr">Amoxicillin 500 mg</bdi>',
      '<bdi dir="ltr">2 tablets</bdi>',
      '<bdi dir="ltr">3 times daily</bdi>',
      '<bdi dir="ltr">2 cm wound, left leg</bdi>',
      '<bdi dir="ltr">Paracetamol</bdi>',
      '<bdi dir="ltr">1 g</bdi>',
      '<bdi dir="ltr">Every 6 hours</bdi>',
      "", // a line without a diagnosis keeps an empty cell
    ]);
  });

  test("the same holds in every right-to-left language", () => {
    for (const language of RIGHT_TO_LEFT) {
      expect(isRtlLanguage(language)).toBe(true);
      const html = patientTable(language);
      expect(html).toContain('<bdi dir="ltr">40 mg</bdi>');
      expect(html).toContain('<bdi dir="ltr">Amoxicillin 500 mg</bdi>');
      expect(html).not.toMatch(/<td[^>]*>40 mg<\/td>/);
    }
  });

  test("a left-to-right language gets the same table with only the wrapper added", () => {
    for (const language of [Languages.ENGLISH, Languages.SPANISH, Languages.FRENCH, Languages.TURKISH]) {
      const t = getPatientRxTranslator(language);
      const headers = {
        medication: t("medication"),
        dosage: t("dosage"),
        frequency: t("frequency"),
        diagnosis: t("diagnosis"),
      };
      // On the languages branch the shared table wraps its own cells (the pharmacy page's
      // wrappers, test below); the patient page replaces them with its own. So compare with
      // the table as main draws it: the same columns without a render function.
      const plain = prescriptionColumns(headers).map((column) => ({ ...column, render: undefined }));
      const before = renderToStaticMarkup(
        React.createElement("div", { dir: "ltr" }, React.createElement(Table, { data: lines, columns: plain })),
      );
      const unwrapped = patientTable(language).replaceAll('<bdi dir="ltr">', "").replaceAll("</bdi>", "");
      expect(unwrapped).toBe(before);
    }
  });

  test("the pharmacy page's columns keep the languages branch's wrappers", () => {
    // main: no render function here. The languages branch holds the drug and the dose in
    // <Clinical> and typed text in <bdi> (docs/features/languages, contract.md D10).
    const html = renderToStaticMarkup(
      React.createElement("div", { dir: "ltr" }, React.createElement(Table, { data: lines, columns: prescriptionColumns() })),
    );
    expect(cells(html).slice(0, 4)).toEqual([
      '<bdi translate="no" dir="ltr">Enoxaparin</bdi>',
      '<bdi translate="no" dir="ltr">40 mg</bdi>',
      "<bdi>Once daily</bdi>",
      "<bdi>DVT prophylaxis</bdi>",
    ]);
  });

  test("the patient page draws its table and its three dates through it", () => {
    const source = readFileSync(join(import.meta.dir, "PatientRxView.tsx"), "utf8");
    expect(source).toContain("patientPrescriptionColumns(");
    expect(source).not.toMatch(/\bprescriptionColumns\(/);
    for (const date of ["patientDob", "prescribedDate", "validTill"]) {
      const line = source.split("\n").find((l) => l.includes("<p>") && l.includes(date)) ?? "";
      expect(line).toContain("<ClinicalValue>");
    }
  });
});
