// apps/cli/src/commands/autoSend.ts
// `firstline openemr auto-send status | on | missions <mission>... | off` (Kyle, 2026-12-15:
// opened to command-line keys with the openemr scope). Thin: GET and PUT
// /api/admin/data-exchange/auto-send and POST …/auto-send/start, the routes the Automatic sending
// card calls, with the same checks and log rows. Turning on or adding patients asks first and
// names the server, as the card's confirm does (--yes skips it; without a terminal --yes is
// needed). Pausing, retrying and the queue lists stay in the web's card. No patient names.

import { ExitCode, type ExitCodeValue } from "@firstline/shared/cli";
import { openSession, type Session } from "../auth";
import type { Handler } from "../main";
import { CliError, runCommand, type CommandContext } from "../output";
import { callConnection, resolveMission, when } from "../openemr/support";

export const AUTO_SEND_PATH = "/api/admin/data-exchange/auto-send";

// ── Shapes (apps/web/lib/fhir/autosend/api.ts; the CLI can't import apps/web) ──

export type AutoSendModeLike = "off" | "all" | "missions";

export interface AutoSendStatusLike {
  connected: boolean;
  signedIn: boolean;
  serverName: string | null;
  mode: AutoSendModeLike;
  missionIds: string[];
  state: "off" | "not_signed_in" | "paused" | "backing_off" | "on";
  pausedReason: string | null;
  retryAt: string | null;
  counts: Record<string, number>;
  sentLast24h: number;
  oldestWaitingSince: string | null;
  tickerSilent: boolean;
  quietMinutes: number;
  startChoice: "send_existing" | "changes_only" | null;
  startPrompt: { neverSent: number; notReady: number; fromFile: number } | null;
  startJobId: string | null;
  changedByName: string | null;
  changedAt: string | null;
  [more: string]: unknown;
}

const PAUSE_WORDS: Record<string, string> = {
  admin: "paused by an admin (resume it in Data exchange)",
  sign_in: "paused: sign in to OpenEMR again (firstline openemr sign-in)",
  certificate: "paused: OpenEMR's certificate changed (check it in Data exchange)",
  version: "paused: OpenEMR's version is too old for sending",
  restore: "paused after a backup restore (resume it in Data exchange)",
};

/** The scope in words; mission names when known, else how many. */
export function scopeWords(s: Pick<AutoSendStatusLike, "mode" | "missionIds">, names: Map<string, string> = new Map()): string {
  if (s.mode === "all") return "all patients";
  if (s.mode === "missions") {
    const known = s.missionIds.map((id) => names.get(id)).filter((n): n is string => !!n);
    if (known.length === s.missionIds.length && known.length <= 3) return `patients in ${known.join(", ")}`;
    return `patients in ${s.missionIds.length} mission${s.missionIds.length === 1 ? "" : "s"}`;
  }
  return "nobody";
}

/** The state line, as the card words it. */
export function stateWords(s: AutoSendStatusLike): string {
  switch (s.state) {
    case "off":
      return "off";
    case "not_signed_in":
      return s.connected ? "paused: sign in to OpenEMR again (firstline openemr sign-in)" : "paused: no OpenEMR connected";
    case "paused":
      return PAUSE_WORDS[s.pausedReason ?? "admin"] ?? "paused";
    case "backing_off":
      return `waiting for OpenEMR${s.retryAt ? `, next try ${when(s.retryAt)}` : ""}`;
    case "on":
      return "on";
  }
}

/** The lines `openemr status` and `auto-send status` print. Counts only, never names. */
export function autoSendLines(s: AutoSendStatusLike, names: Map<string, string> = new Map()): string[] {
  const lines = [`Automatic sending  ${stateWords(s)}${s.mode !== "off" ? ` · ${scopeWords(s, names)}` : ""}`];
  if (s.mode === "off") return lines;
  const c = s.counts ?? {};
  const parts = [
    `${c.waiting ?? 0} waiting`,
    `${s.sentLast24h ?? 0} sent in 24 h`,
    c.needs_attention ? `${c.needs_attention} need attention` : null,
    c.not_ready ? `${c.not_ready} not ready` : null,
    c.from_file ? `${c.from_file} came from a file` : null,
    c.failed ? `${c.failed} failed` : null,
  ].filter(Boolean);
  lines.push(`  Queue      ${parts.join(" · ")}`);
  if (s.oldestWaitingSince) lines.push(`  Oldest     waiting since ${when(s.oldestWaitingSince)}`);
  lines.push(`  Timing     about ${s.quietMinutes} minutes after the last change`);
  if (s.tickerSilent) lines.push("  Note       the background sender (telegram-bots container) isn't running: sending moves only while Data exchange is open");
  if (s.startPrompt) {
    lines.push(
      `  Question   ${s.startPrompt.neverSent} patient${s.startPrompt.neverSent === 1 ? "" : "s"} in scope never sent there: send them now? (firstline openemr auto-send ${s.mode === "all" ? "on" : "missions …"} --existing send|skip, or in Data exchange)`,
    );
  }
  if (s.changedAt) lines.push(`  Changed    ${when(s.changedAt)}${s.changedByName ? ` by ${s.changedByName}` : ""}`);
  return lines;
}

/** Turning on, all patients after missions, or a mission added: asks first (the card's confirm). */
export function widens(from: Pick<AutoSendStatusLike, "mode" | "missionIds">, to: { mode: AutoSendModeLike; missionIds: string[] }): boolean {
  if (to.mode === "off") return false;
  if (from.mode === "off") return true;
  if (to.mode === "all") return from.mode !== "all";
  if (from.mode === "all") return false;
  return to.missionIds.some((id) => !from.missionIds.includes(id));
}

async function loadStatus(s: Session): Promise<AutoSendStatusLike> {
  return (await callConnection<AutoSendStatusLike>(s.api, "GET", AUTO_SEND_PATH)).body;
}

/** Mission names for the scope line, read through the lookup route (no log row). */
async function missionNames(s: Session, ids: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (const id of ids.slice(0, 3)) {
    try {
      const m = await resolveMission(s.api, id);
      names.set(m.id, m.name);
    } catch {
      // A mission gone since: shown as a count.
    }
  }
  return names;
}

// ── status ──

async function status(ctx: CommandContext): Promise<ExitCodeValue> {
  const s = await openSession(ctx);
  const st = await loadStatus(s);
  for (const l of autoSendLines(st, await missionNames(s, st.missionIds))) ctx.out.line(l);
  return ctx.out.finish(ExitCode.Ok, { data: st });
}

// ── on / missions / off ──

async function confirmOrRefuse(ctx: CommandContext, question: string): Promise<boolean> {
  if (ctx.options.yes === true) return true;
  if (!ctx.interactive) {
    throw new CliError(ExitCode.Usage, "This needs a confirmation: run it in a terminal, or add --yes.");
  }
  const a = (await ctx.rt.prompt(`${question} [y/N] `))?.trim().toLowerCase();
  return a === "y" || a === "yes";
}

async function answerStartQuestion(ctx: CommandContext, s: Session, st: AutoSendStatusLike): Promise<{ status: AutoSendStatusLike; jobId: string | null }> {
  if (!st.startPrompt) return { status: st, jobId: null };
  const p = st.startPrompt;
  const left = [p.notReady ? `${p.notReady} not ready` : "", p.fromFile ? `${p.fromFile} came from a file` : ""].filter(Boolean);
  let choice: "send_existing" | "changes_only" | null =
    ctx.options.existing === "send" ? "send_existing" : ctx.options.existing === "skip" ? "changes_only" : null;
  if (!choice && p.neverSent === 0) choice = "changes_only";
  if (!choice && ctx.interactive) {
    ctx.out.progress(`${p.neverSent} patient${p.neverSent === 1 ? "" : "s"} in scope were never sent to ${st.serverName ?? "OpenEMR"}.${left.length ? ` Left out: ${left.join(", ")}.` : ""}`);
    const a = (await ctx.rt.prompt("Send them now (a normal send, shown in Past runs)? Otherwise only changes from now on are sent. [y/N] "))?.trim().toLowerCase();
    choice = a === "y" || a === "yes" ? "send_existing" : "changes_only";
  }
  if (!choice) {
    ctx.out.error(
      `${p.neverSent} patient${p.neverSent === 1 ? "" : "s"} in scope were never sent there. The question waits in Data exchange; or answer it with --existing send|skip.`,
    );
    return { status: st, jobId: null };
  }
  const r = (await callConnection<{ status: AutoSendStatusLike; jobId: string | null }>(s.api, "POST", `${AUTO_SEND_PATH}/start`, { choice })).body;
  if (r.jobId) {
    ctx.out.setJob(r.jobId);
    ctx.out.line(`Sending the ${p.neverSent} existing patient${p.neverSent === 1 ? "" : "s"} now (job ${r.jobId}; follow it with firstline jobs watch ${r.jobId}).`);
  } else if (choice === "changes_only") {
    ctx.out.line("Only changes from now on are sent.");
  }
  return { status: r.status, jobId: r.jobId };
}

async function change(ctx: CommandContext, mode: AutoSendModeLike): Promise<ExitCodeValue> {
  const s = await openSession(ctx);
  const before = await loadStatus(s);
  if (!before.connected && mode !== "off") {
    throw new CliError(ExitCode.NotSetUp, "No OpenEMR server is connected.", "Connect first: firstline openemr connect <OpenEMR's address>");
  }
  let missionIds: string[] = [];
  const names = new Map<string, string>();
  if (mode === "missions") {
    for (const typed of ctx.lists.mission ?? []) {
      const m = await resolveMission(s.api, typed);
      if (!missionIds.includes(m.id)) missionIds.push(m.id);
      names.set(m.id, m.name);
    }
  }
  const next = { mode, missionIds };
  const server = before.serverName ?? "OpenEMR";
  const same = before.mode === mode && (mode !== "missions" || (missionIds.length === before.missionIds.length && missionIds.every((id) => before.missionIds.includes(id))));

  let st = before;
  if (!same) {
    const body: Record<string, unknown> = { mode, ...(mode === "missions" ? { missionIds } : {}) };
    if (widens(before, next)) {
      const who = scopeWords(next, names);
      const q =
        before.mode === "off"
          ? `Send changes to ${server} automatically? Changes to ${who} go there by themselves, about ${before.quietMinutes} minutes after the last change. Firstline never deletes anything there or overwrites changes made in OpenEMR.`
          : `Also send ${who} to ${server} automatically?`;
      if (!(await confirmOrRefuse(ctx, q))) {
        ctx.out.error("Nothing was changed.");
        return ctx.out.finish(ExitCode.Failed, { data: before, error: "Not confirmed" });
      }
      body.confirmServer = before.serverName ?? "";
    }
    st = (await callConnection<AutoSendStatusLike>(s.api, "PUT", AUTO_SEND_PATH, body)).body;
    ctx.out.line(mode === "off" ? "Automatic sending is off." : `Automatic sending is on for ${scopeWords(st, names)}, to ${server}.`);
  } else {
    ctx.out.line(mode === "off" ? "Automatic sending was already off." : `Automatic sending was already on for ${scopeWords(st, names)}.`);
  }
  let jobId: string | null = null;
  if (mode !== "off") ({ status: st, jobId } = await answerStartQuestion(ctx, s, st));
  for (const l of autoSendLines(st, names)) ctx.out.progress(l);
  return ctx.out.finish(ExitCode.Ok, { data: { ...st, startedJobId: jobId } });
}

export const AUTO_SEND_HANDLERS: Record<string, Handler> = {
  "openemr auto-send status": (parsed, io) => runCommand(parsed, io, status),
  "openemr auto-send on": (parsed, io) => runCommand(parsed, io, (ctx) => change(ctx, "all")),
  "openemr auto-send missions": (parsed, io) => runCommand(parsed, io, (ctx) => change(ctx, "missions")),
  "openemr auto-send off": (parsed, io) => runCommand(parsed, io, (ctx) => change(ctx, "off")),
};

export { loadStatus as loadAutoSendStatus, missionNames as autoSendMissionNames };
