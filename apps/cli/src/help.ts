// Docs: https://docs.firstline.care/command-line/commands/
// apps/cli/src/help.ts
// Help text, rendered from the command table only (CD17): `firstline --help` lists every
// command, `firstline <command> --help` every option of that command plus the global ones.

import { EXIT_CODE_MEANINGS, CLI_CONTRACT } from "@firstline/shared/cli";
import { COMMANDS, GLOBAL_OPTIONS, commandName, type ArgSpec, type CommandSpec, type OptionSpec } from "./commands";
import { CLI_VERSION } from "./version";

const GROUP_TITLES: Record<string, string> = {
  login: "Keys",
  logout: "Keys",
  whoami: "Keys",
  doctor: "Keys",
  export: "Export and import",
  import: "Export and import",
  jobs: "Jobs",
  openemr: "OpenEMR",
  "api-clients": "API clients (FHIR API)",
  "test-accounts": "Test accounts (test servers only)",
  notices: "Test notices (test servers only)",
  cases: "Case lists (My cases)",
};

function pad(rows: Array<[string, string]>, indent = "  "): string[] {
  const width = Math.min(Math.max(...rows.map(([a]) => a.length)) + 2, 44);
  return rows.map(([a, b]) => (a.length + 2 > width ? `${indent}${a}\n${indent}${" ".repeat(width)}${b}` : `${indent}${a.padEnd(width)}${b}`));
}

export function optionLabel(o: OptionSpec): string {
  const long = `--${o.name}${o.value ? ` <${o.value}>` : ""}`;
  return o.short ? `-${o.short}, ${long}` : long;
}

function optionText(o: OptionSpec): string {
  const extras: string[] = [];
  if (o.default) extras.push(`default: ${o.default}`);
  if (o.env) extras.push(`or ${o.env}`);
  if (o.repeatable) extras.push("repeatable");
  if (o.requires) extras.push(`with --${o.requires}`);
  return extras.length ? `${o.description} (${extras.join("; ")})` : o.description;
}

function argLabel(a: ArgSpec): string {
  const base = a.required ? `<${a.name}>` : `[${a.name}]`;
  return a.variadic ? `${base}...` : base;
}

function usageLine(c: CommandSpec): string {
  const args = c.args.map(argLabel).join(" ");
  return `firstline ${commandName(c)}${args ? ` ${args}` : ""}${c.options.length ? " [options]" : ""}`;
}

/** `firstline --help`: every command, the global options, the exit codes. */
export function mainHelp(commands: readonly CommandSpec[] = COMMANDS): string {
  const lines = [
    `firstline ${CLI_VERSION}: exports, imports and OpenEMR exchange for a Firstline server.`,
    "",
    "Usage: firstline <command> [options]",
    "",
  ];
  let title = "";
  const groups: Array<[string, Array<[string, string]>]> = [];
  for (const c of commands) {
    const t = GROUP_TITLES[c.path[0]] ?? "Other";
    if (t !== title) {
      groups.push([t, []]);
      title = t;
    }
    groups[groups.length - 1][1].push([commandName(c), c.summary]);
  }
  for (const [t, rows] of groups) {
    lines.push(`${t}:`, ...pad(rows), "");
  }
  lines.push("Global options:", ...pad(GLOBAL_OPTIONS.map((o) => [optionLabel(o), optionText(o)])), "");
  lines.push(
    "Exit codes:",
    ...pad(Object.entries(EXIT_CODE_MEANINGS).map(([code, text]) => [code, text])),
    "",
    "Run firstline <command> --help for that command's options.",
    "A FHIR export holds patient data and isn't a full backup.",
  );
  return lines.join("\n") + "\n";
}

/** `firstline <command> --help`: usage, arguments, every option, global options, notes. */
export function commandHelp(c: CommandSpec): string {
  const lines = [`Usage: ${usageLine(c)}`, "", c.summary + ".", ""];
  if (c.args.length) {
    lines.push(
      "Arguments:",
      ...pad(c.args.map((a) => [`<${a.name}>`, a.choices ? `${a.description} (${a.choices.join("|")})` : a.description])),
      "",
    );
  }
  if (c.options.length) {
    lines.push("Options:", ...pad(c.options.map((o) => [optionLabel(o), optionText(o)])), "");
  }
  for (const g of c.oneOf ?? []) lines.push(`Give exactly one of ${g.map((n) => `--${n}`).join(", ")}.`);
  for (const g of c.atMostOne ?? []) lines.push(`Give at most one of ${g.map((n) => `--${n}`).join(", ")}.`);
  if (c.oneOf?.length || c.atMostOne?.length) lines.push("");
  lines.push("Global options:", ...pad(GLOBAL_OPTIONS.map((o) => [optionLabel(o), optionText(o)])), "");
  if (c.scope === null) lines.push("Needs no key.");
  else if (c.scope === "any") lines.push("Needs a paired key (any scope).");
  else if (c.scope === "job") lines.push("Needs a key with the job kind's scope (export, import or openemr).");
  else lines.push(`Needs a key with the ${c.scope} scope.`);
  for (const n of c.notes ?? []) lines.push(n);
  return lines.join("\n") + "\n";
}

/** `firstline openemr` (a group without a command): its commands. */
export function groupHelp(word: string, commands: readonly CommandSpec[] = COMMANDS): string {
  const inGroup = commands.filter((c) => c.path[0] === word);
  return [
    `Commands under "firstline ${word}":`,
    ...pad(inGroup.map((c) => [commandName(c), c.summary])),
    "",
    "Run firstline <command> --help for that command's options.",
  ].join("\n") + "\n";
}

export function versionText(): string {
  return `firstline ${CLI_VERSION} (contract ${CLI_CONTRACT})\n`;
}
