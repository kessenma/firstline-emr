// packages/shared/src/patient-portal/texts/texts.test.ts
//
// The rules every portal text file keeps (docs/features/patient-portal/contract.md → Texts).
import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { PATIENT_LANGUAGES } from "../../org/types";
import { checkNoticeText, fillNoticeText } from "../rules";
import { PORTAL_TEXTS, fillText, placeholdersOf, portalText, type PortalTextEntry } from "./index";

/** Words that would call Telegram (or anything) unsafe, or claim safety (README → Privacy wording). */
const FORBIDDEN = ["hack", "unsafe", "insecure", "secure", "encrypt", "complian"];

const areas = Object.entries(PORTAL_TEXTS) as [
  string,
  { texts: Record<string, PortalTextEntry>; untranslated: readonly string[]; reviewed: readonly string[] },
][];

describe("portal text files", () => {
  test("every area file in the folder is registered", () => {
    const files = readdirSync(import.meta.dir)
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
      .map((f) => f.replace(/\.ts$/, ""))
      .filter((f) => f !== "index" && f !== "text")
      .sort();
    expect(files).toEqual(Object.keys(PORTAL_TEXTS).sort());
  });

  test("the eight areas of the contract", () => {
    expect(Object.keys(PORTAL_TEXTS).sort()).toEqual(
      ["bot", "chat", "documents", "health", "me", "notices", "privacy", "signIn"],
    );
  });

  for (const [name, area] of areas) {
    describe(name, () => {
      test("English is reviewed, and REVIEWED names only known languages", () => {
        expect(area.reviewed).toContain("English");
        for (const l of area.reviewed) expect(PATIENT_LANGUAGES as readonly string[]).toContain(l);
      });

      test("every key has English", () => {
        for (const [key, entry] of Object.entries(area.texts)) {
          expect(typeof entry.English, `${name}.${key}`).toBe("string");
          expect(entry.English.trim().length, `${name}.${key}`).toBeGreaterThan(0);
        }
      });

      test("every key has all eight languages, or is listed in UNTRANSLATED", () => {
        for (const [key, entry] of Object.entries(area.texts)) {
          if (area.untranslated.includes(key)) continue;
          for (const language of PATIENT_LANGUAGES) {
            const text = entry[language];
            expect(typeof text === "string" && text.trim().length > 0, `${name}.${key} ${language}`).toBe(
              true,
            );
          }
        }
      });

      test("UNTRANSLATED names only keys that exist", () => {
        for (const key of area.untranslated) expect(Object.keys(area.texts)).toContain(key);
      });

      test("the same placeholders in every language", () => {
        for (const [key, entry] of Object.entries(area.texts)) {
          const english = placeholdersOf(entry.English);
          for (const language of PATIENT_LANGUAGES) {
            const text = entry[language];
            if (text === undefined) continue;
            expect(placeholdersOf(text), `${name}.${key} ${language}`).toEqual(english);
          }
        }
      });

      test("no word that calls Telegram unsafe or claims safety", () => {
        for (const [key, entry] of Object.entries(area.texts)) {
          for (const language of PATIENT_LANGUAGES) {
            const text = entry[language]?.toLowerCase();
            if (!text) continue;
            for (const word of FORBIDDEN) {
              expect(text.includes(word), `${name}.${key} ${language} has "${word}"`).toBe(false);
            }
          }
        }
      });
    });
  }
});

describe("notices", () => {
  const notices = PORTAL_TEXTS.notices.texts;

  test("the three boilerplates and the button, English as the contract says", () => {
    expect(notices.plain.English).toBe("You have a new message. Open the portal to read it.");
    expect(notices.clinic.English).toBe("New message from {clinic}. Open the portal to read it.");
    expect(notices.care_team.English).toBe(
      "Your care team at {clinic} has replied. Open the portal to read it.",
    );
    expect(notices.openButton.English).toBe("Open my portal");
  });

  test("only English is marked reviewed", () => {
    expect(PORTAL_TEXTS.notices.reviewed).toEqual(["English"]);
  });

  test("every boilerplate in every language passes checkNoticeText", () => {
    for (const key of ["plain", "clinic", "care_team"] as const) {
      for (const language of PATIENT_LANGUAGES) {
        const text = notices[key][language];
        expect(checkNoticeText(text), `${key} ${language}`).toEqual({ ok: true, text });
      }
    }
  });

  test("filled, no placeholder is left", () => {
    for (const language of PATIENT_LANGUAGES) {
      const text = fillNoticeText(portalText("notices", "care_team", language), {
        clinic: "Hope Clinic",
      });
      expect(text).toContain("Hope Clinic");
      expect(text).not.toContain("{");
    }
  });
});

describe("portalText and fillText", () => {
  test("portalText reads the language asked for", () => {
    expect(portalText("notices", "openButton", "French")).toBe("Ouvrir mon portail");
    expect(portalText("notices", "openButton", "English")).toBe("Open my portal");
  });

  test("fillText fills known placeholders and leaves unknown ones", () => {
    expect(fillText("{a} and {b}", { a: "1" })).toBe("1 and {b}");
    expect(fillText("{n} min", { n: 30 })).toBe("30 min");
    expect(fillText("no placeholders")).toBe("no placeholders");
    expect(fillText("{a}", { a: "$&" })).toBe("$&");
  });

  test("placeholdersOf", () => {
    expect(placeholdersOf("{b} {a} {b}")).toEqual(["a", "b"]);
    expect(placeholdersOf("none { x }")).toEqual([]);
  });
});
