// apps/web/lib/testAccounts/http.test.ts
//
// The routes' order of checks, with everything behind them faked: off answers as an address
// without a route before anyone is looked at; then the caller; then the request's shape. The
// database fake throws when touched, so "nothing is read or written" is part of each test.
import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { TEST_ACCOUNTS_PATH, TEST_ACCOUNTS_REMOVE_PATH, TEST_ACCOUNTS_ROTATE_PATH, TEST_ACCOUNTS_SCOPE, TEST_ACCOUNTS_STATUS_PATH } from "@firstline/shared/test-accounts";
import { demoDecision } from "@/lib/demo/policy";
import { createRoute, listRoute, otherMethod, removeRoute, rotateRoute, statusRoute, type TestAccountsDeps } from "./http";
import {
  NEXT_ROUTER_PREFETCH_HEADER,
  NEXT_ROUTER_SEGMENT_PREFETCH_HEADER,
  NEXT_ROUTER_STATE_TREE_HEADER,
  NEXT_URL,
  RSC_HEADER,
} from "next/dist/client/components/app-router-headers";
import { PROVEN_ON_NEXT, SERVER_ADDS_TO_VARY, answerAsNoRoute, ownOrigin } from "./noRoute";
import { NO_ROUTE_PATH, NO_ROUTE_SEGMENT, TEST_ACCOUNTS_ADMIN_REMOVE_PATH, TEST_ACCOUNTS_SEGMENT, isTestAccountsPath, noRoutePathFor } from "./paths";

const WEB = join(import.meta.dir, "..", "..");
const BASE = "https://test.emr.example.org";
const TOKEN = "flc_" + "made-up";

/** Every route of the feature. A new one is added here, and to the switched-off proof. */
const ROUTE_FILES = [
  "app/api/cli/test-accounts/remove/route.ts",
  "app/api/cli/test-accounts/rotate/route.ts",
  "app/api/cli/test-accounts/route.ts",
  "app/api/cli/test-accounts/status/route.ts",
];

function untouchable(): TestAccountsDeps["db"] {
  return async () => {
    throw new Error("the database was asked");
  };
}

function deps(over: Partial<TestAccountsDeps> & { calls?: string[] } = {}): Partial<TestAccountsDeps> {
  const calls = over.calls ?? [];
  return {
    on: () => true,
    db: untouchable(),
    noRoute: async (request) => {
      calls.push(`noRoute ${request.method}`);
      return new Response("not found page", { status: 404, headers: { "content-type": "text/html" } });
    },
    verify: async (_token, scope) => {
      calls.push(`verify ${scope}`);
      return { userId: "u1", keyId: "k1", keyName: "ci", scopes: [TEST_ACCOUNTS_SCOPE] };
    },
    ...over,
  };
}

const req = (method: string, path: string, body?: unknown, headers: Record<string, string> = { authorization: `Bearer ${TOKEN}` }) =>
  new Request(BASE + path, {
    method,
    headers: { ...headers, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

describe("switched off", () => {
  test("every handler answers as an address without a route, before the caller or the database is looked at", async () => {
    const calls: string[] = [];
    const off = deps({ on: () => false, calls });
    const answers = [
      await listRoute(req("GET", TEST_ACCOUNTS_PATH), off),
      await createRoute(req("POST", TEST_ACCOUNTS_PATH, { accounts: [{ kind: "triage" }] }), off),
      await removeRoute(req("POST", TEST_ACCOUNTS_REMOVE_PATH, { all: true }), off),
      await rotateRoute(req("POST", TEST_ACCOUNTS_ROTATE_PATH, { label: "a" }), off),
      await statusRoute(req("GET", TEST_ACCOUNTS_STATUS_PATH), off),
      await otherMethod(req("DELETE", TEST_ACCOUNTS_PATH), "GET, POST", off),
      await listRoute(req("GET", TEST_ACCOUNTS_PATH, undefined, {}), off),
    ];
    for (const answer of answers) {
      expect(answer.status).toBe(404);
      expect(await answer.text()).toBe("not found page");
    }
    expect(calls).toEqual(["noRoute GET", "noRoute POST", "noRoute POST", "noRoute POST", "noRoute GET", "noRoute DELETE", "noRoute GET"]);
  });

  test("every route file declares every method, so none of them answers 405 while off", () => {
    const folder = join(WEB, "app", "api", "cli", "test-accounts");
    const files = ["route.ts", ...readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => `${entry.name}/route.ts`)]
      .map((name) => `app/api/cli/test-accounts/${name}`)
      .sort();
    expect(files).toEqual(ROUTE_FILES);
    for (const file of files) {
      const text = readFileSync(join(WEB, file), "utf8");
      for (const method of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
        expect(`${file} ${method}: ${text.includes(`export function ${method}(`)}`).toBe(`${file} ${method}: true`);
      }
      // A route file does nothing but hand on to http.ts, which asks the switch first.
      expect(text).not.toContain("@/db");
    }
  });
});

describe("switched on: who may call", () => {
  test("no command-line token: 401, whatever else is sent", async () => {
    for (const headers of [{}, { authorization: "Bearer not-a-cli-token" }, { cookie: "next-auth.session-token=x" }]) {
      const answer = await createRoute(req("POST", TEST_ACCOUNTS_PATH, { accounts: [{ kind: "triage" }] }, headers), deps());
      expect(answer.status).toBe(401);
      expect(answer.headers.get("cache-control")).toBe("no-store");
    }
  });

  test("the token is checked for the scope that is never ticked by default", async () => {
    const calls: string[] = [];
    await listRoute(req("GET", TEST_ACCOUNTS_PATH), deps({ calls, db: async () => ({}) as never })).catch(() => undefined);
    expect(calls[0]).toBe("verify api-clients");
    expect(TEST_ACCOUNTS_SCOPE).toBe("api-clients");
  });

  test("a key without the scope, a revoked key, a key whose admin is gone: the refusal the check gives", async () => {
    for (const [refused, status] of [["forbidden", 403], ["unauthorized", 401]] as const) {
      const answer = await removeRoute(
        req("POST", TEST_ACCOUNTS_REMOVE_PATH, { all: true }),
        deps({ verify: async () => ({ refused, message: "No." }) }),
      );
      expect(answer.status).toBe(status);
      expect(await answer.json()).toEqual({ error: "No." });
    }
  });
});

describe("switched on: what is refused before the database is asked", () => {
  test("create: a body that isn't the asked shape", async () => {
    for (const body of [{}, { accounts: [] }, { accounts: [{ kind: "admin" }] }, { accounts: [{ kind: "triage", password: "chosen" }] }]) {
      const answer = await createRoute(req("POST", TEST_ACCOUNTS_PATH, body), deps());
      expect(answer.status).toBe(400);
      expect(typeof (await answer.json()).error).toBe("string");
    }
    const notJson = new Request(BASE + TEST_ACCOUNTS_PATH, { method: "POST", headers: { authorization: `Bearer ${TOKEN}` }, body: "{" });
    expect((await createRoute(notJson, deps())).status).toBe(400);
  });

  test("remove: exactly one of label, expired, all", async () => {
    for (const body of [{}, { label: "a", all: true }, { expired: true, all: true }, { label: "Not A Label" }, { everything: true }, { expired: false }, { label: "a", others: "yes" }, { others: true }]) {
      const answer = await removeRoute(req("POST", TEST_ACCOUNTS_REMOVE_PATH, body), deps());
      expect(`${JSON.stringify(body)}: ${answer.status}`).toBe(`${JSON.stringify(body)}: 400`);
    }
  });

  test("remove: others is handed on as asked, and never assumed", async () => {
    const asked: unknown[] = [];
    const database = {
      transaction: async () => {
        asked.push("transaction");
        throw new Error("stop here");
      },
    } as never;
    const spy = deps({ db: async () => database });
    for (const body of [{ label: "a" }, { label: "a", others: true }, { expired: true, others: false }]) {
      const answer = await removeRoute(req("POST", TEST_ACCOUNTS_REMOVE_PATH, body), spy).catch(() => null);
      // Past the shape check: the database was asked (this fake stops there).
      expect(`${JSON.stringify(body)}: ${answer?.status === 400}`).toBe(`${JSON.stringify(body)}: false`);
    }
    expect(asked).toHaveLength(3);
  });

  test("rotate: a label, and only addresses that are test accounts'", async () => {
    for (const body of [{}, { label: "Not A Label" }, { label: "a", emails: [] }, { label: "a", emails: ["amira@clinic.example"] }, { label: "a", emails: "all" }, { label: "a", password: "chosen" }, { label: "a", others: 1 }]) {
      const answer = await rotateRoute(req("POST", TEST_ACCOUNTS_ROTATE_PATH, body), deps());
      expect(`${JSON.stringify(body)}: ${answer.status}`).toBe(`${JSON.stringify(body)}: 400`);
    }
  });

  test("another method: 405 with the methods that work", async () => {
    const answer = await otherMethod(req("DELETE", TEST_ACCOUNTS_PATH), "GET, POST", deps());
    expect(answer.status).toBe(405);
    expect(answer.headers.get("allow")).toBe("GET, POST");
  });
});

describe("the address without a route", () => {
  test("a demo server's own rules treat the two addresses alike, for every method", () => {
    // The demo policy is asked before any route. Whatever it says of an address it has no rule
    // for, it says of both, so a demo answers them the same (and test accounts are off there).
    for (const method of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
      for (const [asked, standIn] of [
        [TEST_ACCOUNTS_PATH, noRoutePathFor(TEST_ACCOUNTS_PATH)],
        [TEST_ACCOUNTS_REMOVE_PATH, noRoutePathFor(TEST_ACCOUNTS_REMOVE_PATH)],
        [TEST_ACCOUNTS_ADMIN_REMOVE_PATH, noRoutePathFor(TEST_ACCOUNTS_ADMIN_REMOVE_PATH)],
      ]) {
        const unknown = asked.startsWith("/api/admin/") ? "/api/admin/some-other-unknown/x" : "/api/cli/some-other-unknown";
        expect(`${method} ${asked}: ${demoDecision(method, asked)}`).toBe(`${method} ${asked}: ${demoDecision(method, standIn)}`);
        expect(`${method} ${asked}: ${demoDecision(method, asked)}`).toBe(`${method} ${asked}: ${demoDecision(method, unknown)}`);
      }
    }
  });

  test("it has no route, and never gets one", () => {
    expect(NO_ROUTE_PATH).toBe("/api/cli/no-such-route");
    expect(existsSync(join(WEB, "app", "api", "cli", NO_ROUTE_SEGMENT))).toBe(false);
    expect(existsSync(join(WEB, "app", "api", "admin", NO_ROUTE_SEGMENT))).toBe(false);
    // The two names are the same length, so putting the asked name back changes no length.
    expect(NO_ROUTE_SEGMENT.length).toBe(TEST_ACCOUNTS_SEGMENT.length);
  });

  test("which addresses are the test accounts', and what stands in for each", () => {
    expect(isTestAccountsPath("/api/cli/test-accounts")).toBe(true);
    expect(isTestAccountsPath("/api/cli/test-accounts/remove")).toBe(true);
    expect(isTestAccountsPath("/api/cli/test-accountsx")).toBe(false);
    expect(isTestAccountsPath("/api/cli/keys/self")).toBe(false);
    expect(noRoutePathFor("/api/cli/test-accounts")).toBe("/api/cli/no-such-route");
    expect(noRoutePathFor("/api/cli/test-accounts/remove")).toBe("/api/cli/no-such-route/remove");
    expect(noRoutePathFor("/anything/else")).toBe("/api/cli/no-such-route");
    // The dashboard's form address: its stand-in is under /api/admin too, at the same depth.
    expect(TEST_ACCOUNTS_ADMIN_REMOVE_PATH).toBe("/api/admin/test-accounts/remove");
    expect(isTestAccountsPath(TEST_ACCOUNTS_ADMIN_REMOVE_PATH)).toBe(true);
    expect(isTestAccountsPath("/api/admin/test-accountsx/remove")).toBe(false);
    expect(noRoutePathFor(TEST_ACCOUNTS_ADMIN_REMOVE_PATH)).toBe("/api/admin/no-such-route/remove");
    expect(noRoutePathFor(TEST_ACCOUNTS_ADMIN_REMOVE_PATH).length).toBe(TEST_ACCOUNTS_ADMIN_REMOVE_PATH.length);
  });

  test("the answer is this server's own answer for that address, with the asked name put back", async () => {
    const seen: { url: string; method: string; headers: Record<string, string> }[] = [];
    const fake = (async (input: URL | string, init?: RequestInit) => {
      const headers: Record<string, string> = {};
      new Headers(init?.headers).forEach((value, name) => (headers[name] = value));
      seen.push({ url: String(input), method: init?.method ?? "GET", headers });
      return new Response('<html>"c":["","api","cli","no-such-route","remove"] caf\u00e9</html>', {
        status: 404,
        headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex", link: "</api/cli/no-such-route>; rel=x" },
      });
    }) as unknown as typeof fetch;
    const request = new Request("https://evil.example/api/cli/test-accounts/remove?x=1", {
      method: "POST",
      headers: { authorization: `Bearer ${TOKEN}`, cookie: "a=b", host: "evil.example" },
      body: "{}",
    });
    const answer = await answerAsNoRoute(request, { fetch: fake, origin: "http://127.0.0.1:3999" });
    // Asked of this process only, never of an address taken from the request.
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe("http://127.0.0.1:3999/api/cli/no-such-route/remove?x=1");
    expect(seen[0].method).toBe("POST");
    expect(seen[0].headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(seen[0].headers.cookie).toBe("a=b");
    expect(seen[0].headers.host).toBeUndefined();
    expect(answer.status).toBe(404);
    expect(answer.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(answer.headers.get("x-robots-tag")).toBe("noindex");
    expect(answer.headers.get("link")).toBe("</api/cli/test-accounts>; rel=x");
    expect(await answer.text()).toBe('<html>"c":["","api","cli","test-accounts","remove"] caf\u00e9</html>');
  });

  test("a body sent whole keeps its length; a compressed or streamed one says none", async () => {
    const text = '"c":["","api","cli","no-such-route"] caf\u00e9';
    const length = String(Buffer.byteLength(text));
    const whole = (async () => new Response(text, { status: 404, headers: { "content-length": length, etag: '"abc"' } })) as unknown as typeof fetch;
    const got = await answerAsNoRoute(new Request(BASE + TEST_ACCOUNTS_PATH), { fetch: whole, origin: "http://127.0.0.1:1" });
    expect(got.headers.get("content-length")).toBe(length);
    expect(got.headers.get("etag")).toBe('"abc"');
    expect(Buffer.byteLength(await got.text())).toBe(Number(length));
    const packed = (async () => new Response(text, { status: 404, headers: { "content-length": "12", "content-encoding": "gzip" } })) as unknown as typeof fetch;
    const other = await answerAsNoRoute(new Request(BASE + TEST_ACCOUNTS_PATH), { fetch: packed, origin: "http://127.0.0.1:1" });
    expect(other.headers.get("content-length")).toBe(null);
    expect(other.headers.get("content-encoding")).toBe(null);
  });

  test("HEAD carries no body; a failed inner request is a bare 404", async () => {
    const page = (async () => new Response("page", { status: 404 })) as unknown as typeof fetch;
    const head = await answerAsNoRoute(new Request(BASE + TEST_ACCOUNTS_PATH, { method: "HEAD" }), { fetch: page, origin: "http://127.0.0.1:1" });
    expect(head.status).toBe(404);
    expect(await head.text()).toBe("");
    const down = (async () => {
      throw new Error("refused");
    }) as unknown as typeof fetch;
    const bare = await answerAsNoRoute(new Request(BASE + TEST_ACCOUNTS_PATH), { fetch: down, origin: "http://127.0.0.1:1" });
    expect(bare.status).toBe(404);
    expect(await bare.text()).toBe("");
  });

  test("this process's own address comes from PORT, and from nothing a request sends", () => {
    expect(ownOrigin({ PORT: "3410" })).toBe("http://127.0.0.1:3410");
    expect(ownOrigin({})).toBe("http://127.0.0.1:3000");
    for (const PORT of ["0", "70000", "abc", "3000.5", "-1"]) expect(ownOrigin({ PORT })).toBe("http://127.0.0.1:3000");
  });

  test("the address Next says it listens on wins over PORT, so a server bound to one interface still reaches itself", () => {
    // Next writes both at start. "localhost" there means "every interface": loopback by number.
    expect(ownOrigin({ PORT: "3410", __NEXT_PRIVATE_ORIGIN: "http://localhost:3410" })).toBe("http://127.0.0.1:3410");
    expect(ownOrigin({ PORT: "3000", __NEXT_PRIVATE_ORIGIN: "http://10.0.0.7:4100" })).toBe("http://10.0.0.7:4100");
    expect(ownOrigin({ PORT: "3410", __NEXT_PRIVATE_ORIGIN: "http://[::1]:3410" })).toBe("http://[::1]:3410");
    // Anything that isn't a plain http address with a port is left alone.
    for (const odd of ["", "not an address", "https://localhost:3410", "ftp://x:1", "http://localhost"]) {
      expect(ownOrigin({ PORT: "3410", __NEXT_PRIVATE_ORIGIN: odd })).toBe("http://127.0.0.1:3410");
    }
  });

  test("Vary: what this server adds to every answer by itself is not handed on a second time", async () => {
    // Next appends its own list to a route's answer, and the compression step adds
    // Accept-Encoding. Copying the inner answer's Vary would say all of it twice, which only a
    // real route's answer does.
    const own = `${RSC_HEADER}, ${NEXT_ROUTER_STATE_TREE_HEADER}, ${NEXT_ROUTER_PREFETCH_HEADER}, ${NEXT_ROUTER_SEGMENT_PREFETCH_HEADER}`;
    const answerWith = async (vary: string | null) => {
      const inner = (async () => new Response("page", { status: 404, headers: vary === null ? {} : { vary } })) as unknown as typeof fetch;
      return (await answerAsNoRoute(new Request(BASE + TEST_ACCOUNTS_PATH), { fetch: inner, origin: "http://127.0.0.1:1" })).headers.get("vary");
    };
    expect(await answerWith(`${own}, Accept-Encoding`)).toBe(null);
    expect(await answerWith(`${own}, ${NEXT_URL}, Accept-Encoding`)).toBe(null);
    expect(await answerWith(`${own}, Origin, Accept-Encoding`)).toBe("Origin");
    expect(await answerWith("Cookie")).toBe("Cookie");
    expect(await answerWith(null)).toBe(null);
    // The names are Next's own: when it renames one, this fails and noRoute.ts follows.
    expect(SERVER_ADDS_TO_VARY).toEqual(
      new Set([RSC_HEADER, NEXT_ROUTER_STATE_TREE_HEADER, NEXT_ROUTER_PREFETCH_HEADER, NEXT_ROUTER_SEGMENT_PREFETCH_HEADER, NEXT_URL, "accept-encoding"].map((n) => n.toLowerCase())),
    );
  });

  test("the answer was compared with a real server on this version of Next", () => {
    // noRoute.ts copies this server's own answer for an unknown address. What Next adds to a
    // route's answer on top of that changes between versions (16.5 began to say Vary twice).
    // No test without a running server can see that. So after every change of the Next version:
    //   1. start the web app with ALLOW_TEST_ACCOUNTS_ON unset (next dev, and next build + start);
    //   2. ask GET, POST, DELETE and HEAD of /api/cli/test-accounts and of /api/cli/test-nothing;
    //   3. compare status, every header and the body of each pair. They must be equal.
    // Then write the new version into PROVEN_ON_NEXT.
    const pkg = JSON.parse(readFileSync(join(WEB, "package.json"), "utf8")) as { dependencies: Record<string, string> };
    expect(`next ${pkg.dependencies.next}`).toBe(`next ${PROVEN_ON_NEXT}`);
  });
});
