// Docs: https://docs.firstline.care/openemr/command-line/
// apps/cli/src/commands/openemr.ts
// `firstline openemr status | connect | test | sign-in | pull | readiness | send | recipe`
// (OpenEMR plan, Phase 8 → Commands, CD11, CD12), plus `disconnect` and `document-category`
// (opened to command-line keys by Kyle, 2026-12-15). Thin: each calls the connection route the
// Data exchange screen calls, with the same checks and log rows. The OpenEMR sign-in stays in a
// browser: `sign-in` prints the link and waits. Automatic sending is in autoSend.ts. Human output
// never names a patient: record numbers and the route's plain words only.

import { ExitCode, type ExitCodeValue } from "@firstline/shared/cli";
import { closeSync, constants as fsConstants, openSync, readFileSync, writeSync } from "node:fs";
import { openSession, type Session } from "../auth";
import { exitCodeForJob, jobPath, JOBS_PATH, reportLines, settleJob, stepUntilSettled, type JobLike } from "../jobs";
import type { Handler } from "../main";
import { CliError, isAbort, runCommand, type CommandContext } from "../output";
import { CLI_VERSION } from "../version";
import {
  callConnection,
  CONNECTION_PATH,
  needsPerson,
  normalizeFingerprint,
  oneMission,
  patientLabel,
  personHint,
  resolveMission,
  resolvePatients,
  SIGN_IN_PATH,
  splitList,
  statusLines,
  type CertificateFactsLike,
  type ConnectionAnswer,
  type ConnectionViewLike,
  type ReadinessAnswer,
  type ReadinessRowLike,
  type Selection,
  type TestAnswer,
} from "../openemr/support";
import { addressProblem, PLACEHOLDER_ADDRESS, recipeLines, screenSteps, siteAddressOf, type RecipePart } from "../recipe/recipe";
import { setupScript } from "../recipe/setupScript";
import { autoSendLines, autoSendMissionNames, loadAutoSendStatus, type AutoSendStatusLike } from "./autoSend";

/** CD12: `sign-in` waits this long for the browser step. */
export const SIGN_IN_WAIT_MS = 10 * 60 * 1000;
/** Polls of GET /connection (each one is a log row, D19): quick at first, then slower. */
const SIGN_IN_POLL_FAST_MS = 5_000;
const SIGN_IN_POLL_SLOW_MS = 15_000;
const SIGN_IN_FAST_FOR_MS = 2 * 60 * 1000;
/** --wait: how often to look whether the running job of the same kind has finished. */
const BUSY_POLL_MS = 10_000;
const BUSY_STATUSES = new Set(["queued", "running", "applying"]);

// ── Shared ──

async function loadConnection(s: Session): Promise<ConnectionAnswer> {
  return (await callConnection<ConnectionAnswer>(s.api, "GET", CONNECTION_PATH)).body;
}

async function mustBeConnected(s: Session): Promise<ConnectionViewLike> {
  const answer = await loadConnection(s);
  if (!answer.connection) {
    throw new CliError(ExitCode.NotSetUp, "No OpenEMR server is connected.", "Connect first: firstline openemr connect <OpenEMR's address>");
  }
  return answer.connection;
}

/** A job that ended failed: exit 9 when OpenEMR needs a person, with the next step. */
function failedJob(ctx: CommandContext, job: JobLike): ExitCodeValue | null {
  if (job.status !== "failed") return null;
  const message = job.error ?? "The job failed.";
  ctx.out.error(`The job failed: ${message}`);
  if (needsPerson(message)) {
    ctx.out.error(personHint(message));
    return ExitCode.OpenEmrNeedsPerson;
  }
  return ExitCode.Failed;
}

/** Jobs of a kind still moving (not waiting for a decision), newest first. */
async function busyJobs(s: Session, kind: string): Promise<JobLike[]> {
  const res = await s.api.request<{ jobs: JobLike[] }>(`${JOBS_PATH}?${new URLSearchParams({ kind, limit: "20" })}`);
  return (res.body.jobs ?? []).filter((j) => j.kind === kind && BUSY_STATUSES.has(j.status));
}

/** --wait: until no job of this kind is moving. Without --wait: exit 5 naming the running job. */
async function waitForKind(ctx: CommandContext, s: Session, kind: string, what: string): Promise<void> {
  let told = false;
  for (;;) {
    const busy = await busyJobs(s, kind);
    if (!busy.length) return;
    if (ctx.options.wait !== true) {
      throw new CliError(
        ExitCode.WrongState,
        `A ${what} is already running (job ${busy[0].id}).`,
        `Follow it with: firstline jobs watch ${busy[0].id}, or run this again with --wait`,
      );
    }
    if (!told) ctx.out.progress(`Waiting for the running ${what} (job ${busy[0].id}) to finish…`);
    told = true;
    await ctx.rt.sleep(BUSY_POLL_MS, ctx.rt.signal);
  }
}

// ── status ──

async function status(ctx: CommandContext): Promise<ExitCodeValue> {
  const s = await openSession(ctx);
  const answer = await loadConnection(s);
  if (!answer.connection) {
    ctx.out.line("No OpenEMR server is connected.");
    ctx.out.line("Connect one: firstline openemr connect <OpenEMR's address> (see firstline openemr recipe first)");
    return ctx.out.finish(ExitCode.NotSetUp, { data: answer });
  }
  for (const l of statusLines(answer.connection)) ctx.out.line(l);
  for (const n of answer.notes ?? []) ctx.out.line(`  Note        ${n}`);
  // Automatic sending's real state (Kyle, 2026-12-15): the same route as auto-send status.
  let autoSend: AutoSendStatusLike | null = null;
  try {
    autoSend = await loadAutoSendStatus(s);
    for (const l of autoSendLines(autoSend, await autoSendMissionNames(s, autoSend.missionIds))) ctx.out.line(l);
  } catch (err) {
    if (isAbort(err)) throw err;
    ctx.out.line(`Automatic sending  couldn't be read (${err instanceof CliError ? err.message : "unexpected error"})`);
  }
  return ctx.out.finish(ExitCode.Ok, { data: { ...answer, autoSend } });
}

// ── connect ──

function readCaFile(path: string): string {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new CliError(ExitCode.Usage, `Can't read ${path}.`);
  }
  if (!/-----BEGIN CERTIFICATE-----/.test(text)) {
    throw new CliError(ExitCode.Usage, `${path} isn't a PEM certificate (it should start with -----BEGIN CERTIFICATE-----).`);
  }
  return text;
}

function certificateLines(f: CertificateFactsLike): string[] {
  return [
    `  Made out to   ${f.subject}`,
    `  Issued by     ${f.issuer}${f.selfSigned ? " (self-signed)" : ""}`,
    `  Valid         ${day(f.validFrom)} to ${day(f.validTo)}`,
    `  Fingerprint   SHA-256 ${f.fingerprint256}`,
  ];
}
const day = (iso: string) => iso.slice(0, 10);

async function connect(ctx: CommandContext): Promise<ExitCodeValue> {
  const address = ctx.args.address;
  const privateNetwork = ctx.options["private-network"] === true;
  const caFile = typeof ctx.options["ca-file"] === "string" ? ctx.options["ca-file"] : null;
  const trust = ctx.options["trust-certificate"] === true;
  const typedFingerprint = typeof ctx.options.fingerprint === "string" ? ctx.options.fingerprint : null;
  const expected = typedFingerprint ? normalizeFingerprint(typedFingerprint) : null;
  if (typedFingerprint && !expected) {
    throw new CliError(ExitCode.Usage, "--fingerprint takes the SHA-256 fingerprint: 64 hex digits, with or without colons (sha256:AB:CD:…).");
  }
  if (trust && !expected && !ctx.interactive) {
    throw new CliError(
      ExitCode.Usage,
      "--trust-certificate needs a terminal to confirm the fingerprint, or --fingerprint sha256:… to compare it with. A fingerprint is never accepted unseen.",
    );
  }
  const caCertificate = caFile ? readCaFile(caFile) : undefined;

  const s = await openSession(ctx);
  let pinnedCertificate: { fingerprint256: string } | undefined;
  if (trust) {
    const facts = (
      await callConnection<CertificateFactsLike>(s.api, "POST", `${CONNECTION_PATH}/certificate`, { baseUrl: address, privateNetwork })
    ).body;
    ctx.out.progress("OpenEMR's certificate:");
    for (const l of certificateLines(facts)) ctx.out.progress(l);
    if (facts.problem) throw new CliError(ExitCode.Usage, facts.problem);
    if (expected) {
      if (facts.fingerprint256 !== expected) {
        throw new CliError(
          ExitCode.OpenEmrNeedsPerson,
          "OpenEMR's certificate doesn't have the fingerprint given with --fingerprint. Nothing was connected.",
          "Compare the fingerprint with whoever runs OpenEMR, then try again.",
        );
      }
    } else {
      const a = (await ctx.rt.prompt("Trust this certificate for OpenEMR? Compare the fingerprint with whoever runs it. [y/N] "))?.trim().toLowerCase();
      if (a !== "y" && a !== "yes") {
        ctx.out.error("Not trusted; nothing was connected.");
        return ctx.out.finish(ExitCode.Failed, { error: "Not trusted" });
      }
    }
    pinnedCertificate = { fingerprint256: facts.fingerprint256 };
  }

  const body: Record<string, unknown> = { baseUrl: address, privateNetwork };
  if (caCertificate) body.caCertificate = caCertificate;
  if (pinnedCertificate) body.pinnedCertificate = pinnedCertificate;
  let answer: ConnectionAnswer;
  try {
    answer = (await callConnection<ConnectionAnswer>(s.api, "POST", CONNECTION_PATH, body)).body;
  } catch (err) {
    if (err instanceof CliError && err.exitCode === ExitCode.WrongState && /already connected/i.test(err.message)) {
      throw new CliError(err.exitCode, err.message, "Disconnect the current server first: firstline openemr disconnect");
    }
    throw err;
  }
  const c = answer.connection!;
  ctx.out.line(`Connected to ${c.baseUrl}${c.serverVersion ? ` (OpenEMR ${c.serverVersion})` : ""}.`);
  for (const n of answer.notes ?? []) ctx.out.line(`  Note: ${n}`);
  ctx.out.line("");
  ctx.out.line("Next:");
  const site = siteAddressOf(c.baseUrl) ?? c.baseUrl;
  for (const l of screenSteps({ first: 1, connected: true, address: site, clients: { pull: c.pull.clientId, send: c.send.clientId } })) {
    ctx.out.line(`  ${l}`);
  }
  return ctx.out.finish(ExitCode.Ok, { data: answer });
}

// ── test ──

async function test(ctx: CommandContext): Promise<ExitCodeValue> {
  const what = ctx.args.what;
  const s = await openSession(ctx);
  const r = (await callConnection<TestAnswer>(s.api, "POST", `${CONNECTION_PATH}/test`, { what })).body;
  if (r.ok) {
    ctx.out.line(r.message);
    return ctx.out.finish(ExitCode.Ok, { data: r });
  }
  ctx.out.error(r.message);
  if (r.fix) ctx.out.error(`In OpenEMR: ${r.fix}`);
  const person = !!r.fix || needsPerson(r.message);
  if (person && !r.fix) ctx.out.error(personHint(r.message));
  return ctx.out.finish(person ? ExitCode.OpenEmrNeedsPerson : ExitCode.Failed, { data: r, error: r.message });
}

// ── sign-in ──

/** What changes when someone signs in (the refresh token is replaced). */
function signInMark(c: ConnectionViewLike): string {
  return JSON.stringify([c.send.signedIn, c.send.signedInAs, c.send.refreshTokenExpiresAt, c.send.tokenHint]);
}

async function signIn(ctx: CommandContext): Promise<ExitCodeValue> {
  const s = await openSession(ctx);
  const before = await mustBeConnected(s);
  const link = `${s.config.server}${SIGN_IN_PATH}`;
  const show = (t: string) => (ctx.out.json || ctx.out.quiet ? ctx.out.error(t) : ctx.out.line(t));
  if (before.send.signedIn) show(`Signed in now${before.send.signedInAs ? ` as ${before.send.signedInAs}` : ""}; this waits for a new sign-in.`);
  show("Open this link in a browser where you are signed in to Firstline as an admin:");
  show(`  ${link}`);
  show(`It takes you to OpenEMR's sign-in for ${before.baseUrl}; allow every permission asked for.`);
  show('(Or in Firstline: Data exchange → OpenEMR connection → "Sign in to OpenEMR".)');
  ctx.out.progress("Waiting for the sign-in (10 minutes at most; Ctrl-C stops waiting)…");

  const mark = signInMark(before);
  const start = ctx.rt.now().getTime();
  for (;;) {
    const elapsed = ctx.rt.now().getTime() - start;
    if (elapsed >= SIGN_IN_WAIT_MS) break;
    const pause = elapsed < SIGN_IN_FAST_FOR_MS ? SIGN_IN_POLL_FAST_MS : SIGN_IN_POLL_SLOW_MS;
    await ctx.rt.sleep(Math.min(pause, SIGN_IN_WAIT_MS - elapsed), ctx.rt.signal);
    const now = await mustBeConnected(s);
    if (now.send.signedIn && signInMark(now) !== mark) {
      ctx.out.line(`Signed in to OpenEMR${now.send.signedInAs ? ` as ${now.send.signedInAs}` : ""}.`);
      if (!now.send.prescriptions) ctx.out.line("Prescriptions weren't allowed in this sign-in; sign in again and allow them to send prescriptions.");
      ctx.out.line("Next: firstline openemr test send");
      return ctx.out.finish(ExitCode.Ok, { data: { connection: now } });
    }
  }
  throw new CliError(ExitCode.OpenEmrNeedsPerson, "No sign-in within 10 minutes.", "Run firstline openemr sign-in again when you can open the link.");
}

// ── pull ──

async function startPull(ctx: CommandContext, s: Session, missionId: string | null): Promise<JobLike> {
  let told = false;
  for (;;) {
    try {
      const res = await callConnection<{ job: JobLike }>(s.api, "POST", `${CONNECTION_PATH}/pull`, missionId ? { missionId } : {});
      return res.body.job;
    } catch (err) {
      if (!(err instanceof CliError) || err.exitCode !== ExitCode.WrongState || !/already in progress/i.test(err.message)) throw err;
      const pulls = (await s.api.request<{ jobs: JobLike[] }>(`${JOBS_PATH}?${new URLSearchParams({ kind: "pull", limit: "20" })}`)).body.jobs ?? [];
      const other = pulls.find((j) => j.kind === "pull" && (BUSY_STATUSES.has(j.status) || j.status === "awaiting_confirmation"));
      if (other?.status === "awaiting_confirmation") {
        throw new CliError(ExitCode.WrongState, `A pull waits for a decision (job ${other.id}).`, `Decide it in Data exchange, or: firstline jobs watch ${other.id}`);
      }
      if (ctx.options.wait !== true) {
        throw new CliError(err.exitCode, err.message, other ? `Follow it with: firstline jobs watch ${other.id}, or run this again with --wait` : "Run this again with --wait");
      }
      if (!told) ctx.out.progress(`Waiting for the running pull${other ? ` (job ${other.id})` : ""} to finish…`);
      told = true;
      await ctx.rt.sleep(BUSY_POLL_MS, ctx.rt.signal);
    }
  }
}

async function pull(ctx: CommandContext): Promise<ExitCodeValue> {
  const missionTyped = oneMission(ctx.options.mission, "openemr pull");
  const s = await openSession(ctx);
  const mission = missionTyped ? await resolveMission(s.api, missionTyped) : null;
  let job = await startPull(ctx, s, mission?.id ?? null);
  ctx.out.setJob(job.id);

  if (ctx.options["dry-run"] === true) {
    job = await stepUntilSettled(ctx, s.api, job);
    if (job.status === "awaiting_confirmation") {
      ctx.out.progress("Preview:");
      for (const l of reportLines(job)) ctx.out.progress(l);
      job = (await s.api.request<{ job: JobLike }>(jobPath(job.id, "cancel"), { method: "POST", idempotent: true })).body.job;
      ctx.out.line("Dry run: the pull was cancelled; nothing was written.");
      return ctx.out.finish(ExitCode.Ok, { job });
    }
    const failed = failedJob(ctx, job);
    if (failed !== null) return ctx.out.finish(failed, { job });
    for (const l of reportLines(job)) ctx.out.line(l);
    return ctx.out.finish(exitCodeForJob(job), { job });
  }

  const result = await settleJob(ctx, s.api, job, {
    duplicates: ctx.options.duplicates === "new" ? "new" : "ask",
    yes: ctx.options.yes === true,
  });
  const failed = failedJob(ctx, result.job);
  if (failed !== null) return ctx.out.finish(failed, { job: result.job });
  if (result.job.status === "cancelled") ctx.out.error("The pull was cancelled.");
  if (result.exitCode !== ExitCode.NeedsDecision) {
    if (result.job.status === "done") ctx.out.line(`Pulled from OpenEMR${mission ? ` into mission ${mission.name}` : ""}.`);
    for (const l of reportLines(result.job)) ctx.out.line(l);
  }
  return ctx.out.finish(result.exitCode, { job: result.job });
}

// ── readiness and send ──

async function selectionOf(ctx: CommandContext, s: Session, command: string): Promise<{ selection: Selection; label: string }> {
  const missionTyped = oneMission(ctx.options.mission, command);
  if (missionTyped) {
    const m = await resolveMission(s.api, missionTyped);
    return { selection: { missionId: m.id }, label: `mission ${m.name}` };
  }
  const typed = typeof ctx.options.patients === "string" ? splitList(ctx.options.patients) : [];
  const ids = await resolvePatients(s.api, typed);
  return { selection: { patientIds: ids }, label: `${ids.length} patient${ids.length === 1 ? "" : "s"}` };
}

/** The readiness rows without names: the CLI shows record numbers only. */
function withoutNames(r: ReadinessAnswer): ReadinessAnswer {
  return { serverName: r.serverName, rows: r.rows.map(({ name: _name, ...row }) => row) };
}

function readinessLines(r: ReadinessAnswer): string[] {
  const lines: string[] = [];
  for (const row of r.rows) {
    const label = patientLabel(row, row.patientId).padEnd(14);
    if (row.ready) lines.push(`  ${label}ready${row.alreadySent ? " (already in OpenEMR: changes are sent)" : ""}`);
    else lines.push(`  ${label}not ready: ${row.reasons.join("; ")}`);
  }
  const ready = r.rows.filter((x) => x.ready).length;
  lines.push(`${ready} of ${r.rows.length} ready to send to ${r.serverName}.`);
  return lines;
}

async function checkReadiness(ctx: CommandContext, s: Session, selection: Selection): Promise<ReadinessAnswer> {
  return withoutNames((await callConnection<ReadinessAnswer>(s.api, "POST", `${CONNECTION_PATH}/readiness`, selection)).body);
}

async function readiness(ctx: CommandContext): Promise<ExitCodeValue> {
  const s = await openSession(ctx);
  const { selection } = await selectionOf(ctx, s, "openemr readiness");
  const r = await checkReadiness(ctx, s, selection);
  for (const l of readinessLines(r)) ctx.out.line(l);
  const allReady = r.rows.every((x) => x.ready);
  return ctx.out.finish(allReady ? ExitCode.Ok : ExitCode.DoneWithProblems, { data: r });
}

function sendResultLines(job: JobLike, rows: Map<string, ReadinessRowLike>): string[] {
  const lines: string[] = [];
  for (const p of job.report?.send ?? []) {
    const label = patientLabel(rows.get(p.patientId), p.patientId).padEnd(14);
    if (!p.ready) {
      lines.push(`  ${label}not sent: ${p.reasons.join("; ")}`);
      continue;
    }
    const counts = new Map<string, number>();
    for (const i of p.items) counts.set(i.outcome, (counts.get(i.outcome) ?? 0) + 1);
    const parts = [...counts.entries()].map(([k, n]) => `${n} ${k.replace(/_/g, " ")}`);
    lines.push(`  ${label}${parts.join(" · ") || "nothing to send"}`);
    for (const i of p.items) {
      if (["refused", "failed", "changed_there"].includes(i.outcome)) lines.push(`    ${i.kind} ${i.outcome.replace(/_/g, " ")}${i.reason ? `: ${i.reason}` : ""}`);
    }
  }
  for (const n of job.report?.notes ?? []) lines.push(`  Note: ${n}`);
  return lines;
}

async function send(ctx: CommandContext): Promise<ExitCodeValue> {
  const s = await openSession(ctx);
  const { selection, label } = await selectionOf(ctx, s, "openemr send");
  const r = await checkReadiness(ctx, s, selection);
  const rows = new Map(r.rows.map((x) => [x.patientId, x]));
  for (const l of readinessLines(r)) ctx.out.progress(l);
  const ready = r.rows.filter((x) => x.ready).length;
  if (!r.rows.length) {
    ctx.out.line(`Nothing to send: ${label} has no patients.`);
    return ctx.out.finish(ExitCode.Ok, { data: { readiness: r } });
  }
  if (!ready) {
    ctx.out.error("None of these patients can be sent yet; nothing was sent.");
    return ctx.out.finish(ExitCode.DoneWithProblems, { data: { readiness: r } });
  }
  await waitForKind(ctx, s, "send", "send");
  if (ctx.interactive && ctx.options.yes !== true) {
    const overwrite = ctx.options["overwrite-changed"] === true ? ", replacing records changed in OpenEMR" : "";
    const a = (await ctx.rt.prompt(`Send ${ready} patient${ready === 1 ? "" : "s"} to ${r.serverName}${overwrite}? [y/N] `))?.trim().toLowerCase();
    if (a !== "y" && a !== "yes") {
      ctx.out.error("Nothing was sent.");
      return ctx.out.finish(ExitCode.Failed, { data: { readiness: r }, error: "Not confirmed" });
    }
  }
  const started = (
    await callConnection<{ job: JobLike }>(s.api, "POST", `${CONNECTION_PATH}/send`, {
      selection,
      overwrite: ctx.options["overwrite-changed"] === true,
    })
  ).body.job;
  ctx.out.setJob(started.id);
  const job = await stepUntilSettled(ctx, s.api, started);
  const failed = failedJob(ctx, job);
  for (const l of sendResultLines(job, rows)) (failed === null ? ctx.out.line(l) : ctx.out.error(l));
  if (failed !== null) return ctx.out.finish(failed, { job, data: { readiness: r } });
  return ctx.out.finish(exitCodeForJob(job), { job, data: { readiness: r } });
}

// ── recipe ──

/** Writes a new file owner-only; an existing one only with --force (CD10). */
function writeNewFile(path: string, text: string, force: boolean): void {
  const flags = fsConstants.O_WRONLY | fsConstants.O_CREAT | (force ? fsConstants.O_TRUNC : fsConstants.O_EXCL);
  let fd: number;
  try {
    fd = openSync(path, flags, 0o600);
  } catch (err) {
    if ((err as { code?: string }).code === "EEXIST") throw new CliError(ExitCode.Usage, `${path} exists; give --force to replace it.`);
    throw new CliError(ExitCode.Usage, `Can't write ${path}.`);
  }
  try {
    writeSync(fd, text);
  } finally {
    closeSync(fd);
  }
}

async function recipe(ctx: CommandContext): Promise<ExitCodeValue> {
  const typedAddress = typeof ctx.options.address === "string" ? ctx.options.address : null;
  let address: string | null = null;
  if (typedAddress) {
    address = siteAddressOf(typedAddress);
    const problem = address ? addressProblem(address) : "That isn't an http(s) address.";
    if (problem) throw new CliError(ExitCode.Usage, `--address: ${problem}`);
  }

  const s = await openSession(ctx);
  let connection: ConnectionViewLike | null = null;
  try {
    connection = (await loadConnection(s)).connection;
  } catch (err) {
    // Without FHIR_CONNECTION_KEY nothing can be connected, but the recipe is still useful.
    if (isAbort(err) || !(err instanceof CliError) || err.exitCode !== ExitCode.NotSetUp || !address) throw err;
  }
  const connectedAddress = connection ? siteAddressOf(connection.baseUrl) : null;
  if (!address && connectedAddress && !addressProblem(connectedAddress)) address = connectedAddress;
  // The connection's clients belong to its own server; --address can name another one.
  const connected = !!connection && address === connectedAddress;
  const clients = connected && connection ? { pull: connection.pull.clientId, send: connection.send.clientId } : undefined;

  if (ctx.options.script === true) {
    const script = setupScript({
      siteAddress: address ?? "",
      firstlineServer: s.config.server,
      commit: s.handshake.info.commit ?? null,
      cliVersion: CLI_VERSION,
      writtenOn: ctx.rt.now().toISOString().slice(0, 10),
      connected,
      clients,
    });
    const out = typeof ctx.options.out === "string" ? ctx.options.out : null;
    if (out) {
      writeNewFile(out, script, ctx.options.force === true);
      ctx.out.addFile(out);
      ctx.out.line(`Wrote ${out}. Read it, copy it to the OpenEMR host and run it there: sh ${out.replace(/^.*\//, "")}`);
      ctx.out.line("It only shows what it would change until it is run with --apply.");
      return ctx.out.finish(ExitCode.Ok, { data: { address, script: out } });
    }
    if (ctx.out.json) return ctx.out.finish(ExitCode.Ok, { data: { address, script } });
    ctx.io.out(script);
    if (!address) ctx.out.error("No OpenEMR is connected: run the script with --site-address <OpenEMR's address>.");
    return ctx.out.finish(ExitCode.Ok);
  }

  const part: RecipePart = ctx.options.docker === true ? "docker" : ctx.options.sql === true ? "sql" : "all";
  const lines = recipeLines({ address: address ?? PLACEHOLDER_ADDRESS, part, connected, clients, placeholder: !address });
  for (const l of lines) ctx.out.line(l);
  return ctx.out.finish(ExitCode.Ok, { data: { address, part, lines } });
}

// ── document category and disconnect (Kyle, 2026-12-15) ──

async function documentCategory(ctx: CommandContext): Promise<ExitCodeValue> {
  const s = await openSession(ctx);
  const typed = ctx.args.name;
  if (typed === undefined) {
    const c = await mustBeConnected(s);
    ctx.out.line(`Notes are filed in OpenEMR under the document category "${c.documentCategory ?? "—"}".`);
    return ctx.out.finish(ExitCode.Ok, { data: { documentCategory: c.documentCategory ?? null } });
  }
  await mustBeConnected(s);
  const answer = (await callConnection<ConnectionAnswer>(s.api, "PATCH", CONNECTION_PATH, { documentCategory: typed })).body;
  const saved = answer.connection?.documentCategory ?? typed;
  ctx.out.line(`Document category saved: "${saved}".`);
  // The route's last note says the next send checks the category; the others are standing notes.
  const notes = answer.notes ?? [];
  if (notes.length) ctx.out.line(notes[notes.length - 1]);
  return ctx.out.finish(ExitCode.Ok, { data: { documentCategory: saved, notes } });
}

async function disconnect(ctx: CommandContext): Promise<ExitCodeValue> {
  const s = await openSession(ctx);
  const c = await mustBeConnected(s);
  if (ctx.options.yes !== true) {
    if (!ctx.interactive) throw new CliError(ExitCode.Usage, `Disconnecting ${c.baseUrl} needs a confirmation: run it in a terminal, or add --yes.`);
    const a = (
      await ctx.rt.prompt(
        `Disconnect ${c.baseUrl}? Firstline forgets its address, keys and sign-in, and automatic sending stops. Records already sent or pulled stay linked. [y/N] `,
      )
    )
      ?.trim()
      .toLowerCase();
    if (a !== "y" && a !== "yes") {
      ctx.out.error("Nothing was changed.");
      return ctx.out.finish(ExitCode.Failed, { error: "Not confirmed" });
    }
  }
  await callConnection<unknown>(s.api, "DELETE", CONNECTION_PATH);
  ctx.out.line(`Disconnected ${c.baseUrl}. To connect again: firstline openemr connect <OpenEMR's address>`);
  return ctx.out.finish(ExitCode.Ok, { data: { disconnected: c.baseUrl } });
}

export const OPENEMR_HANDLERS: Record<string, Handler> = {
  "openemr status": (parsed, io) => runCommand(parsed, io, status),
  "openemr connect": (parsed, io) => runCommand(parsed, io, connect),
  "openemr test": (parsed, io) => runCommand(parsed, io, test),
  "openemr sign-in": (parsed, io) => runCommand(parsed, io, signIn),
  "openemr pull": (parsed, io) => runCommand(parsed, io, pull),
  "openemr readiness": (parsed, io) => runCommand(parsed, io, readiness),
  "openemr send": (parsed, io) => runCommand(parsed, io, send),
  "openemr recipe": (parsed, io) => runCommand(parsed, io, recipe),
  "openemr document-category": (parsed, io) => runCommand(parsed, io, documentCategory),
  "openemr disconnect": (parsed, io) => runCommand(parsed, io, disconnect),
};
