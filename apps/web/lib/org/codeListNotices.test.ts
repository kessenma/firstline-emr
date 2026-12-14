// The one-time reminder about the code list notices (Q107): when it applies and what it offers
// to copy. Made-up terms text only.
import { describe, expect, test } from "bun:test";
import { BASE_LANGUAGE } from "@firstline/shared/org";
import { getLegalTemplate } from "@firstline/shared/legal-content/templates";
import { LOINC_NOTICE } from "../codes/loinc";
import { RXNORM_NOTICE } from "../codes/rxnorm";
import {
  codeListNoticesReminder,
  codeListNoticesSection,
  hasCodeListNotices,
  reminderVisible,
} from "./codeListNotices";

const builtIn = getLegalTemplate("staff_terms", BASE_LANGUAGE)!.markdown;
const OWN_TERMS = "# Made-up Clinic staff terms\n\n## 1. Use\n\nUse Firstline for patient care only.\n";

/** Wraps text at `width` columns, as an admin's editor might. */
function wrap(text: string, width: number): string {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line && line.length + word.length + 1 > width) {
      out.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  return [...out, line].join("\n");
}

describe("code list notices in staff terms", () => {
  test("the built-in staff terms carry both notices, as the code lists' own files do", () => {
    expect(hasCodeListNotices(builtIn)).toBe(true);
  });

  test("the section to copy is the built-in one: heading and both notices, nothing after", () => {
    const section = codeListNoticesSection();
    expect(section.startsWith("## Code lists: ICD-10-CM (CDC/NCHS), LOINC (Regenstrief), RxNorm (NLM)")).toBe(true);
    expect(section).toContain(LOINC_NOTICE);
    expect(section).toContain(RXNORM_NOTICE);
    expect(builtIn).toContain(section);
    expect(section).not.toContain("## 10.");
  });

  test("own terms without them, or with only one: remind", () => {
    expect(hasCodeListNotices(OWN_TERMS)).toBe(false);
    expect(hasCodeListNotices(`${OWN_TERMS}\n${LOINC_NOTICE}\n`)).toBe(false);
    expect(codeListNoticesReminder(OWN_TERMS)).toEqual({ show: true, section: codeListNoticesSection() });
  });

  test("own terms with the notices, re-wrapped, quoted or in other case: no reminder", () => {
    const pasted = `${OWN_TERMS}\n${codeListNoticesSection()}\n`;
    expect(codeListNoticesReminder(pasted)).toEqual({ show: false, section: null });
    const wrapped = `${OWN_TERMS}\n> ${wrap(LOINC_NOTICE, 70).replace(/\n/g, "\n> ")}\n\n*${wrap(RXNORM_NOTICE, 60)}*\n`;
    expect(hasCodeListNotices(wrapped)).toBe(true);
    expect(hasCodeListNotices(`${LOINC_NOTICE.toUpperCase()} ${RXNORM_NOTICE}`)).toBe(true);
  });

  test("the built-in terms in use (nothing published): no reminder", () => {
    expect(codeListNoticesReminder(null)).toEqual({ show: false, section: null });
  });
});

describe("closing the reminder is kept per account (Q124)", () => {
  const applies = { show: true, section: "## Code lists\n…" };
  test("shows until this admin closed it on any device or in this visit", () => {
    expect(reminderVisible(applies, false)).toBe(true);
    expect(reminderVisible({ ...applies, dismissed: false }, false)).toBe(true);
    expect(reminderVisible({ ...applies, dismissed: true }, false)).toBe(false);
    expect(reminderVisible(applies, true)).toBe(false);
  });
  test("never when it doesn't apply or the answer hasn't come", () => {
    expect(reminderVisible({ show: false, section: null, dismissed: false }, false)).toBe(false);
    expect(reminderVisible(undefined, false)).toBe(false);
  });
});
