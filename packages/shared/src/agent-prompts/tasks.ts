// packages/shared/src/agent-prompts/tasks.ts
//
// The tasks an admin can hand to an AI agent (docs/features/agent-setup/plan.md, D3).
// Each needs no secret: tasks that do stay by hand in Coolify.

export type AgentTaskId = "check" | "sync" | "update";

/** Values a task's prompt uses. When one is unknown, the prompt asks the admin for it. */
export type AgentValueKey = "resourceUuid" | "web" | "storage" | "sync";

export interface AgentTask {
  id: AgentTaskId;
  /** Short name, as in the Server Setup card and on firstline.care. */
  title: string;
  /** One line on what it does. */
  summary: string;
  /** Prompt version, printed at the top of the prompt. */
  version: string;
  /** False when the task only reads. */
  changes: boolean;
  needs: readonly AgentValueKey[];
}

/** The Coolify CLI version the prompts' commands were checked against. */
export const AGENT_PROMPT_CLI_VERSION = "1.11.0";

/** Where the general prompts live (apps/site, /install/agent/). */
export const AGENT_PROMPTS_PAGE = "https://firstline.care/install/agent/";

/** The docs page on setting up the CLI and a token, and the risks (apps/docs). */
export const AGENT_DOCS_PAGE = "https://docs.firstline.care/self-hosting/ai-agent/";

export const AGENT_TASKS: readonly AgentTask[] = [
  {
    id: "check",
    title: "Check the server",
    summary: "Looks at the resource, its recent deploys, health checks and DNS. Changes nothing: a good first try.",
    version: "1.0",
    changes: false,
    needs: ["resourceUuid", "web", "storage", "sync"],
  },
  {
    id: "sync",
    title: "Turn on offline sync",
    summary: "Gives the sync service an address, sets PUBLIC_POWERSYNC_URL and redeploys, so the iPhone app works offline.",
    version: "1.0",
    changes: true,
    needs: ["resourceUuid", "web", "storage"],
  },
  {
    id: "update",
    title: "Update Firstline",
    summary: "Redeploys to bring in the newest version, after you confirm a backup, then checks the server.",
    version: "1.0",
    changes: true,
    needs: ["resourceUuid", "web", "storage", "sync"],
  },
];

export function agentTask(id: string): AgentTask | null {
  return AGENT_TASKS.find((t) => t.id === id) ?? null;
}
