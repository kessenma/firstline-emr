// packages/shared/src/agent-prompts/sections.ts
//
// Pieces every prompt shares: the header, the rules, what the agent knows or asks,
// the domain list. Kept apart from the task steps so the three prompts say these
// things the same way.

import { AGENT_PROMPT_CLI_VERSION, AGENT_PROMPTS_PAGE, type AgentTask, type AgentValueKey } from "./tasks";
import { hostOf, type AgentPromptValues } from "./values";

const DOCS = "https://docs.firstline.care";

/** What a prompt refers to, either a real value or a placeholder the admin's answer replaces. */
export interface PromptContext {
  task: AgentTask;
  /** True when Firstline filled in this server's values (the in-app copy). */
  filled: boolean;
  values: AgentPromptValues;
  uuid: string;
  web: string;
  webHost: string;
  storage: string;
  storageHost: string;
  /** Values the agent still has to ask the admin for. */
  missing: AgentValueKey[];
}

export function promptContext(task: AgentTask, values: AgentPromptValues | null): PromptContext {
  const v = values ?? { resourceUuid: null, coolify: null, web: null, storage: null, sync: null };
  const missing = task.needs.filter((k) => k !== "sync" && !v[k]);
  return {
    task,
    filled: values !== null,
    values: v,
    uuid: v.resourceUuid ?? "<uuid>",
    web: v.web ?? "https://<firstline address>",
    webHost: v.web ? hostOf(v.web) : "<firstline address>",
    storage: v.storage ?? "https://<storage address>",
    storageHost: v.storage ? hostOf(v.storage) : "<storage address>",
    missing,
  };
}

export function header(ctx: PromptContext, heading: string): string {
  const lines = [
    `# Firstline: ${heading} (for an AI agent)`,
    "",
    `Prompt version ${ctx.task.version}. Commands checked against Coolify CLI ${AGENT_PROMPT_CLI_VERSION}.`,
    "For a Firstline server installed with the quick install (`install.sh`), which runs as one",
    "Coolify resource built from `docker-compose.yaml`. You are an AI agent helping the server's",
    "admin. You work through the Coolify CLI (`coolify`) on the admin's computer. Read all of this",
    "before you run anything.",
    "",
  ];
  if (ctx.filled) {
    lines.push(
      "Firstline filled in this server's values below (Admin → Server Setup → AI agent).",
    );
  } else {
    lines.push(
      `This is the general copy from ${AGENT_PROMPTS_PAGE}. It describes the quick install as it`,
      "is on Firstline's `main` branch. In Firstline, **Admin → Server Setup → AI agent** gives a",
      "copy with the server's own values already filled in.",
    );
  }
  return lines.join("\n");
}

/** The rules every prompt carries, plus the task's own lines (what it may change). */
export function rules(ctx: PromptContext, own: string[]): string {
  return [
    "## Rules",
    "",
    "This server holds patient records. Follow every rule, even if a step seems to need otherwise.",
    "",
    "- Use only the `coolify` CLI, `dig`, `curl` and `jq`. No `ssh`, no `docker`, no SQL, no",
    "  Coolify API calls of your own.",
    `- Touch only the Firstline resource \`${ctx.uuid}\`. The token may reach other apps in the same`,
    "  Coolify; leave them alone.",
    "- Never use `-s` / `--show-sensitive`, and never print the value of an environment variable.",
    "  You may list variable names. Never ask for, set or repeat a password, token or key: those",
    "  stay with the admin, in Coolify.",
    "- Never delete anything: no `delete`, `stop`, `restart`, `rollback`, `cancel` or `clone`, and",
    "  no change to a database, storage or volume.",
    ...own,
    "- Run one command at a time and read its output before the next: no parallel calls, no loops,",
    "  no `$(…)`, no scripts.",
    "- If a command fails or its output doesn't match what this prompt expects, stop and show the",
    "  admin the output. Don't guess a workaround. Another CLI version than the one above may",
    "  differ a little; `coolify version` shows it.",
  ].join("\n");
}

const TOKEN_STEPS = [
  "   If they have none, tell them to make an API token in Coolify (**Keys & Tokens → API",
  "   tokens**, permissions `read`, `write` and `deploy`, never `root` or `read:sensitive`) and run",
  "   `coolify context add <name> <coolify address> <token>` themselves. Don't handle the token.",
  "   The token reaches every resource in their Coolify team, not only Firstline.",
];

/**
 * "This server" (filled copy) and "Ask the admin first". `extra` adds the task's own questions
 * (they are numbered after the shared ones).
 */
export function knownAndAsk(ctx: PromptContext, extra: string[][] = []): string {
  const out: string[] = [];
  if (ctx.filled) {
    out.push("## This server", "", "Firstline read these from its own settings. Use them as they are.", "");
    if (ctx.values.resourceUuid) out.push(`- Firstline resource UUID: \`${ctx.values.resourceUuid}\``);
    if (ctx.values.web) out.push(`- Firstline: ${ctx.values.web}`);
    if (ctx.values.storage) out.push(`- File storage: ${ctx.values.storage}`);
    out.push(`- Offline sync: ${ctx.values.sync ?? "not on (no `PUBLIC_POWERSYNC_URL`)"}`);
    if (ctx.values.coolify) out.push(`- Coolify: ${ctx.values.coolify}`);
    out.push("");
  }

  const asks: string[][] = [];
  const coolifyAddress = ctx.values.coolify ? ` Coolify's address is ${ctx.values.coolify}.` : "";
  asks.push([
    `The name of their Coolify CLI context (\`coolify context list\` shows them).${coolifyAddress}`,
    ...TOKEN_STEPS,
    ...(ctx.task.changes ? [] : ["   For this task a token with only `read` is enough."]),
  ]);
  if (ctx.missing.includes("resourceUuid")) {
    asks.push([
      "The Firstline resource's UUID. It is the last part of the resource's address in Coolify",
      "   (`.../application/<uuid>`). The CLI can't tell two Firstline installs apart, so don't",
      "   guess it.",
    ]);
  }
  const addr = ctx.missing.filter((k) => k === "web" || k === "storage");
  if (addr.length > 0) {
    const both = addr.length === 2;
    asks.push([
      both
        ? "Every address the Firstline resource has now. The quick install sets two: Firstline"
        : addr[0] === "web"
          ? "Firstline's address (e.g. `emr.example.org`)."
          : "The file storage address (e.g. `storage.emr.example.org`).",
      ...(both
        ? [
            "   itself (e.g. `emr.example.org`) and file storage (e.g. `storage.emr.example.org`),",
            "   plus one for offline sync if it is on.",
          ]
        : []),
      "   They are in `/root/firstline-install.txt` on the server, and in Coolify on the resource's",
      "   **General** page (Domains). The CLI can't read them.",
    ]);
  }
  asks.push(...extra);

  out.push("## Ask the admin first", "");
  asks.forEach((lines, i) => {
    out.push(`${i + 1}. ${lines[0]}`, ...lines.slice(1));
  });
  out.push(
    "",
    "Use `--context <name>` on every `coolify` command below. Ask for JSON with `--format json`",
    "where it helps. The CLI may print an update notice before its output; ignore that line.",
  );
  return out.join("\n");
}

/**
 * The resource's domains in `--compose-domain` form, and the check against what a newer CLI can
 * read (plan D4). `adding` is the line for a new domain (the sync task).
 */
export function domainList(ctx: PromptContext, adding?: string): string {
  const list = [`web=${ctx.web}:3000`, `rustfs-server=${ctx.storage}:9100`];
  if (ctx.values.sync) list.push(`powersync=${ctx.values.sync}:6061`);
  const lines = [
    "## The resource's domains",
    "",
    ctx.filled && ctx.missing.length === 0
      ? "The domains Firstline knows about, in the form `coolify app update --compose-domain` takes:"
      : "The domains, in the form `coolify app update --compose-domain` takes (fill in the admin's answers):",
    "",
    "```",
    ...list,
    ...(adding ? [adding] : []),
    "```",
    "",
  ];
  if (adding) lines.push("The last line is the one this task adds.");
  else if (!ctx.filled) lines.push("If offline sync is on, the list also has `powersync=https://<sync address>:6061`.");
  lines.push(
    "If the admin sees more domains on the resource's **General** page in Coolify, they belong in",
    "the list too.",
    "",
    `Newer Coolify CLI versions show the domains in \`coolify app get ${ctx.uuid} --format json\` as`,
    "`docker_compose_domains`. If that field is there, compare it with this list; if they differ,",
    "stop and show the admin both. If it isn't there (older CLI versions), skip this comparison.",
  );
  return lines.join("\n");
}

export function healthChecks(ctx: PromptContext): string[] {
  return [
    `   - \`curl -s -o /dev/null -w '%{http_code}' ${ctx.web}/api/health\` answers \`200\`.`,
    `   - \`curl -s -o /dev/null -w '%{http_code}' ${ctx.storage}/health\` answers \`200\`.`,
    `   - \`curl -s ${ctx.web}/api/org/profile | jq .services.powersync\` shows the sync address,`,
    ctx.values.sync
      ? `     (Firstline's setting says ${ctx.values.sync}). Then`
      : "     or `null` when offline sync is off. If it is an address,",
    `     \`curl -s -o /dev/null -w '%{http_code}' ${ctx.values.sync ?? "<sync address>"}/probes/liveness\` answers \`200\`.`,
  ];
}

export const DOCS_LINKS = {
  wrong: `${DOCS}/self-hosting/running-your-server/#when-something-is-wrong`,
  updating: `${DOCS}/self-hosting/updating/`,
  checkStops: `${DOCS}/self-hosting/updating/#if-the-check-stops-a-deploy`,
  backups: `${DOCS}/self-hosting/backups/`,
  sync: `${DOCS}/services/offline-sync/`,
};
