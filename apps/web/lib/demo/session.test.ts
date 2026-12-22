// apps/web/lib/demo/session.test.ts
//
// Entering the demo, without a database: which role and account a visitor
// gets, and that nothing answers on a server that isn't a demo
// (docs/features/demo-mode-contract.md, sections 1 and 2).
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { DEMO_ENTRY_NOTE, DEMO_NOTICE, isDemoProfile } from "@firstline/shared/demo";
import { setDemoMarkerLookupForTests } from "./config";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { DoctorSpecialties } from "@firstline/shared/constants";
import { DEMO_GUIDES, DEMO_KINDS, DEMO_ROLES, demoEntryInfo, demoInfo, demoKind, demoProfileField } from "./info";
import { seedId } from "./seed";
import {
  authorizeDemoVisitor,
  demoAccountId,
  demoAccountProblem,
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
    expect(await demoInfo()).toEqual({
      roles: ["admin", "doctor"],
      notice: DEMO_NOTICE,
      entryNote: DEMO_ENTRY_NOTE,
      entry: demoEntryInfo(),
    });
    // What clients from before `entry` read is where it was, in the same order.
    expect(Object.keys((await demoInfo())!).slice(0, 3)).toEqual(["roles", "notice", "entryNote"]);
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
  test("the list is closed: admin, the default, and doctor", () => {
    expect([...DEMO_ROLES]).toEqual(["admin", "doctor"]);
    expect(parseDemoRole(undefined)).toBe("admin");
    expect(parseDemoRole(null)).toBe("admin");
    expect(parseDemoRole("")).toBe("admin");
    expect(parseDemoRole("admin")).toBe("admin");
    expect(parseDemoRole("doctor")).toBe("doctor");
  });

  test("a role that isn't offered is refused, not replaced", () => {
    expect(parseDemoRole("triage")).toBeNull();
    expect(parseDemoRole("Admin")).toBeNull();
    expect(parseDemoRole("Doctor")).toBeNull();
    expect(parseDemoRole(" doctor")).toBeNull();
    expect(parseDemoRole("doctor,admin")).toBeNull();
    expect(parseDemoRole(1)).toBeNull();
    expect(parseDemoRole(true)).toBeNull();
    expect(parseDemoRole(["doctor"])).toBeNull();
    expect(parseDemoRole({ role: "admin" })).toBeNull();
  });

  test("a role is never an account: ids, e-mails and account types are refused", () => {
    for (const value of [
      seedId("users", "omar"),
      seedId("users", "sara"),
      "omar@demo.firstline.local",
      "sara@demo.firstline.local",
      "omar",
      "sara",
      "reviewer",
      "Triage",
      "Evac",
      "surgeon",
      "__proto__",
      "constructor",
      "toString",
    ]) {
      expect(`${value}: ${parseDemoRole(value)}`).toBe(`${value}: null`);
    }
  });

  test("each role is one seeded account with a fixed id", () => {
    expect(demoAccountId("admin")).toBe(seedId("users", "amira"));
    expect(demoAccountId("doctor")).toBe(seedId("users", "sara"));
    expect(demoAccountId("doctor")).not.toBe(demoAccountId("admin"));
    // The entry's Triage kind copies the same triage account as `admin`.
    expect(demoAccountId("triage")).toBe(seedId("users", "amira"));
    // Known to the shared type, not offered yet: no account behind it.
    expect(demoAccountId("anesthesia")).toBeNull();
    expect(demoAccountId("mental")).toBeNull();
  });

  test("the entry's kinds: Triage, and Clinician in orthopedics with the eight names", () => {
    expect(demoEntryInfo()).toEqual({
      kinds: [
        { role: "triage", label: "Triage" },
        { role: "doctor", label: "Clinician", field: "Orthopedics", specialties: [...DoctorSpecialties] },
      ],
      guides: DEMO_GUIDES,
    });
    expect(DoctorSpecialties.length).toBe(8);
    // A kind is offered only together with its seeded account, and the other way round.
    for (const kind of DEMO_KINDS) expect(typeof demoAccountId(kind.role)).toBe("string");
    expect(demoKind("triage")?.accountType).toBe("Triage");
    expect(demoKind("doctor")?.accountType).toBe("Doctor");
    for (const word of ["admin", "anesthesia", "mental", "Doctor", "", null, undefined, 1, ["doctor"]]) {
      expect(`${String(word)}: ${demoKind(word)}`).toBe(`${String(word)}: null`);
    }
  });

  test("each guide is a page of the docs", () => {
    const docs = join(import.meta.dir, "..", "..", "..", "docs", "content", "docs");
    expect(Object.keys(DEMO_GUIDES).sort()).toEqual(["admin", "doctor", "triage"]);
    for (const address of Object.values(DEMO_GUIDES)) {
      const path = address!.replace("https://docs.firstline.care/", "").replace(/\/$/, "");
      const [folder, page] = path.split("/");
      const files = readdirSync(join(docs, folder));
      expect(`${address}: ${files.includes(page ? `${page}.mdx` : "index.mdx")}`).toBe(`${address}: true`);
    }
  });

  test("every role offered has an account, and no account is offered twice", () => {
    const ids = DEMO_ROLES.map((role) => demoAccountId(role));
    expect(ids.every((id) => typeof id === "string")).toBe(true);
    expect(new Set(ids).size).toBe(DEMO_ROLES.length);
  });
});

describe("the account behind a role", () => {
  const approved = { authorized: true, admin: null };

  test("must exist and be approved, whatever the role", () => {
    for (const role of DEMO_ROLES) {
      expect(demoAccountProblem(role, undefined)).toBe("is missing");
      expect(demoAccountProblem(role, null)).toBe("is missing");
      expect(demoAccountProblem(role, { authorized: false })).toBe("is not approved");
      expect(demoAccountProblem(role, { authorized: null })).toBe("is not approved");
    }
    expect(demoAccountProblem("doctor", approved)).toBeNull();
    expect(demoAccountProblem("doctor", { authorized: true })).toBeNull();
  });

  test("the admin entry is the one that may have admin rights", () => {
    const admin = { authorized: true, admin: { id: "x" } };
    expect(demoAccountProblem("admin", admin)).toBeNull();
    expect(demoAccountProblem("doctor", admin)).toBe("has admin rights");
    expect(demoAccountProblem("triage", admin)).toBe("has admin rights");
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
    expect(await authorizeDemoVisitor("doctor", headers())).toBeNull();
    expect(await authorizeDemoVisitor(undefined, headers())).toBeNull();
    expect(lookups).toBe(0);
  });

  test("the switch alone is not enough", async () => {
    server("true", false);
    expect(await authorizeDemoVisitor("admin", headers())).toBeNull();
    expect(await authorizeDemoVisitor("doctor", headers())).toBeNull();
    for (const role of DEMO_ROLES) {
      expect(await enterDemo(role, "203.0.113.7")).toEqual({
        ok: false,
        status: 404,
        error: "Not found",
      });
    }
  });

  test("entering answers 404 before the role or the address matter", async () => {
    server("false", true);
    expect((await enterDemo("admin", "203.0.113.7")).ok).toBe(false);
    expect((await enterDemo("doctor", "203.0.113.7")).ok).toBe(false);
    expect(await authorizeDemoVisitor("no-such-role", headers())).toBeNull();
    expect(lookups).toBe(0);
  });
});

describe("on a demo", () => {
  test("a role that isn't offered is an error the sign-in page can show", async () => {
    server("true", true);
    for (const role of ["triage", "Doctor", seedId("users", "omar"), "omar@demo.firstline.local"]) {
      await expect(authorizeDemoVisitor(role, headers())).rejects.toThrow(
        "That role is not offered in the demo",
      );
    }
  });
});
