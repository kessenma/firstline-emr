import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { messageCarriesMedia } from "./mediaMessages";

describe("messageCarriesMedia", () => {
  test("text messages pass", () => {
    expect(messageCarriesMedia({ text: "hello", type: "text" })).toBe(false);
    expect(messageCarriesMedia({ text: "hello" })).toBe(false);
    expect(messageCarriesMedia({ text: "hello", mediaUrl: "" })).toBe(false);
    expect(messageCarriesMedia({ text: "hello", mediaUrl: "  " })).toBe(false);
    expect(messageCarriesMedia({ text: "hello", mediaUrl: null })).toBe(false);
    expect(messageCarriesMedia({ text: "{}", type: "patient-card" })).toBe(false);
  });

  test("a media type is refused, with or without an address", () => {
    for (const type of ["image", "audio", "photo", "voice", "video", "document", "Image", " audio "]) {
      expect(messageCarriesMedia({ text: "", type })).toBe(true);
    }
  });

  test("an address is refused whatever the type says", () => {
    expect(messageCarriesMedia({ text: "x", type: "text", mediaUrl: "https://example.org/a.jpg" })).toBe(true);
    expect(messageCarriesMedia({ text: "x", mediaUrl: "data:image/png;base64,AAAA" })).toBe(true);
    expect(messageCarriesMedia({ text: "x", type: "patient-card", mediaUrl: "a" })).toBe(true);
    expect(messageCarriesMedia({ text: "x", mediaUrl: { url: "a" } })).toBe(true);
  });

  test("anything that is not an object passes to the route's own checks", () => {
    expect(messageCarriesMedia(null)).toBe(false);
    expect(messageCarriesMedia("text")).toBe(false);
    expect(messageCarriesMedia(undefined)).toBe(false);
  });
});

// The routes that save a message from JSON and store its `mediaUrl`.
const ROUTES = [
  "app/api/internal-messages/[id]/route.ts",
  "app/api/telegram-thread/[telegramChatId]/save-message/route.ts",
];

describe("routes that save a message from JSON", () => {
  for (const file of ROUTES) {
    test(`${file} asks before storing`, () => {
      const source = readFileSync(join(import.meta.dir, "..", "..", file), "utf8");
      const check = source.indexOf("messageCarriesMedia(");
      expect(check).toBeGreaterThan(-1);
      expect(source).toContain("demoBlockedBody()");
      // the check comes before the message is written
      const write = Math.max(
        source.indexOf("addMessageToThread("),
        source.indexOf("addMessageToInternalThread("),
      );
      expect(write).toBeGreaterThan(-1);
      expect(check).toBeLessThan(write);
    });
  }
});
