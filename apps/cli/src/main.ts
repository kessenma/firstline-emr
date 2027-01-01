// apps/cli/src/main.ts
// `firstline` entry logic: parse, print help or version, dispatch. In P8-0 only parsing and help
// exist; each command's work arrives with its package (P8-B core, P8-C export/import, P8-D
// OpenEMR), which register a handler in HANDLERS. Returns the exit code (ExitCode).

import { ExitCode, type ExitCodeValue } from "@firstline/shared/cli";
import { parseArgv, UsageError, type Parsed } from "./args";
import { commandName, COMMANDS, type CommandSpec } from "./commands";
import { commandHelp, groupHelp, mainHelp, versionText } from "./help";
import { KEY_HANDLERS } from "./commands/keys";
import { JOB_HANDLERS } from "./commands/jobs";
import { DOCTOR_HANDLERS } from "./doctor";
import { EXPORT_HANDLERS } from "./commands/export";
import { IMPORT_HANDLERS } from "./commands/import";
import { OPENEMR_HANDLERS } from "./commands/openemr";
import { AUTO_SEND_HANDLERS } from "./commands/autoSend";
import { API_CLIENT_HANDLERS } from "./commands/apiClients";
import { TEST_ACCOUNT_HANDLERS } from "./commands/testAccounts";
import { CASES_HANDLERS } from "./commands/cases";
import { NOTICES_HANDLERS } from "./commands/notices";
import { readAll, terminalPrompt } from "./output";

export interface Io {
  out(text: string): void;
  err(text: string): void;
  env: Record<string, string | undefined>;
  // ── Runtime pieces (P8-B). processIo fills them; tests pass fakes; runtimeOf() defaults. ──
  fetch?: typeof fetch;
  now?: () => Date;
  /** Waits `ms`; rejects with an AbortError when `signal` fires. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Aborted on Ctrl-C: stepping stops and the job is left as it was (CD7). */
  signal?: AbortSignal;
  /** True when stdin is a terminal (prompts possible; CD8 "interactive"). */
  stdinIsTTY?: boolean;
  /** All of stdin, for `firstline login <server> < code.txt`. */
  readStdin?: () => Promise<string>;
  /** Asks one line on the terminal (question on stderr); null when there is no answer. */
  prompt?: (question: string) => Promise<string | null>;
}

export type Handler = (parsed: Parsed & { command: CommandSpec }, io: Io) => Promise<ExitCodeValue>;

/** Command name ("export all") → its handler. Each package adds its own table here. */
export const HANDLERS: Record<string, Handler> = {
  ...KEY_HANDLERS,
  ...JOB_HANDLERS,
  ...DOCTOR_HANDLERS,
  ...EXPORT_HANDLERS,
  ...IMPORT_HANDLERS,
  ...OPENEMR_HANDLERS,
  ...AUTO_SEND_HANDLERS,
  ...API_CLIENT_HANDLERS,
  ...TEST_ACCOUNT_HANDLERS,
  ...CASES_HANDLERS,
  ...NOTICES_HANDLERS,
};

/**
 * The real process. The first Ctrl-C aborts `signal`: a running command stops stepping, leaves
 * its job and exits 130 with the resume line (CD7). A second Ctrl-C exits at once.
 */
export function processIo(): Io {
  const interrupt = new AbortController();
  process.on("SIGINT", () => {
    if (interrupt.signal.aborted) process.exit(ExitCode.Interrupted);
    interrupt.abort(new DOMException("Interrupted", "AbortError"));
  });
  return {
    out: (t) => void process.stdout.write(t),
    err: (t) => void process.stderr.write(t),
    env: process.env,
    signal: interrupt.signal,
    stdinIsTTY: !!process.stdin.isTTY,
    readStdin: () => readAll(process.stdin),
    prompt: (question) => terminalPrompt(question, interrupt),
  };
}

export async function run(argv: readonly string[], io: Io = processIo()): Promise<ExitCodeValue> {
  let parsed: Parsed;
  try {
    parsed = parseArgv(argv, io.env);
  } catch (err) {
    if (err instanceof UsageError) {
      const see = err.command ? `firstline ${commandName(err.command)} --help` : "firstline --help";
      io.err(`${err.message}\nSee ${see}\n`);
      return err.exitCode;
    }
    throw err;
  }

  if (parsed.version && !parsed.command) {
    io.out(versionText());
    return ExitCode.Ok;
  }
  if (!parsed.command) {
    if (parsed.group) {
      const known = COMMANDS.some((c) => c.path[0] === parsed.group![0]);
      if (!known) {
        io.err(`Unknown command "${parsed.group[0]}". Run firstline --help\n`);
        return ExitCode.Usage;
      }
      (parsed.help ? io.out : io.err)(groupHelp(parsed.group[0]));
      return parsed.help ? ExitCode.Ok : ExitCode.Usage;
    }
    // `firstline` alone is a usage error; `firstline --help` is not.
    (parsed.help ? io.out : io.err)(mainHelp());
    return parsed.help ? ExitCode.Ok : ExitCode.Usage;
  }
  if (parsed.help) {
    io.out(commandHelp(parsed.command));
    return ExitCode.Ok;
  }

  const name = commandName(parsed.command);
  const handler = HANDLERS[name];
  if (!handler) {
    io.err(`firstline ${name} isn't built yet in this version (${versionText().trim()}).\n`);
    return ExitCode.Failed;
  }
  return handler(parsed as Parsed & { command: CommandSpec }, io);
}
