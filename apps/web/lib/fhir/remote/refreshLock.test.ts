// Token refresh one at a time across clients (Phase 6, AD5), against a stub OpenEMR whose token
// endpoint rotates the refresh token on every use and refuses the old one (V6). Made-up data.
import { afterEach, describe, expect, test } from "bun:test";
import { memoryRefreshLock, type SharedSendTokens } from "./auth";
import { createFhirClient, type FhirClientConfig } from "./client";
import { startStub, type Stub } from "./stubServer";
import { RemoteError } from "./types";

let stubs: Stub[] = [];
afterEach(async () => {
  await Promise.all(stubs.map((s) => s.close()));
  stubs = [];
});

const P = "/apis/default/fhir";

/** OpenEMR-like token endpoint: rotates, revokes the old token, answers slowly enough to overlap. */
async function rotatingServer() {
  const state = { refresh: "rt-0", rotations: 0, refused: 0, reads: [] as string[] };
  const stub = await startStub(async (req, s) => {
    if (req.path === `${P}/.well-known/smart-configuration`) {
      return {
        json: {
          authorization_endpoint: `${s.origin}/oauth2/default/authorize`,
          token_endpoint: `${s.origin}/oauth2/default/token`,
          scopes_supported: ["openid", "user/Patient.cud"],
        },
      };
    }
    if (req.path === "/oauth2/default/token") {
      const form = new URLSearchParams(req.body);
      if (form.get("refresh_token") !== state.refresh) {
        state.refused++;
        return { status: 400, json: { error: "invalid_grant" } };
      }
      state.rotations++;
      state.refresh = `rt-${state.rotations}`;
      return { delayMs: 40, json: { access_token: `at-${state.rotations}`, refresh_token: state.refresh, expires_in: 3600 } };
    }
    if (req.path === `${P}/Patient/p1`) {
      state.reads.push(String(req.headers.authorization));
      return { json: { resourceType: "Patient", id: "p1" } };
    }
    return { status: 404, json: {} };
  });
  stubs.push(stub);
  return { stub, state };
}

function sendClient(stub: Stub, refreshToken: string, extra: Partial<FhirClientConfig> = {}) {
  return createFhirClient({
    baseUrl: stub.baseUrl,
    send: { clientId: "send-client", clientSecret: null, refreshToken },
    saveRefreshToken: async () => undefined,
    http: { nodeEnv: "test", timeoutMs: 2000, idleTimeoutMs: 2000 },
    ...extra,
  } as FhirClientConfig);
}

function memoryShared(): SharedSendTokens & { value: { token: string; expiresAt: number } | null } {
  const s = {
    value: null as { token: string; expiresAt: number } | null,
    get: () => s.value,
    put: (v: { token: string; expiresAt: number }) => void (s.value = v),
    clear: () => void (s.value = null),
  };
  return s;
}

describe("send token refresh under a lock (AD5)", () => {
  test("without the lock, two clients built from the same stored token: one is signed out", async () => {
    const { stub, state } = await rotatingServer();
    const a = sendClient(stub, "rt-0");
    const b = sendClient(stub, "rt-0");
    const results = await Promise.allSettled([a.read("Patient", "p1"), b.read("Patient", "p1")]);
    const failed = results.filter((r) => r.status === "rejected");
    expect(failed).toHaveLength(1);
    expect(((failed[0] as PromiseRejectedResult).reason as RemoteError).kind).toBe("auth");
    expect(state.refused).toBe(1);
  });

  test("two clients refreshing at once both end signed in; the newest token is stored", async () => {
    const { stub, state } = await rotatingServer();
    const store = { refreshToken: "rt-0" as string | null, saves: [] as string[] };
    const lock = memoryRefreshLock(store);
    // Both were built from the same row read (rt-0), as two web processes would be.
    const a = sendClient(stub, "rt-0", { sendRefreshLock: lock });
    const b = sendClient(stub, "rt-0", { sendRefreshLock: lock });
    await Promise.all([a.read("Patient", "p1"), b.read("Patient", "p1")]);
    expect(state.refused).toBe(0);
    expect(state.rotations).toBe(2);
    expect(store.refreshToken).toBe(state.refresh);
    expect(store.saves).toEqual(["rt-1", "rt-2"]);
    // A third client built later from the stored token still works.
    const c = sendClient(stub, store.refreshToken!, { sendRefreshLock: lock });
    await c.read("Patient", "p1");
    expect(state.refused).toBe(0);
  });

  test("a client built from an old row read refreshes with the newest stored token", async () => {
    const { stub, state } = await rotatingServer();
    const store = { refreshToken: "rt-0" as string | null };
    const lock = memoryRefreshLock(store);
    await sendClient(stub, "rt-0", { sendRefreshLock: lock }).read("Patient", "p1");
    // Built from a copy of the row read before the first refresh (rt-0, now revoked).
    await sendClient(stub, "rt-0", { sendRefreshLock: lock }).read("Patient", "p1");
    expect(state.refused).toBe(0);
    expect(store.refreshToken).toBe("rt-2");
  });

  test("clients of one sign-in share the access token until shortly before it expires", async () => {
    const { stub, state } = await rotatingServer();
    const store = { refreshToken: "rt-0" as string | null };
    const lock = memoryRefreshLock(store);
    const shared = memoryShared();
    let clock = Date.parse("2026-12-14T10:00:00Z");
    const now = () => new Date(clock);
    await sendClient(stub, "rt-0", { sendRefreshLock: lock, sharedSendTokens: shared, now }).read("Patient", "p1");
    await sendClient(stub, store.refreshToken!, { sendRefreshLock: lock, sharedSendTokens: shared, now }).read("Patient", "p1");
    expect(state.rotations).toBe(1);
    expect(state.reads).toEqual(["Bearer at-1", "Bearer at-1"]);
    clock += 3600_000 - 10_000; // inside the 15 s margin: refresh again
    await sendClient(stub, store.refreshToken!, { sendRefreshLock: lock, sharedSendTokens: shared, now }).read("Patient", "p1");
    expect(state.rotations).toBe(2);
    expect(state.reads.at(-1)).toBe("Bearer at-2");
  });

  test("a refused stored token is an auth error under the lock too, and nothing is stored", async () => {
    const { stub } = await rotatingServer();
    const store = { refreshToken: "rt-revoked" as string | null, saves: [] as string[] };
    const c = sendClient(stub, "rt-revoked", { sendRefreshLock: memoryRefreshLock(store) });
    const err = await c.read("Patient", "p1").catch((e) => e);
    expect(err).toBeInstanceOf(RemoteError);
    expect((err as RemoteError).kind).toBe("auth");
    expect(store.saves).toEqual([]);
  });
});
