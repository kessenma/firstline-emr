// apps/cli/src/files.ts
// Where export files go (OpenEMR plan, Phase 8 → CD10, Q150, Edge cases → Files): a zip file, a
// folder of NDJSON files, or stdout. Files are written owner-only (0600), through a temporary
// file next to the target that becomes the target only when complete, so a failed or interrupted
// write (a full disk, a broken download) leaves nothing behind, and an existing file is never
// replaced without --force. Patient data isn't written to a terminal unless --force is given.

import { randomBytes } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { link, open, rename, unlink, type FileHandle } from "node:fs/promises";
import { basename, dirname, join, resolve, sep } from "node:path";
import { ExitCode } from "@firstline/shared/cli";
import type { Io } from "./main";
import { CliError } from "./output";
import type { ByteSink } from "./zip";

/** stdout for bytes (a zip, a Bundle). Tests pass their own in `io.stdout`. */
export interface BinaryStdout {
  isTTY: boolean;
  write(chunk: Uint8Array): Promise<void>;
}

export type ExchangeIo = Io & { stdout?: BinaryStdout; cwd?: string };

export function binaryStdout(io: Io): BinaryStdout {
  const own = (io as ExchangeIo).stdout;
  if (own) return own;
  return {
    isTTY: !!process.stdout.isTTY,
    write: (chunk) => new Promise((done, fail) => void process.stdout.write(chunk, (err) => (err ? fail(err) : done()))),
  };
}

export type OutTarget = { kind: "stdout" } | { kind: "dir"; path: string } | { kind: "file"; path: string };

/**
 * `--out` as a target: `-` is stdout; a value ending in a slash, or naming an existing folder, is a
 * folder (unless `folders: false`, for one-file commands); anything else is a file. Missing: the
 * default name in the current folder.
 */
export function outTarget(value: string | undefined, defaultName: string, opts: { cwd?: string; folders?: boolean } = {}): OutTarget {
  const cwd = opts.cwd ?? process.cwd();
  const folders = opts.folders ?? true;
  if (value === "-") return { kind: "stdout" };
  const given = value && value.length ? value : defaultName;
  const path = resolve(cwd, given);
  const isDir = given.endsWith("/") || given.endsWith(sep) || (existsSync(path) && statSync(path).isDirectory());
  if (isDir) {
    if (!folders) throw new CliError(ExitCode.Usage, `--out takes a file name or - here, not a folder (${given}).`);
    return { kind: "dir", path };
  }
  return { kind: "file", path };
}

export interface CheckOptions {
  force: boolean;
  json: boolean;
  stdout: BinaryStdout;
  /** For a folder: the file names that will be written in it. */
  names?: readonly string[];
}

/** Refuses (exit 2) what would replace a file, write patient data on a terminal, or mix stdout. */
export function checkTarget(target: OutTarget, opts: CheckOptions): void {
  if (target.kind === "stdout") {
    if (opts.json) throw new CliError(ExitCode.Usage, "--json and --out - both write to stdout; use one of them.");
    if (opts.stdout.isTTY && !opts.force) {
      throw new CliError(
        ExitCode.Usage,
        "This is patient data, so it isn't written to a terminal. Redirect it (> file) or pipe it, or add --force.",
      );
    }
    return;
  }
  if (target.kind === "dir") {
    if (opts.force) return;
    const taken = (opts.names ?? []).filter((n) => existsSync(join(target.path, n)));
    if (taken.length) {
      throw new CliError(ExitCode.Usage, `${target.path} already has ${taken.join(", ")}. Choose another folder, or add --force to replace them.`);
    }
    return;
  }
  const folder = dirname(target.path);
  if (!existsSync(folder) || !statSync(folder).isDirectory()) {
    throw new CliError(ExitCode.Usage, `The folder ${folder} doesn't exist.`);
  }
  if (existsSync(target.path) && !opts.force) {
    throw new CliError(ExitCode.Usage, `${target.path} already exists. Choose another name, or add --force to replace it.`);
  }
}

/** A file written owner-only through a temporary name next to it; see the header. */
export class PrivateFile {
  private closed = false;

  private constructor(
    readonly path: string,
    private readonly temp: string,
    private readonly handle: FileHandle,
  ) {}

  static async create(path: string): Promise<PrivateFile> {
    const temp = join(dirname(path), `.${basename(path)}.${randomBytes(4).toString("hex")}.part`);
    // "wx": never opens an existing file; 0600 before any byte is written.
    const handle = await open(temp, "wx", 0o600);
    return new PrivateFile(path, temp, handle);
  }

  readonly sink: ByteSink = {
    write: async (chunk) => {
      let done = 0;
      while (done < chunk.length) {
        const { bytesWritten } = await this.handle.write(chunk, done, chunk.length - done);
        done += bytesWritten;
      }
    },
  };

  private async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await this.handle.close();
  }

  /** Makes the file appear at its path. Without force, a file that exists there now wins (exit 2). */
  async commit(opts: { force: boolean }): Promise<void> {
    try {
      await this.handle.sync();
      await this.close();
      if (opts.force) {
        await rename(this.temp, this.path);
        return;
      }
      try {
        await link(this.temp, this.path);
      } catch (err) {
        if ((err as { code?: string }).code === "EEXIST") {
          throw new CliError(ExitCode.Usage, `${this.path} appeared while writing; it was left as it is. Add --force to replace it.`);
        }
        throw err;
      }
      await unlink(this.temp);
    } catch (err) {
      await this.discard();
      throw err;
    }
  }

  /** Removes the partial file. */
  async discard(): Promise<void> {
    try {
      await this.close();
    } catch {
      // Closing a broken handle can fail too; the unlink below still runs.
    }
    try {
      await unlink(this.temp);
    } catch {
      // Already gone.
    }
  }
}

/** Passes chunks through, counting bytes and lines (a last line without a newline counts). */
export function countLines(source: AsyncIterable<Uint8Array>): {
  chunks: AsyncIterable<Uint8Array>;
  lines(): number;
  bytes(): number;
} {
  let newlines = 0;
  let bytes = 0;
  let last = -1;
  async function* chunks() {
    for await (const c of source) {
      for (let i = 0; i < c.length; i++) if (c[i] === 10) newlines++;
      if (c.length) last = c[c.length - 1];
      bytes += c.length;
      yield c;
    }
  }
  return {
    chunks: chunks(),
    lines: () => newlines + (bytes > 0 && last !== 10 ? 1 : 0),
    bytes: () => bytes,
  };
}

/** A fetch body as an async iterable (Node 20 and Bun). */
export async function* bodyChunks(body: ReadableStream<Uint8Array> | null): AsyncIterable<Uint8Array> {
  if (!body) return;
  const reader = body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      if (value) yield value;
    }
  } finally {
    reader.releaseLock();
  }
}
