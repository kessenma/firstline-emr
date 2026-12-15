// The checks every connection route runs (guard.ts): 401, 403, 503 with the setting, then the
// handler; errors in api.ts's shape; failures logged without content.
import { describe, expect, test } from "bun:test";
import { JobApiError } from "@/lib/fhir/jobs/confirm";
import { RemoteError } from "@/lib/fhir/remote/types";
import { PinnedCertificateError, PIN_MESSAGES } from "@/lib/fhir/remote/pinnedCert";
import { SecretsNotConfiguredError } from "@/lib/fhir/secrets";
import { makeGuard, CONNECTION_CLI_SCOPES, type ConnectionAction, type GuardDeps, type LogEntry } from "./guard";
import { CLI_NOT_ON_THIS_ROUTE } from "@/lib/cli/keys/code";
import { OPENEMR_SETTINGS } from "./rules";

function setup(over: Partial<GuardDeps> & { session?: { userId: string; isAdmin: boolean } | null } = {}) {
  const logs: LogEntry[] = [];
  const session = over.session === undefined ? { userId: "admin-1", isAdmin: true } : over.session;
  const guard = makeGuard({
    verify: over.verify ?? (async () => session),
    configured: over.configured ?? (() => true),
    actor: over.actor ?? (async (id) => ({ userId: id, name: "Made-up Admin" })),
    log: over.log ?? (async (_a, e) => void logs.push(e)),
  });
  return { guard, logs };
}

const req = () => new Request("http://localhost/api/admin/data-exchange/connection");

describe("connection route guard", () => {
  test("401 without a session, before anything else", async () => {
    let ran = false;
    const { guard, logs } = setup({ session: null, configured: () => false });
    const res = await guard(req(), "connection_view", async () => {
      ran = true;
      return new Response("ok");
    });
    expect(res.status).toBe(401);
    expect(ran).toBe(false);
    expect(logs).toEqual([]);
  });

  test("403 for a signed-in non-admin, even when not set up", async () => {
    const { guard } = setup({ session: { userId: "u", isAdmin: false }, configured: () => false });
    const res = await guard(req(), "connect", async () => new Response("ok"));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Admins only" });
  });

  test("503 with the setting's name when FHIR_CONNECTION_KEY isn't set; logged", async () => {
    const { guard, logs } = setup({ configured: () => false });
    const res = await guard(req(), "connection_view", async () => new Response("ok"));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.setting).toBe("FHIR_CONNECTION_KEY");
    expect(body.configured).toBe(false);
    expect(body.connection).toBeNull();
    expect(body.error).toContain("FHIR_CONNECTION_KEY");
    expect(logs).toEqual([{ action: "connection_view", outcome: "failed", detail: "not set up" }]);
  });

  test("runs the handler with the admin", async () => {
    const { guard } = setup();
    const res = await guard(req(), "connection_view", async (actor) => Response.json({ who: actor.name }));
    expect(await res.json()).toEqual({ who: "Made-up Admin" });
  });

  test("JobApiError keeps its status and details; the failure is logged by status only", async () => {
    const { guard, logs } = setup();
    const res = await guard(req(), "send", async () => {
      throw new JobApiError(409, "Sign in to OpenEMR first", ["a detail"]);
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "Sign in to OpenEMR first", details: ["a detail"] });
    expect(logs).toEqual([{ action: "send", outcome: "failed", detail: "http 409" }]);
  });

  test("RemoteError: 502 or 400 with the OpenEMR setting in details; the server's words never leak", async () => {
    const { guard, logs } = setup();
    const res = await guard(req(), "connect", async () => {
      throw new RemoteError("connection", "server metadata: not a FHIR CapabilityStatement; is this the FHIR address?", {
        status: 404,
        serverMessage: "Patient Made-up Person not found",
      });
    });
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.details).toEqual([`In OpenEMR: ${OPENEMR_SETTINGS.fhirApi}`]);
    expect(JSON.stringify(body)).not.toContain("Made-up Person");
    expect(logs[0]).toEqual({ action: "connect", outcome: "failed", detail: "remote connection 404" });

    const version = await guard(req(), "connect", async () => {
      throw new RemoteError("version", "register pull client: the server offers no client registration");
    });
    expect(version.status).toBe(400);
  });

  test("a missing key found late still answers 503; anything else is a content-free 500", async () => {
    const { guard } = setup();
    const late = await guard(req(), "connection_test", async () => {
      throw new SecretsNotConfiguredError();
    });
    expect(late.status).toBe(503);
    const origError = console.error;
    const lines: string[] = [];
    console.error = (...a: unknown[]) => void lines.push(a.join(" "));
    try {
      const boom = await guard(req(), "connection_test", async () => {
        throw new TypeError("Patient Made-up Person had a bad row");
      });
      expect(boom.status).toBe(500);
      expect(await boom.json()).toEqual({ error: "Something went wrong" });
    } finally {
      console.error = origError;
    }
    expect(lines.join("\n")).not.toContain("Made-up Person");
  });

  test("Check certificate (Q35): 401 and 403 before the handshake; a refusal is a 502 with its reason", async () => {
    let ran = 0;
    const handler = async () => {
      ran++;
      return new Response("ok");
    };
    const noSession = await setup({ session: null }).guard(req(), "certificate_check", handler);
    expect(noSession.status).toBe(401);
    const nonAdmin = await setup({ session: { userId: "u", isAdmin: false } }).guard(req(), "certificate_check", handler);
    expect(nonAdmin.status).toBe(403);
    expect(ran).toBe(0);
    const { guard, logs } = setup();
    const changed = await guard(req(), "certificate_check", async () => {
      throw new PinnedCertificateError("changed", PIN_MESSAGES.changed);
    });
    expect(changed.status).toBe(502);
    expect(await changed.json()).toEqual({ error: PIN_MESSAGES.changed });
    expect(logs).toEqual([{ action: "certificate_check", outcome: "failed", detail: "remote connection" }]);
  });
});

describe("connection route guard with a command-line token (Phase 8, CD5, CD12)", () => {
  const cliReq = () =>
    new Request("http://localhost/api/admin/data-exchange/connection", { headers: { authorization: "Bearer flc_madeup" } });

  test("web-only actions refuse it with 401 before any check; openemr actions ask the key", async () => {
    for (const action of Object.keys(CONNECTION_CLI_SCOPES) as ConnectionAction[]) {
      const asked: string[] = [];
      let sessionChecked = false;
      const guard = makeGuard({
        verify: async () => {
          sessionChecked = true;
          return { userId: "admin-1", isAdmin: true };
        },
        verifyCli: async (_r, scope) => {
          asked.push(scope);
          return { userId: "admin-2", keyId: "k1", keyName: "backup host", scopes: ["openemr"] };
        },
        configured: () => true,
        actor: async (id) => ({ userId: id, name: "Made-up Admin" }),
        log: async () => {},
      });
      const res = await guard(cliReq(), action, async (actor) => Response.json(actor));
      expect(sessionChecked).toBe(false);
      if (CONNECTION_CLI_SCOPES[action] === null) {
        expect(res.status).toBe(401);
        expect((await res.json()).error).toBe(CLI_NOT_ON_THIS_ROUTE);
        expect(asked).toEqual([]);
      } else {
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({
          userId: "admin-2",
          name: "Made-up Admin",
          cli: { keyId: "k1", keyName: "backup host", scopes: ["openemr"] },
        });
        expect(asked).toEqual(["openemr"]);
      }
    }
  });

  test("a key without openemr gets 403; a refused key 401; the key is in the failure log", async () => {
    const logs: Array<{ cli?: unknown }> = [];
    const base = {
      verify: async () => null,
      configured: () => false,
      actor: async (id: string) => ({ userId: id, name: "Made-up Admin" }),
      log: async (a: { cli?: unknown } | null) => void logs.push({ cli: a?.cli }),
    };
    const forbidden = await makeGuard({ ...base, verifyCli: async () => ({ refused: "forbidden", message: "no" }) })(
      cliReq(),
      "pull",
      async () => new Response("ok"),
    );
    expect(forbidden.status).toBe(403);
    const refused = await makeGuard({ ...base, verifyCli: async () => ({ refused: "unauthorized", message: "revoked" }) })(
      cliReq(),
      "send",
      async () => new Response("ok"),
    );
    expect(refused.status).toBe(401);
    const notSetUp = await makeGuard({
      ...base,
      verifyCli: async () => ({ userId: "a", keyId: "k1", keyName: "backup host", scopes: ["openemr"] }),
    })(cliReq(), "pull", async () => new Response("ok"));
    expect(notSetUp.status).toBe(503);
    expect(logs).toEqual([{ cli: { keyId: "k1", keyName: "backup host", scopes: ["openemr"] } }]);
  });

  test("without a CLI check wired, a CLI token is refused", async () => {
    const { guard } = setup();
    expect((await guard(cliReq(), "connection_view", async () => new Response("ok"))).status).toBe(401);
  });
});
