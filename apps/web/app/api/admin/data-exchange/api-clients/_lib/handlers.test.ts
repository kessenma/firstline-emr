// The admin routes for FHIR API clients (_lib/handlers.ts): every route answers 401 signed out and
// 403 for a non-admin without doing any work, 400 for a bad body, 404 for an unknown client id
// (a malformed id never reaches the work), and 200/201 with the work's answer (not cached). The
// work itself is lib/fhir/api/admin.ts (admin.db.test.ts). Keys are made at run time.
import { describe, expect, test } from "bun:test";
import { generateKeyPairSync } from "node:crypto";
import { JobApiError } from "@/lib/fhir/jobs/confirm";
import type { ApiClientView } from "@/lib/fhir/api/api";
import { apiClientsHandlers, type ApiClientsWork } from "./handlers";

const BASE = "http://localhost/api/admin/data-exchange/api-clients";
const C1 = "00000000-0000-4000-8000-0000000000c1";
const M1 = "00000000-0000-4000-8000-0000000000a1";

const VIEW = { id: C1, name: "Zz made-up reader", state: "active" } as unknown as ApiClientView;

function publicJwk() {
  const { publicKey } = generateKeyPairSync("ec", { namedCurve: "P-384" });
  return { ...(publicKey.export({ format: "jwk" }) as Record<string, unknown>), kid: "made-up-1" };
}

const GOOD = () => ({
  name: "Zz made-up reader",
  jwks: { keys: [publicJwk()] },
  resourceTypes: ["Patient", "Condition", "Group"],
  bulkAllowed: true,
  patientScope: "missions",
  missionIds: [M1],
});

type Session = { userId: string; isAdmin: boolean } | null;

function setup(session: Session = { userId: "admin-1", isAdmin: true }, override: Partial<ApiClientsWork> = {}) {
  const calls: Array<[string, ...unknown[]]> = [];
  const work: ApiClientsWork = {
    list: async () => (calls.push(["list"]), { clients: [VIEW] }),
    create: async (_a, body) => (calls.push(["create", body]), VIEW),
    update: async (_a, id, body) => (calls.push(["update", id, body]), VIEW),
    revoke: async (_a, id) => (calls.push(["revoke", id]), { ...VIEW, state: "revoked" }),
    exports: async (n) => (calls.push(["exports", n]), { exports: [], more: false }),
    ...override,
  };
  const h = apiClientsHandlers({
    verify: async () => session,
    actor: async (userId) => ({ userId, name: "Made-up Admin" }),
    work,
  });
  return { h, calls };
}

const req = (method: string, path: string, body?: unknown) =>
  new Request(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });

type Call = (h: ReturnType<typeof apiClientsHandlers>) => Promise<Response>;
interface Route {
  name: string;
  call: (body?: unknown) => Call;
  good: () => unknown;
  bad?: unknown;
  status: number;
  expectCall: string;
}

const ROUTES: Route[] = [
  { name: "list", call: () => (h) => h.list(req("GET", "")), good: () => undefined, status: 200, expectCall: "list" },
  {
    name: "create",
    call: (body) => (h) => h.create(req("POST", "", body)),
    good: GOOD,
    bad: { name: "", resourceTypes: [] },
    status: 201,
    expectCall: "create",
  },
  {
    name: "update",
    call: (body) => (h) => h.update(req("PUT", `/${C1}`, body), C1),
    good: () => ({ ...GOOD(), jwks: undefined }),
    bad: { ...GOOD(), patientScope: "all" },
    status: 200,
    expectCall: "update",
  },
  { name: "revoke", call: () => (h) => h.revoke(req("POST", `/${C1}/revoke`), C1), good: () => undefined, status: 200, expectCall: "revoke" },
];

describe("api client admin routes", () => {
  for (const r of ROUTES) {
    test(`${r.name}: 401 signed out, no work`, async () => {
      const { h, calls } = setup(null);
      const res = await r.call(r.good())(h);
      expect(res.status).toBe(401);
      expect(calls).toEqual([]);
    });

    test(`${r.name}: 403 for a non-admin, no work`, async () => {
      const { h, calls } = setup({ userId: "doc-1", isAdmin: false });
      const res = await r.call(r.good())(h);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "Admins only" });
      expect(calls).toEqual([]);
    });

    test(`${r.name}: ${r.status} with the work's answer, not cached`, async () => {
      const { h, calls } = setup();
      const res = await r.call(r.good())(h);
      expect(res.status).toBe(r.status);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(calls.map((c) => c[0])).toEqual([r.expectCall]);
      const body = await res.json();
      expect(r.name === "list" ? body.clients[0].id : body.id).toBe(C1);
    });

    if (r.bad !== undefined) {
      test(`${r.name}: 400 for a bad body, no work`, async () => {
        const { h, calls } = setup();
        const res = await r.call(r.bad)(h);
        expect(res.status).toBe(400);
        const body = await res.json();
        expect(typeof body.error).toBe("string");
        expect(calls).toEqual([]);
      });

      test(`${r.name}: 400 for a body that isn't JSON`, async () => {
        const { h, calls } = setup();
        const res = await r.call("{not json")(h);
        expect(res.status).toBe(400);
        expect(calls).toEqual([]);
      });
    }
  }

  test("update and revoke: 404 for a malformed id, no work", async () => {
    const { h, calls } = setup();
    expect((await h.update(req("PUT", "/nope", GOOD()), "nope")).status).toBe(404);
    expect((await h.revoke(req("POST", "/nope/revoke"), "nope")).status).toBe(404);
    expect(calls).toEqual([]);
  });

  test("update and revoke: 404 from the work for an unknown client", async () => {
    const notFound = async () => {
      throw new JobApiError(404, "No such API client");
    };
    const { h } = setup(undefined, { update: notFound, revoke: notFound });
    const up = await h.update(req("PUT", `/${C1}`, GOOD()), C1);
    expect(up.status).toBe(404);
    expect(await up.json()).toEqual({ error: "No such API client" });
    expect((await h.revoke(req("POST", `/${C1}/revoke`), C1)).status).toBe(404);
  });

  test("409 from the work passes through (revoked client)", async () => {
    const { h } = setup(undefined, {
      revoke: async () => {
        throw new JobApiError(409, "This client is already revoked.");
      },
    });
    expect((await h.revoke(req("POST", `/${C1}/revoke`), C1)).status).toBe(409);
  });

  test("create: the parsed body reaches the work with public key members only", async () => {
    const { h, calls } = setup();
    await h.create(req("POST", "", GOOD()));
    const body = calls[0][1] as { key: { kind: string; jwks: { keys: Array<Record<string, unknown>> } }; missionIds: string[] };
    expect(body.key.kind).toBe("jwks");
    expect(Object.keys(body.key.jwks.keys[0]).sort()).toEqual(["crv", "kid", "kty", "x", "y"]);
    expect(body.missionIds).toEqual([M1]);
  });

  test("create: a private key is refused with the plain message", async () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-384" });
    const { h, calls } = setup();
    const res = await h.create(req("POST", "", { ...GOOD(), jwks: { ...(privateKey.export({ format: "jwk" }) as object), kid: "x" } }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("Paste the public key only");
    expect(calls).toEqual([]);
  });

  test("a work failure is a content-free 500", async () => {
    const { h } = setup(undefined, {
      list: async () => {
        throw new Error("boom with details");
      },
    });
    const res = await h.list(req("GET", ""));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Something went wrong" });
  });

  test("exports: newest API exports with the limit asked (20 by default); 400 for a bad limit", async () => {
    const asked: number[] = [];
    const { h } = setup(undefined, { exports: async (n) => (asked.push(n), { exports: [], more: true }) });
    const res = await h.exports(req("GET", "/exports"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ exports: [], more: true });
    expect((await h.exports(req("GET", "/exports?limit=40"))).status).toBe(200);
    expect(asked).toEqual([20, 40]);
    for (const bad of ["0", "-1", "x", "2.5"]) expect((await h.exports(req("GET", `/exports?limit=${bad}`))).status).toBe(400);
    expect(asked).toEqual([20, 40]);
    expect((await setup(null).h.exports(req("GET", "/exports"))).status).toBe(401);
    expect((await setup({ userId: "doc-1", isAdmin: false }).h.exports(req("GET", "/exports"))).status).toBe(403);
  });
});

describe("api client routes and command-line keys (Kyle, 2026-12-15)", () => {
  const cliReq = (method: string, path: string, body?: unknown) =>
    new Request(`${BASE}${path}`, {
      method,
      headers: { "Content-Type": "application/json", Authorization: "Bearer flc_madeup" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  function cliSetup(scopes: string[]) {
    const calls: string[] = [];
    const asked: string[] = [];
    const h = apiClientsHandlers({
      verify: async () => null,
      actor: async (userId) => ({ userId, name: "Made-up Admin" }),
      verifyCli: async (_r, scope) => {
        asked.push(String(scope));
        return scopes.includes(String(scope))
          ? { userId: "admin-1", keyId: "k1", keyName: "made-up host", scopes: scopes as never }
          : { refused: "forbidden", message: "This key may not manage API clients." };
      },
      work: {
        list: async () => (calls.push("list"), { clients: [VIEW] }),
        create: async (actor) => (calls.push(`create:${actor.cli?.keyId}`), VIEW),
        update: async () => (calls.push("update"), VIEW),
        revoke: async (actor) => (calls.push(`revoke:${actor.cli?.keyId}`), VIEW),
        exports: async () => (calls.push("exports"), { exports: [], more: false }),
      },
    });
    return { h, calls, asked };
  }
  const route = { cliScope: "api-clients" as const };

  test("a key with api-clients may list, register, edit, revoke and read the exports, as its admin", async () => {
    const { h, calls, asked } = cliSetup(["api-clients"]);
    expect((await h.list(cliReq("GET", ""), route)).status).toBe(200);
    expect((await h.create(cliReq("POST", "", GOOD()), route)).status).toBe(201);
    expect((await h.update(cliReq("PUT", `/${C1}`, { ...GOOD(), jwks: undefined }), C1, route)).status).toBe(200);
    expect((await h.revoke(cliReq("POST", `/${C1}/revoke`), C1, route)).status).toBe(200);
    expect((await h.exports(cliReq("GET", "/exports"), route)).status).toBe(200);
    expect(calls).toEqual(["list", "create:k1", "update", "revoke:k1", "exports"]);
    expect(new Set(asked)).toEqual(new Set(["api-clients"]));
  });

  test("a key without it gets 403 and nothing runs; without the route's scope a CLI token gets 401", async () => {
    const { h, calls } = cliSetup(["export", "import", "openemr"]);
    expect((await h.create(cliReq("POST", "", GOOD()), route)).status).toBe(403);
    expect((await h.revoke(cliReq("POST", `/${C1}/revoke`), C1, route)).status).toBe(403);
    expect((await h.list(cliReq("GET", ""))).status).toBe(401);
    expect(calls).toEqual([]);
  });
});
