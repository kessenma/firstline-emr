// The chat messages a patient gets about a prescription, as they are sent (plan
// docs/features/specialties-and-demo-entry, "The remaining words", phase W4): the English says
// "your clinician". Nothing is sent here; the texts are built and read.
import { describe, expect, test } from "bun:test";
import {
  buildCancellationMessage,
  buildCancellationTelegramPayload,
  buildPrescriptionTelegramPayload,
} from "./prescription-message";

const LINK = "https://emr.example.org/rx/abc";

describe("the cancellation message to a patient", () => {
  test("cancelled by the prescriber, with the reason between the two sentences", () => {
    expect(buildCancellationMessage({ language: "English", role: "doctor", reason: " Wrong dose. " })).toBe(
      [
        "Your clinician has cancelled your prescription. Please do not take it to a pharmacy.",
        "Reason: Wrong dose.",
        "If you still need this medication, please contact your clinician.",
      ].join("\n"),
    );
  });

  test("cancelled by the pharmacy: its own first sentence, the same closing", () => {
    expect(buildCancellationMessage({ language: "English", role: "pharmacist" })).toBe(
      [
        "Your pharmacy could not fill your prescription, so it has been cancelled.",
        "If you still need this medication, please contact your clinician.",
      ].join("\n"),
    );
  });

  test("a language the app does not know, or none, reads in English", () => {
    const english = buildCancellationMessage({ language: "English", role: "doctor" });
    for (const language of ["Klingon", "", null, undefined]) {
      expect(buildCancellationMessage({ language, role: "doctor" })).toBe(english);
    }
  });

  // A chat message has no markup. In a line that starts in Arabic, a reason typed as
  // "40 mg out of stock" showed as "mg out of stock 40". The two invisible marks keep the
  // reason one run that takes its direction from its own first letter.
  test("in a right-to-left language the reason is kept apart from the label, so a dose in it reads in order", () => {
    const START = "\u2068"; // first strong isolate
    const END = "\u2069"; // pop directional isolate
    for (const [language, label] of [
      ["Arabic", "السبب"],
      ["Farsi", "دلیل"],
      ["Pashto", "دلیل"],
      ["Urdu", "وجہ"],
    ]) {
      const lines = buildCancellationMessage({ language, role: "pharmacist", reason: "40 mg out of stock" }).split("\n");
      expect(lines).toHaveLength(3);
      expect(lines[1]).toBe(`${label}: ${START}40 mg out of stock${END}`);
    }
  });

  test("in a left-to-right language the reason line is as it was, with no added marks", () => {
    for (const [language, label] of [
      ["English", "Reason"],
      ["Spanish", "Motivo"],
      ["French", "Motif"],
      ["Turkish", "Sebep"],
    ]) {
      const text = buildCancellationMessage({ language, role: "pharmacist", reason: "40 mg out of stock" });
      expect(text.split("\n")[1]).toBe(`${label}: 40 mg out of stock`);
      expect(text).not.toMatch(/[\u2066-\u2069\u200e\u200f]/);
    }
  });

  test("a message without a reason carries no marks in any language", () => {
    for (const language of ["Arabic", "Farsi", "Pashto", "Urdu", "English"]) {
      expect(buildCancellationMessage({ language, role: "doctor" })).not.toMatch(/[\u2066-\u2069]/);
    }
  });

  test("the chat gets exactly that text, with the signature in the same message", () => {
    expect(buildCancellationTelegramPayload({ language: "English", role: "doctor" })).toEqual({
      text: buildCancellationMessage({ language: "English", role: "doctor" }),
      signatureMode: "inline",
    });
  });
});

describe("the prescription message to a patient", () => {
  test("the link is the last line, the code is a message of its own, and no line says doctor", () => {
    const built = buildPrescriptionTelegramPayload({
      rxOrder: { patientRxUrl: LINK },
      language: "English",
      accessCode: "123456",
    });
    if (!built.ok) throw new Error("the message was not built");
    const lines = built.payload.text.split("\n");
    expect(lines[lines.length - 1]).toBe(`${LINK}?lang=English`);
    expect(built.payload.followUps).toEqual(["123456"]);
    expect(built.payload.signatureMode).toBe("separate");
    expect(built.payload.text).not.toMatch(/doctor/i);
  });
});
