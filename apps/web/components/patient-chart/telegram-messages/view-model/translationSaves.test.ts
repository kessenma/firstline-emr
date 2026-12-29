// apps/web/components/patient-chart/telegram-messages/view-model/translationSaves.test.ts
//
// The chat's "Translate" button sends only translations that are new or that the click changed.
// Before, it re-sent every translated message on each click, and each one rewrote a message row
// that every phone then synced again.

import { describe, expect, test } from "bun:test";
import { translationsToSave } from "./translationSaves";
import type { TelegramMessage } from "./types";

const msg = (id: string, over: Partial<TelegramMessage> = {}): TelegramMessage => ({
  _id: id,
  text: "مرحبا",
  sender: "Patient",
  timestamp: new Date("2026-12-20T08:00:00.000Z"),
  isSelf: false,
  type: "text",
  ...over,
});
const translated = (id: string, text: string, over: Partial<TelegramMessage> = {}) =>
  msg(id, { translatedText: text, isTranslated: true, showTranslated: true, ...over });

describe("translationsToSave", () => {
  test("a second click on a chat already translated and shown sends nothing", () => {
    const shown = [translated("m-1", "Hello"), translated("m-2", "Thanks")];
    expect(translationsToSave(shown, shown.map((m) => ({ ...m })))).toEqual([]);
  });

  test("only the newly translated message is sent, not the ones translated before", () => {
    const before = [translated("m-1", "Hello"), msg("m-2")];
    const after = [translated("m-1", "Hello"), translated("m-2", "Thanks")];
    expect(translationsToSave(before, after)).toEqual([
      { id: "m-2", translatedText: "Thanks", isTranslated: true, showTranslated: true },
    ]);
  });

  test("a translation the click turned back on (shown again) is sent", () => {
    const before = [translated("m-1", "Hello", { showTranslated: false })];
    const after = [translated("m-1", "Hello")];
    expect(translationsToSave(before, after)).toEqual([
      { id: "m-1", translatedText: "Hello", isTranslated: true, showTranslated: true },
    ]);
  });

  test("a changed text is sent", () => {
    const before = [translated("m-1", "Hello")];
    const after = [translated("m-1", "Hi there")];
    expect(translationsToSave(before, after).map((s) => s.translatedText)).toEqual(["Hi there"]);
  });

  test("messages without a translation are never sent", () => {
    const before = [msg("m-1"), msg("m-2", { text: "Hello" })];
    const after = [msg("m-1"), msg("m-2", { text: "Hello" }), msg("m-3", { isTranslated: true })];
    expect(translationsToSave(before, after)).toEqual([]);
  });

  test("a message the earlier list lacks counts as new", () => {
    expect(translationsToSave([], [translated("m-9", "Hello")]).map((s) => s.id)).toEqual(["m-9"]);
  });
});
