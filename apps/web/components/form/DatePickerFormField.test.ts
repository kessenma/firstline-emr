// The prescription form's valid-till picker starts at today (PR-Q3): earlier days are disabled
// in the calendar and not taken when typed. Days are compared, not hours, so today itself can
// still be picked at any hour.
import { describe, expect, test } from "bun:test";
import { isBeforeMinDay } from "./DatePickerFormField";

describe("the first day a date picker allows", () => {
  const now = new Date(2026, 11, 28, 23, 59);

  test("today is allowed at any hour, and later days too", () => {
    expect(isBeforeMinDay(new Date(2026, 11, 28), now)).toBe(false);
    expect(isBeforeMinDay(new Date(2026, 11, 28, 0, 1), new Date(2026, 11, 28, 23, 59))).toBe(false);
    expect(isBeforeMinDay(new Date(2026, 11, 29), now)).toBe(false);
    expect(isBeforeMinDay(new Date(2027, 0, 10), now)).toBe(false);
  });

  test("yesterday and earlier are not", () => {
    expect(isBeforeMinDay(new Date(2026, 11, 27, 23, 59), now)).toBe(true);
    expect(isBeforeMinDay(new Date(2001, 0, 1), now)).toBe(true);
  });

  test("without a first day nothing is held back", () => {
    expect(isBeforeMinDay(new Date(2001, 0, 1), undefined)).toBe(false);
  });
});
