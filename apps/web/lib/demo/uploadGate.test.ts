// apps/web/lib/demo/uploadGate.test.ts
//
// The file upload routes don't run the proxy (proxy.ts, matcher), so each one
// asks the demo policy itself through demoBlockForUpload(). Checked here:
// every route that reads an upload calls it before anything else in every
// handler, and it answers exactly like the proxy for those addresses. The same
// call applies the request-origin check, on every server.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative, sep } from "path";
import { NextRequest } from "next/server";
import { setDemoMarkerLookupForTests } from "./config";
import { demoDecision } from "./policy";
import { countsAsDemoWrite } from "./resetPlan";
import { demoBlockForUpload } from "./uploadGate";
import { proxy } from "../../proxy";

const WEB_DIR = join(import.meta.dir, "..", "..");
const APP_DIR = join(WEB_DIR, "app");
const ORIGIN = "http://demo.test";
const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const;
const HANDLER = /^export\s+(?:async\s+)?function\s+(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)\s*\(/gm;

/** Every route file under app/api that reads an upload, with an example address. */
function uploadRoutes(dir = join(APP_DIR, "api")): { file: string; path: string; source: string }[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return uploadRoutes(full);
    if (!/^route\.(ts|js)$/.test(name)) return [];
    const source = readFileSync(full, "utf8");
    if (!/\.formData\(\)/.test(source)) return []; // the same test as proxy.uploads.test.ts
    const segments = relative(APP_DIR, dir)
      .split(sep)
      .filter((s) => !/^\(.*\)$/.test(s))
      .map((s) => (s.startsWith("[...") || s.startsWith("[[...") ? "a/b" : s.startsWith("[") ? "x1" : s));
    return [{ file: relative(WEB_DIR, full), path: "/" + segments.join("/"), source }];
  });
}

const routes = uploadRoutes();

describe("every upload route asks the demo policy first", () => {
  test("finds the upload routes", () => {
    expect(routes.length).toBeGreaterThanOrEqual(18);
  });

  test("each handler calls demoBlockForUpload before anything else", () => {
    const problems: string[] = [];
    for (const { file, source } of routes) {
      if (/^export\s+const\s+(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)\b/m.test(source)) {
        problems.push(`${file}: write the handler as \`export async function\``);
      }
      const starts = [...source.matchAll(HANDLER)];
      if (starts.length === 0) problems.push(`${file}: no handler found`);
      for (const [i, match] of starts.entries()) {
        const end = i + 1 < starts.length ? starts[i + 1].index : source.length;
        const body = source.slice(match.index, end);
        const call = body.search(/demoBlockForUpload\(/);
        // Nothing may wait (session, database, body) or answer before the check.
        const before = call < 0 ? body : body.slice(0, call);
        if (call < 0 || /\bawait\b|\breturn\b|formData/.test(before.replace(/\bawait\s*$/, ""))) {
          problems.push(`${file} ${match[1]}: start with \`const demoBlock = await demoBlockForUpload(request); if (demoBlock) return demoBlock;\``);
        } else if (!/^\(\w+\);\s*if \(demoBlock\) return demoBlock;/.test(body.slice(call + "demoBlockForUpload".length))) {
          problems.push(`${file} ${match[1]}: return what demoBlockForUpload answers`);
        }
      }
    }
    expect(problems).toEqual([]);
  });
});

describe("demoBlockForUpload answers like the proxy", () => {
  let saved: Record<string, string | undefined> = {};
  let lookups = 0;
  let notes = 0;
  const note = () => {
    notes += 1;
  };

  function server(mode: string | undefined, marker: boolean) {
    if (mode === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = mode;
    lookups = 0;
    setDemoMarkerLookupForTests(
      async () => {
        lookups += 1;
        return marker;
      },
      () => {},
    );
  }

  const request = (method: string, path: string) => new NextRequest(`${ORIGIN}${path}`, { method });

  beforeEach(() => {
    saved = { DEMO_MODE: process.env.DEMO_MODE, NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET };
    process.env.NEXTAUTH_SECRET = "a-made-up-test-secret";
    notes = 0;
  });
  afterEach(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    setDemoMarkerLookupForTests(null);
  });

  test("on a demo: the same status, body and header as the proxy, for every method", async () => {
    server("true", true);
    let blocked = 0;
    for (const { path } of routes) {
      for (const method of METHODS) {
        const label = `${method} ${path}`;
        const viaProxy = await proxy(request(method, path));
        const passedOn = viaProxy.headers.get("x-middleware-next") === "1";
        notes = 0;
        const own = await demoBlockForUpload(request(method, path), note);
        if (passedOn) {
          expect(`${label}: ${own === null}`).toBe(`${label}: true`);
        } else {
          blocked += 1;
          expect(`${label}: ${own?.status}`).toBe(`${label}: ${viaProxy.status}`);
          expect(await own!.json()).toEqual(await viaProxy.json());
          expect(own!.headers.get("x-robots-tag")).toBe("noindex, nofollow");
        }
        const noted = demoDecision(method, path) === "allow" && countsAsDemoWrite(method, path);
        expect(`${label}: ${notes}`).toBe(`${label}: ${noted ? 1 : 0}`);
      }
    }
    // Every upload is refused on a demo except feedback text, which the route narrows.
    expect(blocked).toBeGreaterThan(routes.length);
  });

  test("an upload is refused with the contract's 403 and feedback text is noted", async () => {
    server("true", true);
    const upload = await demoBlockForUpload(request("POST", "/api/admin/POST/backups/upload"), note);
    expect(upload?.status).toBe(403);
    expect((await upload!.json()).code).toBe("demo_blocked");
    expect(await demoBlockForUpload(request("DELETE", "/api/admin/POST/org-logo"), note)).not.toBeNull();
    expect(await demoBlockForUpload(request("POST", "/api/feedback"), note)).toBeNull();
    expect(notes).toBe(1);
  });

  test("a refused upload is read to the end first, so the client gets the answer", async () => {
    server("true", true);
    const sent = (allowed: boolean) => {
      let pulled = 0;
      let finished = false;
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (pulled === 40) {
            finished = true;
            controller.close();
            return;
          }
          pulled += 1;
          controller.enqueue(new Uint8Array(64 * 1024));
        },
      });
      const path = allowed ? "/api/feedback" : "/api/admin/POST/backups/upload";
      const init = { method: "POST", body, duplex: "half" };
      const req = new NextRequest(`${ORIGIN}${path}`, init as ConstructorParameters<typeof NextRequest>[1]);
      return { req, state: () => ({ pulled, finished }) };
    };
    const refused = sent(false);
    expect((await demoBlockForUpload(refused.req, note))?.status).toBe(403);
    expect(refused.state()).toEqual({ pulled: 40, finished: true });
    // A request the route will run keeps its body for the route.
    const allowed = sent(true);
    expect(await demoBlockForUpload(allowed.req, note)).toBeNull();
    expect(allowed.req.bodyUsed).toBe(false);
  });

  test("not a demo: nothing is answered or noted, and without the switch no lookup", async () => {
    for (const [mode, marker] of [
      [undefined, true],
      ["false", true],
      ["true", false],
    ] as const) {
      server(mode, marker);
      for (const { path } of routes) {
        for (const method of METHODS) {
          expect(await demoBlockForUpload(request(method, path), note)).toBeNull();
        }
      }
      expect(notes).toBe(0);
      expect(lookups).toBe(mode === "true" ? 1 : 0);
    }
  });
});

describe("demoBlockForUpload applies the request-origin check like the proxy", () => {
  const HOST = "emr.test";
  let saved: Record<string, string | undefined> = {};
  const warn = console.warn;

  beforeEach(() => {
    saved = {
      DEMO_MODE: process.env.DEMO_MODE,
      NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
      NEXTAUTH_URL: process.env.NEXTAUTH_URL,
    };
    delete process.env.DEMO_MODE;
    process.env.NEXTAUTH_SECRET = "a-made-up-test-secret";
    process.env.NEXTAUTH_URL = `https://${HOST}`;
    console.warn = () => {};
  });
  afterEach(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    console.warn = warn;
  });

  const upload = (method: string, path: string, headers: Record<string, string>) =>
    new NextRequest(`https://${HOST}${path}`, { method, headers: { host: HOST, ...headers } });

  test("the same refusal as the proxy gives, for every upload address and changing method", async () => {
    const sent = { cookie: "next-auth.session-token=made-up", origin: "https://other.example" };
    let refused = 0;
    for (const { path } of routes) {
      for (const method of METHODS) {
        const label = `${method} ${path}`;
        // The proxy never sees these addresses on a server; called directly it applies the same rule.
        const viaProxy = await proxy(upload(method, path, sent));
        const own = await demoBlockForUpload(upload(method, path, sent));
        if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
          refused += 1;
          expect(`${label}: ${own?.status}`).toBe(`${label}: 403`);
          expect(`${label}: ${viaProxy.status}`).toBe(`${label}: 403`);
          expect(await own!.json()).toEqual(await viaProxy.json());
          expect(own!.headers.get("x-content-type-options")).toBe("nosniff");
          expect(own!.headers.get("cache-control")).toBe("no-store");
        } else {
          expect(`${label}: ${own === null}`).toBe(`${label}: true`);
        }
      }
    }
    expect(refused).toBe(routes.length * 4);
  });

  test("the app's own pages, the phone app and scripts reach the route", async () => {
    for (const headers of [
      { cookie: "next-auth.session-token=made-up", origin: `https://${HOST}` },
      { cookie: "next-auth.session-token=made-up", "sec-fetch-site": "same-origin" },
      { cookie: "next-auth.session-token=made-up" },
      { authorization: "Bearer made-up", origin: "https://other.example" },
      { authorization: "Bearer made-up" },
      {},
    ] as Record<string, string>[]) {
      for (const { path } of routes) {
        expect(await demoBlockForUpload(upload("POST", path, headers))).toBeNull();
      }
    }
  });

  test("a refused upload is read to the end first, so the browser gets the answer", async () => {
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pulled === 40) {
          controller.close();
          return;
        }
        pulled += 1;
        controller.enqueue(new Uint8Array(64 * 1024));
      },
    });
    const init = {
      method: "POST",
      body,
      duplex: "half",
      headers: { host: HOST, cookie: "next-auth.session-token=made-up", origin: "https://other.example" },
    };
    const req = new NextRequest(
      `https://${HOST}/api/patient/x1/upload-photo`,
      init as ConstructorParameters<typeof NextRequest>[1],
    );
    const res = await demoBlockForUpload(req);
    expect(res?.status).toBe(403);
    expect(pulled).toBe(40);
  });
});
