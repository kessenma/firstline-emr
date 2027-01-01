// apps/web/utils/telegram/postRegistrationConfirmation.test.ts
// After a patient submits the intake form, Telegram sends a confirmation. Patient intake lets
// an admin write their own (mode "custom"); it was saved but never sent. It is now sent when
// the mode is custom and it has words, otherwise the built-in one in the patient's language.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getRegistrationMessage, registrationConfirmationText } from "./postRegistrationConfirmation";

const ORG = "Hope Clinic";

describe("registrationConfirmationText", () => {
  test("custom mode with words sends the admin's words, with the organization's name", () => {
    expect(registrationConfirmationText({ mode: "custom", confirmationMessage: " Thank you, {org} will call. " }, "arabic", ORG))
      .toBe("Thank you, Hope Clinic will call.");
  });

  test("default mode, empty words or nothing saved sends the built-in message", () => {
    const builtIn = getRegistrationMessage("arabic", ORG);
    expect(registrationConfirmationText({ mode: "default", confirmationMessage: "Saved but off" }, "arabic", ORG)).toBe(builtIn);
    expect(registrationConfirmationText({ mode: "custom", confirmationMessage: "   " }, "arabic", ORG)).toBe(builtIn);
    expect(registrationConfirmationText(undefined, "arabic", ORG)).toBe(builtIn);
  });

  test("the intake form route sends it from the saved Patient intake row", () => {
    const route = readFileSync(join(import.meta.dir, "../../app/api/telegram-intake-form/[token]/route.ts"), "utf8");
    expect(route).toContain("registrationConfirmationText(savedIntake,");
    expect(route).toContain(".from(patientIntakes)");
    expect(route).not.toContain("getRegistrationMessage(");
  });
});
