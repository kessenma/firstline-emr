// apps/web/lib/push/status.test.ts
// What /api/server-info says about Apple push (plan Phase 2, step 9).
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { StaffBotSettings } from "@/db/schema";
import { apnsAvailable, GATEWAY_CHECK_TTL_MS, resetGatewayCheckForTests } from "./status";
import { setStoredPushConfigLoaderForTests } from "./config";

const ENV_KEYS = ["PUSH_GATEWAY_ENABLED", "PUSH_GATEWAY_KEY", "PUSH_GATEWAY_URL"] as const;
let saved: Record<string, string | undefined> = {};
let realFetch: typeof fetch;
let calls: string[] = [];
let whoamiStatus = 200;
let health: unknown = { status: "ok", apple_key: true };

const botSays = (apns: boolean) => ({ apnsConfigured: apns }) as unknown as StaffBotSettings;

beforeEach(() => {
  saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) process.env[k] = "";
  resetGatewayCheckForTests();
  setStoredPushConfigLoaderForTests(async () => null);
  calls = [];
  whoamiStatus = 200;
  health = { status: "ok", apple_key: true };
  realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith("/v1/whoami")) return Response.json({ install_id: "in_x" }, { status: whoamiStatus });
    return Response.json(health);
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  resetGatewayCheckForTests();
  setStoredPushConfigLoaderForTests(null);
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const gatewayOn = () => {
  process.env.PUSH_GATEWAY_ENABLED = "true";
  process.env.PUSH_GATEWAY_KEY = "k-test";
  process.env.PUSH_GATEWAY_URL = "http://gw.test";
};

describe("apnsAvailable", () => {
  test("gateway off: the staff bot's column, as before, and no request", async () => {
    expect(await apnsAvailable(botSays(true))).toBe(true);
    expect(await apnsAvailable(botSays(false))).toBe(false);
    expect(await apnsAvailable(null)).toBe(false);
    expect(calls).toEqual([]);
  });

  test("gateway on: the key taken and the Apple key there; the staff bot column no longer counts", async () => {
    gatewayOn();
    expect(await apnsAvailable(botSays(false), 1000)).toBe(true);
    expect(calls.sort()).toEqual(["http://gw.test/health", "http://gw.test/v1/whoami"]);
  });

  test("gateway on, key refused: false", async () => {
    gatewayOn();
    whoamiStatus = 401;
    expect(await apnsAvailable(botSays(true), 1000)).toBe(false);
  });

  test("gateway on, no Apple key on the gateway: false", async () => {
    gatewayOn();
    health = { status: "degraded", apple_key: false };
    expect(await apnsAvailable(null, 1000)).toBe(false);
  });

  test("the check is cached for 5 minutes, then refreshed", async () => {
    gatewayOn();
    expect(await apnsAvailable(null, 1000)).toBe(true);
    whoamiStatus = 401;
    expect(await apnsAvailable(null, 1000 + GATEWAY_CHECK_TTL_MS - 1)).toBe(true);
    expect(calls.length).toBe(2);

    // Old: the cached answer is given once more while a new check runs.
    expect(await apnsAvailable(null, 1000 + GATEWAY_CHECK_TTL_MS)).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(calls.length).toBe(4);
    expect(await apnsAvailable(null, 1000 + GATEWAY_CHECK_TTL_MS + 1)).toBe(false);
  });

  test("gateway unreachable: false", async () => {
    gatewayOn();
    globalThis.fetch = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    expect(await apnsAvailable(null, 1000)).toBe(false);
  });
});
