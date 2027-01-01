// apps/web/lib/push/gateway.test.ts
// Push goes through the push gateway or not at all (plan Phase 4), and the demo guard.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { setDemoMarkerLookupForTests } from "../demo/config";
import { pushGatewayConfig, resolvePushGatewayConfig, setStoredPushConfigLoaderForTests } from "./config";
import { PUSH_OFF_DETAILS, sendAlerts, sendRing, sendTestAlert } from "./gateway";
import { setGatewaySenderForTests } from "./runtime";
import { GatewaySender, type SenderDeps } from "./sender";
import type { GatewayRequest } from "./wire";

const ENV_KEYS = [
  "DEMO_MODE",
  "PUSH_GATEWAY_ENABLED",
  "PUSH_GATEWAY_KEY",
  "PUSH_GATEWAY_URL",
  "PUSH_TOPIC",
  "PUBLIC_URL",
  "NEXTAUTH_URL",
] as const;

let saved: Record<string, string | undefined> = {};
let realFetch: typeof fetch;
let realLog: typeof console.log;
let fetchCalls: { url: string; body: unknown; auth: string | null }[] = [];
let gatewayPosts: GatewayRequest[] = [];

function fakeSender(): GatewaySender {
  const deps: SenderDeps = {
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
  };
  return new GatewaySender(deps);
}

beforeEach(() => {
  saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) process.env[k] = "";
  fetchCalls = [];
  gatewayPosts = [];
  setDemoMarkerLookupForTests(async () => true);
  setGatewaySenderForTests(fakeSender());
  // No stored settings: these tests are about env.
  setStoredPushConfigLoaderForTests(async () => null);
  realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    fetchCalls.push({
      url: String(input),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
      auth: headers.Authorization ?? null,
    });
    return Response.json({ results: [{ status: "sent" }] });
  }) as typeof fetch;
  realLog = console.log;
  console.log = () => {};
});

afterEach(() => {
  globalThis.fetch = realFetch;
  console.log = realLog;
  setGatewaySenderForTests(null);
  setStoredPushConfigLoaderForTests(null);
  setDemoMarkerLookupForTests(null);
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const notice = { title: "New message", body: "Open Firstline", data: { type: "message" } };
const ring = { userId: "u1", callId: "c1", event: "invite" as const, callerId: "u2", callerName: "Omar" };

describe("pushGatewayConfig (env only; precedence with stored settings: config.test.ts)", () => {
  test("on only with PUSH_GATEWAY_ENABLED=true and a key; Firstline's gateway by default", async () => {
    const off = resolvePushGatewayConfig({}, null);
    expect([off.enabled, off.url, off.key, off.active]).toEqual([false, "https://push.firstline.care", null, false]);
    expect(resolvePushGatewayConfig({ enabled: "true" }, null).active).toBe(false);
    expect(resolvePushGatewayConfig({ enabled: "1", key: "k" }, null).active).toBe(false);
    const on = resolvePushGatewayConfig({ enabled: "true", key: " k ", url: "http://gw.test/" }, null);
    expect([on.enabled, on.url, on.key, on.active]).toEqual([true, "http://gw.test", "k", true]);
    // pushGatewayConfig() reads process.env.
    process.env.PUSH_GATEWAY_ENABLED = "true";
    process.env.PUSH_GATEWAY_KEY = "k-env";
    expect((await pushGatewayConfig()).active).toBe(true);
  });
});

describe("which path", () => {
  const nothing = { sentUserIds: [], failedUserIds: [], deadTokens: 0 };

  test("push not switched on: nothing sent, nothing reported as failed, no request", async () => {
    expect(await sendAlerts(["u1"], notice)).toEqual(nothing);
    expect(await sendRing(ring)).toEqual({ delivered: 0, failed: 0 });
    expect(gatewayPosts).toEqual([]);
    expect(fetchCalls).toEqual([]);
  });

  test("switched on without a key: still nothing sent", async () => {
    process.env.PUSH_GATEWAY_ENABLED = "true";
    expect(await sendAlerts(["u1"], notice)).toEqual(nothing);
    expect(gatewayPosts).toEqual([]);
    expect(fetchCalls).toEqual([]);
  });

  test("the admin's test push while push is off says so, and calls nothing", async () => {
    const res = await sendTestAlert({ id: "d1", userId: "u1", platform: "ios", environment: "dev", token: "abcd" });
    expect(res).toEqual({ ok: false, status: 503, details: PUSH_OFF_DETAILS });
    expect(fetchCalls).toEqual([]);
  });

  test("switched on with a key: the gateway", async () => {
    process.env.PUSH_GATEWAY_ENABLED = "true";
    process.env.PUSH_GATEWAY_KEY = "k-test";
    const alerts = await sendAlerts(["u1"], notice);
    const voip = await sendRing(ring);
    expect(gatewayPosts.map((p) => p.items.map((i) => [i.token, i.kind]))).toEqual([
      [["tok-u1-alert", "alert"]],
      [["tok-u1-voip", "voip"]],
    ]);
    expect(gatewayPosts[1].items[0].data).toEqual({ callId: "c1", event: "invite", callerId: "u2", callerName: "Omar" });
    expect(alerts).toEqual({ sentUserIds: ["u1"], failedUserIds: [], deadTokens: 0 });
    expect(voip).toEqual({ delivered: 1, failed: 0 });
  });

  test("a demo sends nothing on the gateway path either", async () => {
    process.env.DEMO_MODE = "true";
    process.env.PUSH_GATEWAY_ENABLED = "true";
    process.env.PUSH_GATEWAY_KEY = "k-test";
    expect(await sendAlerts(["u1"], notice)).toEqual({ sentUserIds: [], failedUserIds: [], deadTokens: 0 });
    expect(await sendRing(ring)).toEqual({ delivered: 0, failed: 0 });
    expect(gatewayPosts).toEqual([]);
    expect(fetchCalls).toEqual([]);
  });

  test("the admin's test push goes to that one device through the gateway", async () => {
    process.env.PUSH_GATEWAY_ENABLED = "true";
    process.env.PUSH_GATEWAY_KEY = "k-test";
    process.env.PUSH_GATEWAY_URL = "http://gw.test";
    process.env.PUBLIC_URL = "https://EMR.example.org/";
    const res = await sendTestAlert({ id: "d1", userId: "u1", platform: "ios", environment: "dev", token: "abcd" });
    expect(res).toEqual({ ok: true, result: { status: "sent" } });
    expect(fetchCalls.length).toBe(1);
    expect(fetchCalls[0].url).toBe("http://gw.test/v1/push");
    expect(fetchCalls[0].auth).toBe("Bearer k-test");
    expect(fetchCalls[0].body).toMatchObject({
      topic: "care.firstline",
      items: [{ token: "abcd", environment: "dev", kind: "alert", platform: "ios", data: { type: "test", device_id: "d1", server: "emr.example.org" } }],
    });
  });

  test("PUSH_TOPIC sets the topic for an organization's own copy of the app", async () => {
    process.env.PUSH_GATEWAY_ENABLED = "true";
    process.env.PUSH_GATEWAY_KEY = "k-test";
    process.env.PUSH_GATEWAY_URL = "http://gw.test";
    process.env.PUSH_TOPIC = " org.example.emr ";
    await sendTestAlert({ id: "d1", userId: "u1", platform: "ios", environment: "prod", token: "abcd" });
    expect(fetchCalls[0].body).toMatchObject({ topic: "org.example.emr" });
  });
});
