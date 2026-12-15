// apps/cli/src/config.ts
// Where `firstline` keeps its keys (OpenEMR plan, Phase 8 → Security): one file per server under
// $XDG_CONFIG_HOME/firstline (or --config / FIRSTLINE_CONFIG), mode 600 in a 700 folder, holding
// the server address, the key id and the private key. A file or folder others can read or write
// is refused with the chmod to run (exit 3, like SSH). The server only ever has the public key.

import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import type { JsonWebKey } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import { ExitCode, type CliScope } from "@firstline/shared/cli";
import { CliError } from "./output";

export interface ServerConfig {
  version: 1;
  /** The server's public address from the pairing answer; the assertion's `aud` is built on it. */
  server: string;
  /** The address typed at login, which the CLI connects to (FIRSTLINE_CONNECT_URL wins). */
  address: string;
  keyId: string;
  keyName: string;
  userName: string | null;
  scopes: CliScope[];
  /** As paired; warnings use the token answer's date instead (CD15). */
  expiresAt: string;
  pairedAt: string;
  /** The ES384 private key. Never printed, never sent. */
  privateJwk: JsonWebKey;
}

export interface FoundServer {
  path: string;
  config: ServerConfig;
}

const PRIVATE_MASK = 0o077;
const checkModes = process.platform !== "win32";

/** --config, else $XDG_CONFIG_HOME/firstline, else ~/.config/firstline. */
export function configDir(
  options: { config?: unknown },
  env: Record<string, string | undefined>,
  home: string = homedir(),
): string {
  if (typeof options.config === "string" && options.config) return options.config;
  if (env.XDG_CONFIG_HOME) return join(env.XDG_CONFIG_HOME, "firstline");
  return join(home, ".config", "firstline");
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** A server address as its origin: https, or plain http to this machine only (exit 2 otherwise). */
export function normalizeServer(input: string): string {
  const raw = input.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new CliError(ExitCode.Usage, `"${input}" isn't a server address. Use e.g. https://emr.example.org`);
  }
  if (!url.hostname) throw new CliError(ExitCode.Usage, `"${input}" has no host name.`);
  if (url.protocol === "http:" && !LOOPBACK.has(url.hostname)) {
    throw new CliError(ExitCode.Usage, "Use https:// for the server; plain http works only for this machine (localhost).");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new CliError(ExitCode.Usage, `"${input}" isn't an https address.`);
  }
  return url.origin;
}

/** One file name per server: the host (and port), with "http_" in front for plain http. */
export function fileNameFor(server: string): string {
  const url = new URL(server);
  const host = (url.port ? `${url.hostname}_${url.port}` : url.hostname).replace(/[^a-zA-Z0-9._-]/g, "_");
  return `${url.protocol === "http:" ? "http_" : ""}${host}.json`;
}

/** Refuses a file or folder that others can read or write, or that someone else owns. */
export function checkPrivate(path: string, kind: "file" | "folder"): void {
  if (!checkModes) return;
  const st = statSync(path);
  const fix = kind === "file" ? `chmod 600 ${path}` : `chmod 700 ${path}`;
  if (typeof process.getuid === "function" && st.uid !== process.getuid()) {
    throw new CliError(ExitCode.KeyRefused, `The key ${kind} ${path} belongs to another user. Not using it.`);
  }
  if (st.mode & PRIVATE_MASK) {
    throw new CliError(
      ExitCode.KeyRefused,
      `The key ${kind} ${path} can be read or changed by other users, so firstline won't use it. Run: ${fix}`,
    );
  }
}

function ensureFolder(dir: string): void {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 });
  checkPrivate(dir, "folder");
}

function parseConfig(path: string): ServerConfig {
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new CliError(ExitCode.KeyRefused, `Can't read ${path}. Delete it and run firstline login again.`);
  }
  const c = value as Partial<ServerConfig> | null;
  if (!c || c.version !== 1 || typeof c.server !== "string" || typeof c.keyId !== "string" || !c.privateJwk) {
    throw new CliError(ExitCode.KeyRefused, `${path} isn't a firstline key file. Delete it and run firstline login again.`);
  }
  return { ...c, address: c.address ?? c.server } as ServerConfig;
}

/** Writes the server's file (600) through a temporary file, replacing an earlier one. */
export function saveServer(dir: string, config: ServerConfig): string {
  ensureFolder(dir);
  const path = join(dir, fileNameFor(config.server));
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(config, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  if (checkModes) chmodSync(tmp, 0o600);
  renameSync(tmp, path);
  return path;
}

/** Every paired server in the folder (each file checked); [] when there is no folder. */
export function listServers(dir: string): FoundServer[] {
  if (!existsSync(dir)) return [];
  checkPrivate(dir, "folder");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => {
      const path = join(dir, f);
      checkPrivate(path, "file");
      return { path, config: parseConfig(path) };
    });
}

/**
 * The server to use: --server (matched against the public address or the one typed at login),
 * else the only paired one. Not paired: exit 3. Several and no --server: exit 2.
 */
export function findServer(dir: string, serverOption: string | undefined): FoundServer {
  const all = listServers(dir);
  if (serverOption) {
    const want = normalizeServer(serverOption);
    const hit = all.find((s) => s.config.server === want || normalizeServer(s.config.address) === want);
    if (!hit) throw new CliError(ExitCode.KeyRefused, `Not paired with ${want}. Run: firstline login ${want}`);
    return hit;
  }
  if (all.length === 0) {
    throw new CliError(ExitCode.KeyRefused, "Not paired with a server yet. Run: firstline login <server>");
  }
  if (all.length > 1) {
    throw new CliError(
      ExitCode.Usage,
      `Paired with several servers (${all.map((s) => s.config.server).join(", ")}). Give --server or set FIRSTLINE_SERVER.`,
    );
  }
  return all[0];
}

export function removeServer(path: string): void {
  if (existsSync(path)) unlinkSync(path);
}
