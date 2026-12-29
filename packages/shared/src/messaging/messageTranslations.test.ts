import { describe, expect, test } from "bun:test";
import { isMessageTranslationItem, readMessageTranslationItem, updateTranslationsBody } from "./messageTranslations";

describe("the body that saves translations on a chat's messages", () => {
  test("names each message by id and marks it translated and shown", () => {
    expect(updateTranslationsBody([{ id: "m-1", translatedText: "Hello" }])).toEqual({
      translations: [{ id: "m-1", translatedText: "Hello", isTranslated: true, showTranslated: true }],
    });
  });

  test("keeps the order and carries nothing else along", () => {
    const body = updateTranslationsBody([
      { id: "m-2", translatedText: "Two", extra: "x" } as { id: string; translatedText: string },
      { id: "m-1", translatedText: "One" },
    ]);
    expect(body.translations.map((t) => t.id)).toEqual(["m-2", "m-1"]);
    expect(Object.keys(body.translations[0]).sort()).toEqual(["id", "isTranslated", "showTranslated", "translatedText"]);
  });

  test("every item it builds is one the route takes", () => {
    for (const item of updateTranslationsBody([{ id: "m-1", translatedText: "Hello" }]).translations) {
      expect(isMessageTranslationItem(item)).toBe(true);
    }
  });
});

describe("what the route takes as one item", () => {
  test("an id and a text, with or without the two marks", () => {
    expect(isMessageTranslationItem({ id: "m-1", translatedText: "Hello" })).toBe(true);
    expect(isMessageTranslationItem({ id: "m-1", translatedText: "Hello", isTranslated: true, showTranslated: false })).toBe(true);
  });

  test("not an item that names its message another way, or has no text", () => {
    expect(isMessageTranslationItem({ messageId: "m-1", translatedText: "Hello" })).toBe(false);
    expect(isMessageTranslationItem({ id: "", translatedText: "Hello" })).toBe(false);
    expect(isMessageTranslationItem({ id: "m-1" })).toBe(false);
    expect(isMessageTranslationItem({ id: "m-1", translatedText: "" })).toBe(false);
    expect(isMessageTranslationItem({ id: "m-1", translatedText: "Hello", isTranslated: "yes" })).toBe(false);
    expect(isMessageTranslationItem(null)).toBe(false);
    expect(isMessageTranslationItem("m-1")).toBe(false);
  });
});

describe("reading one item of a request, as the route does", () => {
  test("today's shape is read as it is", () => {
    expect(readMessageTranslationItem({ id: "m-1", translatedText: "Hello", isTranslated: true, showTranslated: false })).toEqual({
      id: "m-1",
      translatedText: "Hello",
      isTranslated: true,
      showTranslated: false,
    });
    expect(readMessageTranslationItem({ id: "m-1", translatedText: "Hello" })).toEqual({ id: "m-1", translatedText: "Hello" });
  });

  test("an earlier phone build's `messageId` is read as `id`", () => {
    expect(readMessageTranslationItem({ messageId: "m-1", translatedText: "Hello" })).toEqual({ id: "m-1", translatedText: "Hello" });
  });

  test("`id` wins when both are there; an empty `id` falls back to `messageId`", () => {
    expect(readMessageTranslationItem({ id: "m-1", messageId: "m-2", translatedText: "Hello" })?.id).toBe("m-1");
    expect(readMessageTranslationItem({ id: "", messageId: "m-2", translatedText: "Hello" })?.id).toBe("m-2");
  });

  test("nothing else is carried along", () => {
    expect(Object.keys(readMessageTranslationItem({ messageId: "m-1", translatedText: "Hi", extra: 1 }) ?? {})).toEqual([
      "id",
      "translatedText",
    ]);
  });

  test("still null without a message, without a text, or with a mark that is not true or false", () => {
    expect(readMessageTranslationItem({ translatedText: "Hello" })).toBeNull();
    expect(readMessageTranslationItem({ messageId: "", translatedText: "Hello" })).toBeNull();
    expect(readMessageTranslationItem({ messageId: "m-1" })).toBeNull();
    expect(readMessageTranslationItem({ messageId: "m-1", translatedText: "" })).toBeNull();
    expect(readMessageTranslationItem({ messageId: "m-1", translatedText: "Hi", showTranslated: "yes" })).toBeNull();
    expect(readMessageTranslationItem(null)).toBeNull();
    expect(readMessageTranslationItem("m-1")).toBeNull();
  });
});
