// apps/web/components/patient-chart/telegram-messages/view-model/demoChatMessages.test.ts
//
// How a photo or voice note kept on a demo is shown in the chat thread and in
// the chart's Telegram media gallery (docs/features/demo-mode-plan.md, D10).

import { describe, expect, test } from "bun:test";
import type { DemoMediaItem } from "@/lib/demo/tryMedia";
import { demoChatMessage, demoChatPhotos, withDemoMessages } from "./demoChatMessages";
import type { TelegramMessage } from "./types";

const item = (over: Partial<DemoMediaItem> = {}): DemoMediaItem => ({
  id: "demo-media-1",
  scope: "chat:900000100",
  kind: "photo",
  url: "blob:test/1",
  fileName: "demo-sample-photo.jpg",
  mimeType: "image/jpeg",
  size: 3,
  addedAt: Date.parse("2026-12-15T08:00:30.000Z"),
  ...over,
});

const text = (id: string, at: string): TelegramMessage => ({
  _id: id,
  text: id,
  sender: "Amira Haddad",
  timestamp: new Date(at),
  isSelf: true,
  type: "text",
});

describe("a kept item as a chat message", () => {
  test("a photo: shown from its object URL, marked, with nothing to ask the server for", () => {
    const message = demoChatMessage(item());
    expect(message).toEqual({
      _id: "demo-media-1",
      text: "Image sent",
      sender: "You",
      timestamp: new Date("2026-12-15T08:00:30.000Z"),
      isSelf: true,
      type: "image",
      signedUrl: "blob:test/1",
      demoLocal: true,
    });
    // No stored file: the thread's media loader skips messages without one.
    expect(message.mediaUrl).toBeUndefined();
  });

  test("a voice note", () => {
    const message = demoChatMessage(item({ id: "v", kind: "voice", url: "blob:test/2" }));
    expect(message.type).toBe("audio");
    expect(message.text).toBe("Audio sent");
    expect(message.signedUrl).toBe("blob:test/2");
    expect(message.demoLocal).toBe(true);
  });

  test("the same item gives the same message object every time", () => {
    const kept = item();
    expect(demoChatMessage(kept)).toBe(demoChatMessage(kept));
  });
});

describe("the thread with kept items", () => {
  test("with nothing kept the very same list comes back (every other server)", () => {
    const messages = [text("a", "2026-12-15T08:00:00.000Z")];
    expect(withDemoMessages(messages, [])).toBe(messages);
  });

  test("a kept item sits where it was sent, by time", () => {
    const messages = [
      text("before", "2026-12-15T08:00:00.000Z"),
      text("after", "2026-12-15T08:01:00.000Z"),
    ];
    const shown = withDemoMessages(messages, [item()]);
    expect(shown.map((m) => m._id)).toEqual(["before", "demo-media-1", "after"]);
    // The server's list is left as it was.
    expect(messages.map((m) => m._id)).toEqual(["before", "after"]);
  });

  test("several kept items keep the order they were made in", () => {
    const first = item({ id: "one", addedAt: Date.parse("2026-12-15T08:05:00.000Z") });
    const second = item({ id: "two", kind: "voice", addedAt: Date.parse("2026-12-15T08:05:00.000Z") });
    const shown = withDemoMessages([text("a", "2026-12-15T08:00:00.000Z")], [first, second]);
    expect(shown.map((m) => m._id)).toEqual(["a", "one", "two"]);
  });

  test("an empty thread, and a message with a broken time, are handled", () => {
    expect(withDemoMessages([], [item()]).map((m) => m._id)).toEqual(["demo-media-1"]);
    const broken = { ...text("broken", "2026-12-15T08:00:00.000Z"), timestamp: new Date("not a date") };
    expect(withDemoMessages([broken], [item()]).map((m) => m._id)).toEqual(["broken", "demo-media-1"]);
  });
});

describe("the chart's Telegram media gallery", () => {
  test("gets the kept photos only, marked", () => {
    const photos = demoChatPhotos([item(), item({ id: "v", kind: "voice" })]);
    expect(photos).toEqual([{ url: "blob:test/1", fileName: "demo-sample-photo.jpg", demoLocal: true }]);
  });
});
