import { describe, expect, test } from "bun:test";
import { withAdmin, requireJobScope, CLI_NOT_ON_THIS_ROUTE } from "./http";
import { JobApiError } from "./confirm";

type Actor = { userId: string; name: string | null; cli?: { keyId: string; keyName: string; scopes: string[] } };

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
  test("a refused token answers 401 with the check's words, never reaching the session", async () => {
    const d = deps({ userId: "a1", isAdmin: true });
    const res = await withAdmin(req("Bearer flc_made_up"), echo, {
      ...d,
      cliScope: "export",
      verifyCli: async () => ({ refused: "unauthorized", message: "This key was revoked." }),
    });
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe("This key was revoked.");
    expect(d.calls.verify).toBe(0);
  });
  test("a key that passes runs the handler as its admin, with the key", async () => {
    const seen: string[] = [];
    const res = await withAdmin(req("Bearer flc_made_up"), echo, {
      ...deps(null),
      cliScope: "import",
      verifyCli: async (_r, scope) => {
        seen.push(scope);
        return { userId: "a2", keyId: "k1", keyName: "backup host", scopes: ["import"] };
      },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      userId: "a2",
      name: "Amira Test",
      cli: { keyId: "k1", keyName: "backup host", scopes: ["import"] },
    });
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

describe("requireJobScope (routes that serve several kinds)", () => {
  const cli = (scopes: Array<"export" | "import" | "openemr">) => ({
    userId: "a",
    name: null,
    cli: { keyId: "k", keyName: "backup host", scopes },
  });
  test("a web admin always passes", () => {
    expect(() => requireJobScope({ userId: "a", name: null }, "send")).not.toThrow();
  });
  test("each kind needs its scope", () => {
    expect(() => requireJobScope(cli(["export"]), "export_all")).not.toThrow();
    expect(() => requireJobScope(cli(["export"]), "import_file")).toThrow(JobApiError);
    expect(() => requireJobScope(cli(["import"]), "pull")).toThrow(JobApiError);
    expect(() => requireJobScope(cli(["openemr"]), "pull")).not.toThrow();
    expect(() => requireJobScope(cli(["openemr"]), "send")).not.toThrow();
    expect(() => requireJobScope(cli(["import"]), "pull", ["import"])).not.toThrow();
    try {
      requireJobScope(cli(["export"]), "send");
    } catch (err) {
      expect((err as JobApiError).status).toBe(403);
    }
  });
  test("an API client's export can't be touched from the command line", () => {
    expect(() => requireJobScope(cli(["export", "import", "openemr"]), "api_export")).toThrow(JobApiError);
  });
});
