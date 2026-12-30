// apps/web/lib/demo/senders.test.ts
//
// The guards where things leave the server (docs/features/demo-mode-plan.md,
// D5): email, the Telegram Bot API, push and file storage.
//
// Each sender is run twice with the network replaced by a recorder:
//   - DEMO_MODE unset: it must send exactly what it sent before the guards.
//   - a demo (switch on, marker present): it must send nothing.
// Nothing here reaches a real service, and no database is used: the marker
// lookup is passed in.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { setDemoMarkerLookupForTests } from "./config";
import { setStoredPushConfigLoaderForTests } from "@/lib/push/config";
import { setGatewaySenderForTests } from "@/lib/push/runtime";
import { GatewaySender } from "@/lib/push/sender";
import type { GatewayRequest } from "@/lib/push/wire";
import { DemoBlockedError, isDemoBlockedError } from "./errors";
import { isDemoBlocked } from "@firstline/shared/demo";

const webRoot = join(import.meta.dir, "..", "..");

const ENV_KEYS = [
  "DEMO_MODE",
  "RESEND_API_KEY",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_BOT_API_URL",
  // Unset: push is off (lib/push/config.ts); pushOn() turns it on.
  "PUSH_GATEWAY_ENABLED",
  "PUSH_GATEWAY_KEY",
  "PUSH_GATEWAY_URL",
  "OBJECT_STORAGE_ENDPOINT",
  "OBJECT_STORAGE_BUCKET",
  "OBJECT_STORAGE_KEY",
  "OBJECT_STORAGE_SECRET",
] as const;

interface Call {
  url: string;
  method: string;
  body: unknown;
}

let saved: Record<string, string | undefined> = {};
let realFetch: typeof fetch;
let fetchCalls: Call[] = [];
let gatewayPosts: GatewayRequest[] = [];
let markerLookups = 0;
let fetchAnswer: () => Response = () => Response.json({ ok: true });
let realLog: typeof console.log;

const asDemo = () => {
  process.env.DEMO_MODE = "true";
};

const pushOn = () => {
  process.env.PUSH_GATEWAY_ENABLED = "true";
  process.env.PUSH_GATEWAY_KEY = "k-test";
  process.env.PUSH_GATEWAY_URL = "http://gw.test";
};

/** The gateway path's sender with its database parts faked; posts are recorded. */
function recordingSender(): GatewaySender {
  return new GatewaySender({
    post: async (body) => {
      gatewayPosts.push(body);
      return { kind: "ok", results: body.items.map(() => ({ status: "sent" as const })) };
    },
    devices: async (userIds, kind) =>
      userIds.map((u) => ({
        id: `d-${u}`,
        userId: u,
        token: `tok-${u}-${kind}`,
        platform: kind === "voip" ? ("ios_voip" as const) : ("ios" as const),
        environment: "prod" as const,
      })),
    deactivate: async () => 0,
    botReachable: async () => new Set(),
    sendByBot: async () => [],
    notifyAdmins: async () => {},
    now: () => 0,
    setTimer: () => {},
    log: () => {},
  });
}

beforeEach(() => {
  saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  // Emptied, not deleted: db/connection loads the repo's .env the first time
  // it is imported and fills in whatever is missing. An empty value stays
  // empty, so a developer's real bot token or mail key can never be used here.
  for (const k of ENV_KEYS) process.env[k] = "";
  fetchCalls = [];
  gatewayPosts = [];
  markerLookups = 0;
  fetchAnswer = () => Response.json({ ok: true });

  // No stored push settings: push is on only where a test calls pushOn().
  setStoredPushConfigLoaderForTests(async () => null);
  setGatewaySenderForTests(recordingSender());

  // The marker is always "present" here: only the switch decides.
  setDemoMarkerLookupForTests(async () => {
    markerLookups += 1;
    return true;
  });

  realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const text = typeof init?.body === "string" ? init.body : "";
    fetchCalls.push({
      url: String(input instanceof Request ? input.url : input),
      method: init?.method ?? "GET",
      body: text ? JSON.parse(text) : null,
    });
    return fetchAnswer();
  }) as typeof fetch;

  realLog = console.log;
  console.log = () => {};
});

afterEach(() => {
  globalThis.fetch = realFetch;
  console.log = realLog;
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  setDemoMarkerLookupForTests(null);
  setStoredPushConfigLoaderForTests(null);
  setGatewaySenderForTests(null);
});

describe("email (sendEmail)", () => {
  const mail = { to: "someone@example.org", subject: "Hello", html: "<p>Hi</p>" };

  test("DEMO_MODE unset: the email goes to the provider as before", async () => {
    process.env.RESEND_API_KEY = "re_test";
    fetchAnswer = () => Response.json({ id: "provider-id" });
    const { sendEmail } = await import("@/utils/emails/resend-config");
    const data = await sendEmail(mail);

    expect(fetchCalls.length).toBe(1);
    expect(fetchCalls[0].url).toContain("/emails");
    expect(fetchCalls[0].method).toBe("POST");
    expect(fetchCalls[0].body).toMatchObject({
      to: [mail.to],
      subject: mail.subject,
      html: mail.html,
    });
    expect(data).toEqual({ id: "provider-id" } as typeof data);
    expect(markerLookups).toBe(0);
  });

  test("a demo: success reported, nothing sent", async () => {
    asDemo();
    process.env.RESEND_API_KEY = "re_test";
    const { sendEmail } = await import("@/utils/emails/resend-config");
    const data = await sendEmail(mail);

    expect(fetchCalls).toEqual([]);
    expect(String(data?.id).startsWith("demo-")).toBe(true);
  });
});

describe("Telegram (lib/telegram-send)", () => {
  const payload = { chat_id: "900000100", text: "Your surgery is on Thursday." };
  const cloud = ["https://api", "telegram", "org"].join(".");

  test("DEMO_MODE unset: the call reaches the Bot API with the same body", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "1:test";
    fetchAnswer = () => Response.json({ ok: true, result: { message_id: 7 } });
    const { callTelegramBotApi, telegramSendAvailable } = await import("@/lib/telegram-send");

    expect(await telegramSendAvailable()).toBe(true);
    const response = await callTelegramBotApi("sendMessage", payload);
    expect(fetchCalls).toEqual([
      { url: `${cloud}/bot1:test/sendMessage`, method: "POST", body: payload },
    ]);
    expect(await response.json()).toEqual({ ok: true, result: { message_id: 7 } });
    expect(markerLookups).toBe(0);
  });

  test("DEMO_MODE unset: TELEGRAM_BOT_API_URL is used, except where a caller opts out", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "1:test";
    process.env.TELEGRAM_BOT_API_URL = "http://bot-api.internal:8081";
    const { callTelegramBotApi } = await import("@/lib/telegram-send");

    await callTelegramBotApi("sendAudio", { chat_id: "1", audio: "https://files/a.ogg" });
    await callTelegramBotApi(
      "sendPhoto",
      { chat_id: "1", photo: "https://files/p.jpg" },
      { ignoreApiUrlSetting: true },
    );
    expect(fetchCalls.map((c) => c.url)).toEqual([
      "http://bot-api.internal:8081/bot1:test/sendAudio",
      `${cloud}/bot1:test/sendPhoto`,
    ]);
  });

  test("DEMO_MODE unset: Telegram's refusal comes back untouched", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "1:test";
    fetchAnswer = () =>
      new Response(JSON.stringify({ ok: false, description: "chat not found" }), { status: 400 });
    const { callTelegramBotApi } = await import("@/lib/telegram-send");
    const response = await callTelegramBotApi("sendMessage", payload);
    expect(response.ok).toBe(false);
    expect(response.status).toBe(400);
    expect(await response.text()).toContain("chat not found");
  });

  test("DEMO_MODE unset, no bot token: not available, and a call throws as before", async () => {
    const { callTelegramBotApi, telegramSendAvailable, TelegramNotConfiguredError } =
      await import("@/lib/telegram-send");
    expect(await telegramSendAvailable()).toBe(false);
    await expect(callTelegramBotApi("sendMessage", payload)).rejects.toBeInstanceOf(
      TelegramNotConfiguredError,
    );
    expect(fetchCalls).toEqual([]);
  });

  test("a demo: nobody is contacted and the answer looks like Telegram's", async () => {
    asDemo();
    const { callTelegramBotApi, telegramSendAvailable } = await import("@/lib/telegram-send");

    // No bot token on a demo server, and sending still "works".
    expect(await telegramSendAvailable()).toBe(true);
    const first = await callTelegramBotApi("sendMessage", payload);
    const second = await callTelegramBotApi("sendPhoto", {
      chat_id: "900000100",
      photo: "https://files/p.jpg",
      caption: "X-ray",
    });
    expect(fetchCalls).toEqual([]);
    expect(first.ok).toBe(true);
    expect(first.status).toBe(200);

    const a = await first.json();
    const b = await second.json();
    expect(a.ok).toBe(true);
    expect(Number.isInteger(a.result.message_id)).toBe(true);
    expect(a.result.message_id).toBeGreaterThan(0);
    expect(b.result.message_id).toBe(a.result.message_id + 1);
    expect(a.result.chat).toEqual({ id: 900000100, type: "private" });
    expect(a.result.text).toBe(payload.text);
    expect(b.result.caption).toBe("X-ray");
    expect(Number.isInteger(a.result.date)).toBe(true);
  });

  test("a demo with a bot token set: still nobody is contacted", async () => {
    asDemo();
    process.env.TELEGRAM_BOT_TOKEN = "1:test";
    const { callTelegramBotApi } = await import("@/lib/telegram-send");
    await callTelegramBotApi("sendMessage", payload);
    expect(fetchCalls).toEqual([]);
  });
});

describe("push (lib/push/gateway.ts: sendAlerts, sendRing, sendTestAlert)", () => {
  const notice = { title: "New message", body: "Open Firstline", data: { type: "message" } };
  const ring = { userId: "u1", callId: "c1", event: "invite" as const, callerId: "u2", callerName: "Omar" };

  test("DEMO_MODE unset, push on: alerts and rings go to the push gateway", async () => {
    pushOn();
    const { sendAlerts, sendRing } = await import("@/lib/push/gateway");

    const alerts = await sendAlerts(["u1", "u2"], notice);
    const voip = await sendRing(ring);

    expect(gatewayPosts.map((p) => p.items.map((i) => [i.token, i.kind]))).toEqual([
      [
        ["tok-u1-alert", "alert"],
        ["tok-u2-alert", "alert"],
      ],
      [["tok-u1-voip", "voip"]],
    ]);
    expect(alerts).toEqual({ sentUserIds: ["u1", "u2"], failedUserIds: [], deadTokens: 0 });
    expect(voip).toEqual({ delivered: 1, failed: 0 });
    expect(markerLookups).toBe(0);
  });

  test("DEMO_MODE unset, push on: the admin's test push goes to the gateway", async () => {
    pushOn();
    fetchAnswer = () => Response.json({ results: [{ status: "sent" }] });
    const { sendTestAlert } = await import("@/lib/push/gateway");
    const sent = await sendTestAlert({ id: "d1", userId: "u1", platform: "ios", environment: "prod", token: "abc" });

    expect(fetchCalls.length).toBe(1);
    expect(fetchCalls[0].url).toBe("http://gw.test/v1/push");
    expect(fetchCalls[0].method).toBe("POST");
    expect(fetchCalls[0].body).toMatchObject({
      items: [{ token: "abc", kind: "alert", alert: { title: "Test Notification" }, data: { type: "test", device_id: "d1" } }],
    });
    expect(sent).toEqual({ ok: true, result: { status: "sent" } });
  });

  test("DEMO_MODE unset, push off: nothing leaves", async () => {
    const { sendAlerts, sendRing } = await import("@/lib/push/gateway");
    expect(await sendAlerts(["u1"], notice)).toEqual({ sentUserIds: [], failedUserIds: [], deadTokens: 0 });
    expect(await sendRing(ring)).toEqual({ delivered: 0, failed: 0 });
    expect(gatewayPosts).toEqual([]);
    expect(fetchCalls).toEqual([]);
  });

  test("a demo: no push leaves, and nothing is reported as failed", async () => {
    asDemo();
    pushOn();
    const { sendAlerts, sendRing } = await import("@/lib/push/gateway");

    const alerts = await sendAlerts(["u1", "u2"], notice);
    const voip = await sendRing(ring);
    const cancel = await sendRing({ ...ring, event: "cancel" });

    expect(gatewayPosts).toEqual([]);
    expect(fetchCalls).toEqual([]);
    expect(alerts).toEqual({ sentUserIds: [], failedUserIds: [], deadTokens: 0 });
    expect(voip).toEqual({ delivered: 0, failed: 0 });
    expect(cancel).toEqual({ delivered: 0, failed: 0 });
  });
});

describe("file storage (storageService.upload)", () => {
  const before = {
    secret: process.env.NEXTAUTH_SECRET,
    address: process.env.NEXTAUTH_URL,
    storageKey: process.env.FIRSTLINE_STORAGE_KEY,
  };
  afterEach(() => {
    for (const [name, value] of [
      ["NEXTAUTH_SECRET", before.secret],
      ["NEXTAUTH_URL", before.address],
      ["FIRSTLINE_STORAGE_KEY", before.storageKey],
    ] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  async function service() {
    process.env.OBJECT_STORAGE_ENDPOINT = "http://127.0.0.1:9";
    process.env.OBJECT_STORAGE_BUCKET = "test-bucket";
    process.env.OBJECT_STORAGE_KEY = "test-key";
    process.env.OBJECT_STORAGE_SECRET = "test-secret";
    // The upload's link is signed with the server's sign-in secret (lib/storage/fileLinks.ts).
    process.env.NEXTAUTH_SECRET = "made-up-test-secret";
    process.env.NEXTAUTH_URL = "https://emr.example.org";
    // Files are stored encrypted with the server's storage key (lib/storage/storageKey.ts).
    process.env.FIRSTLINE_STORAGE_KEY = randomBytes(32).toString("hex");
    const { StorageService } = await import("@/lib/storage/storage-service");
    const storage = new StorageService();
    const sent: Array<{ command: string; input: Record<string, unknown> }> = [];
    // Replace the wire, keep the client: signing a link needs its settings.
    const client = (storage as unknown as { s3Client: { send: unknown } }).s3Client;
    client.send = async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
      sent.push({ command: command.constructor.name, input: command.input });
      return {};
    };
    return { storage, sent };
  }
  const file = {
    file: Buffer.from("made-up note"),
    fileName: "note.txt",
    contentType: "text/plain",
    basePath: "patients/test",
  };

  test("DEMO_MODE unset: the file is stored, encrypted", async () => {
    const { storage, sent } = await service();
    const result = await storage.upload(file);

    expect(sent.length).toBe(1);
    expect(sent[0].command).toBe("PutObjectCommand");
    expect(sent[0].input.Bucket).toBe("test-bucket");
    expect(sent[0].input.ContentType).toBe("text/plain");
    expect(String(sent[0].input.Key)).toContain("patients/test/");
    expect(String(sent[0].input.Key).endsWith("note.txt")).toBe(true);
    expect((sent[0].input.Body as Buffer).includes(file.file)).toBe(false);
    expect(result.filePath).toBe(String(sent[0].input.Key));
    // A link this server answers, never the storage service's address.
    expect(result.signedUrl).toStartWith("https://emr.example.org/api/media/file/");
    expect(result.signedUrl).not.toContain("127.0.0.1:9");
    expect(markerLookups).toBe(0);
  });

  test("a demo: refused with the contract's 403, nothing stored", async () => {
    asDemo();
    const { storage, sent } = await service();

    let thrown: unknown;
    try {
      await storage.upload(file);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(DemoBlockedError);
    expect(isDemoBlockedError(thrown)).toBe(true);
    const blocked = thrown as DemoBlockedError;
    expect(isDemoBlocked(blocked.status, blocked.body)).toBe(true);
    expect(sent).toEqual([]);
  });
});

describe("patient messages sent through the Telegram package", () => {
  // Run in a child process: under bun, loading node-telegram-bot-api makes
  // later imports load fresh copies of every module, which would undo the
  // recorders above for the tests that follow.
  //
  // The bot token is pinned empty, so the old code reaches for the bot, fails
  // before any network call and logs the failure. Counting those log lines
  // shows whether each helper tried to send.
  function attemptsInChild(demoMode: string): number {
    const code = `
      const { setDemoMarkerLookupForTests } = await import("./lib/demo/config");
      setDemoMarkerLookupForTests(async () => true);
      const reg = await import("./utils/telegram/signupConfirmation");
      const del = await import("./utils/telegram/sendPatientDeletionMessage");
      let attempts = 0;
      console.error = () => { attempts += 1; };
      console.log = () => {};
      await reg.sendPatientRegistrationMessage("900000100", "Thank you");
      await del.sendPatientDeletionMessage("900000100", "A Patient", "English");
      process.stdout.write(JSON.stringify({ attempts }));
    `;
    const child = spawnSync(process.execPath, ["-e", code], {
      cwd: webRoot,
      env: { ...process.env, DEMO_MODE: demoMode, TELEGRAM_BOT_TOKEN: "", DATABASE_URL: "" },
      encoding: "utf8",
    });
    expect(`exit ${child.status}: ${child.stderr.slice(0, 300)}`).toBe("exit 0: ");
    return JSON.parse(child.stdout).attempts;
  }

  test("DEMO_MODE unset: both helpers still try to send", () => {
    expect(attemptsInChild("")).toBe(2);
  });

  test("a demo: neither reaches for the bot", () => {
    expect(attemptsInChild("true")).toBe(0);
  });
});

describe("the switch alone is not enough", () => {
  test("DEMO_MODE=true without the marker: every sender behaves as on a real server", async () => {
    asDemo();
    const warnings: string[] = [];
    setDemoMarkerLookupForTests(async () => false, (m) => warnings.push(m));
    process.env.TELEGRAM_BOT_TOKEN = "1:test";
    pushOn();

    const { callTelegramBotApi } = await import("@/lib/telegram-send");
    const { sendAlerts } = await import("@/lib/push/gateway");
    await callTelegramBotApi("sendMessage", { chat_id: "1", text: "x" });
    await sendAlerts(["u1"], { title: "t", body: "b" });

    expect(fetchCalls.length).toBe(1);
    expect(gatewayPosts.length).toBe(1);
    expect(warnings.length).toBe(1);
  });
});
