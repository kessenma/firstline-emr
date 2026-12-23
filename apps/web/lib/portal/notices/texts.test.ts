// apps/web/lib/portal/notices/texts.test.ts
//
// Which words a portal patient gets from the bot (texts.ts): the doorbell per scope and
// language with the boilerplate fallback, invites per mode, the mode-change notice, the reply to
// a Telegram message, the registration add-on, and the editor's save checks. Pure.
import { describe, expect, test } from "bun:test";
import { PATIENT_LANGUAGES } from "@firstline/shared/org";
import { fillNoticeText, portalText } from "@firstline/shared/patient-portal";
import { getRegistrationMessage, registrationConfirmation } from "@/utils/telegram/postRegistrationConfirmation";
import {
  doorbellMessage,
  effectiveNoticeSetting,
  inviteMessage,
  modeChangedMessage,
  noticeTemplate,
  parseNoticeTextsInput,
  telegramReply,
  type NoticeTextSetting,
} from "./texts";

const CLINIC = "Hope Clinic";
const ORG: NoticeTextSetting = { choice: "care_team", basedOn: null, texts: {} };
const OWN: NoticeTextSetting = {
  choice: "custom",
  basedOn: "clinic",
  texts: { English: "{clinic} has news for you.", French: "{clinic} a du nouveau pour vous." },
};

describe("the doorbell's words", () => {
  test("a boilerplate, in the patient's language, filled with the clinic", () => {
    for (const language of PATIENT_LANGUAGES) {
      const m = doorbellMessage(ORG, language, CLINIC);
      expect(m.text).toBe(fillNoticeText(portalText("notices", "care_team", language), { clinic: CLINIC }));
      expect(m.text).not.toMatch(/[{}]/);
      expect(m.buttons).toEqual([[{ text: portalText("notices", "openButton", language), data: "pp:open" }]]);
    }
  });

  test("a custom text in two languages; a third language gets the boilerplate it was based on", () => {
    expect(doorbellMessage(OWN, "English", CLINIC).text).toBe("Hope Clinic has news for you.");
    expect(doorbellMessage(OWN, "French", CLINIC).text).toBe("Hope Clinic a du nouveau pour vous.");
    expect(doorbellMessage(OWN, "Arabic", CLINIC).text).toBe(
      fillNoticeText(portalText("notices", "clinic", "Arabic"), { clinic: CLINIC }),
    );
    expect(noticeTemplate(OWN, "Arabic").source).toBe("clinic");
    expect(noticeTemplate(OWN, "English").source).toBe("custom");
  });

  test("custom without a basis falls back to plain; a stored text that no longer passes is not sent", () => {
    expect(noticeTemplate({ choice: "custom", basedOn: null, texts: {} }, "Spanish").template).toBe(
      portalText("notices", "plain", "Spanish"),
    );
    const bad = { choice: "custom" as const, basedOn: "plain" as const, texts: { English: "See https://example.org {name}" } };
    expect(noticeTemplate(bad, "English")).toEqual({ template: portalText("notices", "plain", "English"), source: "plain" });
  });

  test("the mission's own setting wins; a mission without one follows the organization", () => {
    expect(effectiveNoticeSetting(ORG, null)).toBe(ORG);
    expect(effectiveNoticeSetting(ORG, { choice: null, basedOn: null, texts: { English: "x {clinic}" } })).toBe(ORG);
    expect(effectiveNoticeSetting(ORG, { ...OWN })).toEqual(OWN);
  });
});

describe("other notices", () => {
  test("invite on a portal mission: the portal intro and [Open my portal]", () => {
    const m = inviteMessage("portal", "English", CLINIC);
    expect(m.text).toBe(
      "Hope Clinic uses a patient portal for messages. Telegram carries messages in this chat and can read them; the portal keeps them on Hope Clinic's own server. Tap below to open it.",
    );
    expect(m.buttons).toEqual([[{ text: "Open my portal", data: "pp:open" }]]);
  });

  test("invite on a \"Patient chooses\" mission: both ways, and the choice", () => {
    const m = inviteMessage("chooser", "Turkish", CLINIC);
    expect(m.text).toContain(CLINIC);
    expect(m.buttons).toEqual([
      [{ text: "Portalı kullan", data: "pp:ch:portal" }],
      [{ text: "Telegram'da kal", data: "pp:ch:telegram" }],
    ]);
  });

  test("mode change: the fixed text, no button", () => {
    const m = modeChangedMessage("English", CLINIC);
    expect(m.text).toStartWith("Hope Clinic writes to you here in Telegram again.");
    expect(m.buttons).toEqual([]);
  });

  test("the reply to a Telegram message: thanks, the portal, and the button", () => {
    expect(telegramReply("English", CLINIC)).toEqual({
      text: "Thank you, we got your message. Hope Clinic now uses the portal for messages: Telegram carries messages here and can read them. Please write to us in the portal.",
      callbackButtons: [[{ text: "Open my portal", data: "pp:open" }]],
    });
  });
});

describe("after registration", () => {
  test("not a portal mission: today's message, word for word, no buttons", () => {
    for (const language of ["english", "Arabic", "kurdish"]) {
      expect(registrationConfirmation(language, CLINIC, null)).toEqual({ text: getRegistrationMessage(language, CLINIC) });
    }
  });

  test("a portal mission: the privacy line after it and [Open my portal]", () => {
    const c = registrationConfirmation("english", CLINIC, "portal");
    expect(c.text).toStartWith(getRegistrationMessage("english", CLINIC).trimEnd());
    expect(c.text).toEndWith("the portal keeps them on Hope Clinic's own server. Tap below to open it.");
    expect(c.replyMarkup).toEqual({ inline_keyboard: [[{ text: "Open my portal", callback_data: "pp:open" }]] });
  });

  test("a \"Patient chooses\" mission: both ways explained and the two choices, in the patient's language", () => {
    const c = registrationConfirmation("french", CLINIC, "chooser");
    expect(c.text).toContain("Vous pouvez échanger avec Hope Clinic");
    expect(c.replyMarkup?.inline_keyboard.map((row) => row[0]!.callback_data)).toEqual(["pp:ch:portal", "pp:ch:telegram"]);
  });
});

describe("the editor's save", () => {
  test("a boilerplate", () => {
    expect(parseNoticeTextsInput({ choice: "clinic" }, "org")).toEqual({
      ok: true,
      patch: { choice: "clinic", basedOn: null, texts: undefined },
    });
  });

  test("a custom text: trimmed, empty languages left out, based on plain when not said", () => {
    expect(
      parseNoticeTextsInput({ choice: "custom", texts: { English: "  {clinic} replied.  ", Farsi: "", Urdu: null } }, "org"),
    ).toEqual({ ok: true, patch: { choice: "custom", basedOn: "plain", texts: { English: "{clinic} replied." } } });
  });

  test("errors per language, in the editor's words", () => {
    const r = parseNoticeTextsInput(
      { choice: "custom", basedOn: "care_team", texts: { English: "Hi {name}", French: "www.example.org", Klingon: "x" } },
      "org",
    );
    expect(r).toEqual({
      ok: false,
      errors: {
        "texts.English": "Only {clinic} may stand in braces.",
        "texts.French": "No web addresses (http, www., t.me): the button opens the portal.",
        "texts.Klingon": "Not a patient language.",
      },
    });
  });

  test("custom needs a text in at least one language", () => {
    expect(parseNoticeTextsInput({ choice: "custom", texts: {} }, "org")).toEqual({
      ok: false,
      errors: { texts: "Write your text in at least one language, or pick one of the boilerplates." },
    });
  });

  test("a mission may go back to the organization's text; the organization may not send null", () => {
    expect(parseNoticeTextsInput({ choice: null }, "mission")).toEqual({
      ok: true,
      patch: { choice: null, basedOn: null, texts: undefined },
    });
    expect(parseNoticeTextsInput({ choice: null }, "org")).toEqual({ ok: false, errors: { choice: "Pick one of the texts." } });
    expect(parseNoticeTextsInput("nope", "org")).toEqual({ ok: false, errors: { body: "Send the notice text as a JSON object." } });
  });
});
