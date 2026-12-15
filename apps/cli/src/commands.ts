// apps/cli/src/commands.ts
// The command table of `firstline` (OpenEMR plan, Phase 8 → Commands). The parser (args.ts) and
// the help text (help.ts) both read this table and nothing else, so an option can't be accepted
// without being listed in `--help` (CD17; commands.test.ts checks it).

import type { CliScopeRequirement } from "@firstline/shared/cli";

export interface OptionSpec {
  /** Long name without the dashes. */
  name: string;
  /** One-letter alias, if any. */
  short?: string;
  /** Placeholder for the value; absent for a flag. */
  value?: string;
  /** May be given more than once; the values are collected. */
  repeatable?: boolean;
  /** The only values accepted. */
  choices?: readonly string[];
  /** Shown in help; the command applies it. */
  default?: string;
  /** An environment variable used when the option isn't given. */
  env?: string;
  /** Only allowed together with this other option. */
  requires?: string;
  /** One line for `--help`. */
  description: string;
}

export interface ArgSpec {
  name: string;
  required: boolean;
  choices?: readonly string[];
  description: string;
}

export interface CommandSpec {
  /** The words that name the command, e.g. ["export", "all"]. */
  path: readonly string[];
  /** One line for `firstline --help`. */
  summary: string;
  args: readonly ArgSpec[];
  options: readonly OptionSpec[];
  /** What the key needs: a scope, "any", "job" (the job kind's scope), or null (no key yet). */
  scope: CliScopeRequirement | "job" | null;
  /** Option groups of which exactly one must be given. */
  oneOf?: readonly (readonly string[])[];
  /** Option groups of which at most one may be given. */
  atMostOne?: readonly (readonly string[])[];
  /** Extra lines at the end of the command's help. */
  notes?: readonly string[];
}

// ── Options used by several commands ──

const yes: OptionSpec = { name: "yes", description: "Answer yes to confirmations (never chooses for possible duplicates)" };
const force: OptionSpec = { name: "force", description: "Overwrite an existing file, or write patient data to a terminal" };
const wait: OptionSpec = { name: "wait", description: "If a job of the same kind is running, wait for it instead of stopping (exit 5)" };
const mission = (what: string): OptionSpec => ({
  name: "mission",
  value: "id or name",
  repeatable: true,
  description: `${what} (id or exact name)`,
});
const dryRun: OptionSpec = { name: "dry-run", description: "Show the preview, then cancel the job; nothing is written" };
const duplicates: OptionSpec = {
  name: "duplicates",
  value: "ask|new",
  choices: ["ask", "new"],
  default: "ask",
  description: "Possible duplicates: ask one by one, or add them all as new patients (never merges)",
};

export const GLOBAL_OPTIONS: readonly OptionSpec[] = [
  { name: "server", value: "url", env: "FIRSTLINE_SERVER", description: "Firstline server to use (default: the only paired server)" },
  { name: "config", value: "dir", env: "FIRSTLINE_CONFIG", description: "Folder holding the keys (default: $XDG_CONFIG_HOME/firstline)" },
  { name: "json", description: "Print one JSON object on stdout instead of text" },
  { name: "quiet", description: "Print errors and warnings only" },
  { name: "no-color", description: "Don't colour the output" },
  { name: "help", short: "h", description: "Show help for firstline or for a command" },
  { name: "version", description: "Print the CLI version and contract version" },
];

export const COMMANDS: readonly CommandSpec[] = [
  // ── Keys ──
  {
    path: ["login"],
    summary: "Pair this machine with a server using a code from Data exchange",
    args: [{ name: "server", required: true, description: "The Firstline server's address, e.g. https://emr.example.org" }],
    options: [{ name: "ca-file", value: "file", description: "Trust this CA for the server (an organization's own CA); saved with the key" }],
    scope: null,
    notes: [
      "The code is asked for in the terminal, or read from stdin when there is no terminal.",
      "It is never given as an option.",
    ],
  },
  {
    path: ["logout"],
    summary: "Revoke this machine's key on the server and delete it here",
    args: [],
    options: [],
    scope: "any",
  },
  {
    path: ["whoami"],
    summary: "Show the server, admin, key, scopes, expiry and last use",
    args: [],
    options: [],
    scope: "any",
  },
  {
    path: ["doctor"],
    summary: "Check this machine, the key and the server's exchange setup (changes nothing)",
    args: [],
    options: [],
    scope: "any",
  },

  // ── Export and import ──
  {
    path: ["export", "patient"],
    summary: "Export one chart as a FHIR Bundle",
    args: [{ name: "patient", required: true, description: "Patient id or record number" }],
    options: [{ name: "out", value: "file.json|-", description: "Where to write it (- for stdout; default: a file named after the record number)" }, force],
    scope: "export",
  },
  {
    path: ["export", "all"],
    summary: "Export every chart (or some missions or types) as FHIR files",
    args: [],
    options: [
      mission("Only patients in this mission"),
      { name: "types", value: "list", description: "Only these FHIR resource types, comma-separated (e.g. Patient,Condition)" },
      { name: "out", value: "file.zip|dir/|-", default: "firstline-export-<date>.zip", description: "A zip file, a folder (ends in /), or - for a zip on stdout" },
      force,
      wait,
    ],
    scope: "export",
    notes: ["A FHIR export holds patient data and isn't a full backup (see Backups in the docs)."],
  },
  {
    path: ["import"],
    summary: "Import a FHIR file: upload, preview, confirm, apply, report",
    args: [{ name: "file", required: true, description: "A .json, .ndjson, .ndjson.gz or .zip file (200 MB at most)" }],
    options: [mission("Put the new patients in this mission"), dryRun, duplicates, yes, wait],
    scope: "import",
    notes: ["Without a terminal and with possible duplicates, the job waits for an admin (exit 10)."],
  },
  {
    path: ["import", "undo"],
    summary: "Undo a finished import or pull",
    args: [{ name: "job", required: true, description: "The job id" }],
    options: [yes],
    scope: "import",
  },

  // ── Jobs ──
  {
    path: ["jobs"],
    summary: "List recent jobs, newest first",
    args: [],
    options: [
      { name: "kind", value: "kind", choices: ["export_all", "import_file", "pull", "send"], description: "Only jobs of this kind" },
      { name: "limit", value: "n", default: "20", description: "How many jobs to list" },
    ],
    scope: "any",
  },
  {
    path: ["jobs", "show"],
    summary: "Show one job and its report",
    args: [{ name: "job", required: true, description: "The job id" }],
    options: [],
    scope: "any",
  },
  {
    path: ["jobs", "watch"],
    summary: "Step a job to the end or to the next decision",
    args: [{ name: "job", required: true, description: "The job id" }],
    options: [duplicates, yes],
    scope: "job",
  },
  {
    path: ["jobs", "download"],
    summary: "Download the files of a finished export",
    args: [{ name: "job", required: true, description: "The job id" }],
    options: [
      { name: "out", value: "file.zip|dir/|-", default: "firstline-export-<date>.zip", description: "A zip file, a folder (ends in /), or - for a zip on stdout" },
      force,
    ],
    scope: "export",
  },
  {
    path: ["jobs", "cancel"],
    summary: "Cancel a job",
    args: [{ name: "job", required: true, description: "The job id" }],
    options: [yes],
    scope: "job",
  },

  // ── OpenEMR ──
  {
    path: ["openemr", "status"],
    summary: "Show the OpenEMR connection: version, last pull and send, sign-in, automatic sending",
    args: [],
    options: [],
    scope: "openemr",
  },
  {
    path: ["openemr", "connect"],
    summary: "Connect to an OpenEMR server (step 1 of Connect)",
    args: [{ name: "address", required: true, description: "OpenEMR's address, e.g. https://openemr.example.org" }],
    options: [
      { name: "private-network", description: "The address is on the organization's private network" },
      { name: "ca-file", value: "file", description: "Trust this CA for OpenEMR's certificate" },
      { name: "trust-certificate", description: "Trust OpenEMR's own certificate (shows its fingerprint and asks)" },
      {
        name: "fingerprint",
        value: "sha256:…",
        requires: "trust-certificate",
        description: "The fingerprint to expect; needed with --trust-certificate when there is no terminal",
      },
    ],
    atMostOne: [["ca-file", "trust-certificate"]],
    scope: "openemr",
  },
  {
    path: ["openemr", "test"],
    summary: "Run the Test pulling or Test sending check",
    args: [{ name: "what", required: true, choices: ["pull", "send"], description: "pull or send" }],
    options: [],
    scope: "openemr",
  },
  {
    path: ["openemr", "sign-in"],
    summary: "Print the OpenEMR sign-in link and wait until the sign-in is done (10 minutes at most)",
    args: [],
    options: [],
    scope: "openemr",
  },
  {
    path: ["openemr", "pull"],
    summary: "Pull from OpenEMR, with the same preview rules as an import",
    args: [],
    options: [mission("Put the new patients in this mission"), dryRun, duplicates, yes, wait],
    scope: "openemr",
    notes: ["Without a terminal and with possible duplicates, the job waits for an admin (exit 10)."],
  },
  {
    path: ["openemr", "readiness"],
    summary: "Show which patients can be sent to OpenEMR, and why not",
    args: [],
    options: [
      { name: "patients", value: "list", description: "Patient ids or record numbers, comma-separated" },
      mission("Patients in this mission"),
    ],
    oneOf: [["patients", "mission"]],
    scope: "openemr",
  },
  {
    path: ["openemr", "send"],
    summary: "Send patients to OpenEMR: readiness, then a send job with per-patient results",
    args: [],
    options: [
      { name: "patients", value: "list", description: "Patient ids or record numbers, comma-separated" },
      mission("Patients in this mission"),
      { name: "overwrite-changed", description: "Also send records changed in OpenEMR since the last send (overwrites them)" },
      yes,
      wait,
    ],
    oneOf: [["patients", "mission"]],
    scope: "openemr",
  },
  {
    path: ["openemr", "recipe"],
    summary: "Print the OpenEMR-side setup steps, or write a setup script for the OpenEMR host",
    args: [],
    options: [
      { name: "docker", description: "Only the Docker settings (OPENEMR_SETTING_* lines)" },
      { name: "sql", description: "Only the SQL for other installs and OpenEMR 7.x" },
      { name: "script", description: "Write a shell script for the OpenEMR host (dry run unless run with --apply)" },
      { name: "out", value: "file", requires: "script", description: "Write the script to this file instead of stdout" },
      {
        name: "address",
        value: "url",
        description: "OpenEMR's own address, when none is connected yet (default: the connected server's)",
      },
      force,
    ],
    atMostOne: [["docker", "sql", "script"]],
    scope: "openemr",
    notes: [
      "The script only turns on OpenEMR's four API settings. Enabling the two API clients and the",
      "prescription permission stays in OpenEMR's screen, which records it in OpenEMR's audit log.",
    ],
  },
];

/** "export all" → its spec. */
export function commandName(spec: CommandSpec): string {
  return spec.path.join(" ");
}
