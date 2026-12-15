// apps/cli/src/commands/import.ts
// `firstline import <file>` and `firstline import undo <job>` (OpenEMR plan, Phase 8 → Commands,
// CD8, CD16, P8-C). The file is checked here first (exists, a kind the import reads, 200 MB at
// most), uploaded as the web's Import does, and stepped through the core's loop (jobs.ts): the
// preview is printed, possible duplicates are asked one by one on a terminal, added as new with
// `--duplicates new`, or handed to the admins (exit 10) when nobody can be asked. Nothing merges
// without a person choosing. `--dry-run` stops at the preview and cancels the job, which deletes
// the uploaded file. A job never prints patient content: the preview and report are counts and
// the same initials-and-birth-year labels the web shows.

import { readFileSync, statSync } from "node:fs";
import { basename, resolve } from "node:path";
import { ExitCode, type ExitCodeValue } from "@firstline/shared/cli";
import { openSession } from "../auth";
import type { ExchangeIo } from "../files";
import { jobLines, jobPath, JOBS_PATH, reportLines, settleJob, stepUntilSettled, type JobLike } from "../jobs";
import { missionRefs, resolveMissions } from "../lookup";
import type { Handler } from "../main";
import { CliError, runCommand, type CommandContext } from "../output";
import { ensureNoneRunning } from "../running";

/** IMPORT_LIMITS.maxFileBytes in apps/web/lib/fhir/jobs/api.ts (the server checks it too). */
export const MAX_IMPORT_BYTES = 200 * 1024 * 1024;
/** What the import reads (lib/fhir/jobs/files.ts → uploadExtension). */
const IMPORT_FILE = /\.(json|ndjson|gz|zip)$/i;

function cwdOf(ctx: CommandContext): string {
  return (ctx.io as ExchangeIo).cwd ?? process.cwd();
}

function sizeText(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** The upload, checked before anything is sent (exit 2). */
export function checkImportFile(path: string): { size: number; name: string } {
  let st;
  try {
    st = statSync(path);
  } catch {
    throw new CliError(ExitCode.Usage, `There is no file ${path}.`);
  }
  if (!st.isFile()) throw new CliError(ExitCode.Usage, `${path} isn't a file.`);
  const name = basename(path);
  if (!IMPORT_FILE.test(name)) {
    throw new CliError(ExitCode.Usage, `${name}: the import reads .json, .ndjson, .ndjson.gz and .zip files.`);
  }
  if (st.size > MAX_IMPORT_BYTES) {
    throw new CliError(ExitCode.Usage, `${name} is ${sizeText(st.size)}; the import takes ${MAX_IMPORT_BYTES / (1024 * 1024)} MB at most.`);
  }
  return { size: st.size, name };
}

function failedLine(ctx: CommandContext, job: JobLike): void {
  if (job.status === "failed") ctx.out.error(`The import failed${job.error ? `: ${job.error}` : "."}`);
  else if (job.status === "cancelled") ctx.out.error("The import was cancelled.");
}

async function importFile(ctx: CommandContext): Promise<ExitCodeValue> {
  const path = resolve(cwdOf(ctx), ctx.args.file);
  const file = checkImportFile(path);
  const refs = missionRefs(ctx.options.mission);
  if (refs.length > 1) throw new CliError(ExitCode.Usage, "An import puts its new patients in one mission: give --mission once.");
  const opts = { duplicates: ctx.options.duplicates === "new" ? ("new" as const) : ("ask" as const), yes: ctx.options.yes === true };

  const s = await openSession(ctx);
  const [mission] = await resolveMissions(s.api, refs);
  await ensureNoneRunning(ctx, s.api, "import_file", ctx.options.wait === true);

  const form = new FormData();
  form.append("kind", "import_file");
  form.append("file", new Blob([readFileSync(path)]), file.name);
  if (mission) form.append("missionId", mission.id);
  ctx.out.progress(`Uploading ${file.name} (${sizeText(file.size)})…`);
  const created = (await s.api.request<{ job: JobLike }>(JOBS_PATH, { method: "POST", multipart: form })).body.job;
  ctx.out.setJob(created.id);

  if (ctx.options["dry-run"] === true) {
    const planned = await stepUntilSettled(ctx, s.api, created);
    if (planned.status !== "awaiting_confirmation") {
      failedLine(ctx, planned);
      return ctx.out.finish(ExitCode.Failed, { job: planned });
    }
    ctx.out.line("Preview (dry run):");
    for (const l of reportLines(planned)) ctx.out.line(l);
    const cancelled = (await s.api.request<{ job: JobLike }>(jobPath(planned.id, "cancel"), { method: "POST", idempotent: true })).body.job;
    ctx.out.line("Dry run: nothing was imported. The job was cancelled and the uploaded file deleted.");
    return ctx.out.finish(ExitCode.Ok, {
      job: { ...cancelled, report: cancelled.report ?? planned.report },
      data: { dryRun: true, cancelled: true },
    });
  }

  const result = await settleJob(ctx, s.api, created, opts);
  if (result.exitCode === ExitCode.NeedsDecision) return ctx.out.finish(result.exitCode, { job: result.job });
  failedLine(ctx, result.job);
  for (const l of jobLines(result.job)) ctx.out.line(l);
  if (result.job.status === "done") ctx.out.line(`To undo this import: firstline import undo ${result.job.id}`);
  return ctx.out.finish(result.exitCode, { job: result.job });
}

function countsLine(counts: Record<string, number> | undefined): string {
  return Object.entries(counts ?? {})
    .map(([k, v]) => `${k} ${v}`)
    .join(" · ");
}

async function undo(ctx: CommandContext): Promise<ExitCodeValue> {
  const id = ctx.args.job;
  if (ctx.options.yes !== true) {
    if (!ctx.interactive) {
      throw new CliError(ExitCode.Usage, "Undo removes what the import added. Without a terminal to ask on, add --yes.");
    }
    const a = (await ctx.rt.prompt(`Undo job ${id}? It removes the patients and records that import added. [y/N] `))?.trim().toLowerCase();
    if (a !== "y" && a !== "yes") {
      ctx.out.error("Not undone; the import is as it was.");
      return ctx.out.finish(ExitCode.Failed, { error: "Not undone" });
    }
  }
  const s = await openSession(ctx);
  ctx.out.setJob(id);
  const job = (await s.api.request<{ job: JobLike }>(jobPath(id, "undo"), { method: "POST" })).body.job;
  for (const l of jobLines(job)) ctx.out.line(l);
  const u = job.report?.undo as { removed?: Record<string, number>; kept?: Array<{ message: string; count: number }> } | undefined;
  if (u?.removed) ctx.out.line(`  Removed   ${countsLine(u.removed) || "nothing"}`);
  for (const k of u?.kept ?? []) ctx.out.line(`  Kept      ${k.count} · ${k.message}`);
  return ctx.out.finish(ExitCode.Ok, { job });
}

export const IMPORT_HANDLERS: Record<string, Handler> = {
  import: (parsed, io) => runCommand(parsed, io, importFile),
  "import undo": (parsed, io) => runCommand(parsed, io, undo),
};
