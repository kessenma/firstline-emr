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
