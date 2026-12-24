// The translate route reads its body by the names of the one shared definition
// (@firstline/shared/messaging), which both clients build their request from. The phone once
// sent the target under another name; the route then asked the service for no language.

import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import { TRANSLATE_TARGET_LANGUAGES, translateRequestBody } from "@firstline/shared/messaging";
import { dalStandIn } from "@/lib/testing/dalStandIn";

const dal = dalStandIn(() => ({ isAuth: true, userId: "aaaaaaaa-0000-4000-8000-000000000001", email: "x@example.test" }));
mock.module("@/lib/dal", () => dal.module);

const real = { log: console.log, warn: console.warn, error: console.error, fetch: globalThis.fetch };
const quiet = () => undefined;
const asked: { url: string; body: Record<string, unknown> }[] = [];

beforeAll(() => {
  console.log = quiet;
  console.warn = quiet;
  console.error = quiet;
  // Stands in for the translation service: notes what it was asked, answers a marked text.
  globalThis.fetch = (async (url: unknown, init?: { body?: string }) => {
    const body = JSON.parse(init?.body ?? "{}");
    asked.push({ url: String(url), body });
    return Response.json({ translatedText: `to ${body.targetLang}` });
  }) as unknown as typeof fetch;
});
afterAll(() => {
  Object.assign(console, { log: real.log, warn: real.warn, error: real.error });
  globalThis.fetch = real.fetch;
  dal.handOver();
});

async function post(body: unknown) {
  const { POST } = await import("@/app/api/translate/route");
  return POST(
    new Request("http://localhost:3456/api/translate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

test("a body from the shared definition reaches the service with its text and its target", async () => {
  for (const target of TRANSLATE_TARGET_LANGUAGES) {
    asked.length = 0;
    const body = translateRequestBody(`made-up sentence ${target} ${Math.random()}`, target);
    const res = await post(body);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ translatedText: `to ${target}` });
    expect(asked).toHaveLength(1);
    expect(asked[0].url.endsWith("/translate")).toBe(true);
    expect(asked[0].body).toEqual({ text: body.text, targetLang: target });
  }
});
