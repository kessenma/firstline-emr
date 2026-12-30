// apps/web/lib/push/config.test.ts
// pushGatewayConfig(): env first (PUSH_GATEWAY_KEY wins, PUSH_GATEWAY_ENABLED=true forces on),
// then the stored settings; the stored part cached briefly and cleared on save.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  invalidatePushGatewayConfig,
  pushGatewayConfig,
  resolvePushGatewayConfig,
  setStoredPushConfigLoaderForTests,
  STORED_CONFIG_TTL_MS,
  type StoredPushConfig,
} from "./config";

const stored = (over: Partial<StoredPushConfig> = {}): StoredPushConfig => ({
  enabled: false,
  gatewayUrl: null,
  installId: null,
  key: null,
  keyUnreadable: false,
  ...over,
});

describe("resolvePushGatewayConfig", () => {
  test("nothing set: off, Firstline's gateway", () => {
    expect(resolvePushGatewayConfig({}, null)).toEqual({
      enabled: false,
      enabledBy: null,
      url: "https://push.firstline.care",
      key: null,
      keySource: null,
      installId: null,
      storedKeyUnreadable: false,
      active: false,
    });
  });

  test("the admin's switch and a stored key: on", () => {
    const c = resolvePushGatewayConfig({}, stored({ enabled: true, key: "k-stored", installId: "in_1" }));
    expect([c.enabled, c.enabledBy, c.key, c.keySource, c.installId, c.active]).toEqual([
      true,
      "setting",
      "k-stored",
      "stored",
      "in_1",
      true,
    ]);
  });

  test("PUSH_GATEWAY_ENABLED=true forces on over a switched-off setting", () => {
    const c = resolvePushGatewayConfig({ enabled: "true" }, stored({ enabled: false, key: "k-stored" }));
    expect([c.enabled, c.enabledBy, c.active]).toEqual([true, "env", true]);
    expect(resolvePushGatewayConfig({ enabled: "false" }, stored({ enabled: true })).enabled).toBe(true);
  });

  test("PUSH_GATEWAY_KEY wins over the stored key", () => {
    const c = resolvePushGatewayConfig({ key: "k-env" }, stored({ enabled: true, key: "k-stored" }));
    expect([c.key, c.keySource]).toEqual(["k-env", "env"]);
  });

  test("PUSH_GATEWAY_URL wins over the stored address, which wins over the default", () => {
    expect(resolvePushGatewayConfig({}, stored({ gatewayUrl: "https://gw.example.org/" })).url).toBe("https://gw.example.org");
    expect(resolvePushGatewayConfig({ url: "http://gw.test" }, stored({ gatewayUrl: "https://gw.example.org" })).url).toBe(
      "http://gw.test",
    );
  });

  test("a stored key that can't be read: no key, and it says so", () => {
    const c = resolvePushGatewayConfig({}, stored({ enabled: true, keyUnreadable: true }));
    expect([c.key, c.storedKeyUnreadable, c.active]).toEqual([null, true, false]);
  });
});

describe("pushGatewayConfig", () => {
  const ENV = ["PUSH_GATEWAY_ENABLED", "PUSH_GATEWAY_KEY", "PUSH_GATEWAY_URL"] as const;
  let saved: Record<string, string | undefined> = {};
  let loads = 0;
  let value: StoredPushConfig | null = null;

  beforeEach(() => {
    saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
    for (const k of ENV) process.env[k] = "";
    loads = 0;
    value = stored({ enabled: true, key: "k-stored" });
    setStoredPushConfigLoaderForTests(async () => {
      loads += 1;
      return value;
    });
  });
  afterEach(() => {
    setStoredPushConfigLoaderForTests(null);
    for (const k of ENV) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  test("reads the stored settings once per few seconds; a save clears that", async () => {
    expect((await pushGatewayConfig(1000)).active).toBe(true);
    value = stored({ enabled: false });
    expect((await pushGatewayConfig(1000 + STORED_CONFIG_TTL_MS - 1)).active).toBe(true);
    expect(loads).toBe(1);
    invalidatePushGatewayConfig();
    expect((await pushGatewayConfig(1000 + STORED_CONFIG_TTL_MS - 1)).active).toBe(false);
    expect(loads).toBe(2);
  });

  test("env is read on every call, cache or not", async () => {
    value = stored({ enabled: false });
    expect((await pushGatewayConfig(1)).enabled).toBe(false);
    process.env.PUSH_GATEWAY_ENABLED = "true";
    process.env.PUSH_GATEWAY_KEY = "k-env";
    const c = await pushGatewayConfig(2);
    expect([c.enabled, c.keySource, c.active]).toEqual([true, "env", true]);
    expect(loads).toBe(1);
  });

  test("no database: as env says, never a throw", async () => {
    setStoredPushConfigLoaderForTests(async () => {
      throw new Error("DATABASE_URL is not defined");
    });
    expect((await pushGatewayConfig(1)).enabled).toBe(false);
  });
});
