// apps/cli/src/running.ts
// "Commands that start a job refuse with exit 5 when a job of the same kind is already running,
// unless --wait is given" (OpenEMR plan, Phase 8 → Idempotency): overlapping cron runs. The
// server doesn't refuse a second job itself, so the CLI looks at the recent jobs first. A job
// waiting for a decision (awaiting_confirmation) doesn't count: it isn't running, and a waiting
// import must not block the next night's export or import. --wait polls (it never steps
// someone else's job) and gives up with exit 5 when that job hasn't moved for 10 minutes, e.g. a
// web page closed in the middle of an export.

import { ExitCode } from "@firstline/shared/cli";
import type { HttpClient } from "./http";
import { JOBS_PATH, type JobLike } from "./jobs";
import { CliError, type CommandContext } from "./output";

const RUNNING = new Set(["queued", "running", "applying"]);
export const WAIT_POLL_MS = 5000;
export const WAIT_STALL_MS = 10 * 60 * 1000;

const KIND_WORDS: Record<string, string> = {
  export_all: "export",
  import_file: "import",
  pull: "pull from OpenEMR",
  send: "send to OpenEMR",
};

async function runningOfKind(api: HttpClient, kind: string): Promise<JobLike | null> {
  const res = await api.request<{ jobs: JobLike[] }>(`${JOBS_PATH}?limit=50`);
  return (res.body?.jobs ?? []).find((j) => j.kind === kind && RUNNING.has(j.status)) ?? null;
}

/** Returns when no job of `kind` is running; else exit 5, or waits with `wait`. */
export async function ensureNoneRunning(ctx: CommandContext, api: HttpClient, kind: string, wait: boolean): Promise<void> {
  const word = KIND_WORDS[kind] ?? kind;
  let other = await runningOfKind(api, kind);
  if (!other) return;
  if (!wait) {
    throw new CliError(
      ExitCode.WrongState,
      `Another ${word} is running (job ${other.id}). Add --wait to wait for it, or follow it with: firstline jobs watch ${other.id}`,
    );
  }
  let watching = other.id;
  let lastSteps = other.steps;
  let movedAt = ctx.rt.now().getTime();
  ctx.out.progress(`Waiting for job ${other.id} (another ${word}) to finish…`);
  while (other) {
    await ctx.rt.sleep(WAIT_POLL_MS, ctx.rt.signal);
    other = await runningOfKind(api, kind);
    if (!other) return;
    const now = ctx.rt.now().getTime();
    if (other.id !== watching || other.steps !== lastSteps) {
      watching = other.id;
      lastSteps = other.steps;
      movedAt = now;
    } else if (now - movedAt >= WAIT_STALL_MS) {
      throw new CliError(
        ExitCode.WrongState,
        `Job ${other.id} hasn't moved for ${Math.round(WAIT_STALL_MS / 60000)} minutes. Continue it with firstline jobs watch ${other.id}, or cancel it.`,
      );
    }
  }
}
