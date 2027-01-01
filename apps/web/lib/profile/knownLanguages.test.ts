// What a save may store in users.languages and users.language_levels: the zod body shape and the
// round trip body -> stored columns -> what GET answers (lib/profile/knownLanguages.ts).
import { describe, expect, test } from "bun:test";
import {
  languageLevelsSchema,
  languagesUpdate,
  newAccountLanguages,
} from "./knownLanguages";

describe("languageLevelsSchema (zod)", () => {
  test("listed names with the three levels, or null", () => {
    expect(languageLevelsSchema.safeParse({ Arabic: "native", German: "basic", Dari: "fluent" }).success).toBe(true);
    expect(languageLevelsSchema.safeParse({}).success).toBe(true);
    expect(languageLevelsSchema.safeParse(null).success).toBe(true);
  });

  test("refuses unlisted names and other levels", () => {
    expect(languageLevelsSchema.safeParse({ Klingon: "native" }).success).toBe(false);
    expect(languageLevelsSchema.safeParse({ Arabic: "expert" }).success).toBe(false);
    expect(languageLevelsSchema.safeParse(["Arabic"]).success).toBe(false);
  });
});

describe("languagesUpdate", () => {
  const held = { languages: ["English", "Kurdish (Sorani)"], languageLevels: { English: "native" as const } };

  test("adds German and Dari with levels; the old free-text value stays", () => {
    const update = languagesUpdate(held, {
      languages: ["English", "Kurdish (Sorani)", "German", "Dari"],
      languageLevels: { English: "native", German: "basic" },
    });
    expect(update).toEqual({
      ok: true,
      values: {
        languages: ["English", "Kurdish (Sorani)", "German", "Dari"],
        languageLevels: { English: "native", German: "basic" },
      },
      changes: [
        {
          field: "languages",
          oldValue: ["English", "Kurdish (Sorani)"],
          newValue: ["English", "Kurdish (Sorani)", "German", "Dari"],
        },
        { field: "languageLevels", oldValue: { English: "native" }, newValue: { English: "native", German: "basic" } },
      ],
    });
  });

  test("removing a language drops its level, with no levels sent", () => {
    const update = languagesUpdate(held, { languages: ["Kurdish (Sorani)"] });
    expect(update.ok && update.values).toEqual({ languages: ["Kurdish (Sorani)"], languageLevels: null });
  });

  test("the same values change nothing", () => {
    const update = languagesUpdate(held, { languages: held.languages, languageLevels: held.languageLevels });
    expect(update).toEqual({ ok: true, values: {}, changes: [] });
  });

  test("a bad level is refused, nothing half-saved", () => {
    const update = languagesUpdate(held, { languages: ["English"], languageLevels: { English: "expert" } });
    expect(update.ok).toBe(false);
  });

  test("round trip: what is stored is what a reload shows", () => {
    const update = languagesUpdate({ languages: null, languageLevels: null }, {
      languages: ["Arabic", "English"],
      languageLevels: { Arabic: "native" },
    });
    if (!update.ok) throw new Error(update.message);
    // A database stores the array and the jsonb object as given; JSON is what GET answers.
    const stored = JSON.parse(JSON.stringify(update.values));
    expect(stored).toEqual({ languages: ["Arabic", "English"], languageLevels: { Arabic: "native" } });
    const again = languagesUpdate(stored, { languages: stored.languages, languageLevels: stored.languageLevels });
    expect(again).toEqual({ ok: true, values: {}, changes: [] });
  });

  test("a new account keeps listed names only", () => {
    const made = newAccountLanguages({ languages: ["Pashto", "Klingon"], languageLevels: { Pashto: "fluent" } });
    expect(made.ok && made.values).toEqual({ languages: ["Pashto"], languageLevels: { Pashto: "fluent" } });
  });
});
