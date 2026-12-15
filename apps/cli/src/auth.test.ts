import { afterEach, describe, expect, test } from "bun:test";
import { createPublicKey, verify } from "node:crypto";
import { CLI_ASSERTION_MAX_SECONDS, ExitCode } from "@firstline/shared/cli";
import { TokenSource, handshake, makeKeyPair, signAssertion } from "./auth";
import { HttpClient } from "./http";
import { CliError, runtimeOf } from "./output";
import type { ServerConfig } from "./config";
import { json, startFake, startFirstline, testIo, type Fake } from "./fakeServer.test";

let fake: Fake | null = null;
afterEach(() => {
  fake?.stop();
  fake = null;
});

const part = (jwt: string, i: number) => JSON.parse(Buffer.from(jwt.split(".")[i], "base64url").toString("utf8"));

describe("keys and assertions (CD3, CD4)", () => {
  test("an ES384 pair; the public half has no private part", () => {
    const { publicJwk, privateJwk } = makeKeyPair();
    expect(publicJwk.kty).toBe("EC");
    expect(publicJwk.crv).toBe("P-384");
    expect("d" in publicJwk).toBe(false);
    expect(typeof privateJwk.d).toBe("string");
  });

  test("the assertion is signed ES384 with iss = sub = key id, aud, exp within 5 minutes, a jti", () => {
    const { publicJwk, privateJwk } = makeKeyPair();
    const now = new Date("2026-12-14T12:00:00.000Z");
    const a = signAssertion(privateJwk, { keyId: "key-1", audience: "https://emr.example.org/api/cli/token", now });
    const b = signAssertion(privateJwk, { keyId: "key-1", audience: "https://emr.example.org/api/cli/token", now });
    const header = part(a, 0);
    const payload = part(a, 1);
    expect(header).toEqual({ alg: "ES384", typ: "JWT", kid: "key-1" });
    expect(payload.iss).toBe("key-1");
    expect(payload.sub).toBe("key-1");
    expect(payload.aud).toBe("https://emr.example.org/api/cli/token");
    expect(payload.iat).toBe(now.getTime() / 1000);
    expect(payload.exp - payload.iat).toBeLessThanOrEqual(CLI_ASSERTION_MAX_SECONDS);
    expect(payload.exp).toBeGreaterThan(payload.iat);
    expect(payload.jti).not.toBe(part(b, 1).jti);
    const [h, p, s] = a.split(".");
    const ok = verify(
      "sha384",
      Buffer.from(`${h}.${p}`),
      { key: createPublicKey({ key: publicJwk as never, format: "jwk" }), dsaEncoding: "ieee-p1363" },
      Buffer.from(s, "base64url"),
    );
    expect(ok).toBe(true);
  });
});

describe("handshake (CD13)", () => {
  test("same contract major passes", async () => {
    fake = startFake({ "GET /api/cli/info": () => json({ contract: "1.4", commit: "abc1234" }) });
    const t = testIo();
    const info = await handshake(new HttpClient(fake.url, runtimeOf(t.io)), "https://emr.example.org");
    expect(info.info.commit).toBe("abc1234");
  });
  test("another major is exit 2 with where to download the CLI", async () => {
    fake = startFake({ "GET /api/cli/info": () => json({ contract: "2.0", commit: null }) });
    const t = testIo();
    let err: CliError | null = null;
    try {
      await handshake(new HttpClient(fake.url, runtimeOf(t.io)), "https://emr.example.org");
    } catch (e) {
      err = e as CliError;
    }
    expect(err?.exitCode).toBe(ExitCode.Usage);
    expect(err?.message).toContain("Download the CLI again: https://emr.example.org/cli/firstline.mjs");
  });
});

describe("TokenSource", () => {
  test("one token per 5 minutes, kept in memory; force asks again", async () => {
    const t = testIo();
    const fl = startFirstline({ now: () => t.io.now!() });
    fake = fl.fake;
    const { publicJwk, privateJwk } = makeKeyPair();
    fl.state.publicJwk = publicJwk as never;
    const config: ServerConfig = {
      version: 1,
      server: fl.server,
      address: fl.server,
      keyId: fl.state.keyId,
      keyName: "test laptop",
      userName: null,
      scopes: ["export"],
      expiresAt: fl.state.expiresAt,
      pairedAt: "2026-12-14T12:00:00.000Z",
      privateJwk,
    };
    const answers: string[] = [];
    const rt = runtimeOf(t.io);
    const tokens = new TokenSource(new HttpClient(fl.server, rt), config, rt, (a) => void answers.push(a.key_expires_at));
    const first = await tokens.get(false);
    expect(first.startsWith("flc_")).toBe(true);
    expect(await tokens.get(false)).toBe(first);
    expect(fl.state.tokenCount).toBe(1);
    t.clock.now += 280_000; // within 30 s of the end: a new one
    expect(await tokens.get(false)).not.toBe(first);
    expect(await tokens.get(true)).not.toBe(first);
    expect(fl.state.tokenCount).toBe(3);
    expect(answers.length).toBe(3);
    expect(fl.state.lastAssertion?.payload.aud).toBe(`${fl.server}/api/cli/token`);
  });

  test("a 429 from the token route is retried with a newly signed assertion (a used jti is refused)", async () => {
    const t = testIo();
    const fl = startFirstline({ now: () => t.io.now!() });
    fake = fl.fake;
    const { publicJwk, privateJwk } = makeKeyPair();
    fl.state.publicJwk = publicJwk as never;
    // As the real route: the assertion's jti is recorded before the 30-a-minute limit answers 429.
    const original = fl.fake.routes.get("POST /api/cli/token")!;
    const jtis: string[] = [];
    fl.fake.on("POST /api/cli/token", (req, url, body) => {
      const jti = String(part(new URLSearchParams(body).get("client_assertion") ?? "", 1).jti);
      jtis.push(jti);
      if (jtis.length === 1) {
        fl.state.jtis.add(jti);
        return json({ error: "rate_limited", error_description: "More than 30 token requests a minute." }, 429, { "Retry-After": "2" });
      }
      return original(req, url, body);
    });
    const rt = runtimeOf(t.io);
    const config = { version: 1, server: fl.server, address: fl.server, keyId: fl.state.keyId, privateJwk } as ServerConfig;
    const token = await new TokenSource(new HttpClient(fl.server, rt), config, rt, () => {}).get(false);
    expect(token.startsWith("flc_")).toBe(true);
    expect(jtis.length).toBe(2);
    expect(jtis[1]).not.toBe(jtis[0]);
    expect(t.sleeps).toEqual([2000]);
  });

  test("a refused key is exit 3 with the server's words", async () => {
    const t = testIo();
    const fl = startFirstline({ now: () => t.io.now!(), expiresInDays: -1 });
    fake = fl.fake;
    const { publicJwk, privateJwk } = makeKeyPair();
    fl.state.publicJwk = publicJwk as never;
    const rt = runtimeOf(t.io);
    const config = { version: 1, server: fl.server, address: fl.server, keyId: fl.state.keyId, privateJwk } as ServerConfig;
    let err: CliError | null = null;
    try {
      await new TokenSource(new HttpClient(fl.server, rt), config, rt, () => {}).get(false);
    } catch (e) {
      err = e as CliError;
    }
    expect(err?.exitCode).toBe(ExitCode.KeyRefused);
    expect(err?.message).toContain("This key expired on");
  });
});
