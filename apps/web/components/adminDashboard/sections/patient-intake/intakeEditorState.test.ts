// What the Patient Intake editor opens with after a reload (intakeEditorState.ts): the stored
// messages exactly as saved, since the Telegram bot sends the stored intake message as it is.

import { describe, expect, test } from "bun:test";
import { intakeEditorState, stockLanguageOf } from "./intakeEditorState";
import { defaultTelegramPrompts } from "./default-telegram-prompts";

describe("patient intake editor after a reload", () => {
  test("the admin's own message (custom) opens as saved, with its confirmation box ticked", () => {
    const s = intakeEditorState({ intakeMessage: "Hello from the clinic", confirmationMessage: "Thanks", mode: "custom" });
    expect(s).toEqual({
      mode: "custom",
      language: "English" as never,
      intakeMessage: "Hello from the clinic",
      confirmationMessage: "Thanks",
      useCustomConfirmation: true,
    });
  });

  test("a stock message picked in Arabic opens as Default with Arabic picked, not English", () => {
    const arabic = defaultTelegramPrompts.intakeMessage.Arabic;
    const s = intakeEditorState({
      intakeMessage: arabic,
      confirmationMessage: defaultTelegramPrompts.confirmationMessage.Arabic,
      mode: "default",
    });
    expect(s.mode).toBe("default");
    expect(s.language).toBe("Arabic" as never);
    expect(s.intakeMessage).toBe(arabic);
    expect(s.useCustomConfirmation).toBe(false);
  });

  test("a row marked default whose message is not a stock one (seed, phone) opens as the admin's own", () => {
    const seeded = "Welcome to the Amman Orthopedic Mission. Please fill in the short form below.";
    const s = intakeEditorState({ intakeMessage: seeded, confirmationMessage: "Thank you.", mode: "default" });
    expect(s.mode).toBe("custom");
    expect(s.intakeMessage).toBe(seeded);
    expect(s.confirmationMessage).toBe("Thank you.");
  });

  test("nothing stored yet: empty editor, the admin's own message", () => {
    expect(intakeEditorState(undefined)).toMatchObject({ mode: "custom", intakeMessage: "", confirmationMessage: "" });
  });

  test("stock messages are recognised by language, other text is not", () => {
    expect(stockLanguageOf(defaultTelegramPrompts.intakeMessage.French)).toBe("French" as never);
    expect(stockLanguageOf(` ${defaultTelegramPrompts.intakeMessage.Urdu}\n`)).toBe("Urdu" as never);
    expect(stockLanguageOf("Welcome! Please complete your registration:")).toBeNull();
    expect(stockLanguageOf("")).toBeNull();
  });
});
