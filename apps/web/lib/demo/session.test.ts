// apps/web/lib/demo/session.test.ts
//
// Entering the demo, without a database: which role and account a visitor
// gets, and that nothing answers on a server that isn't a demo
// (docs/features/demo-mode-contract.md, sections 1 and 2).
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { DEMO_NOTICE, isDemoProfile } from "@firstline/shared/demo";
import { setDemoMarkerLookupForTests } from "./config";
import { DEMO_ROLES, demoInfo, demoProfileField } from "./info";
import { seedId } from "./seed";
import {
  authorizeDemoVisitor,
  demoAccountId,
  demoClientAddress,
  enterDemo,
  parseDemoRole,
} from "./session";

let savedMode: string | undefined;
let lookups = 0;

const headers = (values: Record<string, string> = {}) => ({
  get: (name: string) => values[name] ?? null,
});

/** `marker`: what the database would say about the demo_state row. */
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

beforeEach(() => {
  savedMode = process.env.DEMO_MODE;
});
afterEach(() => {
  if (savedMode === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = savedMode;
  setDemoMarkerLookupForTests(null);
});

describe("the demo field of the public profile", () => {
  test("on a demo: the roles and the notice", async () => {
    server("true", true);
    expect(await demoInfo()).toEqual({ roles: ["admin"], notice: DEMO_NOTICE });
    const field = await demoProfileField();
    expect(isDemoProfile(field)).toBe(true);
  });

  test("anywhere else the key is absent, not null", async () => {
    server(undefined, true);
    expect(await demoInfo()).toBeNull();
    expect(Object.keys(await demoProfileField())).toEqual([]);
    expect(lookups).toBe(0);

    server("true", false);
    expect(Object.keys(await demoProfileField())).toEqual([]);
    expect(JSON.stringify({ name: "x", ...(await demoProfileField()) })).toBe('{"name":"x"}');
  });
});

describe("roles", () => {
  test("admin is offered and is the default", () => {
    expect([...DEMO_ROLES]).toEqual(["admin"]);
    expect(parseDemoRole(undefined)).toBe("admin");
    expect(parseDemoRole(null)).toBe("admin");
    expect(parseDemoRole("")).toBe("admin");
    expect(parseDemoRole("admin")).toBe("admin");
  });

  test("a role that isn't offered is refused, not replaced", () => {
    expect(parseDemoRole("doctor")).toBeNull();
    expect(parseDemoRole("triage")).toBeNull();
    expect(parseDemoRole("Admin")).toBeNull();
    expect(parseDemoRole(1)).toBeNull();
    expect(parseDemoRole({ role: "admin" })).toBeNull();
  });

  test("the admin is the seeded account with the fixed id", () => {
    expect(demoAccountId("admin")).toBe(seedId("users", "amira"));
    expect(demoAccountId("doctor")).toBeNull();
  });
});

describe("the caller's address", () => {
  test("is the first forwarded address", () => {
    expect(demoClientAddress(headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe(
      "203.0.113.7",
    );
    expect(demoClientAddress(headers({ "x-real-ip": "203.0.113.8" }))).toBe("203.0.113.8");
    expect(demoClientAddress(headers())).toBe("unknown");
  });
});

describe("on a server that isn't a demo", () => {
  test("the sign-in provider refuses, and nothing is looked up without the switch", async () => {
    server(undefined, true);
    expect(await authorizeDemoVisitor("admin", headers())).toBeNull();
    expect(await authorizeDemoVisitor(undefined, headers())).toBeNull();
    expect(lookups).toBe(0);
  });

  test("the switch alone is not enough", async () => {
    server("true", false);
    expect(await authorizeDemoVisitor("admin", headers())).toBeNull();
    expect(await enterDemo("admin", "203.0.113.7")).toEqual({
      ok: false,
      status: 404,
      error: "Not found",
    });
  });

  test("entering answers 404 before the role or the address matter", async () => {
    server("false", true);
    expect((await enterDemo("admin", "203.0.113.7")).ok).toBe(false);
    expect(await authorizeDemoVisitor("no-such-role", headers())).toBeNull();
    expect(lookups).toBe(0);
  });
});

describe("on a demo", () => {
  test("a role that isn't offered is an error the sign-in page can show", async () => {
    server("true", true);
    await expect(authorizeDemoVisitor("doctor", headers())).rejects.toThrow(
      "That role is not offered in the demo",
    );
  });
});
