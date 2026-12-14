import { describe, expect, test } from "bun:test";
import {
  PRE_OP_LABS,
  VITAL_SIGNS,
  bmiForVisit,
  computeBmi,
  encounterStatusForCall,
  heightInMetres,
  isOutsideRange,
  validateCreateEncounter,
  validateCreateObservations,
  validateUpdateEncounter,
  validateUpdateObservation,
  vitalSignByCode,
  weightInKg,
} from "./index";

const ENC = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

const obs = (over: Record<string, unknown>) => ({
  id: String(over.id ?? "o"),
  encounterId: ENC,
  code: null as string | null,
  valueNum: null as number | null,
  unit: null as string | null,
  status: "final" as const,
  effectiveAt: "2026-12-01T10:00:00.000Z",
  ...over,
});

describe("bmi", () => {
  test("unit conversions", () => {
    expect(heightInMetres(180, "cm")).toBeCloseTo(1.8);
    expect(heightInMetres(70, "[in_i]")).toBeCloseTo(1.778);
    expect(heightInMetres(0, "cm")).toBeNull();
    expect(heightInMetres(180, "ft")).toBeNull();
    expect(weightInKg(154, "[lb_av]")).toBeCloseTo(69.85, 1);
    expect(weightInKg(-1, "kg")).toBeNull();
  });

  test("computeBmi rounds to one decimal", () => {
    expect(computeBmi(1.8, 81)).toBe(25);
    expect(computeBmi(1.65, 60)).toBe(22);
  });

  test("latest height and weight of the visit, ignoring removed rows and other visits", () => {
    const rows = [
      obs({ id: "h1", code: "8302-2", valueNum: 170, unit: "cm", effectiveAt: "2026-12-01T09:00:00.000Z" }),
      obs({ id: "h2", code: "8302-2", valueNum: 180, unit: "cm", effectiveAt: "2026-12-01T10:00:00.000Z" }),
      obs({ id: "h3", code: "8302-2", valueNum: 150, unit: "cm", effectiveAt: "2026-12-01T11:00:00.000Z", status: "entered_in_error" }),
      obs({ id: "w1", code: "29463-7", valueNum: 81, unit: "kg" }),
      obs({ id: "w2", code: "29463-7", valueNum: 200, unit: "kg", encounterId: OTHER, effectiveAt: "2026-12-02T10:00:00.000Z" }),
    ];
    expect(bmiForVisit(ENC, rows)).toEqual({ value: 25, heightObservationId: "h2", weightObservationId: "w1" });
  });

  test("null without both, or with a unit it can't convert", () => {
    expect(bmiForVisit(ENC, [obs({ code: "8302-2", valueNum: 180, unit: "cm" })])).toBeNull();
    expect(
      bmiForVisit(ENC, [
        obs({ id: "h", code: "8302-2", valueNum: 6, unit: "ft" }),
        obs({ id: "w", code: "29463-7", valueNum: 80, unit: "kg" }),
      ]),
    ).toBeNull();
  });
});

describe("vitals constants", () => {
  test("codes are unique and found by code", () => {
    const codes = Object.values(VITAL_SIGNS).map((v) => v.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(vitalSignByCode("85354-9")?.key).toBe("blood_pressure");
    expect(vitalSignByCode("nope")).toBeUndefined();
    expect(VITAL_SIGNS.blood_pressure.components?.map((c) => c.code)).toEqual(["8480-6", "8462-4"]);
  });

  test("ranges warn per unit", () => {
    expect(isOutsideRange("temperature", 37, "Cel")).toBe(false);
    expect(isOutsideRange("temperature", 99, "Cel")).toBe(true);
    expect(isOutsideRange("temperature", 99, "[degF]")).toBe(false);
  });

  test("every pre-op lab is marked verify and keys are unique", () => {
    expect(PRE_OP_LABS.every((l) => l.verify)).toBe(true);
    expect(new Set(PRE_OP_LABS.map((l) => l.key)).size).toBe(PRE_OP_LABS.length);
    expect(new Set(PRE_OP_LABS.map((l) => l.code)).size).toBe(PRE_OP_LABS.length);
  });
});

describe("encounterStatusForCall", () => {
  test("maps each call status", () => {
    expect(encounterStatusForCall("completed")).toBe("finished");
    expect(encounterStatusForCall("active")).toBe("in_progress");
    expect(encounterStatusForCall("pending")).toBe("planned");
    expect(encounterStatusForCall("missed")).toBe("cancelled");
    expect(encounterStatusForCall("expired")).toBe("cancelled");
  });
});

describe("validators", () => {
  test("create encounter", () => {
    const ok = validateCreateEncounter({ id: ENC, class: "AMB", startAt: "2026-12-01T10:00:00Z", reasonText: " Check " });
    expect(ok).toEqual({ ok: true, value: { id: ENC, class: "AMB", startAt: "2026-12-01T10:00:00Z", reasonText: "Check" } });
    const bad = validateCreateEncounter({ class: "XX", status: "entered_in_error" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.length).toBeGreaterThanOrEqual(3);
    const order = validateCreateEncounter({ class: "VR", startAt: "2026-12-01T10:00:00Z", endAt: "2026-12-01T09:00:00Z" });
    expect(order.ok).toBe(false);
  });

  test("update encounter", () => {
    expect(validateUpdateEncounter({ status: "entered_in_error" })).toEqual({ ok: true, value: { status: "entered_in_error" } });
    expect(validateUpdateEncounter({}).ok).toBe(false);
    expect(validateUpdateEncounter({ id: ENC }).ok).toBe(false);
  });

  test("create observations", () => {
    const ok = validateCreateObservations({
      localDate: "2026-12-01",
      items: [
        { category: "vital_signs", code: "8310-5", codeSystem: "http://loinc.org", text: "Temperature", valueNum: 37.2, unit: "Cel", effectiveAt: "2026-12-01T10:00:00Z" },
        {
          category: "vital_signs",
          encounterId: ENC,
          text: "Blood pressure",
          components: [
            { code: "8480-6", value: 120, unit: "mm[Hg]" },
            { code: "8462-4", value: 80, unit: "mm[Hg]" },
          ],
          effectiveAt: "2026-12-01T10:00:00Z",
        },
      ],
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.value.localDate).toBe("2026-12-01");
      expect(ok.value.items[1].encounterId).toBe(ENC);
      expect(ok.value.items[1].components?.length).toBe(2);
    }
    const bad = validateCreateObservations({
      localDate: "1/12/2026",
      items: [
        { category: "laboratory", text: "HbA1c", effectiveAt: "2026-12-01T10:00:00Z" },
        { category: "other", text: "x" },
        { category: "laboratory", text: "x", valueNum: "7", code: "4548-4", effectiveAt: "2026-12-01" },
      ],
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors).toContain("localDate must be a date (YYYY-MM-DD)");
      expect(bad.errors).toContain("items[0].needs valueNum, valueText or components");
      expect(bad.errors.some((e) => e.startsWith("items[1].category"))).toBe(true);
      expect(bad.errors).toContain("items[2].valueNum must be a number");
      expect(bad.errors).toContain("items[2].code and codeSystem go together");
      expect(bad.errors).toContain("items[2].effectiveAt must be an ISO timestamp");
    }
    expect(validateCreateObservations({ items: [] }).ok).toBe(false);
  });

  test("update observation", () => {
    expect(validateUpdateObservation({ valueNum: 38 })).toEqual({ ok: true, value: { valueNum: 38 } });
    expect(validateUpdateObservation({ category: "laboratory" }).ok).toBe(false);
    expect(validateUpdateObservation({ encounterId: ENC }).ok).toBe(false);
  });
});
