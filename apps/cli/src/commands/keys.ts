// apps/cli/src/commands/keys.ts
// `firstline login`, `logout` and `whoami` (OpenEMR plan, Phase 8 → CD3, CD13, CD15, CD18).

import {
  ExitCode,
  normalizePairCode,
  PAIR_CODE,
  type CliKeySelfResponse,
  type ExitCodeValue,
  type PairRequest,
  type PairResponse,
} from "@firstline/shared/cli";
import { handshake, makeKeyPair, openSession, USER_AGENT } from "../auth";
import { checkPrivate, configDir, normalizeServer, removeServer, saveServer, findServer, type ServerConfig } from "../config";
import { HttpClient } from "../http";
import type { Handler } from "../main";
import { CliError, expiryWarning, isAbort, runCommand, type CommandContext } from "../output";
import { CLI_VERSION } from "../version";
import { existsSync } from "node:fs";

const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : "—");
const when = (iso: string | null | undefined) => (iso ? `${iso.slice(0, 16).replace("T", " ")} UTC` : "never");

/** The pairing code: asked on a terminal, else the first line of stdin. Never an option (CD3). */
async function readPairCode(ctx: CommandContext): Promise<string> {
  let typed: string | null;
  if (ctx.interactive) {
    typed = await ctx.rt.prompt("Pairing code from Data exchange (e.g. K7QM-2XRD5-PAHN4): ");
  } else {
    typed = (await ctx.rt.readStdin()).split(/\r?\n/).find((l) => l.trim()) ?? null;
  }
  if (!typed?.trim()) {
    throw new CliError(
      ExitCode.Usage,
      "No pairing code given. Type it when asked, or pass it on stdin: firstline login <server> < code.txt",
    );
  }
  const code = normalizePairCode(typed);
  if (!code) {
    throw new CliError(
      ExitCode.Usage,
      `That isn't a pairing code: it has ${PAIR_CODE.handleLength} + ${PAIR_CODE.secretLength} letters and digits, shown once when the key is made in Data exchange.`,
    );
  }
  return `${code.handle}-${code.secret}`;
}

async function login(ctx: CommandContext): Promise<ExitCodeValue> {
  if (ctx.options["ca-file"] !== undefined) {
    throw new CliError(
      ExitCode.Usage,
      "--ca-file isn't supported yet. For now run firstline with NODE_EXTRA_CA_CERTS=<file> to trust the organization's CA.",
    );
  }
  const address = normalizeServer(ctx.args.server);
  const dir = configDir(ctx.options, ctx.io.env);
  // Refuse an unsafe folder before a key is made for it.
  if (existsSync(dir)) checkPrivate(dir, "folder");

  const base = normalizeServer(ctx.io.env.FIRSTLINE_CONNECT_URL || address);
  const client = new HttpClient(base, ctx.rt, { onRetry: (m) => ctx.out.progress(m), userAgent: USER_AGENT });
  await handshake(client, address);

  const code = await readPairCode(ctx);
  const { publicJwk, privateJwk } = makeKeyPair();
  const body: PairRequest = { code, publicJwk, cliVersion: CLI_VERSION };
  const res = await client.request<PairResponse>("/api/cli/pair", { method: "POST", json: body, idempotent: false });
  const p = res.body;
  if (!p || typeof p.keyId !== "string" || typeof p.server !== "string") {
    throw new CliError(ExitCode.Failed, "The server's pairing answer was incomplete. Make a new key and try again.");
  }

  const config: ServerConfig = {
    version: 1,
    server: normalizeServer(p.server),
    address,
    keyId: p.keyId,
    keyName: p.keyName,
    userName: p.userName,
    scopes: p.scopes,
    expiresAt: p.expiresAt,
    pairedAt: ctx.rt.now().toISOString(),
    privateJwk,
  };
  const path = saveServer(dir, config);
  ctx.out.addFile(path);

  const who = p.userName ? ` as ${p.userName}` : "";
  ctx.out.line(`Paired with ${config.server}${who} (${p.scopes.join(", ") || "no scopes"}).`);
  ctx.out.line(`Key "${p.keyName}" expires ${day(p.expiresAt)}. Key file: ${path}`);
  ctx.out.warn(expiryWarning(p.expiresAt, ctx.rt.now()));
  const { keyId, keyName, userName, scopes, expiresAt } = p;
  return ctx.out.finish(ExitCode.Ok, { data: { server: config.server, keyId, keyName, userName, scopes, expiresAt } });
}

async function whoami(ctx: CommandContext): Promise<ExitCodeValue> {
  const s = await openSession(ctx);
  const res = await s.api.request<CliKeySelfResponse>("/api/cli/keys/self");
  const { key } = res.body;
  ctx.out.warn(expiryWarning(key.expiresAt, ctx.rt.now()));
  const rows: Array<[string, string]> = [
    ["Server", res.body.server || s.config.server],
    ["Admin", key.userName ?? "—"],
    ["Key", `${key.name} (${key.id})`],
    ["Scopes", key.scopes.join(", ") || "none"],
    ["State", key.state],
    ["Expires", day(key.expiresAt)],
    ["Last used", key.lastUsedAt ? `${when(key.lastUsedAt)}${key.lastUsedIp ? ` from ${key.lastUsedIp}` : ""}` : "never"],
    ["CLI version", key.lastCliVersion ?? "—"],
    ["Paired", day(key.pairedAt)],
    ["Key file", s.found.path],
  ];
  for (const [k, v] of rows) ctx.out.line(`${k.padEnd(12)}${v}`);
  return ctx.out.finish(ExitCode.Ok, { data: res.body });
}

async function logout(ctx: CommandContext): Promise<ExitCodeValue> {
  const dir = configDir(ctx.options, ctx.io.env);
  const found = findServer(dir, typeof ctx.options.server === "string" ? ctx.options.server : undefined);
  let revoked = false;
  let reason: string | null = null;
  try {
    const s = await openSession(ctx);
    await s.api.request("/api/cli/keys/self", { method: "DELETE" });
    revoked = true;
  } catch (err) {
    if (isAbort(err)) throw err;
    reason = err instanceof CliError ? err.message : "unexpected error";
  }
  // Without the private key the server's copy can't be used, so the file goes either way.
  removeServer(found.path);
  const name = found.config.keyName;
  if (revoked) {
    ctx.out.line(`Revoked key "${name}" on ${found.config.server} and deleted it here.`);
  } else {
    ctx.out.line(`Deleted key "${name}" here.`);
    ctx.out.error(`The server didn't revoke it (${reason}). Revoke "${name}" in Data exchange → Command-line keys.`);
  }
  return ctx.out.finish(ExitCode.Ok, { data: { server: found.config.server, keyId: found.config.keyId, revoked } });
}

export const KEY_HANDLERS: Record<string, Handler> = {
  login: (parsed, io) => runCommand(parsed, io, login),
  logout: (parsed, io) => runCommand(parsed, io, logout),
  whoami: (parsed, io) => runCommand(parsed, io, whoami),
};
