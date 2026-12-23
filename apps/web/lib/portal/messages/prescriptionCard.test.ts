// apps/web/lib/portal/messages/prescriptionCard.test.ts
import { describe, expect, test } from "bun:test";
import { PATIENT_LANGUAGES } from "@firstline/shared/org";
import { portalText } from "@firstline/shared/patient-portal";
import { PORTAL_CARD_KEY, prescriptionCardMessage, prescriptionCardText, storedCardOf } from "./prescriptionCard";

const RX = "00000000-0000-4000-8000-0000000000aa";
const AT = new Date("2026-12-20T10:00:00Z");
const SENDER = { name: "Omar Khalil", id: "made-up-user-id" };

describe("prescription card", () => {
  test("the line names the clinician, in every patient language", () => {
    expect(prescriptionCardText("English", "Omar Khalil")).toBe("New prescription from Omar Khalil");
    expect(prescriptionCardText("French", " Omar Khalil ")).toBe("Nouvelle ordonnance de Omar Khalil");
    // Stored languages as the chart keeps them; unknown ones read as English.
    expect(prescriptionCardText("arabic", "Omar Khalil")).toBe("وصفة طبية جديدة من Omar Khalil");
    expect(prescriptionCardText(null, "Omar Khalil")).toBe("New prescription from Omar Khalil");
    expect(prescriptionCardText("Klingon", "Omar Khalil")).toBe("New prescription from Omar Khalil");
    for (const language of PATIENT_LANGUAGES) {
      const text = prescriptionCardText(language, "Omar Khalil");
      expect(text, language).toContain("Omar Khalil");
      expect(text, language).not.toContain("{");
    }
  });

  test("the stored message: the patient's line, English for staff, the card; no link, no code", () => {
    const english = prescriptionCardMessage({ id: "m1", timestamp: AT, rxOrderId: RX, language: "English", sender: SENDER });
    expect(english).toEqual({
      id: "m1",
      text: "New prescription from Omar Khalil",
      sender: "Omar Khalil",
      senderId: "made-up-user-id",
      timestamp: AT,
      type: "text",
      [PORTAL_CARD_KEY]: { kind: "prescription", id: RX },
    });
    const arabic = prescriptionCardMessage({ id: "m2", timestamp: AT, rxOrderId: RX, language: "Arabic", sender: SENDER });
    expect(arabic.text).toBe("وصفة طبية جديدة من Omar Khalil");
    expect(arabic.originalMessage).toBe("New prescription from Omar Khalil");
    expect(arabic.mediaUrl).toBeUndefined();
    for (const language of PATIENT_LANGUAGES) {
      const m = prescriptionCardMessage({ id: "m", timestamp: AT, rxOrderId: RX, language, sender: SENDER });
      expect(m.text, language).not.toMatch(/https?:|\/rx\/|\d{4,}/);
      expect(m.text, language).toBe(portalText("chat", "prescriptionCard", language).replace("{name}", "Omar Khalil"));
    }
  });

  test("a JSON entry's card is read only when it is a prescription with a UUID", () => {
    expect(storedCardOf("prescription", RX)).toEqual({ kind: "prescription", id: RX });
    expect(storedCardOf("prescription", "../../admin")).toBeNull();
    expect(storedCardOf("call", RX)).toBeNull();
    expect(storedCardOf(null, null)).toBeNull();
  });
});
