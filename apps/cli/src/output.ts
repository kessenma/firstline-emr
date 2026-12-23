// Docs: https://docs.firstline.care/command-line/automation/
// apps/cli/src/output.ts
// What a command prints and how it ends (OpenEMR plan, Phase 8 → CD10, CD15): human text on
// stdout, progress on stderr, `--quiet` for errors and warnings only, `--json` for one CliResult
// object on stdout. Also the runtime a command uses (clock, sleeps, Ctrl-C, prompts), so tests
// can replace each part.

import {
  CLI_CONTRACT,
  ExitCode,
  daysLeft,
  EXPIRY_WARNING_WINDOW_MS,
  type CliResult,
  type CliWarning,
  type ExitCodeValue,
} from "@firstline/shared/cli";
import { createInterface } from "node:readline";
import type { Io } from "./main";
import type { OptionValue, Parsed } from "./args";
import { commandName, type CommandSpec } from "./commands";
import { CLI_VERSION } from "./version";

/** A failure a command reports with its exit code; the message is shown as is. */
export class CliError extends Error {
  constructor(
    readonly exitCode: ExitCodeValue,
    message: string,
    /** A line saying how to continue, when the default (from the job id) doesn't fit. */
    readonly resume?: string,
  ) {
    super(message);
    this.name = "CliError";
  }
}

export function isAbort(err: unknown): boolean {
  return (err as { name?: string } | null)?.name === "AbortError";
}

// ── Runtime ──

export interface Runtime {
  fetch: typeof fetch;
  now(): Date;
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
  signal: AbortSignal;
  stdinIsTTY: boolean;
  readStdin(): Promise<string>;
  prompt(question: string): Promise<string | null>;
}

function abortError(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException("Aborted", "AbortError");
}

export function realSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError(signal));
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError(signal!));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** The Io's runtime pieces, with defaults for the ones it doesn't set. */
export function runtimeOf(io: Io): Runtime {
  return {
    fetch: io.fetch ?? ((input, init) => globalThis.fetch(input, init)),
    now: io.now ?? (() => new Date()),
    sleep: io.sleep ?? realSleep,
    signal: io.signal ?? new AbortController().signal,
    stdinIsTTY: io.stdinIsTTY ?? false,
    readStdin: io.readStdin ?? (async () => ""),
    prompt: io.prompt ?? (async () => null),
  };
}

// ── Expiry warning (CD15) ──

/** The one warning line for a key inside its last 7 days (or expired); null otherwise. */
export function expiryWarning(expiresAt: string, now: Date): CliWarning | null {
  const at = new Date(expiresAt);
  const left = at.getTime() - now.getTime();
  if (!Number.isFinite(left) || left > EXPIRY_WARNING_WINDOW_MS) return null;
  const date = at.toISOString().slice(0, 10);
  const todo = "Make a new key in Data exchange and run firstline login again.";
  const days = daysLeft(at, now);
  if (left <= 0) {
    return { code: "key_expired", message: `This key expired on ${date}. ${todo}`, expiresAt, daysLeft: 0 };
  }
  const when = days <= 1 ? "within 24 hours" : `in ${days} days`;
  return { code: "key_expiring", message: `This key expires ${when} (${date}). ${todo}`, expiresAt, daysLeft: days };
}

// ── The real terminal (processIo) ──

/** All of a readable stream as text (stdin when it isn't a terminal). */
export async function readAll(stream: AsyncIterable<unknown>): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(typeof c === "string" ? Buffer.from(c) : (c as Buffer));
  return Buffer.concat(chunks).toString("utf8");
}

/** One line from the terminal, question on stderr. Ctrl-C while asking aborts the command. */
export function terminalPrompt(question: string, interrupt: AbortController): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: true });
    let settled = false;
    const done = (fn: () => void) => {
      if (settled) return;
      settled = true;
      rl.close();
      fn();
    };
    rl.on("SIGINT", () =>
      done(() => {
        interrupt.abort(new DOMException("Interrupted", "AbortError"));
        reject(interrupt.signal.reason);
      }),
    );
    rl.on("close", () => done(() => resolve(null)));
    rl.question(question, (answer) => done(() => resolve(answer)));
  });
}

// ── A command's context ──

export interface CommandContext {
  io: Io;
  rt: Runtime;
  out: Output;
  options: Record<string, OptionValue>;
  args: Record<string, string>;
  /** A variadic argument's values. */
  lists: Record<string, string[]>;
  /** stdin is a terminal: prompts are possible (CD8 "interactive"). */
  interactive: boolean;
}

export function startCommand(parsed: Parsed & { command: CommandSpec }, io: Io): CommandContext {
  const rt = runtimeOf(io);
  const out = new Output(io, {
    command: commandName(parsed.command),
    json: parsed.options.json === true,
    quiet: parsed.options.quiet === true,
  });
  return { io, rt, out, options: parsed.options, args: parsed.args, lists: parsed.lists ?? {}, interactive: rt.stdinIsTTY };
}

/** Runs a command body, turning any error into its exit code (and the --json object). */
export async function runCommand(
  parsed: Parsed & { command: CommandSpec },
  io: Io,
  body: (ctx: CommandContext) => Promise<ExitCodeValue>,
): Promise<ExitCodeValue> {
  const ctx = startCommand(parsed, io);
  try {
    return await body(ctx);
  } catch (err) {
    return ctx.out.fail(err);
  }
}

// ── Output ──

export interface OutputOptions {
  /** e.g. "jobs watch". */
  command: string;
  json: boolean;
  quiet: boolean;
}

export type ResultPayload = Pick<CliResult, "job" | "jobs" | "data" | "error">;

export class Output {
  readonly json: boolean;
  readonly quiet: boolean;
  private readonly warnings: CliWarning[] = [];
  private readonly files: string[] = [];
  private jobId: string | undefined;
  private finished = false;

  constructor(
    private readonly io: Io,
    private readonly opts: OutputOptions,
  ) {
    this.json = opts.json;
    this.quiet = opts.quiet;
  }

  get command(): string {
    return this.opts.command;
  }

  get currentJobId(): string | undefined {
    return this.jobId;
  }

  /** Human text on stdout (not with --json or --quiet). */
  line(text = ""): void {
    if (!this.json && !this.quiet) this.io.out(text + "\n");
  }

  /** Progress on stderr (not with --quiet). */
  progress(text: string): void {
    if (!this.quiet) this.io.err(text + "\n");
  }

  /** Errors always reach stderr. */
  error(text: string): void {
    this.io.err(text + "\n");
  }

  /** A warning: once per code per command, on stderr even with --quiet, and in cli.warnings. */
  warn(w: CliWarning | null): void {
    if (!w || this.warnings.some((x) => x.code === w.code)) return;
    this.warnings.push(w);
    this.io.err(w.message + "\n");
  }

  /** The job this run started or follows: printed on stderr first, so cron logs have it. */
  setJob(id: string): void {
    if (this.jobId === id) return;
    this.jobId = id;
    this.progress(`Job ${id}`);
  }

  addFile(path: string): void {
    this.files.push(path);
  }

  /** Ends the command: with --json, prints the one CliResult object. Returns the exit code. */
  finish(exitCode: ExitCodeValue, payload: ResultPayload = {}): ExitCodeValue {
    if (this.finished) return exitCode;
    this.finished = true;
    if (this.json) {
      const result: CliResult = {
        cli: {
          command: this.opts.command,
          exitCode,
          files: this.files,
          warnings: this.warnings,
          cliVersion: CLI_VERSION,
          contract: CLI_CONTRACT,
          ...(this.jobId ? { jobId: this.jobId } : {}),
        },
        ...payload,
      };
      this.io.out(JSON.stringify(result) + "\n");
    }
    return exitCode;
  }

  /** Ends the command after an error: message and resume line on stderr, then finish(). */
  fail(err: unknown, payload: ResultPayload = {}): ExitCodeValue {
    const resume = this.jobId ? `Continue with: firstline jobs watch ${this.jobId}` : null;
    if (isAbort(err)) {
      this.error(this.jobId ? `Stopped. The job is left as it was. ${resume}` : "Stopped.");
      return this.finish(ExitCode.Interrupted, { ...payload, error: "Interrupted" });
    }
    if (err instanceof CliError) {
      this.error(err.message);
      const line = err.resume ?? (err.exitCode === ExitCode.Unreachable ? (resume ?? "Run the command again when the server is back.") : null);
      if (line) this.error(line);
      return this.finish(err.exitCode, { ...payload, error: err.message });
    }
    // Unexpected: the error class only; messages can carry file or server details.
    const name = (err as Error | null)?.name ?? "Error";
    this.error(`firstline failed unexpectedly (${name}).`);
    return this.finish(ExitCode.Failed, { ...payload, error: `Unexpected ${name}` });
  }
}
