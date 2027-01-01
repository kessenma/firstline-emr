// apps/web/lib/push/wire.test.ts
// The push gateway's request and answer shapes (docs/features/push-gateway/contract.md).
import { describe, expect, test } from "bun:test";
import {
  alertItems,
  chunk,
  gatewayRequest,
  postToGateway,
  ringItems,
  stringData,
  type DeviceRow,
  type GatewayRequest,
} from "./wire";

const device = (over: Partial<DeviceRow> = {}): DeviceRow => ({
  id: "d1",
  userId: "u1",
  token: "aa11",
  platform: "ios",
  environment: "prod",
  ...over,
});

describe("request shape", () => {
  test("an alert matches the contract byte for byte", () => {
    const body = gatewayRequest(
      alertItems([device(), device({ id: "d2", token: "bb22", environment: "dev" })], {
        title: "New patient message",
        body: "Open Firstline to read it",
        data: { type: "telegram_message", targetPath: "/messages/abc", patientId: undefined, count: 2 },
        collapseKey: "thread-abc",
        ttlMs: 3_600_000,
      }),
    );
    expect(JSON.stringify(body)).toBe(
      '{"topic":"care.firstline","items":[' +
        '{"token":"aa11","environment":"prod","kind":"alert","platform":"ios",' +
        '"alert":{"title":"New patient message","body":"Open Firstline to read it","sound":"default"},' +
        '"data":{"type":"telegram_message","targetPath":"/messages/abc","count":"2"},' +
        '"collapse_id":"thread-abc","expires_in_s":3600},' +
        '{"token":"bb22","environment":"dev","kind":"alert","platform":"ios",' +
        '"alert":{"title":"New patient message","body":"Open Firstline to read it","sound":"default"},' +
        '"data":{"type":"telegram_message","targetPath":"/messages/abc","count":"2"},' +
        '"collapse_id":"thread-abc","expires_in_s":3600}]}',
    );
  });

  test("alerts never go to a PushKit token; android rows say android", () => {
    const items = alertItems(
      [device(), device({ token: "vv", platform: "ios_voip" }), device({ token: "an", platform: "android" })],
      { title: "t", body: "b" },
    );
    expect(items.map((i) => [i.token, i.platform])).toEqual([
      ["aa11", "ios"],
      ["an", "android"],
    ]);
    expect(items[0]).not.toHaveProperty("data");
  });

  test("a ring matches the contract: voip, no alert, string payload, not stored", () => {
    const body = gatewayRequest(
      ringItems([device(), device({ token: "vv", platform: "ios_voip" })], {
        callId: "c1",
        event: "invite",
        callerId: "u2",
        callerName: "Omar",
      }),
    );
    expect(JSON.stringify(body)).toBe(
      '{"topic":"care.firstline","items":[' +
        '{"token":"vv","environment":"prod","kind":"voip","platform":"ios",' +
        '"data":{"callId":"c1","event":"invite","callerId":"u2","callerName":"Omar"},' +
        '"priority":"high","expires_in_s":0}]}',
    );
  });

  test("collapse ids are cut to Apple's 64 characters", () => {
    const [item] = alertItems([device()], { title: "t", body: "b", collapseKey: "k".repeat(80) });
    expect(item.collapse_id?.length).toBe(64);
  });

  test("data values become strings", () => {
    expect(stringData({ a: "x", b: 1, c: true, d: null, e: undefined, f: { g: 1 } })).toEqual({
      a: "x",
      b: "1",
      c: "true",
      f: '{"g":1}',
    });
    expect(stringData({})).toBeUndefined();
    expect(stringData(undefined)).toBeUndefined();
  });

  test("batches of 500", () => {
    const sizes = chunk(Array.from({ length: 1201 }, (_, i) => i)).map((c) => c.length);
    expect(sizes).toEqual([500, 500, 201]);
  });
});

describe("postToGateway", () => {
  const body: GatewayRequest = gatewayRequest(alertItems([device(), device({ token: "bb" })], { title: "t", body: "b" }));
  const answer = (status: number, json: unknown) => (async () => Response.json(json, { status })) as unknown as typeof fetch;

  test("sends the key and JSON to /v1/push, and reads per-item results", async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen.push({ url, init });
      return Response.json({ results: [{ status: "sent" }, { status: "dead", reason: "Unregistered" }] });
    }) as unknown as typeof fetch;
    const out = await postToGateway(body, { url: "http://gw.test", key: "k-test", fetchImpl });
    expect(out).toEqual({
      kind: "ok",
      results: [{ status: "sent" }, { status: "dead", reason: "Unregistered" }],
    });
    expect(seen[0].url).toBe("http://gw.test/v1/push");
    expect(seen[0].init.method).toBe("POST");
    expect(seen[0].init.headers).toEqual({ "Content-Type": "application/json", Authorization: "Bearer k-test" });
    expect(JSON.parse(String(seen[0].init.body))).toEqual(body);
  });

  test("the error answers", async () => {
    const opts = { url: "http://gw.test", key: "k" };
    expect(await postToGateway(body, { ...opts, fetchImpl: answer(401, { error: "key" }) })).toEqual({ kind: "key", status: 401 });
    expect(await postToGateway(body, { ...opts, fetchImpl: answer(503, { error: "apple_key" }) })).toEqual({ kind: "apple_key" });
    expect(await postToGateway(body, { ...opts, fetchImpl: answer(503, {}) })).toEqual({ kind: "unreachable", detail: "status 503" });
    expect(await postToGateway(body, { ...opts, fetchImpl: answer(500, {}) })).toEqual({ kind: "unreachable", detail: "status 500" });
    expect(await postToGateway(body, { ...opts, fetchImpl: answer(413, { error: "too_many_items" }) })).toEqual({
      kind: "bad_request",
      status: 413,
      detail: "too_many_items",
    });
    // An answer that doesn't match the items is not trusted.
    expect(await postToGateway(body, { ...opts, fetchImpl: answer(200, { results: [{ status: "sent" }] }) })).toEqual({
      kind: "unreachable",
      detail: "unreadable answer",
    });
    // A status we don't know is never read as sent.
    const odd = await postToGateway(body, {
      ...opts,
      fetchImpl: answer(200, { results: [{ status: "sent" }, { status: "maybe" }] }),
    });
    expect(odd).toEqual({ kind: "ok", results: [{ status: "sent" }, { status: "retry" }] });
  });

  test("network errors and timeouts are 'unreachable'", async () => {
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    expect(await postToGateway(body, { url: "http://gw.test", key: "k", fetchImpl: down })).toEqual({
      kind: "unreachable",
      detail: "network",
    });
    const slow = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      })) as unknown as typeof fetch;
    expect(await postToGateway(body, { url: "http://gw.test", key: "k", fetchImpl: slow, timeoutMs: 20 })).toEqual({
      kind: "unreachable",
      detail: "timeout",
    });
  });
});
