import { afterEach, describe, expect, test } from "bun:test";
import { normalizePairCode } from "@firstline/shared/cli";
import { cliServerUrl } from "./serverAddress";
import { cliTokenUrl } from "./keys/store";
import { formatPairCode } from "./keys/code";
// The CLI's side of the same rule (apps/cli is a workspace of its own; imported by path here).
import { normalizeServer } from "../../../cli/src/config";
import { tokenAudience } from "../../../cli/src/auth";

// The pairing answer's `server` is what the CLI builds `aud` from; the token route checks `aud`
// against its own URL exactly. Both sides must land on the same string.
describe("the CLI's aud and the token route's URL agree", () => {
  const saved = { nextauth: process.env.NEXTAUTH_URL, site: process.env.NEXT_PUBLIC_SITE_URL };
  afterEach(() => {
    for (const [name, value] of [["NEXTAUTH_URL", saved.nextauth], ["NEXT_PUBLIC_SITE_URL", saved.site]] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  const addresses = [
    "https://emr.example.org",
    "https://emr.example.org/",
    "https://EMR.Example.org",
    "https://emr.example.org:443",
    "https://emr.example.org:8443/",
    "http://localhost:3483",
    "https://203.0.113.7:3443",
  ];

  for (const nextauth of addresses) {
    test(`NEXTAUTH_URL=${nextauth}`, () => {
      process.env.NEXTAUTH_URL = nextauth;
      const server = cliServerUrl(); // PairResponse.server (pair route)
      const tokenUrl = cliTokenUrl(cliServerUrl()); // what the token route checks aud against
      const aud = tokenAudience({ server: normalizeServer(server) }); // what the CLI signs
      expect(aud).toBe(tokenUrl);
    });
  }

  test("only the server's settings count, never the request (proxies, X-Forwarded-*)", () => {
    process.env.NEXTAUTH_URL = "https://emr.example.org";
    expect(cliServerUrl()).toBe("https://emr.example.org");
    // The routes that name the address build it from cliServerUrl() only.
    const { readFileSync } = require("node:fs") as typeof import("node:fs");
    const { join } = require("node:path") as typeof import("node:path");
    for (const route of ["pair", "token", "keys/self"]) {
      const src = readFileSync(join(import.meta.dir, "../../app/api/cli", route, "route.ts"), "utf8");
      expect(src).toContain("cliServerUrl()");
      expect(src).not.toMatch(/x-forwarded-(host|proto)|request\.url|nextUrl|headers\.get\("host"\)|getServerBaseUrl/i);
    }
  });

  test("a path on the address is dropped: the routes live at the origin", () => {
    expect(cliServerUrl("https://emr.example.org/firstline/")).toBe("https://emr.example.org");
  });
});

describe("pairing codes as the CLI sends them", () => {
  test("HANDLE-SECRET (what `firstline login` posts) reads like the code the panel shows", () => {
    const shown = formatPairCode("K7QM", "2XRD5PAHN4"); // K7QM-2XRD5-PAHN4
    const sent = "K7QM-2XRD5PAHN4";
    expect(normalizePairCode(sent)).toEqual(normalizePairCode(shown));
    expect(normalizePairCode(sent)).toEqual({ handle: "K7QM", secret: "2XRD5PAHN4" });
    expect(normalizePairCode(" k7qm 2xrd5-pahn4 ")).toEqual({ handle: "K7QM", secret: "2XRD5PAHN4" });
  });
});
