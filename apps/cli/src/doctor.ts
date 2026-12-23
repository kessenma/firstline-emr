// Docs: https://docs.firstline.care/command-line/troubleshooting/
// apps/cli/src/doctor.ts
// `firstline doctor` (OpenEMR plan, Phase 8 → Commands): read-only checks, one line each, each
// saying what to do. Order: key file → server reachable → contract → clock → key, scopes, admin →
// object storage, FHIR_CONNECTION_KEY, OpenEMR connection, automatic sending. A check that the
// later ones depend on stops the run when it fails. Lines the server doesn't report yet show
// "unknown". Exit code: the first failed check's, else 0. Changes nothing (no retries either).

import {
  CLI_CONTRACT,
  CLI_DOWNLOAD_PATH,
  contractsMatch,
  daysLeft,
  ExitCode,
  type CliInfo,
  type CliKeySelfResponse,
  type CliServerReadiness,
  type ExitCodeValue,
} from "@firstline/shared/cli";
import { connectBase, TokenSource, USER_AGENT } from "./auth";
import { configDir, findServer, type FoundServer } from "./config";
import { HttpClient } from "./http";
import type { Handler } from "./main";
import { CliError, expiryWarning, isAbort, runCommand, type CommandContext } from "./output";

export type CheckStatus = "ok" | "warn" | "fail" | "unknown";

export interface DoctorCheck {
  id: string;
  status: CheckStatus;
  message: string;
  /** For a failed check: the exit code it stands for. */
  exitCode?: ExitCodeValue;
}

const LABEL: Record<CheckStatus, string> = { ok: "ok  ", warn: "warn", fail: "FAIL", unknown: "??  " };
/** CD: the CLI host's clock within 60 seconds of the server's. */
const CLOCK_LIMIT_MS = 60_000;
const NOT_REPORTED = "the server doesn't report this yet";

/** The parts of GET /connection (apps/web/lib/fhir/remote/api.ts ConnectionResponse) read here. */
interface ConnectionAnswer {
  configured?: boolean;
  connection?: { baseUrl?: string; serverVersion?: string | null; send?: { signedIn?: boolean }; lastError?: string | null } | null;
}

function errorText(err: unknown): string {
  return err instanceof CliError ? err.message : "unexpected error";
}

async function runChecks(ctx: CommandContext, add: (c: DoctorCheck) => void): Promise<void> {
  // 1. The key file and its folder.
  let found: FoundServer;
  try {
    found = findServer(configDir(ctx.options, ctx.io.env), typeof ctx.options.server === "string" ? ctx.options.server : undefined);
    add({ id: "config", status: "ok", message: `Key file is owner-only: ${found.path}` });
  } catch (err) {
    if (isAbort(err)) throw err;
    add({ id: "config", status: "fail", message: errorText(err), exitCode: err instanceof CliError ? err.exitCode : ExitCode.Failed });
    return;
  }
  const config = found.config;
  const base = connectBase(config, ctx.io.env);
  // Doctor reports what it sees now: no retries.
  const plain = new HttpClient(base, ctx.rt, { retryBudgetMs: 0, userAgent: USER_AGENT });

  // 2. Reachable.
  let info: CliInfo;
  let date: string | null;
  try {
    const res = await plain.request<CliInfo>("/api/cli/info", { auth: false });
    info = res.body;
    date = res.headers.get("date");
    const how = base.startsWith("https:") ? "over HTTPS" : "over plain http (this machine only)";
    add({ id: "reachable", status: "ok", message: `${base} answers ${how}` });
  } catch (err) {
    if (isAbort(err)) throw err;
    const code = err instanceof CliError ? err.exitCode : ExitCode.Failed;
    add({ id: "reachable", status: "fail", message: `${base} doesn't answer: ${errorText(err)}`, exitCode: code });
    return;
  }

  // 3. Contract (CD13).
  if (!info || typeof info.contract !== "string" || !contractsMatch(CLI_CONTRACT, info.contract)) {
    add({
      id: "contract",
      status: "fail",
      message: `This CLI speaks contract ${CLI_CONTRACT}; the server speaks ${info?.contract ?? "nothing"}. Download the CLI again: ${config.server}${CLI_DOWNLOAD_PATH}`,
      exitCode: ExitCode.Usage,
    });
    return;
  }
  add({ id: "contract", status: "ok", message: `Contract ${CLI_CONTRACT} matches the server's ${info.contract}${info.commit ? ` (server ${info.commit})` : ""}` });

  // 4. Clock, from the Date header.
  const serverTime = date ? Date.parse(date) : Number.NaN;
  if (!Number.isFinite(serverTime)) {
    add({ id: "clock", status: "unknown", message: "Clock: the server sent no Date header" });
  } else {
    const diff = ctx.rt.now().getTime() - serverTime;
    const abs = Math.abs(diff);
    if (abs <= CLOCK_LIMIT_MS) {
      add({ id: "clock", status: "ok", message: `Clock within ${Math.max(1, Math.round(abs / 1000))} s of the server's` });
    } else {
      const span = abs >= 120_000 ? `${Math.round(abs / 60_000)} minutes` : `${Math.round(abs / 1000)} seconds`;
      add({
        id: "clock",
        status: "fail",
        message: `This machine's clock is ${span} ${diff > 0 ? "ahead of" : "behind"} the server's; tokens are refused past 60 seconds. Set the clock (NTP).`,
        exitCode: ExitCode.KeyRefused,
      });
    }
  }

  // 5. Key: a token request (CD4).
  let keyExpiresAt = config.expiresAt;
  let scopes: string[] = [];
  const tokens = new TokenSource(plain, config, ctx.rt, (a) => {
    keyExpiresAt = a.key_expires_at;
    scopes = a.scope.split(/\s+/).filter(Boolean);
  });
  try {
    await tokens.get(false);
  } catch (err) {
    if (isAbort(err)) throw err;
    add({ id: "key", status: "fail", message: `Key "${config.keyName}" refused: ${errorText(err)}`, exitCode: err instanceof CliError ? err.exitCode : ExitCode.Failed });
    return;
  }
  const warning = expiryWarning(keyExpiresAt, ctx.rt.now());
  ctx.out.warn(warning);
  const left = daysLeft(keyExpiresAt, ctx.rt.now());
  add({
    id: "key",
    status: warning ? "warn" : "ok",
    message: `Key "${config.keyName}" works; expires ${keyExpiresAt.slice(0, 10)} (${left} day${left === 1 ? "" : "s"} left)`,
  });
  add(
    scopes.length
      ? { id: "scopes", status: "ok", message: `Scopes: ${scopes.join(", ")}` }
      : { id: "scopes", status: "fail", message: "The key has no scopes; make a new key in Data exchange", exitCode: ExitCode.KeyRefused },
  );

  const api = new HttpClient(base, ctx.rt, { retryBudgetMs: 0, userAgent: USER_AGENT, authorize: (force) => tokens.get(force) });

  // 6. The admin behind the key, and what the server reports about its setup.
  let readiness: CliServerReadiness | undefined;
  try {
    const self = (await api.request<CliKeySelfResponse>("/api/cli/keys/self")).body;
    readiness = self.readiness;
    add({ id: "admin", status: "ok", message: `Acting as ${self.key.userName ?? "the key's admin"} (still an admin)` });
  } catch (err) {
    if (isAbort(err)) throw err;
    const code = err instanceof CliError ? err.exitCode : ExitCode.Failed;
    if (code === ExitCode.KeyRefused) {
      add({ id: "admin", status: "fail", message: errorText(err), exitCode: code });
      return;
    }
    add({ id: "admin", status: "unknown", message: `Admin: ${errorText(err)}` });
  }

  // 7. Object storage (export all needs it).
  if (!readiness) add({ id: "storage", status: "unknown", message: `Object storage: ${NOT_REPORTED}` });
  else if (readiness.objectStorage) add({ id: "storage", status: "ok", message: "Object storage is set up" });
  else {
    add({
      id: "storage",
      status: "fail",
      message: "Object storage isn't set up on the server; export all needs it. See Self-hosting → Object storage.",
      exitCode: ExitCode.NotSetUp,
    });
  }

  // 8–9. FHIR_CONNECTION_KEY and the OpenEMR connection. The connection route answers 503
  // without the setting; it needs the openemr scope.
  let connection = null as ConnectionAnswer | null;
  // One line of our own whichever way it was learned (readiness, or the route's 503 text).
  let connectionKeyMissing = !!readiness && !readiness.connectionKey;
  let connectionUnknown = scopes.includes("openemr") ? "" : "needs a key with the openemr scope";
  if (scopes.includes("openemr")) {
    try {
      connection = (await api.request<ConnectionAnswer>("/api/admin/data-exchange/connection")).body;
      if (connection?.configured === false) connectionKeyMissing = true;
    } catch (err) {
      if (isAbort(err)) throw err;
      if (err instanceof CliError && err.exitCode === ExitCode.NotSetUp) connectionKeyMissing = true;
      else connectionUnknown = errorText(err);
    }
  }
  if (connectionKeyMissing) {
    add({
      id: "connection-key",
      status: "fail",
      message:
        "FHIR_CONNECTION_KEY isn't set on the server, so it can't connect to OpenEMR. Whoever runs the server sets it (a random string of at least 32 characters) and restarts it.",
      exitCode: ExitCode.NotSetUp,
    });
  } else if (readiness?.connectionKey || connection) {
    add({ id: "connection-key", status: "ok", message: "FHIR_CONNECTION_KEY is set" });
  } else {
    add({ id: "connection-key", status: "unknown", message: `FHIR_CONNECTION_KEY: ${connectionUnknown || NOT_REPORTED}` });
  }

  if (!connection) {
    add({ id: "openemr", status: "unknown", message: `OpenEMR connection: ${connectionKeyMissing ? "not available without FHIR_CONNECTION_KEY" : connectionUnknown || NOT_REPORTED}` });
  } else if (!connection.connection) {
    add({ id: "openemr", status: "ok", message: "Not connected to OpenEMR (connect with firstline openemr connect)" });
  } else {
    const c = connection.connection;
    const where = `OpenEMR${c.serverVersion ? ` ${c.serverVersion}` : ""} at ${c.baseUrl ?? "?"}`;
    if (!c.send?.signedIn) add({ id: "openemr", status: "warn", message: `${where}: not signed in for sending. Run: firstline openemr sign-in` });
    else if (c.lastError) add({ id: "openemr", status: "warn", message: `${where}: last problem: ${c.lastError}` });
    else add({ id: "openemr", status: "ok", message: `${where}: connected and signed in` });
  }

  // 10. Automatic sending.
  if (readiness?.autoSend === undefined) add({ id: "auto-send", status: "unknown", message: `Automatic sending: ${NOT_REPORTED}` });
  else if (readiness.autoSend === null) add({ id: "auto-send", status: "ok", message: "Automatic sending: nothing connected" });
  else add({ id: "auto-send", status: "ok", message: `Automatic sending is ${readiness.autoSend ? "on" : "off"}` });
}

async function doctor(ctx: CommandContext): Promise<ExitCodeValue> {
  const checks: DoctorCheck[] = [];
  await runChecks(ctx, (c) => {
    checks.push(c);
    ctx.out.line(`${LABEL[c.status]} ${c.message}`);
  });
  const failed = checks.find((c) => c.status === "fail");
  const code = failed?.exitCode ?? (failed ? ExitCode.Failed : ExitCode.Ok);
  return ctx.out.finish(code, { data: { checks } });
}

export const DOCTOR_HANDLERS: Record<string, Handler> = {
  doctor: (parsed, io) => runCommand(parsed, io, doctor),
};
