// apps/cli/src/args.ts
// Parses argv against the command table (commands.ts). Options may come before or after the
// command words; `--name value`, `--name=value`, `-h`, and `--` (everything after it is an
// argument) are understood. Anything not in the table is a usage error (exit 2), so help and
// parser can't drift apart.

import { ExitCode } from "@firstline/shared/cli";
import { COMMANDS, GLOBAL_OPTIONS, commandName, type CommandSpec, type OptionSpec } from "./commands";

export type OptionValue = string | string[] | true;

export interface Parsed {
  /** The command, or null for `firstline`, `firstline --help`, `firstline --version`. */
  command: CommandSpec | null;
  /** Command words given that name a group but no command (`firstline openemr`). */
  group: string[] | null;
  args: Record<string, string>;
  /** A variadic argument's values (`firstline openemr auto-send missions A B`). */
  lists: Record<string, string[]>;
  /** Given options by long name (globals included); env defaults filled in. */
  options: Record<string, OptionValue>;
  help: boolean;
  version: boolean;
}

export class UsageError extends Error {
  readonly exitCode = ExitCode.Usage;
  constructor(
    message: string,
    /** The command the error is about, for the "see --help" line. */
    readonly command: CommandSpec | null = null,
  ) {
    super(message);
    this.name = "UsageError";
  }
}

/** Every option name → whether it takes a value. One name means the same thing everywhere. */
function valueTakers(commands: readonly CommandSpec[]): Map<string, boolean> {
  const map = new Map<string, boolean>();
  for (const o of [...GLOBAL_OPTIONS, ...commands.flatMap((c) => c.options)]) {
    map.set(o.name, !!o.value);
  }
  return map;
}

function shortToLong(short: string): string | null {
  const opt = GLOBAL_OPTIONS.find((o) => o.short === short);
  return opt ? opt.name : null;
}

interface RawOption {
  name: string;
  value: string | null;
  /** In no command's table; reported once the command is known. */
  unknown?: boolean;
}

export function parseArgv(
  argv: readonly string[],
  env: Record<string, string | undefined> = {},
  commands: readonly CommandSpec[] = COMMANDS,
): Parsed {
  const takesValue = valueTakers(commands);
  const words: string[] = [];
  const raw: RawOption[] = [];

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--") {
      words.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      const name = eq === -1 ? token.slice(2) : token.slice(2, eq);
      if (!takesValue.has(name)) {
        raw.push({ name, value: eq === -1 ? null : token.slice(eq + 1), unknown: true });
        continue;
      }
      if (eq !== -1) {
        if (!takesValue.get(name)) throw new UsageError(`--${name} takes no value`);
        raw.push({ name, value: token.slice(eq + 1) });
      } else if (takesValue.get(name)) {
        const next = argv[i + 1];
        if (next === undefined || (next.startsWith("-") && next !== "-")) {
          throw new UsageError(`--${name} needs a value`);
        }
        raw.push({ name, value: next });
        i++;
      } else {
        raw.push({ name, value: null });
      }
      continue;
    }
    if (token.startsWith("-") && token !== "-") {
      const long = token.length === 2 ? shortToLong(token[1]) : null;
      if (!long) throw new UsageError(`Unknown option ${token}`);
      raw.push({ name: long, value: null });
      continue;
    }
    words.push(token);
  }

  const help = raw.some((o) => o.name === "help");
  const version = raw.some((o) => o.name === "version");

  // `firstline help [command words]` is `--help` for those words.
  let helpWords = false;
  if (words[0] === "help") {
    words.shift();
    helpWords = true;
  }

  // The longest command path the words start with.
  const command =
    [...commands]
      .sort((a, b) => b.path.length - a.path.length)
      .find((c) => c.path.every((w, i) => words[i] === w)) ?? null;

  let group: string[] | null = null;
  if (!command && words.length) {
    const first = words[0];
    if (commands.some((c) => c.path[0] === first)) group = [first];
    else if (!help && !helpWords && !version) throw new UsageError(`Unknown command "${first}". Run firstline --help`);
    else group = [first];
  }

  const options = collectOptions(raw, command, takesValue);
  for (const o of GLOBAL_OPTIONS) {
    if (o.env && options[o.name] === undefined && env[o.env]) options[o.name] = env[o.env]!;
  }

  const parsed: Parsed = { command, group, args: {}, lists: {}, options, help: help || helpWords, version };
  if (!command || parsed.help || version) return parsed;

  // Arguments after the command words. A last `variadic` argument takes the rest (`lists`).
  const rest = words.slice(command.path.length);
  const variadic = command.args.length && command.args[command.args.length - 1].variadic ? command.args[command.args.length - 1] : null;
  const fixed = variadic ? command.args.slice(0, -1) : command.args;
  if (!variadic && rest.length > command.args.length) {
    throw new UsageError(`Too many arguments for firstline ${commandName(command)}: ${rest.slice(command.args.length).join(" ")}`, command);
  }
  fixed.forEach((a, i) => {
    const v = rest[i];
    if (v === undefined) {
      if (a.required) throw new UsageError(`firstline ${commandName(command)} needs <${a.name}>`, command);
      return;
    }
    if (a.choices && !a.choices.includes(v)) {
      throw new UsageError(`<${a.name}> must be one of: ${a.choices.join(", ")}`, command);
    }
    parsed.args[a.name] = v;
  });
  if (variadic) {
    const values = rest.slice(fixed.length);
    if (!values.length && variadic.required) throw new UsageError(`firstline ${commandName(command)} needs <${variadic.name}>`, command);
    if (values.length) {
      parsed.lists[variadic.name] = values;
      parsed.args[variadic.name] = values[0];
    }
  }

  for (const group of command.oneOf ?? []) {
    const given = group.filter((n) => options[n] !== undefined);
    if (given.length !== 1) {
      throw new UsageError(`Give exactly one of ${group.map((n) => `--${n}`).join(", ")}`, command);
    }
  }
  for (const group of command.atMostOne ?? []) {
    const given = group.filter((n) => options[n] !== undefined);
    if (given.length > 1) throw new UsageError(`Give only one of ${group.map((n) => `--${n}`).join(", ")}`, command);
  }
  for (const spec of command.options) {
    if (spec.requires && options[spec.name] !== undefined && options[spec.requires] === undefined) {
      throw new UsageError(`--${spec.name} only goes with --${spec.requires}`, command);
    }
  }
  return parsed;
}

function collectOptions(
  raw: readonly RawOption[],
  command: CommandSpec | null,
  takesValue: Map<string, boolean>,
): Record<string, OptionValue> {
  const allowed = new Map<string, OptionSpec>();
  for (const o of GLOBAL_OPTIONS) allowed.set(o.name, o);
  for (const o of command?.options ?? []) allowed.set(o.name, o);

  const out: Record<string, OptionValue> = {};
  for (const { name, value, unknown } of raw) {
    if (unknown) throw new UsageError(`Unknown option --${name}`, command);
    const spec = allowed.get(name);
    if (!spec) {
      // Known to some other command: say so rather than "unknown".
      if (command && takesValue.has(name)) {
        throw new UsageError(`firstline ${commandName(command)} has no --${name}`, command);
      }
      // Before the command is known (or with no command), only global options count.
      if (!command) continue;
      throw new UsageError(`Unknown option --${name}`, command);
    }
    if (spec.choices && value !== null && !spec.choices.includes(value)) {
      throw new UsageError(`--${name} must be one of: ${spec.choices.join(", ")}`, command);
    }
    if (spec.repeatable) {
      const list = (out[name] as string[] | undefined) ?? [];
      list.push(value ?? "");
      out[name] = list;
    } else {
      if (out[name] !== undefined) throw new UsageError(`--${name} was given twice`, command);
      out[name] = value ?? true;
    }
  }
  return out;
}
