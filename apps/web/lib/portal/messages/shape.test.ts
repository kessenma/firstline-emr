// apps/web/lib/portal/messages/shape.test.ts
import { describe, expect, test } from "bun:test";
import {
  acceptedUpload,
  callInviteUrl,
  chatOfMediaKey,
  cleanMessageText,
  isClientId,
  isSignatureOnly,
  mediaKeyOf,
  parseIsoDate,
  portalMessageId,
  toPortalMessage,
  type StoredChatMessage,
} from "./shape";

const ORIGIN = "https://clinic.example.org";
const opts = { bucket: "media", ownOrigins: [ORIGIN] };

function stored(over: Partial<StoredChatMessage>): StoredChatMessage {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    at: new Date("2026-12-20T10:00:00Z"),
    sender: "Dr. Lena Brandt",
    type: "text",
    text: "Hello",
    mediaUrl: null,
    originalMessage: null,
    via: null,
    ...over,
  };
}

describe("mediaKeyOf and chatOfMediaKey", () => {
  test("keys the bot and the web store for a chat", () => {
    expect(mediaKeyOf("dev/images/900000100/2026-12-20T10-00-00.jpg", "media")).toBe(
      "dev/images/900000100/2026-12-20T10-00-00.jpg",
    );
    expect(mediaKeyOf("prod/telegram/audio/900000100/a.ogg", "media")).toBe("prod/telegram/audio/900000100/a.ogg");
    expect(chatOfMediaKey("prod/telegram/photos/900000100/p.jpg")).toBe("900000100");
    expect(chatOfMediaKey("dev/thumbs/telegram/photos/900000100/p.jpg")).toBe("900000100");
  });

  test("a stored signed URL without its query becomes its key", () => {
    expect(mediaKeyOf("https://s3.example.org/media/dev/telegram/photos/900000100/p.jpg", "media")).toBe(
      "dev/telegram/photos/900000100/p.jpg",
    );
  });

  test("files that aren't a chat's are never shown", () => {
    expect(mediaKeyOf("dev/patient-media/00000000-0000-4000-8000-000000000001/x.jpg", "media")).toBeNull();
    expect(mediaKeyOf("dev/telegram/photos/../users/x.jpg", "media")).toBeNull();
    expect(mediaKeyOf("", "media")).toBeNull();
    expect(chatOfMediaKey("dev/feedback/x/y.png")).toBeNull();
  });
});

describe("callInviteUrl", () => {
  const invite = `${ORIGIN}/call?invite=abc123&lang=arabic`;
  test("the last line, on this server's /call page", () => {
    expect(callInviteUrl(`Your clinician is ready.\n${invite}`, [ORIGIN])).toBe(invite);
  });
  test("another site, another page, no invite, or text after the link: no card", () => {
    expect(callInviteUrl("Join\nhttps://evil.example.com/call?invite=abc", [ORIGIN])).toBeNull();
    expect(callInviteUrl(`Join\n${ORIGIN}/portal?invite=abc`, [ORIGIN])).toBeNull();
    expect(callInviteUrl(`Join\n${ORIGIN}/call`, [ORIGIN])).toBeNull();
    expect(callInviteUrl(`${invite}\nSee you`, [ORIGIN])).toBeNull();
    expect(callInviteUrl(`Join\n${invite}`, [])).toBeNull();
  });
});

describe("toPortalMessage", () => {
  test("the patient's own text", () => {
    const m = toPortalMessage(stored({ sender: "patient", text: "It is better" }), opts);
    expect(m).toMatchObject({ from: "me", senderName: null, type: "text", text: "It is better", translatedText: null });
    expect(m.at).toBe("2026-12-20T10:00:00.000Z");
  });

  test("staff names as stored", () => {
    expect(toPortalMessage(stored({}), opts)).toMatchObject({ from: "care_team", senderName: "Dr. Lena Brandt" });
  });

  test("a staff text sent translated: the translation, with the writer's own words as the original", () => {
    const m = toPortalMessage(stored({ text: "مرحبا", originalMessage: "Hello" }), opts);
    expect(m.text).toBe("Hello");
    expect(m.translatedText).toBe("مرحبا");
  });

  test("the patient's Telegram translation for staff is not the patient's business", () => {
    const m = toPortalMessage(stored({ sender: "patient", text: "مرحبا", originalMessage: "Hello" }), opts);
    expect(m.translatedText).toBeNull();
    expect(m.text).toBe("مرحبا");
  });

  test("photos and voice notes: key, no placeholder text", () => {
    const photo = toPortalMessage(
      stored({ sender: "patient", type: "image", text: "[Image]", mediaUrl: "dev/telegram/photos/9/p.jpg" }),
      opts,
    );
    expect(photo).toMatchObject({ type: "image", text: "", mediaKey: "dev/telegram/photos/9/p.jpg" });
    const voice = toPortalMessage(
      stored({ type: "audio", text: "Audio message - Sent by Dr. Lena Brandt", mediaUrl: "dev/telegram/audio/9/a.ogg" }),
      opts,
    );
    expect(voice).toMatchObject({ type: "audio", text: "", mediaKey: "dev/telegram/audio/9/a.ogg" });
    const captioned = toPortalMessage(
      stored({ type: "image", text: "Your scan\n\n-- Dr. Lena Brandt", mediaUrl: "dev/telegram/photos/9/s.jpg" }),
      opts,
    );
    expect(captioned.text).toBe("Your scan");
  });

  test("the sender's own Telegram signature is dropped (the portal names the sender)", () => {
    expect(toPortalMessage(stored({ text: "See you Thursday\n\n-- Dr. Lena Brandt" }), opts).text).toBe("See you Thursday");
    expect(toPortalMessage(stored({ text: "Thanks\n\n-- Someone Else" }), opts).text).toBe("Thanks\n\n-- Someone Else");
    expect(toPortalMessage(stored({ sender: "patient", text: "ok\n\n-- patient" }), opts).text).toBe("ok\n\n-- patient");
    expect(isSignatureOnly({ sender: "Dr. Lena Brandt", type: "text", text: "-- Dr. Lena Brandt" })).toBe(true);
    expect(isSignatureOnly({ sender: "patient", type: "text", text: "-- patient" })).toBe(false);
    expect(isSignatureOnly({ sender: "Dr. Lena Brandt", type: "text", text: "Hello" })).toBe(false);
    const translated = toPortalMessage(
      stored({ text: "مرحبا\n\n-- Dr. Lena Brandt", originalMessage: "Hello" }),
      opts,
    );
    expect(translated).toMatchObject({ text: "Hello", translatedText: "مرحبا" });
  });

  test("a video-call invite becomes a Join card", () => {
    const invite = `${ORIGIN}/call?invite=abc123`;
    const m = toPortalMessage(stored({ text: `Your clinician is ready for a video call.\n${invite}` }), opts);
    expect(m.card).toEqual({ kind: "call", url: invite });
    expect(m.text).toBe("Your clinician is ready for a video call.");
    const signed = toPortalMessage(stored({ text: `Ready.\n${invite}\n\n-- Dr. Lena Brandt` }), opts);
    expect(signed.card).toEqual({ kind: "call", url: invite });
    const mine = toPortalMessage(stored({ sender: "patient", text: `look\n${invite}` }), opts);
    expect(mine.card).toBeUndefined();
  });

  test("a prescription card: the line as the patient got it, the card, no translation swap", () => {
    const rx = "00000000-0000-4000-8000-0000000000aa";
    const card = { kind: "prescription" as const, id: rx };
    const m = toPortalMessage(stored({ text: "New prescription from Dr. Lena Brandt", card, via: "staff_portal" }), opts);
    expect(m).toEqual({
      id: "00000000-0000-4000-8000-000000000001",
      at: "2026-12-20T10:00:00.000Z",
      from: "care_team",
      senderName: "Dr. Lena Brandt",
      type: "text",
      text: "New prescription from Dr. Lena Brandt",
      translatedText: null,
      mediaKey: null,
      via: "staff_portal",
      card,
    });
    // Arabic patient: the Arabic line is what they got; the English one is for staff only.
    const arabic = toPortalMessage(
      stored({ text: "وصفة طبية جديدة من Dr. Lena Brandt", originalMessage: "New prescription from Dr. Lena Brandt", card }),
      opts,
    );
    expect(arabic).toMatchObject({ text: "وصفة طبية جديدة من Dr. Lena Brandt", translatedText: null, card });
    // Only a staff text carries one.
    expect(toPortalMessage(stored({ sender: "patient", text: "hi", card }), opts).card).toBeUndefined();
    expect(toPortalMessage(stored({ type: "image", mediaUrl: "dev/telegram/photos/9/p.jpg", card }), opts).card).toBeUndefined();
    expect(toPortalMessage(stored({ card: null }), opts).card).toBeUndefined();
  });

  test("reply and forward types read as text", () => {
    expect(toPortalMessage(stored({ type: "reply" }), opts).type).toBe("text");
  });
});

describe("ids, dates, texts and uploads", () => {
  test("the same client id gives the same message id, per patient", () => {
    const a = portalMessageId("p1", "client-0001");
    expect(a).toBe(portalMessageId("p1", "client-0001"));
    expect(a).not.toBe(portalMessageId("p2", "client-0001"));
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  test("client ids", () => {
    expect(isClientId("abcdEF12_-")).toBe(true);
    expect(isClientId("short")).toBe(false);
    expect(isClientId("has space in it")).toBe(false);
    expect(isClientId("x".repeat(65))).toBe(false);
    expect(isClientId(42)).toBe(false);
  });

  test("dates", () => {
    expect(parseIsoDate("2026-12-20T10:00:00.000Z")?.toISOString()).toBe("2026-12-20T10:00:00.000Z");
    expect(parseIsoDate("yesterday")).toBeNull();
    expect(parseIsoDate("2026-13-45T99:00:00Z")).toBeNull();
    expect(parseIsoDate(undefined)).toBeNull();
  });

  test("message text", () => {
    expect(cleanMessageText("  hi \r\n there ")).toBe("hi \n there");
    expect(cleanMessageText("   ")).toBeNull();
    expect(cleanMessageText("x".repeat(4001))).toBeNull();
    expect(cleanMessageText(null)).toBeNull();
  });

  test("upload types", () => {
    expect(acceptedUpload("photo", "image/jpeg")).toEqual({ contentType: "image/jpeg", ext: "jpg" });
    expect(acceptedUpload("audio", "audio/webm;codecs=opus")).toEqual({ contentType: "audio/webm", ext: "webm" });
    expect(acceptedUpload("audio", "audio/mp4")).toEqual({ contentType: "audio/mp4", ext: "m4a" });
    expect(acceptedUpload("photo", "image/svg+xml")).toBeNull();
    expect(acceptedUpload("photo", "text/html")).toBeNull();
    expect(acceptedUpload("audio", "image/jpeg")).toBeNull();
  });

  // Production runs on Bun, whose FormData takes a file's type from its name: the voice notes the
  // portal sends (`voice.<ext>`, Conversation.tsx) must still be taken as audio.
  test("voice notes as Bun's FormData hands them over", async () => {
    const boundary = "pp-upload-probe";
    for (const [name, sent] of [
      ["voice.webm", "audio/webm"],
      ["voice.ogg", "audio/ogg"],
      ["voice.m4a", "audio/mp4"],
      ["voice.mp3", "audio/mpeg"],
      ["voice.wav", "audio/wav"],
      ["voice.aac", "audio/aac"],
    ] as const) {
      const body = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${sent}\r\n\r\nabc\r\n--${boundary}--\r\n`;
      const form = await new Request("http://portal.test/", {
        method: "POST",
        body,
        headers: { "Content-Type": `multipart/form-data; boundary=${boundary}` },
      }).formData();
      const file = form.get("file") as File;
      const accepted = acceptedUpload("audio", file.type);
      expect({ name, accepted: accepted !== null }).toEqual({ name, accepted: true });
      expect(accepted?.contentType.startsWith("audio/")).toBe(true);
    }
    expect(acceptedUpload("audio", "video/webm")).toEqual({ contentType: "audio/webm", ext: "webm" });
    expect(acceptedUpload("photo", "video/webm")).toBeNull();
  });
});