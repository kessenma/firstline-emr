import { describe, expect, test } from "bun:test";
import {
  coerceNumber,
  explicitOffsetMs,
  fallsOnLocalDate,
  normalizeCreateObservationsBody,
  normalizeObservationFields,
  pickDayVisit,
  readUtcOffsetMinutes,
} from "./rules";

const at = (iso: string) => new Date(iso);

describe("explicitOffsetMs", () => {
  test("reads ±hh:mm after the time, not the date's dashes", () => {
    expect(explicitOffsetMs("2026-12-13T23:30:00-05:00")).toBe(-5 * 3_600_000);
    expect(explicitOffsetMs("2026-12-14T00:30:00+09:00")).toBe(9 * 3_600_000);
    expect(explicitOffsetMs("2026-12-14T00:30:00+0530")).toBe(5.5 * 3_600_000);
    expect(explicitOffsetMs("2026-12-14T00:30:00Z")).toBeNull();
    expect(explicitOffsetMs("2026-12-14T00:30:00.000Z")).toBeNull();
    expect(explicitOffsetMs("2026-12-14")).toBeNull();
  });
});

// The day's-visit rule across midnight in two time zones (UTC−5 and UTC+9).
describe("fallsOnLocalDate", () => {
  describe("UTC−5, local date 2026-12-13", () => {
    const day = "2026-12-13";
    const late = "2026-12-14T04:30:00.000Z"; // 23:30 local on the 13th

    test("with the client's offset: just after midnight is the same day, just before is not", () => {
      expect(fallsOnLocalDate(at("2026-12-13T05:10:00Z"), late, day, -300)).toBe(true); // 00:10
      expect(fallsOnLocalDate(at("2026-12-13T04:50:00Z"), late, day, -300)).toBe(false); // 23:50 on the 12th
      expect(fallsOnLocalDate(at("2026-12-14T05:10:00Z"), late, day, -300)).toBe(false); // 00:10 on the 14th
    });

    test("an offset in the measurement's timestamp works the same", () => {
      const ref = "2026-12-13T23:30:00-05:00";
      expect(fallsOnLocalDate(at("2026-12-13T05:10:00Z"), ref, day)).toBe(true);
      expect(fallsOnLocalDate(at("2026-12-13T04:50:00Z"), ref, day)).toBe(false);
    });

    test("without an offset: yesterday evening is not today, earlier today is", () => {
      // Measured 23:30 on the 13th; the visit at 23:00 on the 12th can't share a day with it.
      expect(fallsOnLocalDate(at("2026-12-13T04:00:00Z"), late, day)).toBe(false);
      expect(fallsOnLocalDate(at("2026-12-13T05:30:00Z"), late, day)).toBe(true);
    });
  });

  describe("UTC+9, local date 2026-12-14", () => {
    const day = "2026-12-14";
    const early = "2026-12-13T15:30:00.000Z"; // 00:30 local on the 14th

    test("with the client's offset: the visit 40 minutes earlier was yesterday", () => {
      expect(fallsOnLocalDate(at("2026-12-13T14:50:00Z"), early, day, 540)).toBe(false); // 23:50 on the 13th
      expect(fallsOnLocalDate(at("2026-12-13T15:10:00Z"), early, day, 540)).toBe(true); // 00:10
      expect(fallsOnLocalDate(at("2026-12-14T14:50:00Z"), early, day, 540)).toBe(true); // 23:50
    });

    test("the same UTC times read in UTC−5 give the other answer", () => {
      // 14:50Z and 15:30Z are 09:50 and 10:30 on the 13th in UTC−5: same day there.
      expect(fallsOnLocalDate(at("2026-12-13T14:50:00Z"), early, "2026-12-13", -300)).toBe(true);
    });

    test("without an offset a visit far from the measurement is still told apart", () => {
      expect(fallsOnLocalDate(at("2026-12-12T15:30:00Z"), early, day)).toBe(false); // two days before
      expect(fallsOnLocalDate(at("2026-12-13T16:30:00Z"), early, day)).toBe(true);
    });
  });

  test("no local date: the measurement's own date in its offset, else UTC", () => {
    expect(fallsOnLocalDate(at("2026-12-13T01:00:00Z"), "2026-12-13T22:00:00Z")).toBe(true);
    expect(fallsOnLocalDate(at("2026-12-12T23:00:00Z"), "2026-12-13T22:00:00Z")).toBe(false);
    expect(fallsOnLocalDate(at("2026-12-14T01:00:00Z"), "2026-12-13T22:00:00Z", null, -180)).toBe(true);
  });

  test("an offset outside −12:00 … +14:00 is ignored", () => {
    expect(fallsOnLocalDate(at("2026-12-13T05:10:00Z"), "2026-12-14T04:30:00Z", "2026-12-13", 9999)).toBe(true);
  });
});

describe("pickDayVisit", () => {
  const ref = "2026-12-13T15:00:00.000Z";
  const day = "2026-12-13";
  const v = (id: string, iso: string, status = "in_progress") => ({ id, startAt: at(iso), status });

  test("open visits of the day only: finished, cancelled and removed ones don't count", () => {
    const list = [
      v("a", "2026-12-13T09:00:00Z", "finished"),
      v("b", "2026-12-13T10:00:00Z", "cancelled"),
      v("c", "2026-12-13T11:00:00Z", "entered_in_error"),
    ];
    expect(pickDayVisit(list, ref, day, 0)).toBeNull();
    expect(pickDayVisit([...list, v("d", "2026-12-13T08:00:00Z", "planned")], ref, day, 0)?.id).toBe("d");
  });

  test("the latest visit started before the measurement, else the earliest after it", () => {
    const list = [
      v("early", "2026-12-13T08:00:00Z"),
      v("late", "2026-12-13T14:00:00Z"),
      v("after", "2026-12-13T16:00:00Z"),
      v("after2", "2026-12-13T18:00:00Z"),
    ];
    expect(pickDayVisit(list, ref, day, 0)?.id).toBe("late");
    expect(pickDayVisit(list.slice(2), ref, day, 0)?.id).toBe("after");
  });

  test("yesterday's open visit is not reused", () => {
    expect(pickDayVisit([v("y", "2026-12-12T20:00:00Z")], ref, day, 0)).toBeNull();
  });
});

describe("numbers as text (PowerSync uploads)", () => {
  test("coerceNumber", () => {
    expect(coerceNumber("36.9")).toBe(36.9);
    expect(coerceNumber(" 120 ")).toBe(120);
    expect(coerceNumber("-0.5")).toBe(-0.5);
    expect(coerceNumber(".5")).toBe(0.5);
    expect(coerceNumber("1e2")).toBe(100);
    expect(coerceNumber("")).toBeNull();
    expect(coerceNumber(37)).toBe(37);
    expect(coerceNumber(null)).toBeNull();
    expect(coerceNumber("36,9")).toBe("36,9");
    expect(coerceNumber("abc")).toBe("abc");
    expect(coerceNumber("Infinity")).toBe("Infinity");
  });

  test("an item's valueNum, components text and component values", () => {
    const out = normalizeObservationFields({
      valueNum: "98",
      components: '[{"code":"8480-6","value":"120","unit":"mm[Hg]"},{"code":"8462-4","value":80,"unit":"mm[Hg]"}]',
    }) as unknown as { valueNum: unknown; components: Array<{ value: unknown }> };
    expect(out.valueNum).toBe(98);
    expect(out.components.map((c) => c.value)).toEqual([120, 80]);
    expect(normalizeObservationFields({ components: "" })).toEqual({ components: null });
    expect(normalizeObservationFields({ components: "not json" })).toEqual({ components: "not json" });
  });

  test("a create body is normalized item by item; other bodies pass through", () => {
    const body = normalizeCreateObservationsBody({ items: [{ valueNum: "1.5" }, { valueNum: 2 }], localDate: "2026-12-13" });
    expect(body).toEqual({ items: [{ valueNum: 1.5 }, { valueNum: 2 }], localDate: "2026-12-13" });
    expect(normalizeCreateObservationsBody(null)).toBeNull();
    expect(normalizeCreateObservationsBody({ items: "x" })).toEqual({ items: "x" });
  });

  test("readUtcOffsetMinutes", () => {
    expect(readUtcOffsetMinutes({})).toBeUndefined();
    expect(readUtcOffsetMinutes({ utcOffsetMinutes: -300 })).toBe(-300);
    expect(readUtcOffsetMinutes({ utcOffsetMinutes: "540" })).toBe(540);
    expect(readUtcOffsetMinutes({ utcOffsetMinutes: 2000 })).toBeNull();
    expect(readUtcOffsetMinutes({ utcOffsetMinutes: 1.5 })).toBeNull();
    expect(readUtcOffsetMinutes({ utcOffsetMinutes: "x" })).toBeNull();
  });
});
