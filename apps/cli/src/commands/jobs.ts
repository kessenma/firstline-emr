// apps/cli/src/commands/jobs.ts
// `firstline jobs`, `jobs show <id>`, `jobs watch <id>` and `jobs cancel <id>` (OpenEMR plan,
// Phase 8 → Commands).

import { ExitCode, type ExitCodeValue } from "@firstline/shared/cli";
import { openSession } from "../auth";
import { exitCodeForJob, jobLines, jobPath, jobRow, JOBS_PATH, settleJob, type JobLike } from "../jobs";
import type { Handler } from "../main";
import { CliError, runCommand, type CommandContext } from "../output";

async function list(ctx: CommandContext): Promise<ExitCodeValue> {
  const limitText = typeof ctx.options.limit === "string" ? ctx.options.limit : "20";
  const limit = Number(limitText);
  if (!/^\d+$/.test(limitText) || limit < 1) throw new CliError(ExitCode.Usage, "--limit takes a whole number, 1 or more.");
  const kind = typeof ctx.options.kind === "string" ? ctx.options.kind : null;
  const s = await openSession(ctx);
  const query = new URLSearchParams({ limit: String(limit) });
  if (kind) query.set("kind", kind);
  const res = await s.api.request<{ jobs: JobLike[] }>(`${JOBS_PATH}?${query}`);
  // The list route filters by ?kind= (P8-E on); older servers ignore it, so filter here as well.
  const jobs = (res.body.jobs ?? []).filter((j) => !kind || j.kind === kind).slice(0, limit);
  if (!jobs.length) ctx.out.line("No jobs.");
  for (const j of jobs) ctx.out.line(jobRow(j));
  return ctx.out.finish(ExitCode.Ok, { jobs });
}

async function getJob(ctx: CommandContext, id: string) {
  const s = await openSession(ctx);
  const job = (await s.api.request<{ job: JobLike }>(jobPath(id))).body.job;
  return { s, job };
}

async function show(ctx: CommandContext): Promise<ExitCodeValue> {
  const { job } = await getJob(ctx, ctx.args.job);
  for (const l of jobLines(job)) ctx.out.line(l);
  return ctx.out.finish(ExitCode.Ok, { job });
}

async function watch(ctx: CommandContext): Promise<ExitCodeValue> {
  ctx.out.setJob(ctx.args.job);
  const { s, job } = await getJob(ctx, ctx.args.job);
  if (job.kind === "api_export") {
    throw new CliError(ExitCode.WrongState, "This is a FHIR API client's export: it moves when that client asks for its status, not from here.");
  }
  const result = await settleJob(ctx, s.api, job, {
    duplicates: ctx.options.duplicates === "new" ? "new" : "ask",
    yes: ctx.options.yes === true,
  });
  if (result.job.status === "failed") ctx.out.error(`The job failed${result.job.error ? `: ${result.job.error}` : "."}`);
  if (result.job.status === "cancelled") ctx.out.error("The job was cancelled.");
  if (result.exitCode !== ExitCode.NeedsDecision) for (const l of jobLines(result.job)) ctx.out.line(l);
  return ctx.out.finish(result.exitCode ?? exitCodeForJob(result.job), { job: result.job });
}

/** `jobs cancel <id>`: asks first on a terminal; without one, --yes is needed (as import undo). */
async function cancel(ctx: CommandContext): Promise<ExitCodeValue> {
  const id = ctx.args.job;
  if (ctx.options.yes !== true) {
    if (!ctx.interactive) {
      throw new CliError(ExitCode.Usage, "Cancelling stops the job for good. Without a terminal to ask on, add --yes.");
    }
    const a = (await ctx.rt.prompt(`Cancel job ${id}? [y/N] `))?.trim().toLowerCase();
    if (a !== "y" && a !== "yes") {
      ctx.out.error("Not cancelled; the job is as it was.");
      return ctx.out.finish(ExitCode.Failed, { error: "Not cancelled" });
    }
  }
  const s = await openSession(ctx);
  ctx.out.setJob(id);
  // A 409 (the job can't be cancelled now) becomes exit 5 in the HTTP client.
  const job = (await s.api.request<{ job: JobLike }>(jobPath(id, "cancel"), { method: "POST", idempotent: true })).body.job;
  for (const l of jobLines(job)) ctx.out.line(l);
  return ctx.out.finish(ExitCode.Ok, { job });
}

export const JOB_HANDLERS: Record<string, Handler> = {
  jobs: (parsed, io) => runCommand(parsed, io, list),
  "jobs show": (parsed, io) => runCommand(parsed, io, show),
  "jobs watch": (parsed, io) => runCommand(parsed, io, watch),
  "jobs cancel": (parsed, io) => runCommand(parsed, io, cancel),
};
