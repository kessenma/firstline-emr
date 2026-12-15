// apps/cli/src/commands/export.ts
// `firstline export patient <ref>`, `firstline export all` and `firstline jobs download <id>`
// (OpenEMR plan, Phase 8 → Commands, P8-C). Export all makes the same job as the web's Export all
// (optionally narrowed to missions and types), steps it to the end and downloads every file
// through the app (`?stream=1`, never a signed link), into one zip (the default, which the import
// accepts), a folder of NDJSON files, or a zip on stdout. Each file's line count is checked
// against the job's report, so a download cut short fails instead of leaving a short file.
// Output rules (owner-only files, no overwrite without --force, no patient data on a terminal
// without --force): files.ts.

import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { ExitCode, type ExitCodeValue, type ExportAllOptions } from "@firstline/shared/cli";
import { openSession } from "../auth";
import {
  binaryStdout,
  bodyChunks,
  checkTarget,
  countLines,
  outTarget,
  PrivateFile,
  type ExchangeIo,
  type OutTarget,
} from "../files";
import { exitCodeForStatus, messageFrom, type HttpClient } from "../http";
import { exitCodeForJob, jobPath, JOBS_PATH, stepUntilSettled, type JobLike } from "../jobs";
import { missionRefs, resolveMissions } from "../lookup";
import type { Handler } from "../main";
import { CliError, isAbort, runCommand, type CommandContext } from "../output";
import { ensureNoneRunning } from "../running";
import { ZipWriter, type ByteSink } from "../zip";

const DX = "/api/admin/data-exchange";
/** How often a file that arrives with no bytes is asked for. */
const EMPTY_FILE_TRIES = 3;

export interface ExportFileLine {
  resourceType: string;
  lines: number;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function cwdOf(ctx: CommandContext): string {
  return (ctx.io as ExchangeIo).cwd ?? process.cwd();
}

function localDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function defaultExportName(now: Date): string {
  return `firstline-export-${localDate(now)}.zip`;
}

/** `--types Patient,Condition` → ["Patient", "Condition"]; the server checks the names. */
export function parseTypes(value: unknown): string[] | undefined {
  if (typeof value !== "string") return undefined;
  const types = value.split(",").map((t) => t.trim());
  if (types.some((t) => !/^[A-Za-z]{1,64}$/.test(t))) {
    throw new CliError(ExitCode.Usage, "--types takes FHIR resource types separated by commas, e.g. Patient,Condition.");
  }
  return [...new Set(types)];
}

/** A route answer that isn't 2xx, read raw (files, Bundles), as the CLI's error. */
async function ensureOk(res: Response): Promise<void> {
  if (res.status >= 200 && res.status < 300) return;
  const body = await res.text().catch(() => "");
  if (res.status >= 300 && res.status < 400) {
    throw new CliError(ExitCode.Failed, "This server doesn't stream export files to the command line yet; update it, or download the files in Data exchange.");
  }
  throw new CliError(exitCodeForStatus(res.status), messageFrom(res.status, body));
}

/** A body read that breaks (a deploy, a dropped connection) becomes exit 8 with how to resume. */
async function* guarded(chunks: AsyncIterable<Uint8Array>, what: string, resume: string): AsyncIterable<Uint8Array> {
  try {
    yield* chunks;
  } catch (err) {
    if (isAbort(err) || err instanceof CliError) throw err;
    throw new CliError(ExitCode.Unreachable, `The download of ${what} broke before the end.`, resume);
  }
}

/** Errors writing the output (a full disk, no permission): exit 1, nothing left behind. */
function writeError(err: unknown, where: string): unknown {
  if (isAbort(err) || err instanceof CliError) return err;
  const code = (err as { code?: unknown } | null)?.code;
  return new CliError(ExitCode.Failed, `Couldn't write ${where}${typeof code === "string" ? ` (${code})` : ""}; nothing was left behind.`);
}

export function exportFilesOf(job: JobLike): ExportFileLine[] {
  return (job.report?.files ?? []).map((f) => ({ resourceType: f.resourceType, lines: f.lines }));
}

const fileName = (f: ExportFileLine) => `${f.resourceType}.ndjson`;

/** Downloads every file of a finished export into the target. Returns the files with their lines. */
async function downloadExport(ctx: CommandContext, api: HttpClient, job: JobLike, target: OutTarget, force: boolean): Promise<ExportFileLine[]> {
  const files = exportFilesOf(job);
  const resume = `Download the files again with: firstline jobs download ${job.id}`;

  const open = async (f: ExportFileLine) => {
    // A file with lines that arrives with no bytes at all is asked for again (seen once against a
    // dev server: 200 with an empty body). Nothing of it is written yet, so a retry is clean. A
    // file cut short later in its body still fails the line check below.
    for (let attempt = 1; ; attempt++) {
      const res = await api.send(`${jobPath(job.id, `files/${encodeURIComponent(f.resourceType)}`)}?stream=1`);
      await ensureOk(res);
      const it = guarded(bodyChunks(res.body), f.resourceType, resume)[Symbol.asyncIterator]();
      const first = await it.next();
      if (first.done && f.lines > 0 && attempt < EMPTY_FILE_TRIES) {
        ctx.out.progress(`${f.resourceType} arrived empty; asking again.`);
        await ctx.rt.sleep(1000 * attempt, ctx.rt.signal);
        continue;
      }
      async function* rest(): AsyncIterable<Uint8Array> {
        if (first.done) return;
        yield first.value;
        for (let n = await it.next(); !n.done; n = await it.next()) yield n.value;
      }
      return countLines(rest());
    }
  };
  const verify = (f: ExportFileLine, got: number) => {
    if (got !== f.lines) {
      throw new CliError(ExitCode.Failed, `${f.resourceType}: ${got} lines arrived, ${f.lines} expected; the download was cut short.`, resume);
    }
  };

  if (target.kind === "dir") {
    try {
      await mkdir(target.path, { recursive: true, mode: 0o700 });
    } catch (err) {
      throw writeError(err, target.path);
    }
    for (const f of files) {
      const path = join(target.path, fileName(f));
      let out: PrivateFile | null = null;
      try {
        out = await PrivateFile.create(path);
        const counter = await open(f);
        for await (const c of counter.chunks) await out.sink.write(c);
        verify(f, counter.lines());
        await out.commit({ force });
      } catch (err) {
        await out?.discard();
        throw writeError(err, path);
      }
      ctx.out.addFile(path);
    }
    return files;
  }

  let out: PrivateFile | null = null;
  try {
    if (target.kind === "file") out = await PrivateFile.create(target.path);
    const sink: ByteSink = out ? out.sink : binaryStdout(ctx.io);
    const zip = new ZipWriter(sink, { now: ctx.rt.now() });
    for (const f of files) {
      const counter = await open(f);
      await zip.addFile(fileName(f), counter.chunks);
      verify(f, counter.lines());
    }
    await zip.finish();
    await out?.commit({ force });
  } catch (err) {
    await out?.discard();
    throw writeError(err, target.kind === "file" ? target.path : "stdout");
  }
  ctx.out.addFile(target.kind === "file" ? target.path : "-");
  return files;
}

/** After the job: refuse what it can't write, download, print what was written. */
async function deliver(ctx: CommandContext, api: HttpClient, job: JobLike, target: OutTarget, force: boolean): Promise<ExitCodeValue> {
  if (job.status !== "done") {
    ctx.out.error(job.status === "failed" ? `The export failed${job.error ? `: ${job.error}` : "."}` : `The export stopped (${job.status}).`);
    return ctx.out.finish(exitCodeForJob(job), { job });
  }
  const names = exportFilesOf(job).map(fileName);
  checkTarget(target, { force, json: ctx.out.json, stdout: binaryStdout(ctx.io), names });
  let files: ExportFileLine[];
  try {
    files = await downloadExport(ctx, api, job, target, force);
  } catch (err) {
    if (!isAbort(err)) throw err;
    // The export itself is finished; only the download stopped.
    ctx.out.error(`Stopped before the download finished. Download the files with: firstline jobs download ${job.id}`);
    return ctx.out.finish(ExitCode.Interrupted, { job, error: "Interrupted" });
  }
  // With the zip on stdout, the summary goes to stderr.
  const say = (l: string) => (target.kind === "stdout" ? ctx.out.progress(l) : ctx.out.line(l));
  const where = target.kind === "stdout" ? "stdout" : target.path;
  say(`Wrote ${where}: ${files.length} file${files.length === 1 ? "" : "s"}${target.kind === "dir" ? "" : " in a zip"}.`);
  for (const f of files) say(`  ${f.resourceType.padEnd(24)}${f.lines} line${f.lines === 1 ? "" : "s"}`);
  return ctx.out.finish(ExitCode.Ok, { job, data: { files } });
}

async function exportAll(ctx: CommandContext): Promise<ExitCodeValue> {
  const force = ctx.options.force === true;
  const target = outTarget(text(ctx.options.out), defaultExportName(ctx.rt.now()), { cwd: cwdOf(ctx) });
  // Before anything starts: an existing file, a terminal, --json with stdout.
  checkTarget(target, { force, json: ctx.out.json, stdout: binaryStdout(ctx.io) });
  const types = parseTypes(ctx.options.types);
  const s = await openSession(ctx);
  const missions = await resolveMissions(s.api, missionRefs(ctx.options.mission));
  await ensureNoneRunning(ctx, s.api, "export_all", ctx.options.wait === true);

  const body: { kind: "export_all" } & ExportAllOptions = { kind: "export_all" };
  if (missions.length) body.missionIds = missions.map((m) => m.id);
  if (types) body.types = types;
  const created = (await s.api.request<{ job: JobLike }>(JOBS_PATH, { method: "POST", json: body })).body.job;
  ctx.out.setJob(created.id);
  const job = await stepUntilSettled(ctx, s.api, created);
  return deliver(ctx, s.api, job, target, force);
}

async function download(ctx: CommandContext): Promise<ExitCodeValue> {
  const force = ctx.options.force === true;
  const target = outTarget(text(ctx.options.out), defaultExportName(ctx.rt.now()), { cwd: cwdOf(ctx) });
  checkTarget(target, { force, json: ctx.out.json, stdout: binaryStdout(ctx.io) });
  const s = await openSession(ctx);
  const job = (await s.api.request<{ job: JobLike }>(jobPath(ctx.args.job))).body.job;
  ctx.out.setJob(job.id);
  if (job.kind !== "export_all") {
    throw new CliError(ExitCode.Usage, `Only an export has files to download; job ${job.id} is ${job.kind}.`);
  }
  if (job.status === "queued" || job.status === "running") {
    throw new CliError(ExitCode.WrongState, `The export hasn't finished (${job.status}). Follow it with: firstline jobs watch ${job.id}`);
  }
  return deliver(ctx, s.api, job, target, force);
}

/** The file name the server gives (Content-Disposition), kept to safe characters. */
export function attachmentName(header: string | null): string | null {
  const m = /filename="?([^";]+)"?/i.exec(header ?? "");
  const name = m?.[1]?.trim();
  return name && /^[A-Za-z0-9._-]{1,120}$/.test(name) && !name.startsWith(".") ? name : null;
}

async function exportPatient(ctx: CommandContext): Promise<ExitCodeValue> {
  const force = ctx.options.force === true;
  const given = text(ctx.options.out);
  const stdout = binaryStdout(ctx.io);
  let target: OutTarget | null = given ? outTarget(given, "", { cwd: cwdOf(ctx), folders: false }) : null;
  if (target) checkTarget(target, { force, json: ctx.out.json, stdout });

  const ref = ctx.args.patient;
  const s = await openSession(ctx);
  const res = await s.api.send(`${DX}/patients/${encodeURIComponent(ref)}/bundle`);
  await ensureOk(res);
  if (!target) {
    const name = attachmentName(res.headers.get("content-disposition")) ?? "firstline-patient-fhir.json";
    target = { kind: "file", path: join(cwdOf(ctx), name) };
    try {
      checkTarget(target, { force, json: ctx.out.json, stdout });
    } catch (err) {
      await res.body?.cancel();
      throw err;
    }
  }

  const resume = "Run the command again.";
  const counter = countLines(guarded(bodyChunks(res.body), "the Bundle", resume));
  let out: PrivateFile | null = null;
  try {
    if (target.kind === "file") out = await PrivateFile.create(target.path);
    const sink: ByteSink = out ? out.sink : stdout;
    for await (const c of counter.chunks) await sink.write(c);
    await out?.commit({ force });
  } catch (err) {
    await out?.discard();
    throw writeError(err, target.kind === "file" ? target.path : "stdout");
  }
  const where = target.kind === "file" ? target.path : "-";
  ctx.out.addFile(where);
  if (target.kind === "file") ctx.out.line(`Wrote ${target.path} (${counter.bytes()} bytes, one FHIR Bundle).`);
  else ctx.out.progress(`Wrote one FHIR Bundle to stdout (${counter.bytes()} bytes).`);
  return ctx.out.finish(ExitCode.Ok, { data: { file: where, bytes: counter.bytes() } });
}

export const EXPORT_HANDLERS: Record<string, Handler> = {
  "export patient": (parsed, io) => runCommand(parsed, io, exportPatient),
  "export all": (parsed, io) => runCommand(parsed, io, exportAll),
  "jobs download": (parsed, io) => runCommand(parsed, io, download),
};
