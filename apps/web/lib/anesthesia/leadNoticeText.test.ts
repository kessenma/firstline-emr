// lib/anesthesia/leadNoticeText.test.ts
// The sentence a newly marked head of anesthesia reads. The notice opens the mission's
// Anesthesia settings on the web and in the phone app (its catalog entry opens the phone's
// screen), so the sentence must not say the settings are on the web only.
import { describe, expect, test } from "bun:test";
import { noticeKind } from "@firstline/shared/notifications";
import { round2NoticeText } from "./round2Notices";

describe("the notice to a newly marked head of anesthesia", () => {
  const withAddress = round2NoticeText.leadMarked("Made-up admin", "Made-up mission", "https://example.org/anesthesia-settings/m-1");
  const without = round2NoticeText.leadMarked("Made-up admin", "Made-up mission", null);

  test("says whose the settings are and where to find them", () => {
    expect(withAddress).toBe(
      "Made-up admin marked you as head of anesthesia for Made-up mission. Its Anesthesia settings are yours to set: https://example.org/anesthesia-settings/m-1",
    );
    expect(without).toBe(
      "Made-up admin marked you as head of anesthesia for Made-up mission. Its Anesthesia settings are yours to set (Theatre list, Anesthesia settings).",
    );
  });

  test("does not say the settings are on the web: the phone has the page too", () => {
    for (const sentence of [withAddress, without]) expect(sentence).not.toMatch(/on the web/i);
    // What makes that true: the notice opens the settings screen of the phone app.
    expect(noticeKind("anesthesia.lead_marked")?.opens).toBe("screen:AnesthesiaSettings");
  });

  test("calls the mark no kind of account", () => {
    for (const sentence of [withAddress, without]) expect(sentence).not.toMatch(/user type|account type/i);
  });
});
