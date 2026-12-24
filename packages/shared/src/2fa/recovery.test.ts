import { describe, expect, test } from "bun:test";
import {
  RECOVERY_CODE_ALPHABET,
  RECOVERY_CODE_LENGTH,
  formatRecoveryCode,
  looksLikeRecoveryCode,
  normalizeRecoveryCode,
} from "./recovery";

describe("recovery codes", () => {
  test("the alphabet has 32 distinct characters without look-alikes", () => {
    expect(new Set(RECOVERY_CODE_ALPHABET).size).toBe(32);
    for (const c of ["0", "1", "I", "O"]) {
      expect(RECOVERY_CODE_ALPHABET.includes(c)).toBe(false);
    }
  });

  test("typed codes are tidied", () => {
    expect(normalizeRecoveryCode(" abcde-fghjk ")).toBe("ABCDEFGHJK");
    expect(normalizeRecoveryCode("ABCDE FGHJK")).toBe("ABCDEFGHJK");
    expect(normalizeRecoveryCode("")).toBe("");
  });

  test("only full codes from the alphabet look like codes", () => {
    expect(looksLikeRecoveryCode("abcde-fghjk")).toBe(true);
    expect(looksLikeRecoveryCode("123456")).toBe(false);
    expect(looksLikeRecoveryCode("ABCDE-FGHJ0")).toBe(false);
    expect(normalizeRecoveryCode("ABCDE-FGHJK").length).toBe(RECOVERY_CODE_LENGTH);
  });

  test("codes are shown as two groups of five", () => {
    expect(formatRecoveryCode("abcdefghjk")).toBe("ABCDE-FGHJK");
    expect(formatRecoveryCode("ABC")).toBe("ABC");
  });
});
