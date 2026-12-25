// apps/web/lib/push/gateway.test.ts
// Which path a push takes (plan Phase 2, step 6), and the demo guard on both.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import axios from "axios";
import { setDemoMarkerLookupForTests } from "../demo/config";
import { pushGatewayConfig, resolvePushGatewayConfig, setStoredPushConfigLoaderForTests } from "./config";
import { sendAlerts, sendRing, sendTestAlert } from "./gateway";
import { setGatewaySenderForTests } from "./runtime";
import { GatewaySender, type SenderDeps } from "./sender";
import type { GatewayRequest } from "./wire";

const ENV_KEYS = ["DEMO_MODE", "PUSH_GATEWAY_ENABLED", "PUSH_GATEWAY_KEY", "PUSH_GATEWAY_URL", "FIRSTLINE_SERVICE_KEY"] as const;

let saved: Record<string, string | undefined> = {};
let realAxiosPost: typeof axios.post;
let realFetch: typeof fetch;
let realLog: typeof console.log;
let axiosCalls: string[] = [];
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
  axiosCalls = [];
  fetchCalls = [];
  gatewayPosts = [];
  setDemoMarkerLookupForTests(async () => true);
  setGatewaySenderForTests(fakeSender());
  // No stored settings: these tests are about env.
  setStoredPushConfigLoaderForTests(async () => null);
  realAxiosPost = axios.post;
  axios.post = (async (url: string) => {
    axiosCalls.push(url.replace(/^https?:\/\/[^/]+/, ""));
    return { status: 200, data: { delivered: 1, failed: 0 } };
  }) as typeof axios.post;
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
  axios.post = realAxiosPost;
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
  test("push not switched on: the notifications server, as before", async () => {
    await sendAlerts(["u1"], notice);
    await sendRing(ring);
    expect(axiosCalls).toEqual(["/api/push/send-batch", "/api/push/voip"]);
    expect(gatewayPosts).toEqual([]);
  });

  test("switched on without a key: still the notifications server", async () => {
    process.env.PUSH_GATEWAY_ENABLED = "true";
    await sendAlerts(["u1"], notice);
    expect(axiosCalls).toEqual(["/api/push/send-batch"]);
    expect(gatewayPosts).toEqual([]);
  });

  test("switched on with a key: the gateway, and nothing to the notifications server", async () => {
    process.env.PUSH_GATEWAY_ENABLED = "true";
    process.env.PUSH_GATEWAY_KEY = "k-test";
    const alerts = await sendAlerts(["u1"], notice);
    const voip = await sendRing(ring);
    expect(axiosCalls).toEqual([]);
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
    expect(axiosCalls).toEqual([]);
    expect(fetchCalls).toEqual([]);
  });

  test("the admin's test push goes to that one device through the gateway", async () => {
    process.env.PUSH_GATEWAY_ENABLED = "true";
    process.env.PUSH_GATEWAY_KEY = "k-test";
    process.env.PUSH_GATEWAY_URL = "http://gw.test";
    const res = await sendTestAlert({ id: "d1", userId: "u1", platform: "ios", environment: "dev", token: "abcd" });
    expect(res).toEqual({ ok: true, result: { status: "sent" } });
    expect(fetchCalls.length).toBe(1);
    expect(fetchCalls[0].url).toBe("http://gw.test/v1/push");
    expect(fetchCalls[0].auth).toBe("Bearer k-test");
    expect(fetchCalls[0].body).toMatchObject({
      topic: "care.firstline",
      items: [{ token: "abcd", environment: "dev", kind: "alert", platform: "ios", data: { type: "test", device_id: "d1" } }],
    });
  });
});
