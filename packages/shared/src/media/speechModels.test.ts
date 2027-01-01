import { describe, expect, test } from "bun:test";
import { LanguagesList, normalizeLanguage, LANGUAGE_TO_BCP47 } from "../constants/languages";
import {
  SPEECH_UNSUPPORTED_LANGUAGES,
  TINYASR_HF_REVISION,
  TINYASR_PACKS,
  TINYASR_VAD,
  speechModelUrl,
  speechPackById,
  speechPackFor,
  speechPackSpaceNeeded,
} from "./speechModels";

describe("speech packs", () => {
  test("every patient language has a pack or a sentence saying why not", () => {
    for (const language of LanguagesList) {
      expect(normalizeLanguage(language)).toBe(language);
      const code = LANGUAGE_TO_BCP47[language].split("-")[0];
      const pack = speechPackFor(code);
      const unsupported = SPEECH_UNSUPPORTED_LANGUAGES[code];
      expect(Boolean(pack) !== Boolean(unsupported)).toBe(true);
    }
  });

  test("Pashto has no pack (plan D8)", () => {
    expect(speechPackFor("ps")).toBeNull();
    expect(SPEECH_UNSUPPORTED_LANGUAGES.ps).toContain("Pashto");
  });

  test("German shares the French pack, Spanish the English one", () => {
    expect(speechPackFor("de")?.id).toBe("fr-de");
    expect(speechPackFor("fr")?.id).toBe("fr-de");
    expect(speechPackFor("es")?.id).toBe("en-es-it-pt");
    expect(speechPackFor("en-US")?.id).toBe("en-es-it-pt");
    expect(speechPackFor("UR")?.id).toBe("hi-mr-ur");
    expect(speechPackFor("")).toBeNull();
    expect(speechPackFor(undefined)).toBeNull();
  });

  test("every file is pinned: name, size and a SHA-256", () => {
    for (const file of [...TINYASR_PACKS, TINYASR_VAD]) {
      expect(file.file).toMatch(/\.gz$/);
      expect(file.bytes).toBeGreaterThan(1_000_000);
      expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    for (const pack of TINYASR_PACKS) {
      expect(pack.file).toBe(`${pack.id}.tzf.gz`);
      expect(speechPackById(pack.id)).toBe(pack);
    }
    expect(new Set(TINYASR_PACKS.map((p) => p.id)).size).toBe(TINYASR_PACKS.length);
  });

  test("download addresses name the pinned revision, never main", () => {
    const url = speechModelUrl(TINYASR_PACKS[0]);
    expect(url).toBe(
      `https://huggingface.co/TelegramMessenger/TinyASR/resolve/${TINYASR_HF_REVISION}/models/en-es-it-pt.tzf.gz`,
    );
    expect(url).not.toContain("/main/");
  });

  test("space needed counts the VAD only when it comes along", () => {
    const pack = TINYASR_PACKS[0];
    expect(speechPackSpaceNeeded(pack, false)).toBe(3 * pack.bytes);
    expect(speechPackSpaceNeeded(pack, true)).toBe(3 * (pack.bytes + TINYASR_VAD.bytes));
  });
});
