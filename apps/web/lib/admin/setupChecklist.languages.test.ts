// The setup checklist's sentences for a reader of another language (docs/features/languages).
// The server makes them; the web and the phone draw what they get.
import { describe, expect, test } from "bun:test";
import { createI18n } from "@firstline/shared/i18n";
import { isMarkedLabel } from "@/lib/i18n/labels";
import { buildChecklist, type SetupFacts } from "./setupChecklist";

const base: SetupFacts = {
  env: {},
  orgName: null,
  notificationsServerUp: false,
  staffBotOnline: false,
  adminHasTwoFactor: false,
  staffCount: 0,
  recentBackup: false,
  manual: {},
  hidden: false,
};

// Made-up words, so that a sentence taken from the catalog cannot be mistaken.
const reader = createI18n("de", {
  "Name your organization": "TITLE-WORD",
  "No backup in the last 7 days.": "DETAIL-WORD",
  "{count, plural, one {# staff account so far.} other {# staff accounts so far.}}":
    "{count, plural, one {# KONTO} other {# KONTEN}}",
});

describe("the checklist for a named reader", () => {
  test("titles and details are written in the reader's words", () => {
    const c = buildChecklist({ ...base, staffCount: 3 }, reader);
    const step = (id: string) => c.steps.find((s) => s.id === id)!;
    expect(step("org-name").title).toBe("TITLE-WORD");
    expect(step("backup").detail).toBe("DETAIL-WORD");
    expect(step("staff").detail).toBe("3 KONTEN");
    expect(buildChecklist({ ...base, staffCount: 1 }, reader).steps.find((s) => s.id === "staff")!.detail).toBe("1 KONTO");
    // no row yet: the English
    expect(step("email").title).toBe("Set up email");
  });

  test("what is not a sentence stays as it is: ids, targets, counts, the button word", () => {
    const en = buildChecklist({ ...base, staffCount: 3 });
    const de = buildChecklist({ ...base, staffCount: 3 }, reader);
    const facts = (c: typeof en) => c.steps.map((s) => [s.id, s.done, s.manual, s.action, JSON.stringify(s.target)]);
    expect(facts(de)).toEqual(facts(en));
    expect([de.doneCount, de.total, de.complete, de.visible]).toEqual([en.doneCount, en.total, en.complete, en.visible]);
  });

  test("no reader named: the English it always was (the phone, the tests)", () => {
    const c = buildChecklist({ ...base, staffCount: 3 });
    const step = (id: string) => c.steps.find((s) => s.id === id)!;
    expect(step("org-name").title).toBe("Name your organization");
    expect(step("staff").detail).toBe("3 staff accounts so far.");
    expect(buildChecklist({ ...base, staffCount: 1 }).steps.find((s) => s.id === "staff")!.detail).toBe("1 staff account so far.");
    expect(step("backup").detail).toBe("No backup in the last 7 days.");
  });

  test("every button word is marked for the label function", () => {
    const words = [...new Set(buildChecklist(base).steps.map((s) => s.action))];
    expect(words.length).toBeGreaterThan(0);
    expect(words.filter((w) => !isMarkedLabel(w))).toEqual([]);
  });
});
