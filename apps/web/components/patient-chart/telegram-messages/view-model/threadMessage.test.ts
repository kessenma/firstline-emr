// apps/web/components/patient-chart/telegram-messages/view-model/threadMessage.test.ts
//
// The chart's chat reads a saved translation from the thread's list. The list names a
// message `id` (lib/telegram-db-helpers.ts, the demo seed); a translation saved on a phone
// or on the web is stored there as translatedText / isTranslated / showTranslated.

import { describe, expect, test } from "bun:test";
import { messageFromThread, type ThreadListMessage } from "./threadMessage";

const listed = (over: Partial<ThreadListMessage> = {}): ThreadListMessage => ({
  id: "msg-0001",
  text: "مرحبا دكتور",
  sender: "patient",
  timestamp: "2026-12-20T08:00:00.000Z",
  type: "text",
  ...over,
});

describe("messageFromThread", () => {
  test("keeps the list's id, so toggles and saves name the message", () => {
    const m = messageFromThread(listed(), { selfName: "Amira Haddad" });
    expect(m._id).toBe("msg-0001");
  });

  test("an older entry that carries _id keeps it", () => {
    const m = messageFromThread(listed({ id: undefined, _id: "old-7" }), { selfName: "x" });
    expect(m._id).toBe("old-7");
  });

  test("a saved translation reaches the chat and is shown", () => {
    const m = messageFromThread(
      listed({ translatedText: "Hello doctor", isTranslated: true, showTranslated: true }),
      { selfName: "Amira Haddad" },
    );
    expect(m.translatedText).toBe("Hello doctor");
    expect(m.isTranslated).toBe(true);
    expect(m.showTranslated).toBe(true);
    expect(m.text).toBe("مرحبا دكتور");
  });

  test("a translation stored without a choice (the demo seed) is shown", () => {
    const m = messageFromThread(
      listed({ translatedText: "Hello doctor", isTranslated: true }),
      { selfName: "x" },
    );
    expect(m.showTranslated).toBe(true);
  });

  test("the original stays when it was chosen", () => {
    const m = messageFromThread(
      listed({ translatedText: "Hello doctor", isTranslated: true, showTranslated: false }),
      { selfName: "x" },
    );
    expect(m.showTranslated).toBe(false);
  });

  test("no translation: nothing is marked translated", () => {
    const m = messageFromThread(listed({ translatedText: null }), { selfName: "x" });
    expect(m.translatedText).toBeUndefined();
    expect(m.isTranslated).toBe(false);
    expect(m.showTranslated).toBe(false);
  });

  test("own messages, time and media fields as before", () => {
    const m = messageFromThread(
      listed({ sender: "Amira Haddad", type: "image", mediaUrl: "chat/1.jpg" }),
      { selfName: "Amira Haddad", signedUrl: "https://files.example/1" },
    );
    expect(m.isSelf).toBe(true);
    expect(m.timestamp.toISOString()).toBe("2026-12-20T08:00:00.000Z");
    expect(m.mediaUrl).toBe("chat/1.jpg");
    expect(m.signedUrl).toBe("https://files.example/1");
  });
});
