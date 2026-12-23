// packages/shared/src/patient-portal/texts/privacyTexts.test.ts
//
// Phase 6's texts (privacy.ts, bot.ts): the English is README → "Privacy wording rules" word for
// word, every language keeps `{clinic}`, and nothing says Telegram is unsafe (texts.test.ts holds
// the general rules for every area).
import { describe, expect, test } from "bun:test";
import { PATIENT_LANGUAGES } from "../../org/types";
import { PORTAL_TEXTS, fillText, portalText } from "./index";

describe("privacy statement", () => {
  test("English as the plan drafts it", () => {
    const t = PORTAL_TEXTS.privacy.texts;
    expect(t.chooserInvite.English).toBe(
      "You can talk with {clinic} here in Telegram or in {clinic}'s portal. Telegram carries messages in this chat, and Telegram can read them. Messages in the portal stay on {clinic}'s own server; Telegram only tells you when something is new.",
    );
    expect(t.portalIntro.English).toBe(
      "{clinic} uses a patient portal for messages. Telegram carries messages in this chat and can read them; the portal keeps them on {clinic}'s own server. Tap below to open it.",
    );
    expect(t.whoCanRead.English).toBe(
      "Your care team at {clinic}. Messages here stay on {clinic}'s server. Telegram only tells you something is new; it doesn't see what you write here.",
    );
    expect(t.telegramReply.English).toBe(
      "Thank you, we got your message. {clinic} now uses the portal for messages: Telegram carries messages here and can read them. Please write to us in the portal.",
    );
  });

  test("only English is marked reviewed", () => {
    expect(PORTAL_TEXTS.privacy.reviewed).toEqual(["English"]);
    expect(PORTAL_TEXTS.bot.reviewed).toEqual(["English"]);
  });

  test("every text names the clinic in every language, filled leaves no brace", () => {
    for (const key of ["chooserInvite", "portalIntro", "whoCanRead", "telegramReply"] as const) {
      for (const language of PATIENT_LANGUAGES) {
        const filled = fillText(portalText("privacy", key, language), { clinic: "Hope Clinic" });
        expect(filled, `${key} ${language}`).toContain("Hope Clinic");
        expect(filled, `${key} ${language}`).not.toMatch(/[{}]/);
      }
    }
    for (const language of PATIENT_LANGUAGES) {
      expect(fillText(portalText("bot", "modeChanged", language), { clinic: "Hope Clinic" })).toContain("Hope Clinic");
    }
  });

  test("no address in any of them (a notice never carries a link)", () => {
    for (const area of [PORTAL_TEXTS.privacy.texts, PORTAL_TEXTS.bot.texts]) {
      for (const entry of Object.values(area)) {
        for (const language of PATIENT_LANGUAGES) {
          expect(entry[language] ?? "").not.toMatch(/http|www\.|t\.me/i);
        }
      }
    }
  });

  test("the buttons are short (Telegram shows them on one line)", () => {
    for (const key of ["choosePortal", "chooseTelegram"] as const) {
      for (const language of PATIENT_LANGUAGES) {
        expect([...portalText("bot", key, language)].length, `${key} ${language}`).toBeLessThanOrEqual(24);
      }
    }
  });
});
