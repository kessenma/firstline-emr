// Docs: https://docs.firstline.care/command-line/commands/
// apps/cli/src/commands.ts
// The command table of `firstline` (OpenEMR plan, Phase 8 → Commands). The parser (args.ts) and
// the help text (help.ts) both read this table and nothing else, so an option can't be accepted
// without being listed in `--help` (CD17; commands.test.ts checks it).

import type { CliScopeRequirement } from "@firstline/shared/cli";
import { KEPT_ADMIN_REASON, TEST_ACCOUNT_LIMITS, TEST_ACCOUNT_SETS } from "@firstline/shared/test-accounts";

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
  /** The last argument only: takes every word left (one or more when required). */
  variadic?: boolean;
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

// Automatic sending (Kyle, 2026-12-15): turning on or widening asks, as the web's confirm does.
const confirmYes: OptionSpec = { name: "yes", description: "Confirm without asking (needed when there is no terminal)" };
const existing: OptionSpec = {
  name: "existing",
  value: "send|skip",
  choices: ["send", "skip"],
  description: "Patients in scope never sent there: send them now, or only send changes from now on",
};
const AUTO_SEND_NOTES = [
  "Turning it on or adding patients names the server and asks first, as the web does (--yes skips that).",
  "Without --existing, a terminal asks about patients never sent; otherwise the question waits in Data exchange.",
];

// API clients (Kyle, 2026-12-15): their own scope, never ticked by default.
const apiClientOptions: readonly OptionSpec[] = [
  { name: "contact", value: "text", description: "Who runs the system (shown in Data exchange)" },
  { name: "key-file", value: "file", description: "The system's public key: a JWK or a JWK set (JSON file)" },
  { name: "key-url", value: "url", description: "Where the system publishes its public key set (https)" },
  { name: "private-network", description: "The key URL is on the organization's private network" },
  {
    name: "types",
    value: "list",
    description: "FHIR record types it may read, comma-separated (default: all but Practitioner and CareTeam)",
  },
  mission("Patients of this mission may be read"),
  { name: "all-patients", description: "It may read every patient on this server (asks first; --yes without a terminal)" },
  { name: "bulk", value: "yes|no", choices: ["yes", "no"], description: "Whether it may run bulk exports (default for a new system: yes)" },
  { name: "yes", description: "Confirm without asking (needed for --all-patients when there is no terminal)" },
];
const API_CLIENT_NOTES = [
  "Registering a system decides who can read patient data: check its key with whoever runs it.",
  "Give it the client id, FHIR base and token URL printed here (also under API clients in Data exchange).",
];

// ── Temporary test accounts ──
const TEST_ACCOUNT_SET_NAMES = Object.keys(TEST_ACCOUNT_SETS);
const TEST_ACCOUNT_SET_TEXT = Object.entries(TEST_ACCOUNT_SETS)
  .map(([name, set]) => `${name} (${set.summary.charAt(0).toLowerCase()}${set.summary.slice(1)})`)
  .join("; ");
const TEST_ACCOUNT_NOTES: readonly string[] = [
  "Works only on a server whose operator set ALLOW_TEST_ACCOUNTS_ON to the server's own address.",
  "Never on a demo server, and never on a server that holds real patients.",
  "Every account's e-mail ends in @testaccount.invalid and its first name is Test.",
];

/** The honest limits of kept accounts, in the help of the command that makes them. */
const KEPT_NOTES: readonly string[] = [
  "Kept accounts (--keep) work only while test accounts are switched on: switched off, they can't sign in.",
  `A server holds ${TEST_ACCOUNT_LIMITS.keptPerServer} kept accounts at most (a guess: enough for a few bots).`,
  "They are never removed by --expired. Find unused ones with: firstline test-accounts list --stale 14d",
  KEPT_ADMIN_REASON,
  "Change their passwords with: firstline test-accounts rotate --label <label> --out <file>",
];

// ── My cases (package C; docs/features/my-cases/phases/C-cli.md) ──
const caseList: OptionSpec = {
  name: "mission",
  value: "id, name or org",
  description: "The mission's list (id or exact name), or org for an organization without missions",
};
const caseDays: readonly OptionSpec[] = [
  { name: "day", value: "YYYY-MM-DD", description: "One day, in the mission's time zone" },
  { name: "from", value: "YYYY-MM-DD", description: "First day (alone: that day only)" },
  { name: "to", value: "YYYY-MM-DD", description: "Last day, with --from (62 days at most)" },
];
const caseNames: OptionSpec = { name: "names", description: "Full patient names instead of initials (on a terminal only with --force)" };
const CASE_DAY_NOTE = "Without --day or --from: today and tomorrow, in the mission's time zone.";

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
  {
    path: ["openemr", "document-category"],
    summary: "Show or set the OpenEMR document category notes are filed under",
    args: [{ name: "name", required: false, description: "The category's name in OpenEMR; leave out to show the current one" }],
    options: [],
    scope: "openemr",
    notes: ["OpenEMR can't confirm a category before a note is filed: the next send checks it."],
  },
  {
    path: ["openemr", "disconnect"],
    summary: "Disconnect OpenEMR: forget its address, keys and sign-in (links to sent and pulled records stay)",
    args: [],
    options: [{ name: "yes", description: "Disconnect without asking (needed when there is no terminal)" }],
    scope: "openemr",
    notes: ["Automatic sending stops with it. Connecting again later starts from firstline openemr connect."],
  },

  // ── Automatic sending (Kyle, 2026-12-15) ──
  {
    path: ["openemr", "auto-send", "status"],
    summary: "Show automatic sending: on or off, for whom, what waits and what was sent",
    args: [],
    options: [],
    scope: "openemr",
  },
  {
    path: ["openemr", "auto-send", "on"],
    summary: "Send every patient's changes to OpenEMR automatically",
    args: [],
    options: [existing, confirmYes],
    scope: "openemr",
    notes: AUTO_SEND_NOTES,
  },
  {
    path: ["openemr", "auto-send", "missions"],
    summary: "Send the changes of these missions' patients automatically (turns it on when off)",
    args: [{ name: "mission", required: true, variadic: true, description: "Mission ids or exact names, one or more" }],
    options: [existing, confirmYes],
    scope: "openemr",
    notes: AUTO_SEND_NOTES,
  },
  {
    path: ["openemr", "auto-send", "off"],
    summary: "Turn automatic sending off (patients waiting aren't sent; nothing in OpenEMR changes)",
    args: [],
    options: [],
    scope: "openemr",
  },

  // ── API clients (Kyle, 2026-12-15) ──
  {
    path: ["api-clients", "list"],
    summary: "List the systems that may read this server over the FHIR API",
    args: [],
    options: [],
    scope: "api-clients",
  },
  {
    path: ["api-clients", "add"],
    summary: "Register a system that may read records over the FHIR API; prints what to give it",
    args: [],
    options: [
      { name: "name", value: "name", description: "The system's name, as shown in Data exchange (required)" },
      ...apiClientOptions,
    ],
    oneOf: [["key-file", "key-url"]],
    atMostOne: [["mission", "all-patients"]],
    scope: "api-clients",
    notes: API_CLIENT_NOTES,
  },
  {
    path: ["api-clients", "edit"],
    summary: "Change a registered system: name, contact, key, record types, patients or bulk export",
    args: [{ name: "client", required: true, description: "The client id, or its exact name" }],
    options: [{ name: "name", value: "name", description: "A new name" }, ...apiClientOptions],
    atMostOne: [["key-file", "key-url"], ["mission", "all-patients"]],
    scope: "api-clients",
    notes: ["Options left out keep their current value; the key stays unless --key-file or --key-url is given.", ...API_CLIENT_NOTES],
  },
  {
    path: ["api-clients", "revoke"],
    summary: "Revoke a system at once: its sign-ins end and a running export is deleted",
    args: [{ name: "client", required: true, description: "The client id, or its exact name" }],
    options: [{ name: "yes", description: "Revoke without asking (needed when there is no terminal)" }],
    scope: "api-clients",
    notes: ["A revoked system can't be turned back on; register it again if needed."],
  },

  // ── Temporary test accounts (test servers only; off unless the server's operator set
  //    ALLOW_TEST_ACCOUNTS_ON). The key needs the api-clients scope: a set can hold an admin. ──
  {
    path: ["test-accounts", "create"],
    summary: "Make a set of temporary, clearly marked test accounts (test servers only)",
    args: [],
    options: [
      { name: "set", value: "name", choices: TEST_ACCOUNT_SET_NAMES, description: `A ready-made set: ${TEST_ACCOUNT_SET_TEXT}` },
      {
        name: "account",
        value: "spec",
        repeatable: true,
        description: "One account: clinician or triage, then any of :admin :pending :specialty=<number or name>",
      },
      { name: "label", value: "label", description: "A name for the set: lower-case letters, digits, dashes (default: made up)" },
      { name: "ttl", value: "time", default: "2h", description: "How long the accounts work: 90s, 15m, 2h, 3d (7d at most)" },
      { name: "keep", description: "A kept set: no end of its own (instead of --ttl). For a bot that signs in again and again" },
      { name: "keep-admin", requires: "keep", description: "Allow an admin account in a kept set" },
      { name: "with-patients", description: "Also make a few made-up patients, inside and outside each clinician's reach" },
      {
        name: "mission-shape",
        value: "shape",
        choices: ["before-arrival", "on-ground"],
        description: "Also make a made-up My cases mission with its own made-up patients (implies --with-patients)",
      },
      { name: "cases-csv", value: "file", description: "With --mission-shape before-arrival: write the rows to import for its waiting patients here" },
      { name: "out", value: "file", description: "Write the answer with the passwords to this file (readable by you only) instead of the screen" },
      { name: "force", description: "Overwrite the --out file (or the --cases-csv file) if it exists" },
    ],
    oneOf: [["account", "set"]],
    scope: "api-clients",
    notes: [
      ...TEST_ACCOUNT_NOTES,
      ...KEPT_NOTES,
      "--mission-shape before-arrival: a mission starting in a week, five days of cases planned, four patients waiting.",
      "--mission-shape on-ground: a mission that started two days ago, patients arriving each day, nothing planned.",
      "Both shapes: every account of the set a member, a room team on one day, a day start, operations and minutes",
      "planned at clearing, and three finished cases with times. `remove` takes all of it away again.",
    ],
  },
  {
    path: ["test-accounts", "status"],
    summary: "Say whether test accounts are switched on on the server, and how many there are",
    args: [],
    options: [],
    scope: "api-clients",
    notes: [
      ...TEST_ACCOUNT_NOTES,
      "On: the address the server compares, counts of sets, kept and unused ones, and any warning.",
      "Off (exit 6): all that can be told from outside is that the server answers as if it had no test accounts.",
      "An admin sees why in the dashboard: Server Setup, under Checks, when the setting is there but not in effect.",
    ],
  },
  {
    path: ["test-accounts", "list"],
    summary: "List the sets of test accounts on the server: who made each, when it ends, when it was last used",
    args: [],
    options: [
      { name: "mine", description: "Only the sets you made" },
      { name: "stale", value: "age", description: "Only kept or expired sets nobody used for this long: 14d, 36h" },
    ],
    scope: "api-clients",
    notes: [
      ...TEST_ACCOUNT_NOTES,
      "Last used: the later of an account's last sign-in and the last request its session was accepted for.",
      "No passwords are listed, ever.",
    ],
  },
  {
    path: ["test-accounts", "rotate"],
    summary: "Give a set's accounts new passwords; the old ones and open sessions stop",
    args: [],
    options: [
      { name: "label", value: "label", description: "The set" },
      { name: "only", value: "name", repeatable: true, description: "Only this account: the part of its address after the label, such as clinician1" },
      { name: "out", value: "file", description: "Write the new passwords to this file (readable by you only) instead of the screen" },
      { name: "force", description: "Overwrite the --out file if it exists" },
      { name: "others", description: "Also a set someone else made: asks you to type the label again, and is logged" },
      { name: "yes", description: "With --others: go on without asking (needed when there is no terminal)" },
    ],
    scope: "api-clients",
    notes: [
      ...TEST_ACCOUNT_NOTES,
      "Ends the old password, phone sessions and web sessions at once.",
      "A sync token already handed out runs until its end: an hour at most for a kept account.",
      "Command-line keys of a test admin are not touched.",
    ],
  },
  {
    path: ["test-accounts", "remove"],
    summary: "Remove your sets of test accounts and everything they made",
    args: [],
    options: [
      { name: "label", value: "label", description: "Remove this set" },
      { name: "expired", description: "Remove every set of yours whose time has run out (kept sets have none)" },
      { name: "all", description: "Remove every set you made (asks first)" },
      { name: "others", description: "Also sets other people made: asks you to type the label again, and is logged" },
      { name: "yes", description: "With --all or --others: remove without asking (needed when there is no terminal)" },
    ],
    oneOf: [["label", "expired", "all"]],
    scope: "api-clients",
    notes: [
      ...TEST_ACCOUNT_NOTES,
      "A set is yours when one of your keys made it. `list` says who made each set.",
      "Someone else's set is refused (exit 3) unless you add --others.",
    ],
  },

  // ── Test notices (notification-taps plan, D9): the same switch as test accounts, to test
  //    accounts only, with a scope of its own. ──
  {
    path: ["notices", "send"],
    summary: "Send test notices to a test account or a set of them, through the real send path (test servers only)",
    args: [],
    options: [
      {
        name: "kind",
        value: "id|all",
        description: "A kind of notice (firstline notices kinds lists them), or all: one of each kind the account's role gets",
      },
      { name: "to", value: "e-mail or label", description: "A test account's e-mail address, or the label of a set of test accounts" },
    ],
    oneOf: [["kind"], ["to"]],
    scope: "notices:send",
    notes: [
      "Works only where test accounts are switched on (ALLOW_TEST_ACCOUNTS_ON), and only to test accounts.",
      "Each notice goes the way a real one does: a row in the app, the unread count, iPhone push and the",
      "staff bot, as each account's settings say. Every message starts with \"Test: \".",
      "Never sent: a call's ring and its stop (they need a live call), the device test push, announcements.",
      "Kinds about a patient or a mission use the set's own made-up ones (--with-patients, --mission-shape);",
      "without them those kinds are skipped, with the reason. A staff message needs a chat the account is in.",
      "--kind all goes to an account once a minute; single kinds 20 times a minute.",
      "The notices go when the set is removed (firstline test-accounts remove).",
    ],
  },
  {
    path: ["notices", "kinds"],
    summary: "List the kinds of notice, what a tap opens, and whether notices send sends each",
    args: [],
    options: [],
    scope: null,
    notes: ["Read from this CLI's copy of the notice catalog; no server is asked."],
  },

  // ── My cases (package C) ──
  {
    path: ["cases", "list"],
    summary: "Show a mission's case list for some days (with --draft, the planners' unpublished changes too)",
    args: [],
    options: [caseList, ...caseDays, { name: "draft", description: "Also show each day's draft as it will look after Publish" }, caseNames, force],
    oneOf: [["mission"]],
    atMostOne: [["day", "from"]],
    scope: "export",
    notes: [CASE_DAY_NOTE, "Shows initials and record numbers, like the printed day list. Cancelled cases are left out."],
  },
  {
    path: ["cases", "export"],
    summary: "Write a mission's case list for some days as a spreadsheet (CSV)",
    args: [],
    options: [
      caseList,
      ...caseDays,
      { name: "out", value: "file.csv|-", default: "firstline-cases-<date>.csv", description: "Where to write it (- for stdout)" },
      caseNames,
      force,
    ],
    oneOf: [["mission"]],
    atMostOne: [["day", "from"]],
    scope: "export",
    notes: [CASE_DAY_NOTE, "Its day, room, order, minutes and record number columns are the import's own."],
  },
  {
    path: ["cases", "import"],
    summary: "Plan cases from a spreadsheet: a dry run that matches patients, then --apply",
    args: [{ name: "file", required: false, description: "The spreadsheet (CSV); leave out with --template" }],
    options: [
      caseList,
      { name: "apply", description: "Write the matched rows: into each day's draft, or live on a list without a planner" },
      { name: "template", description: "Write an empty spreadsheet with the import's columns instead" },
      { name: "out", value: "file", requires: "template", description: "Write the empty spreadsheet to this file instead of stdout" },
      force,
    ],
    scope: "import",
    notes: [
      "Rows match patients by record number, else by first name, last name and date of birth.",
      "The import never makes patients: rows that match nobody are listed and left out.",
      "--apply never publishes: a planner publishes the drafts in the app, or `firstline cases publish` does.",
    ],
  },
  {
    path: ["cases", "publish"],
    summary: "Publish the planners' drafts (test servers): shows what changes and who is told, then asks",
    args: [],
    options: [
      caseList,
      { name: "day", value: "YYYY-MM-DD", description: "Publish this day's draft" },
      { name: "all", description: "Publish every day of the list that has a draft (62 days at most)" },
      { name: "dry-run", description: "Show what would be published and who would be told; publish nothing" },
      { name: "yes", description: "Publish without asking (needed when there is no terminal)" },
      { name: "override", description: "If a case changed since the draft was started, publish anyway: the draft wins" },
      { name: "chat", description: "Also post each day's list to the mission's group chat, as Publish in the app can" },
    ],
    oneOf: [["mission"], ["day", "all"]],
    scope: "import",
    notes: [
      "Meant for test servers: it sends the same notices as Publish in the app (in the app, by push and",
      "by the staff bot, as each person chose), so notification checks can run from a script.",
      "Reading the drafts first needs the export scope too.",
      "You, the key's admin, are never told about your own publish.",
    ],
  },
];

/** "export all" → its spec. */
export function commandName(spec: CommandSpec): string {
  return spec.path.join(" ");
}
