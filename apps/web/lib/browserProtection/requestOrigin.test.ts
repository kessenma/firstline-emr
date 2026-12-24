// apps/web/lib/browserProtection/requestOrigin.test.ts
// The request-origin rule, case by case: which changing requests are accepted.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  CROSS_SITE_CODE,
  crossSiteRefusal,
  judgeRequestOrigin,
  type ChangingRequestFacts,
} from "./requestOrigin";

const base: ChangingRequestFacts = {
  method: "POST",
  hasCookie: true,
  origin: "https://emr.example.org",
  secFetchSite: null,
  requestHosts: ["emr.example.org", null],
  ownAddress: "https://emr.example.org",
  https: true,
};

type Case = [name: string, change: Partial<ChangingRequestFacts>, allowed: boolean, why: string];

const CASES: Case[] = [
  // Reads are never checked.
  ["GET from another site", { method: "GET", origin: "https://other.example" }, true, "read"],
  ["HEAD from another site", { method: "HEAD", origin: "https://other.example" }, true, "read"],
  ["OPTIONS from another site", { method: "OPTIONS", origin: "https://other.example" }, true, "read"],

  // No cookie: nothing the browser adds by itself is in play.
  ["POST without a cookie, another Origin", { hasCookie: false, origin: "https://other.example" }, true, "no-cookie"],
  ["POST without a cookie, no Origin", { hasCookie: false, origin: null }, true, "no-cookie"],
  ["DELETE without a cookie, cross-site fetch", { method: "DELETE", hasCookie: false, origin: null, secFetchSite: "cross-site" }, true, "no-cookie"],

  // Cookie and the app's own Origin.
  ["POST from the app's own pages", {}, true, "own-origin"],
  ["PUT from the app's own pages", { method: "PUT" }, true, "own-origin"],
  ["PATCH from the app's own pages", { method: "PATCH" }, true, "own-origin"],
  ["DELETE from the app's own pages", { method: "DELETE" }, true, "own-origin"],
  ["lower-case method name", { method: "post", origin: "https://other.example" }, false, "other-origin"],
  ["Origin in another letter case", { origin: "HTTPS://EMR.Example.ORG" }, true, "own-origin"],
  ["Origin with the default port spelled out", { origin: "https://emr.example.org:443" }, true, "own-origin"],
  ["Host with the default port spelled out", { requestHosts: ["emr.example.org:443"] }, true, "own-origin"],
  ["Origin matches X-Forwarded-Host only", { requestHosts: ["web:3000", "emr.example.org"], ownAddress: null }, true, "own-origin"],
  ["Origin matches one of several forwarded hosts", { requestHosts: ["web:3000", "emr.example.org, inner.proxy"], ownAddress: null }, true, "own-origin"],
  ["Origin matches the configured address only", { requestHosts: ["web:3000", null] }, true, "own-origin"],
  ["configured address with a path and a slash", { requestHosts: [], ownAddress: "https://emr.example.org/app/" }, true, "own-origin"],
  ["a second name of the same server", { origin: "https://app.example.org", requestHosts: ["app.example.org"] }, true, "own-origin"],
  ["plain http on a private network", { origin: "http://10.0.0.5:3000", requestHosts: ["10.0.0.5:3000"], ownAddress: "http://10.0.0.5:3000", https: false }, true, "own-origin"],
  ["an address by IPv6", { origin: "http://[::1]:3000", requestHosts: ["[::1]:3000"], ownAddress: null, https: false }, true, "own-origin"],
  ["own Origin wins over a cross-site fetch word", { secFetchSite: "cross-site" }, true, "own-origin"],

  // Cookie and another Origin.
  ["another site", { origin: "https://other.example" }, false, "other-origin"],
  ["another name under the same domain", { origin: "https://files.example.org" }, false, "other-origin"],
  ["the same name on another port", { origin: "https://emr.example.org:8443" }, false, "other-origin"],
  ["a longer name that ends the same", { origin: "https://emr.example.org.other.example" }, false, "other-origin"],
  ["another site, even when the fetch word says same-origin", { origin: "https://other.example", secFetchSite: "same-origin" }, false, "other-origin"],
  ["nothing to compare with", { requestHosts: [null, undefined], ownAddress: "" }, false, "other-origin"],
  ["the same name over plain http, server reached over https", { origin: "http://emr.example.org" }, false, "plain-http-origin"],
  ["text that is not an address", { origin: "emr.example.org" }, false, "opaque-origin"],

  // No usable Origin: Sec-Fetch-Site decides when it is there.
  ["Origin: null", { origin: "null" }, false, "opaque-origin"],
  ["Origin: null, same-origin fetch", { origin: "null", secFetchSite: "same-origin" }, true, "same-origin-fetch"],
  ["Origin: null, cross-site fetch", { origin: "null", secFetchSite: "cross-site" }, false, "opaque-origin"],
  ["no Origin, same-origin fetch", { origin: null, secFetchSite: "same-origin" }, true, "same-origin-fetch"],
  ["no Origin, started by the person (none)", { origin: null, secFetchSite: "none" }, true, "same-origin-fetch"],
  ["no Origin, same-site fetch", { origin: null, secFetchSite: "same-site" }, false, "other-site-fetch"],
  ["no Origin, cross-site fetch", { origin: null, secFetchSite: "cross-site" }, false, "other-site-fetch"],
  ["no Origin, an unknown fetch word", { origin: null, secFetchSite: "sideways" }, false, "other-site-fetch"],
  ["empty Origin, cross-site fetch", { origin: "  ", secFetchSite: "Cross-Site" }, false, "other-site-fetch"],

  // Neither header: scripts, server-to-server calls, old browsers.
  ["no Origin and no fetch word", { origin: null, secFetchSite: null }, true, "no-origin-stated"],
  ["empty Origin and no fetch word", { origin: "", secFetchSite: "" }, true, "no-origin-stated"],
];

describe("judgeRequestOrigin", () => {
  test.each(CASES)("%s", (_name, change, allowed, why) => {
    expect(judgeRequestOrigin({ ...base, ...change })).toEqual({ allowed, why } as ReturnType<typeof judgeRequestOrigin>);
  });

  test("every refusal reason and every pass reason has a case", () => {
    const seen = new Set(CASES.map((c) => c[3]));
    expect([...seen].sort()).toEqual(
      [
        "read",
        "no-cookie",
        "own-origin",
        "same-origin-fetch",
        "no-origin-stated",
        "other-origin",
        "plain-http-origin",
        "opaque-origin",
        "other-site-fetch",
      ].sort(),
    );
  });
});

describe("crossSiteRefusal", () => {
  let saved: string | undefined;
  const warn = console.warn;
  let warned: string[] = [];

  beforeEach(() => {
    saved = process.env.NEXTAUTH_URL;
    process.env.NEXTAUTH_URL = "https://emr.example.org";
    warned = [];
    console.warn = (...args: unknown[]) => {
      warned.push(args.join(" "));
    };
  });
  afterEach(() => {
    if (saved === undefined) delete process.env.NEXTAUTH_URL;
    else process.env.NEXTAUTH_URL = saved;
    console.warn = warn;
  });

  const request = (method: string, headers: Record<string, string>, path = "/api/patient/x1") =>
    new Request(`http://web:3000${path}`, { method, headers });

  test("a changing request with a cookie from another site gets 403 and the code", async () => {
    const res = crossSiteRefusal(
      request("POST", { cookie: "a=b", origin: "https://other.example", host: "emr.example.org" }),
    );
    expect(res?.status).toBe(403);
    expect((await res!.json()).code).toBe(CROSS_SITE_CODE);
    expect(res!.headers.get("cache-control")).toBe("no-store");
  });

  test("the app's own pages, the phone app and scripts go on", () => {
    for (const headers of [
      { cookie: "a=b", origin: "https://emr.example.org", host: "emr.example.org" },
      // behind a reverse proxy that passes its own host name on: the configured address decides
      { cookie: "a=b", origin: "https://emr.example.org", host: "web:3000" },
      { cookie: "a=b", origin: "https://emr.example.org", host: "web:3000", "x-forwarded-proto": "https" },
      // the phone app, the command line, service keys: no cookie
      { authorization: "Bearer made-up", origin: "https://other.example" },
      { authorization: "Bearer made-up" },
      // a script with a cookie jar
      { cookie: "a=b" },
    ] as Record<string, string>[]) {
      for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
        expect(crossSiteRefusal(request(method, headers))).toBeNull();
      }
    }
  });

  test("an http page has no say once the reverse proxy reports https", () => {
    const headers = { cookie: "a=b", origin: "http://emr.example.org", host: "emr.example.org" };
    expect(crossSiteRefusal(request("POST", headers))).toBeNull();
    expect(crossSiteRefusal(request("POST", { ...headers, "x-forwarded-proto": "https" }))?.status).toBe(403);
    expect(crossSiteRefusal(request("POST", { ...headers, "x-forwarded-proto": "https, http" }))?.status).toBe(403);
  });

  test("the log line names hosts only, once per source", () => {
    const send = () =>
      crossSiteRefusal(
        request(
          "POST",
          { cookie: "session=made-up-value", origin: "https://log-case.example", host: "emr.example.org" },
          "/api/telegram-intake-form/made-up-form-token",
        ),
      );
    send();
    send();
    const lines = warned.filter((line) => line.includes("log-case.example"));
    expect(lines.length).toBe(1);
    expect(lines[0]).toContain("emr.example.org");
    expect(lines[0]).not.toContain("made-up-form-token");
    expect(lines[0]).not.toContain("made-up-value");
  });
});
