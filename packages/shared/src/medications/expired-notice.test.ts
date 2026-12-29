// The patient's prescription page says plainly when a prescription has expired (Q17).
//
// The title is new text, so it is English in every language until a named person confirms a
// translation (the rule in docs/features/specialties-and-demo-entry, D34); the sentence under
// it is one the page already has in every language (`cancelledBody`).

import { describe, expect, test } from "bun:test";
import { Languages, LanguagesList } from "../constants/languages";
import { getPatientRxTranslator, PATIENT_RX_KEYS_TO_TRANSLATE } from "./index";

describe("the expired notice on the patient's prescription page", () => {
  test("its title is English in every language and listed for translation", () => {
    expect(PATIENT_RX_KEYS_TO_TRANSLATE).toEqual(["expiredTitle"]);
    for (const language of LanguagesList) {
      expect(getPatientRxTranslator(language)("expiredTitle")).toBe("This prescription has expired");
    }
  });

  test("the sentence under it is the page's own, already in every language", () => {
    expect(getPatientRxTranslator(Languages.ENGLISH)("cancelledBody")).toBe(
      "If you still need this medication, please contact your doctor.",
    );
    expect(getPatientRxTranslator(Languages.ARABIC)("cancelledBody")).toBe(
      "إذا كنت لا تزال بحاجة إلى هذا الدواء، يرجى الاتصال بطبيبك.",
    );
  });
});
