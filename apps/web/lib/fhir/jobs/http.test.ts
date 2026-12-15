import { describe, expect, test } from "bun:test";
import { withAdmin, CLI_NOT_AVAILABLE, CLI_NOT_ON_THIS_ROUTE } from "./http";

type Actor = { userId: string; name: string | null; cli?: { keyId: string; keyName: string } };

function req(authorization?: string) {
  return new Request("http://localhost/api/admin/data-exchange/jobs", {
    headers: authorization ? { authorization } : {},
  });
}

function deps(session: { userId: string; isAdmin?: boolean } | null) {
  const calls = { verify: 0 };
  return {
    calls,
    verify: async () => {
      calls.verify++;
      return session;
    },
    actor: async (userId: string) => ({ userId, name: "Amira Test" }),
  };
}

const echo = async (actor: Actor) => Response.json(actor);

describe("withAdmin without a CLI token (unchanged)", () => {
  test("401 without a session, 403 for a non-admin, handler for an admin", async () => {
    expect((await withAdmin(req(), echo, deps(null))).status).toBe(401);
    expect((await withAdmin(req(), echo, deps({ userId: "u", isAdmin: false }))).status).toBe(403);
    const ok = await withAdmin(req(), echo, { ...deps({ userId: "a1", isAdmin: true }), cliScope: "export" });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ userId: "a1", name: "Amira Test" });
  });
  test("a mobile session bearer still goes to the session check", async () => {
    const d = deps({ userId: "a1", isAdmin: true });
    expect((await withAdmin(req("Bearer eyJ.mobile.token"), echo, { ...d, cliScope: "any" })).status).toBe(200);
    expect(d.calls.verify).toBe(1);
  });
});

describe("withAdmin with a CLI token (CD5)", () => {
  test("refused on a route without cliScope, before any session check", async () => {
    const d = deps({ userId: "a1", isAdmin: true });
    const res = await withAdmin(req("Bearer flc_made_up"), echo, d);
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe(CLI_NOT_ON_THIS_ROUTE);
    expect(d.calls.verify).toBe(0);
  });
  test("the P8-0 stub accepts no token", async () => {
    const d = deps({ userId: "a1", isAdmin: true });
    const res = await withAdmin(req("Bearer flc_made_up"), echo, { ...d, cliScope: "export" });
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe(CLI_NOT_AVAILABLE);
    expect(d.calls.verify).toBe(0);
  });
  test("a key that passes runs the handler as its admin, with the key", async () => {
    const seen: string[] = [];
    const res = await withAdmin(req("Bearer flc_made_up"), echo, {
      ...deps(null),
      cliScope: "import",
      verifyCli: async (_r, scope) => {
        seen.push(scope);
        return { userId: "a2", keyId: "k1", keyName: "backup host" };
      },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ userId: "a2", name: "Amira Test", cli: { keyId: "k1", keyName: "backup host" } });
    expect(seen).toEqual(["import"]);
  });
  test("a key without the scope gets 403", async () => {
    const res = await withAdmin(req("Bearer flc_made_up"), echo, {
      ...deps(null),
      cliScope: "openemr",
      verifyCli: async () => ({ refused: "forbidden", message: "This key may not use OpenEMR" }),
    });
    expect(res.status).toBe(403);
  });
});
