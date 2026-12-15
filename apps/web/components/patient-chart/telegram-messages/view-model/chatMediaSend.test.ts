// apps/web/components/patient-chart/telegram-messages/view-model/chatMediaSend.test.ts
//
// A photo or a voice note in the patient chat. On a demo it is kept on the
// device and no request is made; on an organization's server the requests are
// the ones the chat always made (docs/features/demo-mode-plan.md, D10).

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { DemoUploadRefusedError, type DemoMediaInput, type DemoMediaItem } from "@/lib/demo/tryMedia";
import {
  postChatFile,
  postChatMediaMessage,
  sendChatAudio,
  sendChatImage,
  type ChatMediaDeps,
} from "./chatMediaSend";
import type { TelegramMessage } from "./types";

interface Call {
  url: string;
  init: RequestInit | undefined;
}

let calls: Call[] = [];
let answers: Array<() => Response> = [];
const realFetch = globalThis.fetch;
const realLog = console.log;
const realError = console.error;

beforeEach(() => {
  calls = [];
  answers = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    const next = answers.shift();
    return next ? next() : new Response("{}", { status: 200 });
  }) as typeof fetch;
  // The send functions log each step; keep the test output readable.
  console.log = () => {};
  console.error = () => {};
});

afterEach(() => {
  globalThis.fetch = realFetch;
  console.log = realLog;
  console.error = realError;
});

const CHAT = "900000100";
const jpg = () => new File([new Uint8Array([0xff, 0xd8, 0xff, 0x00])], "wound.jpg", { type: "image/jpeg" });
const recording = () => new File([new Uint8Array([1, 2, 3, 4, 5])], "audio_message.wav", { type: "audio/mp4" });

function harness(demo: boolean) {
  const kept: DemoMediaInput[] = [];
  let messages: TelegramMessage[] = [];
  const loading: boolean[] = [];
  const signedFor: string[] = [];
  const deps: ChatMediaDeps = {
    telegramChatId: CHAT,
    demo,
    setMessages: (update) => {
      messages = typeof update === "function" ? update(messages) : update;
    },
    setIsLoading: (value) => {
      loading.push(value);
    },
    getSignedUrl: async (filePath) => {
      signedFor.push(filePath);
      return `blob:display/${filePath}`;
    },
    keep: (input): DemoMediaItem => {
      kept.push(input);
      return {
        id: `kept-${kept.length}`,
        scope: input.scope,
        kind: input.kind,
        url: "blob:test/1",
        fileName: input.fileName ?? "x",
        mimeType: input.blob.type,
        size: input.blob.size,
        addedAt: 1,
      };
    },
  };
  return { deps, kept, loading, signedFor, messages: () => messages };
}

const formOf = (call: Call) => call.init?.body as FormData;

/** FormData hands back its own File object: compare what is in it. */
async function expectSameFile(got: FormDataEntryValue | null, sent: Blob & { name?: string }) {
  expect(got).toBeInstanceOf(Blob);
  const file = got as File;
  expect(file.name).toBe(sent.name ?? file.name);
  expect(file.type).toBe(sent.type);
  expect(file.size).toBe(sent.size);
  expect([...new Uint8Array(await file.arrayBuffer())]).toEqual([...new Uint8Array(await sent.arrayBuffer())]);
}


describe("on a demo", () => {
  test("a photo is kept on the device: no request, nothing added to the server's messages", async () => {
    const h = harness(true);
    const file = jpg();
    await sendChatImage(h.deps, file);

    expect(calls).toEqual([]);
    expect(h.kept).toHaveLength(1);
    expect(h.kept[0]).toEqual({ scope: `chat:${CHAT}`, kind: "photo", blob: file, fileName: "wound.jpg" });
    expect(h.messages()).toEqual([]);
    expect(h.loading).toEqual([]);
    expect(h.signedFor).toEqual([]);
  });

  test("a voice note is kept on the device: no request", async () => {
    const h = harness(true);
    const blob = recording();
    await sendChatAudio(h.deps, blob, 7);

    expect(calls).toEqual([]);
    expect(h.kept).toHaveLength(1);
    expect(h.kept[0].scope).toBe(`chat:${CHAT}`);
    expect(h.kept[0].kind).toBe("voice");
    expect(h.kept[0].blob).toBe(blob);
    expect(h.kept[0].durationSeconds).toBe(7);
    expect(h.messages()).toEqual([]);
    expect(h.loading).toEqual([]);
  });

  test("the two functions that send refuse before any request (second line)", async () => {
    const form = new FormData();
    form.append("file", jpg());
    await expect(postChatFile(`/api/telegram-thread/${CHAT}/upload-photo`, form, true)).rejects.toBeInstanceOf(
      DemoUploadRefusedError,
    );
    await expect(postChatFile(`/api/telegram-thread/${CHAT}/upload-audio`, form, true)).rejects.toBeInstanceOf(
      DemoUploadRefusedError,
    );
    await expect(
      postChatMediaMessage(`/api/telegram-thread/${CHAT}/send-photo`, { mediaUrl: "blob:x", caption: "c" }, true),
    ).rejects.toBeInstanceOf(DemoUploadRefusedError);
    await expect(
      postChatMediaMessage(`/api/telegram-thread/${CHAT}/send-audio`, { mediaUrl: "data:x", caption: "c" }, true),
    ).rejects.toBeInstanceOf(DemoUploadRefusedError);
    expect(calls).toEqual([]);
  });
});

describe("on an organization's server", () => {
  test("a photo makes the two requests the chat always made, then shows the message", async () => {
    const h = harness(false);
    const file = jpg();
    answers = [
      () => Response.json({ signedUrl: "https://storage.example/p.jpg?sig=1", filePath: "dev/telegram/photos/900000100/p.jpg" }),
      () => Response.json({ savedMessage: { _id: "msg-1", timestamp: "2026-12-15T08:00:00.000Z" } }),
    ];

    await sendChatImage(h.deps, file);

    expect(h.kept).toEqual([]);
    expect(calls).toHaveLength(2);

    expect(calls[0].url).toBe(`/api/telegram-thread/${CHAT}/upload-photo`);
    expect(Object.keys(calls[0].init ?? {}).sort()).toEqual(["body", "method"]);
    expect(calls[0].init?.method).toBe("POST");
    expect([...formOf(calls[0]).keys()]).toEqual(["file", "telegramChatId"]);
    await expectSameFile(formOf(calls[0]).get("file"), file);
    expect(formOf(calls[0]).get("telegramChatId")).toBe(CHAT);

    expect(calls[1].url).toBe(`/api/telegram-thread/${CHAT}/send-photo`);
    expect(calls[1].init).toEqual({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"mediaUrl":"https://storage.example/p.jpg?sig=1","caption":"Optional caption for the image"}',
    });

    expect(h.signedFor).toEqual(["dev/telegram/photos/900000100/p.jpg"]);
    expect(h.messages()).toEqual([
      {
        _id: "msg-1",
        text: "Image sent",
        sender: "You",
        timestamp: new Date("2026-12-15T08:00:00.000Z"),
        isSelf: true,
        type: "image",
        mediaUrl: "dev/telegram/photos/900000100/p.jpg",
        signedUrl: "blob:display/dev/telegram/photos/900000100/p.jpg",
      },
    ]);
    expect(h.loading).toEqual([true, false]);
  });

  test("a voice note makes the two requests the chat always made, then shows the message", async () => {
    const h = harness(false);
    const blob = recording();
    answers = [
      () => Response.json({ signedUrl: "https://storage.example/a.wav?sig=2", filePath: "dev/telegram/audio/900000100/a.wav" }),
      () => Response.json({ savedMessage: { _id: "msg-2", timestamp: "2026-12-15T08:01:00.000Z" } }),
    ];

    await sendChatAudio(h.deps, blob, 3.4);

    expect(h.kept).toEqual([]);
    expect(calls).toHaveLength(2);

    expect(calls[0].url).toBe(`/api/telegram-thread/${CHAT}/upload-audio`);
    expect(Object.keys(calls[0].init ?? {}).sort()).toEqual(["body", "method"]);
    expect(calls[0].init?.method).toBe("POST");
    expect([...formOf(calls[0]).keys()]).toEqual(["file", "telegramChatId", "duration"]);
    await expectSameFile(formOf(calls[0]).get("file"), blob);
    expect(formOf(calls[0]).get("telegramChatId")).toBe(CHAT);
    expect(formOf(calls[0]).get("duration")).toBe("3.4");

    expect(calls[1].url).toBe(`/api/telegram-thread/${CHAT}/send-audio`);
    expect(calls[1].init).toEqual({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"mediaUrl":"https://storage.example/a.wav?sig=2","caption":"Audio message (3 seconds)"}',
    });

    expect(h.messages()).toEqual([
      {
        _id: "msg-2",
        text: "Audio sent",
        sender: "You",
        timestamp: new Date("2026-12-15T08:01:00.000Z"),
        isSelf: true,
        type: "audio",
        mediaUrl: "dev/telegram/audio/900000100/a.wav",
        signedUrl: "https://storage.example/a.wav?sig=2",
      },
    ]);
    expect(h.loading).toEqual([true, false]);
  });

  test("a failed upload stops there, as before: one request, no message", async () => {
    const h = harness(false);
    answers = [() => new Response("{}", { status: 500 })];
    await sendChatImage(h.deps, jpg());
    expect(calls).toHaveLength(1);
    expect(h.messages()).toEqual([]);
    expect(h.loading).toEqual([true, false]);
  });

  test("without a chat nothing happens, demo or not", async () => {
    for (const demo of [true, false]) {
      const h = harness(demo);
      h.deps.telegramChatId = "";
      await sendChatImage(h.deps, jpg());
      await sendChatAudio(h.deps, recording(), 2);
      expect(calls).toEqual([]);
      expect(h.kept).toEqual([]);
    }
  });
});
