// apps/web/lib/i18n/webDates.test.ts
// Dates the web formats itself: German and Arabic get the clinical date in the person's formats;
// by default Gregorian, Latin digits, the month as a word, a 24-hour clock. English keeps the text
// it had until the display formats land (plan PR 8, Q12), then gets the clinical date too.
import { afterEach, describe, expect, test } from "bun:test";
import { createI18n, setActiveI18n } from "@firstline/shared/i18n";
import { formatVisitDate } from "@/components/patient-chart/visits/visitsHelpers";
import { undoUntil } from "@/components/patient-chart/visits/UndoBanner";
import { dobDisplay, dobShown } from "@/lib/patients/dobDisplay";

const GERMAN = { "Dec\u241fmonth": "Dez", "Jan\u241fmonth": "Jan" };
const ARABIC = { "Dec\u241fmonth": "ديسمبر", "Jan\u241fmonth": "يناير" };
/** Without the marks that hold a value in its direction. */
const bare = (s: string) => s.replace(/[\u2066-\u2069]/g, "");
// 22 Dec 2026, 07:23 on this computer's clock
const moment = new Date(2026, 11, 22, 7, 23);
const iso = moment.toISOString();

afterEach(() => setActiveI18n(null));

describe("a visit's date", () => {
  test("English keeps its own text until PR 8", () => {
    const opts = { year: "numeric", month: "short", day: "numeric" } as const;
    expect(formatVisitDate(iso)).toBe(moment.toLocaleString(undefined, { ...opts, hour: "numeric", minute: "2-digit" }));
    expect(formatVisitDate(iso, false)).toBe(moment.toLocaleString(undefined, opts));
    expect(formatVisitDate("not a date")).toBe("not a date");
  });

  test("German and Arabic get the clinical date", () => {
    setActiveI18n(createI18n("de", GERMAN));
    expect(formatVisitDate(iso)).toBe("22 Dez 2026, 07:23");
    expect(formatVisitDate(iso, false)).toBe("22 Dez 2026");
    setActiveI18n(createI18n("ar", ARABIC));
    expect(bare(formatVisitDate(iso))).toBe("22 ديسمبر 2026, 07:23");
    // Latin digits only
    expect(/[\u0660-\u0669\u06f0-\u06f9]/.test(formatVisitDate(iso))).toBe(false);
  });
});

describe("the time an undo ends", () => {
  test("a 24-hour clock in German and Arabic; English keeps its own until PR 8", () => {
    const at = new Date(2026, 11, 22, 15, 5).getTime();
    expect(undoUntil(at)).toBe(new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    setActiveI18n(createI18n("de", GERMAN));
    expect(undoUntil(at)).toBe("15:05");
    setActiveI18n(createI18n("ar", ARABIC));
    expect(bare(undoUntil(at))).toBe("15:05");
  });
});

describe("a date of birth", () => {
  test("the day as stored, in every language", () => {
    // English: as dobDisplay gives it until PR 8
    expect(dobShown("1992-01-10")).toBe(dobDisplay("1992-01-10"));
    expect(dobShown(null)).toBe("N/A");
    setActiveI18n(createI18n("de", GERMAN));
    expect(dobShown("1992-01-10")).toBe("10 Jan 1992");
    expect(dobShown(null)).toBe("N/A");
    setActiveI18n(createI18n("ar", ARABIC));
    expect(bare(dobShown("1992-01-10"))).toBe("10 يناير 1992");
  });

  test("dobDisplay stays English (the printed anesthesia sheet)", () => {
    const english = dobDisplay("1992-01-10");
    setActiveI18n(createI18n("ar", ARABIC));
    expect(dobDisplay("1992-01-10")).toBe(english);
  });
});
