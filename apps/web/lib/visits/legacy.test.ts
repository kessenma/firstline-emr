import { describe, expect, test } from "bun:test";
import { LEGACY_VISIT_COLUMNS, parseBloodPressure, planLegacyVisit, type LegacyVisitRow } from "./legacy";

const VISIT = "0b7f3c2a-9d41-4e6a-8f0b-2c5d7e9a1b34";
const PATIENT = "5f1c2d3e-4a5b-4c6d-8e7f-901234567890";

function row(over: Partial<LegacyVisitRow> = {}): LegacyVisitRow {
  return {
    id: VISIT,
    patient_id: PATIENT,
    visit_date: "2026-11-02T09:30:00.000Z",
    temp: null,
    blood_pressure: null,
    hba1c: null,
    albumin: null,
    s_protein: null,
    crp: null,
    esr: null,
    hgb_hct: null,
    wbc: null,
    platelets: null,
    pt: null,
    ptt: null,
    inr: null,
    alk_phos: null,
    ast: null,
    alt: null,
    type_and_screen: null,
    covid_test: null,
    urinalysis: null,
    created_at: "2026-11-02T09:31:00.000Z",
    updated_at: "2026-11-02T09:32:00.000Z",
    ...over,
  };
}

describe("parseBloodPressure", () => {
  test("reads 120/80 with or without spaces", () => {
    expect(parseBloodPressure("120/80")).toEqual([
      { code: "8480-6", value: 120, unit: "mm[Hg]" },
      { code: "8462-4", value: 80, unit: "mm[Hg]" },
    ]);
    expect(parseBloodPressure("135 / 85.5")?.[1].value).toBe(85.5);
  });
  test("anything else stays text", () => {
    expect(parseBloodPressure("high")).toBeNull();
    expect(parseBloodPressure("120/80 sitting")).toBeNull();
    expect(parseBloodPressure("1200/80")).toBeNull();
  });
});

describe("planLegacyVisit", () => {
  test("an empty row gives a visit and no observations", () => {
    const { encounter, observations } = planLegacyVisit(row());
    expect(encounter).toMatchObject({ id: VISIT, patientId: PATIENT, class: "AMB", status: "finished", source: "legacy_visits" });
    expect(encounter.startAt.toISOString()).toBe("2026-11-02T09:30:00.000Z");
    expect(observations).toEqual([]);
  });

  test("every filled column becomes one observation", () => {
    const full = row({
      temp: 37.5,
      blood_pressure: "120/80",
      hba1c: 6.1,
      albumin: 4.2,
      s_protein: 7,
      crp: 3,
      esr: 12,
      hgb_hct: 13.5,
      wbc: 7.2,
      platelets: 250,
      pt: 12.5,
      ptt: 30,
      inr: 1.1,
      alk_phos: 80,
      ast: 22,
      alt: 25,
      type_and_screen: " O+ ",
      covid_test: "neg",
      urinalysis: "Normal",
    });
    const { observations } = planLegacyVisit(full);
    expect(observations.length).toBe(LEGACY_VISIT_COLUMNS.length);
    const byText = Object.fromEntries(observations.map((o) => [o.text, o]));
    expect(byText["Blood pressure"].components?.length).toBe(2);
    expect(byText["Blood pressure"].valueText).toBeNull();
    expect(byText["Type and screen"].valueText).toBe("O+");
    expect(byText["COVID-19 test"].valueText).toBe("Negative");
    expect(byText["Hgb/Hct"].code).toBeNull();
    expect(byText["Hgb/Hct"].codeSystem).toBeNull();
    expect(byText["Temperature"]).toMatchObject({ category: "vital_signs", code: "8310-5", valueNum: 37.5, unit: null });
    expect(new Set(observations.map((o) => o.id)).size).toBe(observations.length);
  });

  test("odd blood pressure stays text; blank text and non-finite numbers are skipped", () => {
    const { observations } = planLegacyVisit(row({ blood_pressure: "high", urinalysis: "  ", temp: Number.NaN }));
    expect(observations.map((o) => [o.text, o.valueText])).toEqual([["Blood pressure", "high"]]);
  });
});
