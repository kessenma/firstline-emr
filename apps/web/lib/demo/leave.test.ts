// "Leave the demo": the phone sends its visitor id in the body; the web sends nothing and the
// browser's fl_demo_visitor cookie names the copy instead, and the answer clears that cookie.
// The client side (components/demo/leaveDemo.ts): leave first, then sign out to the entry page.
import { describe, expect, test } from "bun:test";
import { leaveDemo } from "./leave";
import { hashVisitorKey } from "./visitorRules";
import { DEMO_ENTRY_PATH, LEAVE_DEMO_TEXT, leaveWebDemo } from "@/components/demo/leaveDemo";

const PHONE_ID = "AAAAAAAAAAAAAAAAAAAAAA"; // 22 base64url characters
const BROWSER_ID = "BBBBBBBBBBBBBBBBBBBBBB";

function forgetter(result: number | Error = 1) {
  const calls: string[] = [];
  const forget = async (keyHash: string) => {
    calls.push(keyHash);
    if (result instanceof Error) throw result;
    return result;
  };
  return { calls, forget };
}

describe("POST /api/demo/leave (lib/demo/leave.ts)", () => {
  test("the phone's body id is used; the cookie is left alone", async () => {
    const f = forgetter();
    const out = await leaveDemo({
      bodyText: JSON.stringify({ visitor: PHONE_ID }),
      cookieHeader: `fl_demo_visitor=${BROWSER_ID}`,
      forget: f.forget,
    });
    expect(out).toEqual({ status: 200, body: { ok: true, left: 1 }, clearCookie: false });
    expect(f.calls).toEqual([hashVisitorKey(PHONE_ID)]);
  });

  test("the web sends no id: the cookie names the copy and the answer clears it", async () => {
    const f = forgetter(2);
    const out = await leaveDemo({
      bodyText: "{}",
      cookieHeader: `theme=dark; fl_demo_visitor=${BROWSER_ID}; other=1`,
      forget: f.forget,
    });
    expect(out).toEqual({ status: 200, body: { ok: true, left: 2 }, clearCookie: true });
    expect(f.calls).toEqual([hashVisitorKey(BROWSER_ID)]);
    // An empty body counts as no id too.
    expect((await leaveDemo({ bodyText: "", cookieHeader: `fl_demo_visitor=${BROWSER_ID}`, forget: f.forget })).clearCookie).toBe(true);
  });

  test("no id anywhere, or one the server doesn't make: 400, nothing let go", async () => {
    const f = forgetter();
    for (const [bodyText, cookieHeader] of [
      ["{}", null],
      ["{}", "fl_demo_visitor=short"],
      [JSON.stringify({ visitor: "not an id!" }), null],
    ] as const) {
      const out = await leaveDemo({ bodyText, cookieHeader, forget: f.forget });
      expect(out.status).toBe(400);
      expect(out.clearCookie).toBe(false);
    }
    expect((await leaveDemo({ bodyText: "{oops", cookieHeader: null, forget: f.forget })).status).toBe(400);
    expect(f.calls).toEqual([]);
  });

  test("a database failure is a 500 and keeps the cookie (try again)", async () => {
    const out = await leaveDemo({
      bodyText: "{}",
      cookieHeader: `fl_demo_visitor=${BROWSER_ID}`,
      forget: forgetter(new Error("down")).forget,
    });
    expect(out).toEqual({ status: 500, body: { error: "Could not leave the demo" }, clearCookie: false });
  });
});

describe("web Leave the demo (components/demo/leaveDemo.ts)", () => {
  const reply = (status: number) =>
    ({ ok: status >= 200 && status < 300, status, json: async () => ({}) }) as unknown as Response;

  test("leaves, then signs out to the demo entry", async () => {
    const order: string[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      order.push(`${init.method} ${url} ${init.credentials}`);
      return reply(200);
    }) as unknown as typeof fetch;
    const result = await leaveWebDemo({
      fetchImpl,
      signOut: async (o) => {
        order.push(`signOut ${o.callbackUrl}`);
      },
    });
    expect(result).toEqual({ ok: true });
    expect(order).toEqual(["POST /api/demo/leave same-origin", `signOut ${DEMO_ENTRY_PATH}`]);
    expect(DEMO_ENTRY_PATH).toBe("/auth/login");
  });

  test("no visitor id (400): nothing to let go, still signs out", async () => {
    let signedOut = false;
    const result = await leaveWebDemo({
      fetchImpl: (async () => reply(400)) as unknown as typeof fetch,
      signOut: async () => {
        signedOut = true;
      },
    });
    expect(result.ok).toBe(true);
    expect(signedOut).toBe(true);
  });

  test("a failure stays signed in and says so", async () => {
    let signedOut = false;
    const signOut = async () => {
      signedOut = true;
    };
    expect(await leaveWebDemo({ fetchImpl: (async () => reply(500)) as unknown as typeof fetch, signOut })).toEqual({
      ok: false,
      error: "Could not leave the demo. Try again.",
    });
    const offline = await leaveWebDemo({
      fetchImpl: (async () => {
        throw new TypeError("Failed to fetch");
      }) as unknown as typeof fetch,
      signOut,
    });
    expect(offline.ok).toBe(false);
    expect(signedOut).toBe(false);
  });

  test("the confirmation is one short sentence", () => {
    expect(LEAVE_DEMO_TEXT.message.split(/[.!?]\s/).length).toBe(1);
    expect(LEAVE_DEMO_TEXT.message.length).toBeLessThan(80);
  });
});
