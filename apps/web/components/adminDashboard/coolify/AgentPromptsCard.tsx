// components/adminDashboard/coolify/AgentPromptsCard.tsx
//
// Server Setup → AI agent: prompts the admin hands to their own AI agent, which then does the
// Coolify work through the Coolify CLI (docs/features/agent-setup/plan.md). Each prompt has this
// server's values filled in by /api/admin/GET/agent-prompts. Firstline holds no Coolify token.
"use client";
import { useState } from "react";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { Check, ClipboardCopy, ExternalLink, Eye, EyeOff } from "lucide-react";
import type { AgentPromptEntry, AgentTaskBlock } from "@firstline/shared/agent-prompts";
import { Button } from "@/components/ui/button";

interface AgentPromptsResponse {
  prompts: AgentPromptEntry[];
  page: string;
}

function useAgentPrompts() {
  const { data: session, status } = useSession();
  const token = (session?.user as { token?: string } | undefined)?.token;
  return useQuery({
    queryKey: ["agentPrompts"],
    queryFn: async () =>
      (
        await axios.get<AgentPromptsResponse>("/api/admin/GET/agent-prompts", {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        })
      ).data,
    enabled: status === "authenticated",
    staleTime: 5 * 60 * 1000,
  });
}

function BlockedReason({ reason, page }: { reason: AgentTaskBlock; page: string }) {
  if (reason === "sync-on") return <span>Offline sync is on.</span>;
  return (
    <span>
      {reason === "no-resource" ? (
        <>
          Add <code className="rounded bg-muted px-1 text-xs">FIRSTLINE_COOLIFY_RESOURCE_PATH</code> in Coolify, or copy
          the general prompt from{" "}
        </>
      ) : (
        <>
          <code className="rounded bg-muted px-1 text-xs">PUBLIC_URL</code> isn&apos;t a public address, so there is
          nothing to fill in. Copy the general prompt from{" "}
        </>
      )}
      <a href={page} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
        firstline.care
      </a>
      .
    </span>
  );
}

function PromptRow({ entry, page }: { entry: AgentPromptEntry; page: string }) {
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);

  const copy = async () => {
    if (!entry.available) return;
    try {
      await navigator.clipboard.writeText(entry.markdown);
      setError(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError(true);
      setOpen(true);
    }
  };

  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="font-medium text-foreground">{entry.title}</span>
          <span className="text-sm text-muted-foreground">{entry.summary}</span>
        </div>
        {entry.available && (
          <div className="flex flex-shrink-0 gap-2">
            <Button intent="primary" size="sm" onClick={copy} aria-label={`Copy prompt: ${entry.title}`}>
              {copied ? <Check className="mr-1 h-3.5 w-3.5" /> : <ClipboardCopy className="mr-1 h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy prompt"}
            </Button>
            <Button intent="outline" size="sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
              {open ? <EyeOff className="mr-1 h-3.5 w-3.5" /> : <Eye className="mr-1 h-3.5 w-3.5" />}
              {open ? "Hide" : "View"}
            </Button>
          </div>
        )}
      </div>
      {!entry.available && (
        <p className="text-sm text-muted-foreground">
          <BlockedReason reason={entry.reason} page={page} />
        </p>
      )}
      {error && <p className="text-sm text-red-600 dark:text-red-400">Couldn&apos;t copy. Select the text below instead.</p>}
      {entry.available && open && (
        <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-muted/50 p-3 text-xs leading-relaxed text-foreground">
          {entry.markdown}
        </pre>
      )}
    </li>
  );
}

export default function AgentPromptsCard() {
  const { data, isLoading, error } = useAgentPrompts();
  if (isLoading) return null;

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border p-4" aria-labelledby="agent-prompts-title">
      <div className="flex flex-col gap-1">
        <h3 id="agent-prompts-title" className="font-semibold text-foreground">
          AI agent
        </h3>
        <p className="text-sm text-muted-foreground">
          If you use an AI agent that runs commands on your computer, such as Claude Code or Codex, it can do these
          tasks through the Coolify CLI. Each prompt has this server&apos;s values filled in. Read it, then paste it to
          your agent; it asks before each change.
        </p>
        <p className="text-sm text-muted-foreground">
          The agent needs a Coolify API token with only <code className="rounded bg-muted px-1 text-xs">read</code>,{" "}
          <code className="rounded bg-muted px-1 text-xs">write</code> and{" "}
          <code className="rounded bg-muted px-1 text-xs">deploy</code>, added on your computer by you. It reaches every
          resource in your Coolify team.{" "}
          <a
            href={`${data?.page ?? "https://firstline.care/install/agent/"}#setup`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 underline underline-offset-4"
          >
            How to set it up <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </p>
      </div>

      {error || !data ? (
        <p className="text-sm text-red-600 dark:text-red-400">Couldn&apos;t load the prompts.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {data.prompts.map((entry) => (
            <PromptRow key={entry.id} entry={entry} page={data.page} />
          ))}
        </ul>
      )}
    </section>
  );
}
