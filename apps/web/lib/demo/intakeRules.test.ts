// apps/web/lib/demo/intakeRules.test.ts
//
// A demo visitor's form-only patient (docs/features/demo-telegram-plan.md,
// Phase 2B): the made-up chat id, which unfinished ones go, and the order of
// work, run against stand-ins. No database.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { isValidTelegramChatId } from "@/lib/validation";
import { setDemoMarkerLookupForTests } from "./config";
import {
  DEMO_FORM_CHAT_PREFIX,
  demoFormChatId,
  intakeFormPath,
  isDemoFormChatId,
  startDemoIntakeWith,
  unfinishedToRemove,
  type DemoIntakeSteps,
  type UnfinishedFormPatient,
} from "./intakeRules";
import { DEMO_LIMITS, DEMO_LIMIT_MESSAGE, createWindowLimit } from "./limits";

describe("the made-up chat id", () => {
  const id = demoFormChatId("7295a220d18baccd");

  test("is text no Telegram account can have", () => {
    expect(id).toBe("demo-form-7295a220d18baccd");
    expect(id.startsWith(DEMO_FORM_CHAT_PREFIX)).toBe(true);
    // Telegram's ids are whole numbers; this is not one, however it is read.
    expect(isValidTelegramChatId(id)).toBe(false);
    expect(Number.isNaN(Number(id))).toBe(true);
    expect(Number.isNaN(parseInt(id, 10))).toBe(true);
  });

  test("is told apart from seeded and real ids", () => {
    expect(isDemoFormChatId(id)).toBe(true);
    expect(isDemoFormChatId("900000100")).toBe(false);
    expect(isDemoFormChatId("-1001234567890")).toBe(false);
    expect(isDemoFormChatId(null)).toBe(false);
    expect(isDemoFormChatId(900000100)).toBe(false);
  });

  test("needs enough random characters, and takes hex only", () => {
    expect(() => demoFormChatId("abc")).toThrow();
    expect(() => demoFormChatId("12345678")).not.toThrow();
    expect(demoFormChatId("AB-12 cd_34 zz 5678")).toBe("demo-form-ab12cd345678");
  });

  test("the form's address", () => {
    expect(intakeFormPath("abc123")).toBe("/telegram-patient/abc123");
  });
});

const patientAt = (n: number): UnfinishedFormPatient => ({
  id: `patient-${String(n).padStart(2, "0")}`,
  telegramChatId: demoFormChatId(`${n}`.padStart(8, "0")),
  createdAt: new Date(Date.UTC(2026, 11, 15, 10, n)),
});

describe("unfinishedToRemove", () => {
  test("room left: nobody goes", () => {
    expect(unfinishedToRemove([], 20)).toEqual([]);
    expect(unfinishedToRemove(Array.from({ length: 19 }, (_, i) => patientAt(i)), 20)).toEqual([]);
  });

  test("full: the oldest goes when a new one starts", () => {
    const twenty = Array.from({ length: 20 }, (_, i) => patientAt(i)).reverse();
    expect(unfinishedToRemove(twenty, 20).map((p) => p.id)).toEqual(["patient-00"]);
  });

  test("over full (the limit was lowered): as many as it takes, oldest first", () => {
    const many = Array.from({ length: 23 }, (_, i) => patientAt(i));
    expect(unfinishedToRemove(many, 20).map((p) => p.id)).toEqual([
      "patient-00",
      "patient-01",
      "patient-02",
      "patient-03",
    ]);
  });
});

describe("opening a patient form", () => {
  let log: string[];
  let unfinished: UnfinishedFormPatient[];
  let demo: boolean;
  let failAt: "chat" | "token" | null;
  let made: number;
  let steps: DemoIntakeSteps;

  beforeEach(() => {
    log = [];
    unfinished = [];
    demo = true;
    failAt = null;
    made = 0;
    const starts = createWindowLimit(DEMO_LIMITS.formStart);
    steps = {
      isDemo: async () => demo,
      allowStart: (address, nowMs) => starts.allow(address, nowMs),
      limitMessage: DEMO_LIMIT_MESSAGE,
      keepUnfinished: DEMO_LIMITS.unfinishedFormPatients,
      unfinished: async () => {
        log.push("list unfinished");
        return unfinished;
      },
      remove: async (patient) => {
        log.push(`remove ${patient.id}`);
        unfinished = unfinished.filter((p) => p.id !== patient.id);
      },
      randomHex: () => `${++made}`.padStart(16, "0"),
      createPatient: async (telegramChatId) => {
        log.push(`patient ${telegramChatId}`);
        const patient = {
          id: `new-${made}`,
          telegramChatId,
          createdAt: new Date(Date.UTC(2026, 11, 15, 12, made)),
        };
        unfinished.push(patient);
        return patient;
      },
      createChat: async (telegramChatId, patientId) => {
        if (failAt === "chat") throw new Error("no chat row");
        log.push(`chat ${telegramChatId} for ${patientId}`);
      },
      createFormToken: async (patientId, telegramChatId) => {
        if (failAt === "token") throw new Error("no token");
        log.push(`token for ${patientId} ${telegramChatId}`);
        return `token-${patientId}`;
      },
    };
  });

  test("a patient, a chat row and a form token under one made-up id", async () => {
    const started = await startDemoIntakeWith(steps, "203.0.113.7", 1000);
    expect(started).toEqual({
      ok: true,
      patientId: "new-1",
      formPath: "/telegram-patient/token-new-1",
    });
    expect(log).toEqual([
      "list unfinished",
      "patient demo-form-0000000000000001",
      "chat demo-form-0000000000000001 for new-1",
      "token for new-1 demo-form-0000000000000001",
    ]);
  });

  test("not a demo: 404, and nothing is looked at", async () => {
    demo = false;
    expect(await startDemoIntakeWith(steps, "203.0.113.7", 1000)).toEqual({
      ok: false,
      status: 404,
      error: "Not found",
    });
    expect(log).toEqual([]);
    // Not counted either: the limit is the demo's business.
    demo = true;
    for (let i = 0; i < 5; i++) {
      expect((await startDemoIntakeWith(steps, "203.0.113.7", 2000 + i)).ok).toBe(true);
    }
  });

  test("the sixth from one address in 10 minutes: 429, and nothing is made", async () => {
    for (let i = 0; i < 5; i++) {
      expect((await startDemoIntakeWith(steps, "203.0.113.7", 1000 + i)).ok).toBe(true);
    }
    const before = [...log];
    expect(await startDemoIntakeWith(steps, "203.0.113.7", 2000)).toEqual({
      ok: false,
      status: 429,
      error: "Too many tries. Wait a few minutes.",
    });
    expect(log).toEqual(before);
    // Another visitor at the same moment is not held up.
    expect((await startDemoIntakeWith(steps, "198.51.100.20", 2000)).ok).toBe(true);
    // And the first one may start again 10 minutes after their first try.
    expect((await startDemoIntakeWith(steps, "203.0.113.7", 1000 + 10 * 60_000)).ok).toBe(true);
  });

  test("two visitors at once get a patient each, under different ids", async () => {
    const [a, b] = await Promise.all([
      startDemoIntakeWith(steps, "203.0.113.7", 1000),
      startDemoIntakeWith(steps, "198.51.100.20", 1000),
    ]);
    expect(a.ok && b.ok && a.patientId !== b.patientId && a.formPath !== b.formPath).toBe(true);
    expect(log.filter((line) => line.startsWith("patient ")).length).toBe(2);
    expect(new Set(unfinished.map((p) => p.telegramChatId)).size).toBe(2);
  });

  test("20 unfinished: the oldest goes before the new one is made", async () => {
    unfinished = Array.from({ length: 20 }, (_, i) => patientAt(i));
    const started = await startDemoIntakeWith(steps, "203.0.113.7", 1000);
    expect(started.ok).toBe(true);
    expect(log.slice(0, 3)).toEqual([
      "list unfinished",
      "remove patient-00",
      "patient demo-form-0000000000000001",
    ]);
    expect(unfinished.length).toBe(20);
  });

  test("a failure half way takes back the patient and passes the error on", async () => {
    for (const step of ["chat", "token"] as const) {
      failAt = step;
      await expect(startDemoIntakeWith(steps, `address-${step}`, 1000)).rejects.toThrow();
    }
    expect(unfinished).toEqual([]);
    expect(log.filter((line) => line.startsWith("remove new-")).length).toBe(2);
  });
});

describe("the made-up id is never contacted", () => {
  const ENV_KEYS = ["DEMO_MODE", "TELEGRAM_BOT_TOKEN", "TELEGRAM_BOT_API_URL"] as const;
  let saved: Record<string, string | undefined> = {};
  let realFetch: typeof fetch;
  let fetchCalls: string[] = [];

  beforeEach(() => {
    saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
    // Emptied, not deleted: see lib/demo/senders.test.ts.
    for (const k of ENV_KEYS) process.env[k] = "";
    process.env.DEMO_MODE = "true";
    setDemoMarkerLookupForTests(async () => true);
    fetchCalls = [];
    realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      fetchCalls.push(String(input instanceof Request ? input.url : input));
      return Response.json({ ok: true });
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    setDemoMarkerLookupForTests(null);
  });

  test("on a demo a message to it goes nowhere, with or without a bot token", async () => {
    const { callTelegramBotApi } = await import("@/lib/telegram-send");
    const chatId = demoFormChatId("7295a220d18baccd");
    const first = await callTelegramBotApi("sendMessage", { chat_id: chatId, text: "Thank you" });
    process.env.TELEGRAM_BOT_TOKEN = "1:test";
    await callTelegramBotApi("sendMessage", { chat_id: chatId, text: "Thank you" });
    expect(fetchCalls).toEqual([]);
    const body = await first.json();
    expect(body.ok).toBe(true);
    // The made-up answer carries the id as it is: it was never a number.
    expect(body.result.chat.id).toBe(chatId);
  });
});
