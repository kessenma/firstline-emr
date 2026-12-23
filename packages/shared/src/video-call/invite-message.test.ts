// The video call invitation a patient gets in their chat, as it is sent (plan
// docs/features/specialties-and-demo-entry, "The remaining words", phase W4): the English says
// "your clinician". Nothing is sent here; the text is built and read.
import { describe, expect, test } from "bun:test";
import { buildInviteMessage } from "./invite-message";

const LINK = "https://emr.example.org/call?invite=abc";

describe("the video call invitation to a patient", () => {
  test("in English: one sentence, then the link as the last line", () => {
    expect(buildInviteMessage(LINK, "English")).toBe(
      `Your clinician is ready for a video call. Tap the link below to join:\n${LINK}`,
    );
  });

  test("a language the app does not know, or none, reads in English", () => {
    const english = buildInviteMessage(LINK, "English");
    for (const language of ["Klingon", "", "  ", null, undefined]) {
      expect(buildInviteMessage(LINK, language)).toBe(english);
    }
    expect(buildInviteMessage(LINK, " english ")).toBe(english);
  });

  test("every other language has its own sentence and ends with the link", () => {
    const english = buildInviteMessage(LINK, "English");
    for (const language of ["Arabic", "Farsi", "Pashto", "Turkish", "Urdu", "Spanish", "French"]) {
      const text = buildInviteMessage(LINK, language);
      expect(text).not.toBe(english);
      expect(text.split("\n")).toHaveLength(2);
      expect(text.endsWith(`\n${LINK}`)).toBe(true);
    }
  });
});
