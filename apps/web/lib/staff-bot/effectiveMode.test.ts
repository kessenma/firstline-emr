// apps/web/lib/staff-bot/effectiveMode.test.ts
// The staff bot's default routing mode takes "does Apple push work" from the push gateway, and
// never from the old staff_bot_settings.apns_configured column.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { StaffBotSettings } from "@/db/schema";
import { setStoredPushConfigLoaderForTests } from "@/lib/push/config";
import { resetGatewayCheckForTests } from "@/lib/push/status";
import { effectiveMode, effectiveModeNow } from "./settings";

const bot = (over: Partial<StaffBotSettings> = {}) =>
  ({ enabled: true, mode: null, apnsConfigured: false, ...over }) as unknown as StaffBotSettings;

const ENV = ["PUSH_GATEWAY_ENABLED", "PUSH_GATEWAY_KEY", "PUSH_GATEWAY_URL"] as const;
let saved: Record<string, string | undefined> = {};
let realFetch: typeof fetch;
let requests = 0;
let whoamiStatus = 200;

beforeEach(() => {
  saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
  for (const k of ENV) process.env[k] = "";
  setStoredPushConfigLoaderForTests(async () => null);
  resetGatewayCheckForTests();
  requests = 0;
  whoamiStatus = 200;
  realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    requests += 1;
    if (String(input).endsWith("/v1/whoami")) return Response.json({}, { status: whoamiStatus });
    return Response.json({ status: "ok", apple_key: true });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  setStoredPushConfigLoaderForTests(null);
  resetGatewayCheckForTests();
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const gatewayOn = () => {
  process.env.PUSH_GATEWAY_ENABLED = "true";
  process.env.PUSH_GATEWAY_KEY = "k-test";
  process.env.PUSH_GATEWAY_URL = "http://gw.test";
};

describe("effectiveMode", () => {
  test("a chosen mode stays, whatever push does", async () => {
    gatewayOn();
    expect(effectiveMode(bot({ mode: "both" }), false)).toBe("both");
    expect(await effectiveModeNow(bot({ mode: "bot_only" }))).toBe("bot_only");
    expect(requests).toBe(0);
  });

  test("push switched off: a chosen push first or both acts as Telegram only", async () => {
    expect(await effectiveModeNow(bot({ mode: "push_first" }))).toBe("bot_only");
    expect(await effectiveModeNow(bot({ mode: "both" }))).toBe("bot_only");
    gatewayOn();
    expect(await effectiveModeNow(bot({ mode: "push_first" }))).toBe("push_first");
    expect(requests).toBe(0);
  });

  test("push off: Telegram only, though the old column says Apple push", async () => {
    expect(await effectiveModeNow(bot({ apnsConfigured: true }))).toBe("bot_only");
    expect(effectiveMode(bot(), true)).toBe("push_first");
    expect(effectiveMode(bot(), false)).toBe("bot_only");
    expect(requests).toBe(0);
  });

  test("gateway on and its check passed: push first, though the column says no Apple key", async () => {
    gatewayOn();
    expect(await effectiveModeNow(bot({ apnsConfigured: false }))).toBe("push_first");
  });

  test("gateway on but its key refused: Telegram only, though the column says Apple push", async () => {
    gatewayOn();
    whoamiStatus = 401;
    expect(await effectiveModeNow(bot({ apnsConfigured: true }))).toBe("bot_only");
  });
});
