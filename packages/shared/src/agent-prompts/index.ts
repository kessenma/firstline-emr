// packages/shared/src/agent-prompts/index.ts
//
// Prompts an admin hands to their own AI agent so it does Coolify work through the
// Coolify CLI (docs/features/agent-setup/plan.md). One source for both copies:
// firstline.care publishes the general version (no values: the agent asks the
// admin), and Admin → Server Setup copies a version with the server's values
// filled in from env (agentPromptValues). No prompt ever carries a secret.

import { checkPrompt, syncPrompt, updatePrompt } from "./prompts";
import { promptContext, type PromptContext } from "./sections";
import { AGENT_TASKS, agentTask, type AgentTask, type AgentTaskId } from "./tasks";
import type { AgentPromptValues } from "./values";

export * from "./tasks";
export * from "./values";

const BUILDERS: Record<AgentTaskId, (ctx: PromptContext) => string> = {
  check: checkPrompt,
  sync: syncPrompt,
  update: updatePrompt,
};

/**
 * The prompt for a task, as markdown. Without values: the general version, which asks the admin
 * for the resource UUID and the addresses. With values: those that are known are stated, the
 * rest are asked for.
 */
export function agentPrompt(task: AgentTaskId, values?: AgentPromptValues | null): string {
  const t = agentTask(task);
  if (!t) throw new Error(`Unknown agent task: ${task}`);
  return BUILDERS[t.id](promptContext(t, values ?? null));
}

/** Why the in-app card offers no filled prompt for a task. */
export type AgentTaskBlock = "no-resource" | "no-address" | "sync-on";

export type AgentPromptEntry = Pick<AgentTask, "id" | "title" | "summary" | "version"> &
  ({ available: true; markdown: string } | { available: false; reason: AgentTaskBlock });

/** What a server's card shows for a task, before building the prompt. */
export function agentTaskBlock(task: AgentTaskId, values: AgentPromptValues): AgentTaskBlock | null {
  if (!values.resourceUuid) return "no-resource";
  if (!values.web) return "no-address";
  if (task === "sync" && values.sync) return "sync-on";
  return null;
}

/** Every task with this server's filled prompt, or why there is none. */
export function agentPromptsFor(values: AgentPromptValues): AgentPromptEntry[] {
  return AGENT_TASKS.map((t) => {
    const base = { id: t.id, title: t.title, summary: t.summary, version: t.version };
    const reason = agentTaskBlock(t.id, values);
    return reason
      ? { ...base, available: false as const, reason }
      : { ...base, available: true as const, markdown: agentPrompt(t.id, values) };
  });
}
