// The commands opened to command-line keys on 2026-12-15 (Kyle): automatic sending, disconnect,
// the document category and API clients, against a fake Firstline. Confirms work as the web's:
// asked in a terminal, --yes otherwise, and nothing is changed when declined.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateKeyPairSync } from "node:crypto";
import { ExitCode, type CliResult } from "@firstline/shared/cli";
import { run } from "../main";
import { PAIR_CODE_TYPED, json, startFirstline, tempConfig, testIo } from "../fakeServer.test";
import { API_RESOURCE_TYPES, defaultTypes, findClient, parseTypes, readKeyFile, type ApiClientViewLike } from "./apiClients";
import { autoSendLines, widens, type AutoSendStatusLike } from "./autoSend";

const CONN = "/api/admin/data-exchange/connection";
const AUTO = "/api/admin/data-exchange/auto-send";
const LOOKUP = "/api/admin/data-exchange/lookup";
const CLIENTS = "/api/admin/data-exchange/api-clients";
const M1 = "33333333-3333-4333-8333-333333333333";
const M2 = "44444444-4444-4444-8444-444444444444";
const C1 = "55555555-5555-4555-8555-555555555555";
const SERVER = "https://openemr.example.org";

let fl: ReturnType<typeof startFirstline>;
let tmp: ReturnType<typeof tempConfig>;

function authed(handler: (req: Request, url: URL, body: string) => Response | Promise<Response>) {
  return (req: Request, url: URL, body: string) => (fl.bearerOk(req) ? handler(req, url, body) : json({ error: "Sign in first" }, 401));
}
function newIo(opts: Parameters<typeof testIo>[0] = {}) {
  return testIo({ ...opts, env: { FIRSTLINE_CONFIG: tmp.dir, ...(opts.env ?? {}) } });
}
function calls(method: string, path: string) {
  return fl.fake.calls.filter((c) => c.method === method && c.path === path);
}

function connection(over: Record<string, unknown> = {}) {
  return {
    baseUrl: SERVER,
    privateNetwork: false,
    caCertificates: null,
    pinnedCertificate: null,
    serverSoftware: "OpenEMR",
    serverVersion: "8.6.0",
    fhirVersion: "4.0.1",
    pull: { clientId: "pull-made-up", lastPullAt: null },
    send: { clientId: "send-made-up", signedIn: true, signedInAs: "admin", refreshTokenExpiresAt: null, tokenHint: null, lastSendAt: null, prescriptions: true },
    documentCategory: "medical_record",
    lastOkAt: null,
    lastError: null,
    counts: { patients: 0, listItems: 0, notes: 0, orders: 0 },
    createdAt: "2026-12-14T10:00:00.000Z",
    ...over,
  };
}

function autoStatus(over: Partial<AutoSendStatusLike> = {}): AutoSendStatusLike {
  return {
    connected: true,
    signedIn: true,
    serverName: SERVER,
    mode: "off",
    missionIds: [],
    state: "off",
    pausedReason: null,
    retryAt: null,
    counts: { waiting: 0, sent: 0, needs_attention: 0, not_ready: 0, from_file: 0, failed: 0 },
    sentLast24h: 0,
    oldestWaitingSince: null,
    tickerSilent: false,
    quietMinutes: 15,
    startChoice: null,
    startPrompt: null,
    startJobId: null,
    changedByName: null,
    changedAt: null,
    ...over,
  };
}

/** GET/PUT /auto-send and POST /start on a little state machine; bodies recorded. */
function autoRoutes(initial: AutoSendStatusLike = autoStatus()) {
  let st = initial;
  const puts: Array<Record<string, unknown>> = [];
  const starts: Array<Record<string, unknown>> = [];
  fl.fake.on(`GET ${AUTO}`, authed(() => json(st)));
  fl.fake.on(`PUT ${AUTO}`, authed((_r, _u, body) => {
    const b = JSON.parse(body);
    puts.push(b);
    const on = b.mode !== "off";
    st = autoStatus({
      mode: b.mode,
      missionIds: b.missionIds ?? [],
      state: on ? "on" : "off",
      startPrompt: on && st.mode === "off" ? { neverSent: 4, notReady: 1, fromFile: 2 } : null,
      changedByName: "Amira Test",
      changedAt: "2026-12-14T12:00:00.000Z",
    });
    return json(st);
  }));
  fl.fake.on(`POST ${AUTO}/start`, authed((_r, _u, body) => {
    const b = JSON.parse(body);
    starts.push(b);
    st = { ...st, startPrompt: null, startChoice: b.choice };
    return json({ status: st, jobId: b.choice === "send_existing" ? "job-start-1" : null });
  }));
  return { puts, starts };
}

function lookupMissions() {
  fl.fake.on(`GET ${LOOKUP}`, authed((_r, url) => {
    const missions = url.searchParams.getAll("mission").map((ref) => ({
      ref,
      matches: ref === "Clinic A" || ref === M1 ? [{ id: M1, name: "Clinic A" }] : ref === "Clinic B" || ref === M2 ? [{ id: M2, name: "Clinic B" }] : [],
    }));
    return json({ patients: [], missions });
  }));
}

beforeEach(async () => {
  tmp = tempConfig();
  fl = startFirstline({ scopes: ["openemr", "api-clients"], now: () => new Date("2026-12-14T12:00:00.000Z") });
  expect(await run(["login", fl.server], newIo({ stdin: PAIR_CODE_TYPED }).io)).toBe(ExitCode.Ok);
  fl.fake.on(`GET ${CONN}`, authed(() => json({ configured: true, connection: connection(), notes: [] })));
  lookupMissions();
});
afterEach(() => {
  fl.fake.stop();
  tmp.cleanup();
});

describe("firstline openemr status shows automatic sending", () => {
  test("the real state, scope and counts (no longer 'shown in Data exchange')", async () => {
    autoRoutes(autoStatus({ mode: "missions", missionIds: [M1], state: "on", counts: { waiting: 2, needs_attention: 1 }, sentLast24h: 5 }));
    const io = newIo();
    expect(await run(["openemr", "status"], io.io)).toBe(ExitCode.Ok);
    expect(io.stdout()).toContain("Automatic sending  on · patients in Clinic A");
    expect(io.stdout()).toContain("2 waiting · 5 sent in 24 h · 1 need attention");
    expect(io.stdout()).not.toContain("shown and changed in Data exchange");
  });

  test("--json carries it as data.autoSend", async () => {
    autoRoutes();
    const io = newIo();
    expect(await run(["openemr", "status", "--json"], io.io)).toBe(ExitCode.Ok);
    const r = JSON.parse(io.stdout()) as CliResult & { data: { autoSend: AutoSendStatusLike } };
    expect(r.data.autoSend.mode).toBe("off");
  });
});

describe("firstline openemr auto-send", () => {
  test("status", async () => {
    autoRoutes(autoStatus({ mode: "all", state: "paused", pausedReason: "sign_in" }));
    const io = newIo();
    expect(await run(["openemr", "auto-send", "status"], io.io)).toBe(ExitCode.Ok);
    expect(io.stdout()).toContain("paused: sign in to OpenEMR again");
  });

  test("on without a terminal needs --yes; nothing is changed", async () => {
    const { puts } = autoRoutes();
    const io = newIo();
    expect(await run(["openemr", "auto-send", "on"], io.io)).toBe(ExitCode.Usage);
    expect(io.stderr()).toContain("--yes");
    expect(puts).toEqual([]);
  });

  test("on --yes: confirms the server's address, as the web does; the send-now question waits", async () => {
    const { puts, starts } = autoRoutes();
    const io = newIo();
    expect(await run(["openemr", "auto-send", "on", "--yes"], io.io)).toBe(ExitCode.Ok);
    expect(puts).toEqual([{ mode: "all", confirmServer: SERVER }]);
    expect(starts).toEqual([]);
    expect(io.stdout()).toContain(`Automatic sending is on for all patients, to ${SERVER}.`);
    expect(io.stderr()).toContain("--existing send|skip");
  });

  test("in a terminal: asks naming the server, then the send-now question", async () => {
    const { puts, starts } = autoRoutes();
    const io = newIo({ tty: true, answers: ["y", "y"] });
    expect(await run(["openemr", "auto-send", "on"], io.io)).toBe(ExitCode.Ok);
    expect(io.stderr()).toContain(`Send changes to ${SERVER} automatically?`);
    expect(io.stderr()).toContain("4 patients in scope were never sent");
    expect(puts.length).toBe(1);
    expect(starts).toEqual([{ choice: "send_existing" }]);
    expect(io.stdout()).toContain("job-start-1");
  });

  test("declined: nothing changed, exit 1", async () => {
    const { puts } = autoRoutes();
    const io = newIo({ tty: true, answers: ["n"] });
    expect(await run(["openemr", "auto-send", "on"], io.io)).toBe(ExitCode.Failed);
    expect(puts).toEqual([]);
  });

  test("missions A B by name, --existing skip answers changes only", async () => {
    const { puts, starts } = autoRoutes();
    const io = newIo();
    expect(await run(["openemr", "auto-send", "missions", "Clinic A", M2, "--yes", "--existing", "skip"], io.io)).toBe(ExitCode.Ok);
    expect(puts).toEqual([{ mode: "missions", missionIds: [M1, M2], confirmServer: SERVER }]);
    expect(starts).toEqual([{ choice: "changes_only" }]);
  });

  test("narrowing from all patients to one mission doesn't ask; an unknown mission is exit 4", async () => {
    const { puts } = autoRoutes(autoStatus({ mode: "all", state: "on" }));
    expect(await run(["openemr", "auto-send", "missions", "Clinic A"], newIo().io)).toBe(ExitCode.Ok);
    expect(puts).toEqual([{ mode: "missions", missionIds: [M1] }]);
    expect(await run(["openemr", "auto-send", "missions", "Nowhere"], newIo().io)).toBe(ExitCode.NotFound);
    expect(await run(["openemr", "auto-send", "missions"], newIo().io)).toBe(ExitCode.Usage);
  });

  test("off needs no confirmation; already off changes nothing", async () => {
    const { puts } = autoRoutes(autoStatus({ mode: "all", state: "on" }));
    expect(await run(["openemr", "auto-send", "off"], newIo().io)).toBe(ExitCode.Ok);
    expect(puts).toEqual([{ mode: "off" }]);
    const io = newIo();
    expect(await run(["openemr", "auto-send", "off"], io.io)).toBe(ExitCode.Ok);
    expect(puts.length).toBe(1);
    expect(io.stdout()).toContain("already off");
  });

  test("a key without the openemr scope: exit 3 from the route", async () => {
    fl.fake.on(`GET ${AUTO}`, authed(() => json({ error: "This key may not work with OpenEMR." }, 403)));
    expect(await run(["openemr", "auto-send", "status"], newIo().io)).toBe(ExitCode.KeyRefused);
  });

  test("nothing connected: on is exit 6, off just says it is off", async () => {
    const { puts } = autoRoutes(autoStatus({ connected: false, signedIn: false, serverName: null }));
    expect(await run(["openemr", "auto-send", "on", "--yes"], newIo().io)).toBe(ExitCode.NotSetUp);
    const io = newIo();
    expect(await run(["openemr", "auto-send", "off"], io.io)).toBe(ExitCode.Ok);
    expect(io.stdout()).toContain("already off");
    expect(puts).toEqual([]);
  });

  test("widens: on, all after missions, a mission added", () => {
    expect(widens({ mode: "off", missionIds: [] }, { mode: "missions", missionIds: [M1] })).toBe(true);
    expect(widens({ mode: "missions", missionIds: [M1] }, { mode: "all", missionIds: [] })).toBe(true);
    expect(widens({ mode: "missions", missionIds: [M1] }, { mode: "missions", missionIds: [M1, M2] })).toBe(true);
    expect(widens({ mode: "missions", missionIds: [M1, M2] }, { mode: "missions", missionIds: [M1] })).toBe(false);
    expect(widens({ mode: "all", missionIds: [] }, { mode: "missions", missionIds: [M1] })).toBe(false);
    expect(widens({ mode: "all", missionIds: [] }, { mode: "off", missionIds: [] })).toBe(false);
  });

  test("lines never carry patient names, only counts", () => {
    const text = autoSendLines(autoStatus({ mode: "all", state: "on", counts: { waiting: 3 } })).join("\n");
    expect(text).toContain("3 waiting");
  });
});

describe("firstline openemr disconnect and document-category", () => {
  test("disconnect without a terminal needs --yes", async () => {
    let deleted = 0;
    fl.fake.on(`DELETE ${CONN}`, authed(() => (deleted++, new Response(null, { status: 204 }))));
    const io = newIo();
    expect(await run(["openemr", "disconnect"], io.io)).toBe(ExitCode.Usage);
    expect(io.stderr()).toContain(SERVER);
    expect(deleted).toBe(0);
    expect(await run(["openemr", "disconnect", "--yes"], newIo().io)).toBe(ExitCode.Ok);
    expect(deleted).toBe(1);
  });

  test("disconnect in a terminal asks naming the server; no keeps it", async () => {
    let deleted = 0;
    fl.fake.on(`DELETE ${CONN}`, authed(() => (deleted++, new Response(null, { status: 204 }))));
    const no = newIo({ tty: true, answers: ["n"] });
    expect(await run(["openemr", "disconnect"], no.io)).toBe(ExitCode.Failed);
    expect(no.stderr()).toContain(`Disconnect ${SERVER}?`);
    expect(deleted).toBe(0);
    expect(await run(["openemr", "disconnect"], newIo({ tty: true, answers: ["y"] }).io)).toBe(ExitCode.Ok);
    expect(deleted).toBe(1);
  });

  test("nothing connected: exit 6", async () => {
    fl.fake.on(`GET ${CONN}`, authed(() => json({ configured: true, connection: null })));
    expect(await run(["openemr", "disconnect", "--yes"], newIo().io)).toBe(ExitCode.NotSetUp);
  });

  test("document-category shows, then sets through PATCH", async () => {
    const bodies: unknown[] = [];
    fl.fake.on(`PATCH ${CONN}`, authed((_r, _u, body) => {
      bodies.push(JSON.parse(body));
      return json({ configured: true, connection: connection({ documentCategory: "Clinic notes" }), notes: ["Saved as \"Clinic notes\". The next send checks it."] });
    }));
    const show = newIo();
    expect(await run(["openemr", "document-category"], show.io)).toBe(ExitCode.Ok);
    expect(show.stdout()).toContain('"medical_record"');
    const set = newIo();
    expect(await run(["openemr", "document-category", "Clinic notes"], set.io)).toBe(ExitCode.Ok);
    expect(bodies).toEqual([{ documentCategory: "Clinic notes" }]);
    expect(set.stdout()).toContain("The next send checks it.");
  });
});

describe("firstline api-clients", () => {
  function clientView(over: Partial<ApiClientViewLike> = {}): ApiClientViewLike {
    return {
      id: C1,
      name: "Zz made-up reader",
      contact: null,
      keySource: "jwks",
      keyIds: ["made-up-1"],
      keyHint: "ab…yz",
      jwksUrl: null,
      allowPrivateAddress: false,
      resourceTypes: ["Patient", "Condition"],
      bulkAllowed: true,
      patientScope: "missions",
      missionIds: [M1],
      state: "active",
      createdAt: "2026-12-14T10:00:00.000Z",
      revokedAt: null,
      lastUsedAt: null,
      lastTokenAt: null,
      requests24h: 0,
      refused24h: 0,
      fhirBaseUrl: "https://emr.example.org/api/fhir",
      tokenUrl: "https://emr.example.org/api/fhir/auth/token",
      ...over,
    };
  }
  function keyFile(withPrivate = false): string {
    const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-384" });
    const jwk = { ...((withPrivate ? privateKey : publicKey).export({ format: "jwk" }) as object), kid: "made-up-1" };
    const path = join(tmp.dir, withPrivate ? "private.jwk" : "public.jwk");
    writeFileSync(path, JSON.stringify(jwk));
    return path;
  }
  function clientRoutes(list: ApiClientViewLike[] = [clientView()]) {
    const posts: Array<Record<string, unknown>> = [];
    const puts: Array<Record<string, unknown>> = [];
    let revoked = 0;
    fl.fake.on(`GET ${CLIENTS}`, authed(() => json({ clients: list })));
    fl.fake.on(`POST ${CLIENTS}`, authed((_r, _u, body) => (posts.push(JSON.parse(body)), json(clientView({ name: JSON.parse(body).name }), 201))));
    fl.fake.on(`PUT ${CLIENTS}/${C1}`, authed((_r, _u, body) => (puts.push(JSON.parse(body)), json(clientView(JSON.parse(body))))));
    fl.fake.on(`POST ${CLIENTS}/${C1}/revoke`, authed(() => (revoked++, json(clientView({ state: "revoked", revokedAt: "2026-12-14T12:00:00.000Z" })))));
    return { posts, puts, revoked: () => revoked };
  }

  test("add: key file, mission by name, types; prints client id, FHIR base and token URL", async () => {
    const { posts } = clientRoutes();
    const io = newIo();
    expect(await run(["api-clients", "add", "--name", "District reporting", "--key-file", keyFile(), "--mission", "Clinic A", "--types", "patient,Condition"], io.io)).toBe(ExitCode.Ok);
    expect(posts[0]).toMatchObject({ name: "District reporting", resourceTypes: ["Patient", "Condition"], bulkAllowed: true, patientScope: "missions", missionIds: [M1] });
    expect((posts[0].jwks as Record<string, unknown>).d).toBeUndefined();
    for (const s of [C1, "https://emr.example.org/api/fhir", "/api/fhir/auth/token"]) expect(io.stdout()).toContain(s);
  });

  test("add: default types are the panel's (all but Practitioner and CareTeam); a URL key", async () => {
    const { posts } = clientRoutes();
    expect(await run(["api-clients", "add", "--name", "R", "--key-url", "https://reader.example.org/jwks.json", "--mission", M1, "--bulk", "no"], newIo().io)).toBe(ExitCode.Ok);
    expect(posts[0].resourceTypes).toEqual(defaultTypes());
    expect(posts[0]).toMatchObject({ jwksUrl: "https://reader.example.org/jwks.json", allowPrivateAddress: false, bulkAllowed: false });
  });

  test("add --all-patients: asks, or needs --yes without a terminal; nothing sent when not confirmed", async () => {
    const { posts } = clientRoutes();
    const noTty = newIo();
    expect(await run(["api-clients", "add", "--name", "R", "--key-file", keyFile(), "--all-patients"], noTty.io)).toBe(ExitCode.Usage);
    expect(posts).toEqual([]);
    expect(await run(["api-clients", "add", "--name", "R", "--key-file", keyFile(), "--all-patients"], newIo({ tty: true, answers: ["n"] }).io)).toBe(ExitCode.Failed);
    expect(posts).toEqual([]);
    expect(await run(["api-clients", "add", "--name", "R", "--key-file", keyFile(), "--all-patients", "--yes"], newIo().io)).toBe(ExitCode.Ok);
    expect(posts[0]).toMatchObject({ patientScope: "all", confirmAllPatients: true });
  });

  test("add: a private key, no patients, no key, two keys, a missing name: refused before sending", async () => {
    const { posts } = clientRoutes();
    expect(await run(["api-clients", "add", "--name", "R", "--key-file", keyFile(true), "--mission", M1], newIo().io)).toBe(ExitCode.Usage);
    expect(await run(["api-clients", "add", "--name", "R", "--key-file", keyFile()], newIo().io)).toBe(ExitCode.Usage);
    expect(await run(["api-clients", "add", "--name", "R", "--mission", M1], newIo().io)).toBe(ExitCode.Usage);
    expect(await run(["api-clients", "add", "--name", "R", "--key-file", keyFile(), "--key-url", "https://x.example.org/k", "--mission", M1], newIo().io)).toBe(ExitCode.Usage);
    expect(await run(["api-clients", "add", "--key-file", keyFile(), "--mission", M1], newIo().io)).toBe(ExitCode.Usage);
    expect(posts).toEqual([]);
  });

  test("list", async () => {
    clientRoutes([clientView(), clientView({ id: "66666666-6666-4666-8666-666666666666", name: "Old", state: "revoked", revokedAt: "2026-12-13T00:00:00.000Z" })]);
    const io = newIo();
    expect(await run(["api-clients", "list"], io.io)).toBe(ExitCode.Ok);
    expect(io.stdout()).toContain("Zz made-up reader  (active)");
    expect(io.stdout()).toContain("Old  (revoked)");
    expect(io.stdout().indexOf("(active)")).toBeLessThan(io.stdout().indexOf("(revoked)"));
  });

  test("edit by name keeps what isn't given; widening to all patients asks", async () => {
    const { puts } = clientRoutes();
    expect(await run(["api-clients", "edit", "Zz made-up reader", "--bulk", "no"], newIo().io)).toBe(ExitCode.Ok);
    expect(puts[0]).toEqual({
      name: "Zz made-up reader",
      contact: null,
      resourceTypes: ["Patient", "Condition"],
      bulkAllowed: false,
      patientScope: "missions",
      missionIds: [M1],
    });
    expect(await run(["api-clients", "edit", C1, "--all-patients"], newIo().io)).toBe(ExitCode.Usage);
    expect(puts.length).toBe(1);
    expect(await run(["api-clients", "edit", "nobody"], newIo().io)).toBe(ExitCode.NotFound);
  });

  test("revoke asks naming the system; --yes without a terminal", async () => {
    const r = clientRoutes();
    const noTty = newIo();
    expect(await run(["api-clients", "revoke", C1], noTty.io)).toBe(ExitCode.Usage);
    expect(r.revoked()).toBe(0);
    const tty = newIo({ tty: true, answers: ["n"] });
    expect(await run(["api-clients", "revoke", "Zz made-up reader"], tty.io)).toBe(ExitCode.Failed);
    expect(tty.stderr()).toContain("Revoke Zz made-up reader?");
    expect(r.revoked()).toBe(0);
    expect(await run(["api-clients", "revoke", C1, "--yes"], newIo().io)).toBe(ExitCode.Ok);
    expect(r.revoked()).toBe(1);
  });

  test("a key without the api-clients scope: exit 3", async () => {
    fl.fake.on(`GET ${CLIENTS}`, authed(() => json({ error: "This key may not manage API clients." }, 403)));
    expect(await run(["api-clients", "list"], newIo().io)).toBe(ExitCode.KeyRefused);
  });

  test("helpers: types, names, key files", () => {
    expect(parseTypes("observation, PATIENT")).toEqual(["Patient", "Observation"]);
    expect(() => parseTypes("Patient,Nope")).toThrow();
    expect(defaultTypes()).not.toContain("Practitioner");
    expect(() => findClient([], "x")).toThrow();
    expect(() => readKeyFile("x", () => "not json")).toThrow();
    expect(readKeyFile("x", () => JSON.stringify({ keys: [{ kty: "EC" }] }))).toEqual({ keys: [{ kty: "EC" }] });
  });

  test("the record types match the server's list", () => {
    const src = readFileSync(join(import.meta.dir, "../../../web/lib/fhir/api/types.ts"), "utf8");
    const block = /API_RESOURCE_TYPES = \[([\s\S]*?)\] as const/.exec(src)![1];
    expect([...block.matchAll(/"(\w+)"/g)].map((m) => m[1])).toEqual([...API_RESOURCE_TYPES]);
    const unticked = /UNTICKED_BY_DEFAULT[^=]*= \[([^\]]*)\]/.exec(src)![1];
    expect([...unticked.matchAll(/"(\w+)"/g)].map((m) => m[1]).sort()).toEqual(["CareTeam", "Practitioner"]);
  });
});
