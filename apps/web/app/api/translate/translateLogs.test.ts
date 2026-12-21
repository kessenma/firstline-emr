// The translate route logs ids and lengths, never the message text or its
// translation (the text is what a patient or clinician wrote).

import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";

const SECRET_TEXT = "Made-up symptom sentence 7f3a";
const SECRET_TRANSLATION = "Translated made-up sentence 7f3a";

const dal = dalStandIn(() => ({ isAuth: true, userId: "aaaaaaaa-0000-4000-8000-000000000001", email: "x@example.test" }));
mock.module("@/lib/dal", () => dal.module);

const lines: string[] = [];
const real = { log: console.log, warn: console.warn, error: console.error, info: console.info, fetch: globalThis.fetch };
const capture = (...args: unknown[]) => {
  lines.push(args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" "));
};

beforeAll(() => {
  console.log = capture;
  console.warn = capture;
  console.error = capture;
  console.info = capture;
});
afterAll(() => {
  Object.assign(console, { log: real.log, warn: real.warn, error: real.error, info: real.info });
  globalThis.fetch = real.fetch;
  dal.handOver();
});

async function translate(answer: Response) {
  globalThis.fetch = (async () => answer) as unknown as typeof fetch;
  const { POST } = await import("@/app/api/translate/route");
  return POST(
    new Request("http://localhost:3456/api/translate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: `${SECRET_TEXT} ${Math.random()}`, targetLang: "English" }),
    }),
  );
}

test("a translation logs no text", async () => {
  lines.length = 0;
  const res = await translate(Response.json({ translatedText: SECRET_TRANSLATION }));
  expect(res.status).toBe(200);
  expect(lines.length).toBeGreaterThan(0);
  expect(lines.join("\n")).not.toContain("7f3a");
});

test("a failed translation logs no text either, even when the service quotes it", async () => {
  lines.length = 0;
  await translate(new Response(`could not translate: ${SECRET_TEXT}`, { status: 500 }));
  expect(lines.join("\n")).not.toContain("7f3a");
});
