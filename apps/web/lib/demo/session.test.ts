// apps/web/lib/demo/session.test.ts
//
// Entering the demo, without a database: which role and account a visitor
// gets, and that nothing answers on a server that isn't a demo
// (docs/features/demo-mode-contract.md, sections 1 and 2).
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { DEMO_NOTICE, isDemoProfile } from "@firstline/shared/demo";
import { setDemoMarkerLookupForTests } from "./config";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DEMO_BODY_MAX_BYTES } from "./entryChoice";
import { DoctorSpecialties } from "@firstline/shared/constants";
import { DEMO_GUIDES, DEMO_KINDS, DEMO_ROLES, demoEntryInfo, demoInfo, demoKind, demoProfileField } from "./info";
import { seedId } from "./seed";
import {
  authorizeDemoVisitor,
  demoAccountId,
  demoAccountProblem,
  demoClientAddress,
  enterDemo,
  enterDemoFromBody,
  parseDemoRole,
} from "./session";
import { CLINICIAN } from "@firstline/shared/user";

/** The built-in Medicine names (lib/specialties/builtin.ts), written out: the telehealth list. */
const MEDICINE_NAMES = [
  "Family medicine",
  "Internal medicine",
  "Pediatrics",
  "Obstetrics and gynecology",
  "Dermatology",
  "Rheumatology",
  "Endocrinology and diabetes",
  "Cardiology",
];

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

// These tests were written while the code's own data shape number was 1, and show the check
// with a server at 1 and at 2. The cutover raised the code's number to 2, so every test here
// starts with a server at 1 stood in; the tests of a server at 2 stand that in themselves.
beforeEach(async () => (await import("@/lib/dataShape")).forceServerDataShapeForTests(1));
afterEach(async () => (await import("@/lib/dataShape")).forceServerDataShapeForTests(null));

describe("the demo field of the public profile", () => {
  test("on a demo: the roles and the notice", async () => {
    server("true", true);
    expect(await demoInfo()).toEqual({
      roles: ["admin", "doctor"],
      notice: DEMO_NOTICE,
      entry: demoEntryInfo(),
      setups: ["surgical", "telehealth"],
    });
    // What clients from before `entry` read is where it was, in the same order. The second
    // entry line (`entryNote`) is no longer sent: the notice says the same. `setups` (the
    // entry's "Surgical missions or telehealth?", org-modules D14) comes after; `setup` only
    // with a visitor's own session.
    expect(Object.keys((await demoInfo())!)).toEqual(["roles", "notice", "entry", "setups"]);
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
    expect(parseDemoRole(CLINICIAN)).toBeNull();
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
    // The entry's Anesthesia field copies the seeded anesthesia clinician.
    expect(demoAccountId("anesthesia")).toBe(seedId("users", "rana"));
    // Known to the shared type, not offered yet: no account behind it.
    expect(demoAccountId("mental")).toBeNull();
  });

  test("the entry's kinds: Triage, and Clinician in orthopedics with the eight names (Medicine after Telehealth) or anesthesia", () => {
    expect(demoEntryInfo()).toEqual({
      kinds: [
        { role: "triage", label: "Triage" },
        {
          role: "doctor",
          label: "Clinician",
          field: "Orthopedics",
          specialties: [...DoctorSpecialties],
          // A visitor who answered "Telehealth" picks from the built-in Medicine field (org-modules D14).
          forSetup: { telehealth: { field: "Medicine", specialties: MEDICINE_NAMES } },
        },
        // The anesthesia clinician: the field's one specialty comes with the seeded account, so
        // no name is asked; not offered after "Telehealth" (the anesthesia record needs surgery).
        { role: "anesthesia", label: "Clinician", field: "Anesthesia", beta: true, notFor: ["telehealth"] },
      ],
      guides: DEMO_GUIDES,
    });
    expect(DoctorSpecialties.length).toBe(8);
    // A kind is offered only together with its seeded account, and the other way round.
    for (const kind of DEMO_KINDS) expect(typeof demoAccountId(kind.role)).toBe("string");
    expect(demoKind("triage")?.accountType).toBe("Triage");
    expect(demoKind("doctor")?.accountType).toBe(CLINICIAN);
    expect(demoKind("anesthesia")?.accountType).toBe(CLINICIAN);
    for (const word of ["admin", "mental", CLINICIAN, "", null, undefined, 1, ["doctor"]]) {
      expect(`${String(word)}: ${demoKind(word)}`).toBe(`${String(word)}: null`);
    }
  });

  test("each guide is a page of the docs", () => {
    const docs = join(import.meta.dir, "..", "..", "..", "docs", "content", "docs");
    expect(Object.keys(DEMO_GUIDES).sort()).toEqual(["admin", "anesthesia", "doctor", "triage"]);
    for (const address of Object.values(DEMO_GUIDES)) {
      const path = address!.replace("https://docs.firstline.care/", "").replace(/\/$/, "");
      const [folder, page] = path.split("/");
      const files = readdirSync(join(docs, folder));
      // A page is a file of its own, or a folder with its index (clinicians/anesthesia/).
      const found = page ? files.includes(`${page}.mdx`) || (files.includes(page) && readdirSync(join(docs, folder, page)).includes("index.mdx")) : files.includes("index.mdx");
      expect(`${address}: ${found}`).toBe(`${address}: true`);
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

  test("a choice without admin rights never enters an account that has them", () => {
    const admin = { authorized: true, admin: { id: "x" } };
    expect(demoAccountProblem({ adminRights: false }, admin)).toBe("has admin rights");
    expect(demoAccountProblem({ adminRights: true }, admin)).toBeNull();
    expect(demoAccountProblem({ adminRights: false }, approved)).toBeNull();
    expect(demoAccountProblem({ adminRights: true }, { authorized: false, admin: { id: "x" } })).toBe(
      "is not approved",
    );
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

  test("the entry's choices change nothing about that: no field makes a server a demo", async () => {
    const choices = [
      { role: "triage", adminRights: "true" },
      { role: "doctor", adminRights: "false", specialty: "Spine" },
      { resume: "true" },
      { role: "no-such-role", adminRights: "x", demo: "true", DEMO_MODE: "true" },
    ];
    server(undefined, true);
    for (const choice of choices) expect(await authorizeDemoVisitor(choice, headers())).toBeNull();
    expect(lookups).toBe(0);
    server("true", false);
    for (const choice of choices) expect(await authorizeDemoVisitor(choice, headers())).toBeNull();
    expect(
      await enterDemo({ resume: false, role: "triage", adminRights: true, accountType: "Triage", specialty: null }, "203.0.113.7"),
    ).toEqual({ ok: false, status: 404, error: "Not found" });
    expect(await enterDemo({ resume: true }, "203.0.113.7", "A".repeat(22))).toEqual({
      ok: false,
      status: 404,
      error: "Not found",
    });
  });
});

describe("POST /api/demo/session (enterDemoFromBody)", () => {
  const ID = "A".repeat(22);
  const from = { "x-forwarded-for": "203.0.113.9" };
  const send = (body: unknown) => enterDemoFromBody(JSON.stringify(body), headers(from));

  test("a server that isn't a demo answers 404 whatever is sent, and looks nothing up", async () => {
    const bodies = [
      {},
      { role: "admin" },
      { role: "triage", adminRights: true },
      { role: "doctor", adminRights: false, specialty: "Spine" },
      { resume: true, visitor: ID },
      { demo: true, DEMO_MODE: "true" },
    ];
    const notFound = { ok: false, status: 404, error: "Not found" };
    server(undefined, true);
    for (const body of bodies) expect(await send(body)).toEqual(notFound);
    expect(await enterDemoFromBody("{oops", headers(from))).toEqual(notFound);
    expect(lookups).toBe(0);
    server("false", true);
    for (const body of bodies) expect(await send(body)).toEqual(notFound);
    server("true", false);
    for (const body of bodies) expect(await send(body)).toEqual(notFound);
  });

  test("on a demo, a request that is not one of the three shapes answers 400", async () => {
    server("true", true);
    const refused: unknown[] = [
      // A role alone that isn't offered.
      { role: "triage" },
      { role: "nurse" },
      { role: CLINICIAN },
      // Choices outside the server's lists.
      { role: "triage", adminRights: "true" },
      { role: "admin", adminRights: true },
      { role: "mental", adminRights: true },
      { role: "anesthesia", adminRights: true, setup: "telehealth" },
      { role: "doctor", adminRights: true },
      { role: "doctor", adminRights: true, specialty: "Cardiology" },
      { role: "doctor", adminRights: true, specialty: ["Spine"] },
      { role: "triage", adminRights: false, specialty: "Spine" },
      { resume: "yes" },
      // Resume needs the visitor's id.
      { resume: true },
      { resume: true, visitor: "short" },
      { resume: true, visitor: 7 },
      // Fields that are not part of a request: nothing names an account.
      { role: "admin", userId: seedId("users", "omar") },
      { role: "admin", id: seedId("users", "omar") },
      { role: "doctor", email: "sara@demo.firstline.local" },
      { role: "doctor", accountType: CLINICIAN },
      { role: "doctor", isAdmin: true },
      { role: "triage", adminRights: true, doctorSpecialty: ["Spine"] },
      // Not an object.
      null,
      [],
      ["doctor"],
      "doctor",
      7,
    ];
    for (const body of refused) {
      const answer = await send(body);
      expect(`${JSON.stringify(body)}: ${answer.ok ? 200 : answer.status}`).toBe(`${JSON.stringify(body)}: 400`);
    }
    const long = JSON.stringify({ role: "admin", visitor: "a".repeat(DEMO_BODY_MAX_BYTES) });
    expect((await enterDemoFromBody(long, headers(from))).ok).toBe(false);
  });

  // The data shape number (lib/dataShape.ts). Without a database: a role that isn't offered
  // answers 400 after the number was looked at, so "400" here means the number let it by.
  test("the body may carry the app's data shape number; with the server at 1 no value of it refuses anyone", async () => {
    const { NOT_A_DATA_SHAPE } = await import("@/lib/testing/dataShapeValues");
    server("true", true);
    for (const dataShape of [1, 2, 3, ...NOT_A_DATA_SHAPE]) {
      expect(await send({ role: "nurse", dataShape })).toEqual({
        ok: false,
        status: 400,
        error: "That role is not offered in the demo",
      });
      expect(await send({ resume: true, dataShape })).toEqual({ ok: false, status: 400, error: "No visitor id" });
    }
  });

  test("with the server at 2: no number, 1 and what is not a number answer 426 before the choice is read; 2 goes on", async () => {
    const { forceServerDataShapeForTests } = await import("@/lib/dataShape");
    const { NOT_A_DATA_SHAPE } = await import("@/lib/testing/dataShapeValues");
    const tooOld = {
      ok: false,
      status: 426,
      error: "This app is too old for this server. Update the app.",
      code: "APP_TOO_OLD",
    };
    forceServerDataShapeForTests(2);
    try {
      server("true", true);
      const choices = [{}, { role: "admin" }, { role: "doctor" }, { role: "nurse" }, { resume: true, visitor: ID }, { resume: true }];
      for (const extra of [{}, { dataShape: 1 }, ...NOT_A_DATA_SHAPE.map((dataShape) => ({ dataShape }))]) {
        for (const choice of choices) expect(await send({ ...choice, ...extra })).toEqual(tooOld);
      }
      for (const dataShape of [2, 3]) {
        expect(await send({ role: "nurse", dataShape })).toMatchObject({ status: 400 });
      }
      // What was refused before the number still is, with its own answer.
      expect(await send({ role: "admin", userId: seedId("users", "omar") })).toMatchObject({ status: 400 });
      expect(await send(["doctor"])).toMatchObject({ status: 400 });
      // And a server that isn't a demo still answers 404 first.
      server(undefined, true);
      expect(await send({ role: "admin" })).toEqual({ ok: false, status: 404, error: "Not found" });
    } finally {
      forceServerDataShapeForTests(null);
    }
  });

  test("the route hands the code on with the sentence", () => {
    const route = readFileSync(join(import.meta.dir, "../../app/api/demo/session/route.ts"), "utf8");
    expect(route).toContain("{ error: entry.error, ...(entry.code ? { code: entry.code } : {}) },");
    expect(route).toContain("{ status: entry.status },");
  });

  test("the answers for a wrong role are the ones clients already know", async () => {
    server("true", true);
    expect(await send({ role: "nurse" })).toEqual({
      ok: false,
      status: 400,
      error: "That role is not offered in the demo",
    });
    expect(await enterDemoFromBody("{oops", headers(from))).toEqual({
      ok: false,
      status: 400,
      error: "The request body is not valid JSON",
    });
  });
});

describe("the demo's own routes", () => {
  test("each answers 404 first on a server that isn't a demo", () => {
    const folder = join(import.meta.dir, "..", "..", "app", "api", "demo");
    // Every route.ts under the folder, at any depth ("patients/add" too).
    const routes: string[] = [];
    const walk = (rel: string) => {
      for (const entry of readdirSync(join(folder, rel), { withFileTypes: true })) {
        const path = rel ? `${rel}/${entry.name}` : entry.name;
        if (entry.isDirectory()) walk(path);
        else if (entry.name === "route.ts") routes.push(rel);
      }
    };
    walk("");
    expect(routes).toContain("session");
    expect(routes).toContain("patients/add");
    for (const name of routes) {
      const source = readFileSync(join(folder, name, "route.ts"), "utf8");
      const handlers = source.split(/^export async function (?:GET|POST|PUT|PATCH|DELETE)\b.*$/m).slice(1);
      expect(`${name}: ${handlers.length > 0}`).toBe(`${name}: true`);
      for (const body of handlers) {
        const first = body.trim().split("\n")[0].trim();
        expect(`${name}: ${/^if \(!(\(await isDemo\(\)\)|demoEnvOn\(\))\) notFound\(\);$/.test(first)}`).toBe(
          `${name}: true`,
        );
      }
    }
  });
});

describe("on a demo", () => {
  test("a role that isn't offered is an error the sign-in page can show", async () => {
    server("true", true);
    for (const role of ["triage", CLINICIAN, seedId("users", "omar"), "omar@demo.firstline.local"]) {
      await expect(authorizeDemoVisitor(role, headers())).rejects.toThrow(
        "That role is not offered in the demo",
      );
    }
  });

  test("a choice that isn't offered is an error too, before any account is looked at", async () => {
    server("true", true);
    for (const form of [
      { role: "triage", adminRights: "yes" },
      { role: "admin", adminRights: "true" },
      { role: "doctor", adminRights: "true" },
      { role: "doctor", adminRights: "true", specialty: "Cardiology" },
      { role: "triage", adminRights: "false", specialty: "Spine" },
      { role: "mental", adminRights: "true" },
      { role: "anesthesia", adminRights: "true", setup: "telehealth" },
      { resume: "1" },
    ]) {
      await expect(authorizeDemoVisitor(form, headers())).rejects.toThrow(
        "That choice is not offered in the demo",
      );
    }
    await expect(authorizeDemoVisitor({ role: "nurse" }, headers())).rejects.toThrow(
      "That role is not offered in the demo",
    );
  });
});
