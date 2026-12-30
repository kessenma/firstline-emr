// Docs: https://docs.firstline.care/command-line/notices/
// apps/cli/src/commands/notices.ts
// `firstline notices send | kinds` (docs/features/notification-taps/plan.md, D9): test notices
// for test accounts, so a phone's taps and pushes can be checked one kind at a time or all at
// once. Thin: the route (/api/cli/notices) decides what is sent and refused; `kinds` reads this
// CLI's copy of the notice catalog and asks no server.

import { ExitCode, type ExitCodeValue } from "@firstline/shared/cli";
import {
  NOTICES_PATH,
  NOTICE_KIND_IDS,
  NOTICE_TEST_PREFIX,
  neverSentReason,
  noticeKindLine,
  parseNoticeKind,
  type NoticesSendRequest,
  type NoticesSendResponse,
  type NoticesSkippedView,
} from "@firstline/shared/notifications";
import { TEST_ACCOUNTS_OFF_MESSAGE, isTestAccountLabel } from "@firstline/shared/test-accounts";
import { openSession } from "../auth";
import { exitCodeForStatus, messageFrom } from "../http";
import type { Handler } from "../main";
import { CliError, runCommand, type CommandContext } from "../output";

// ── Pieces without a terminal ──

/** The request body from the options; refused here when it can't be right. */
export function sendRequest(options: CommandContext["options"]): NoticesSendRequest {
  const kindText = typeof options.kind === "string" ? options.kind.trim() : "";
  const kind = parseNoticeKind(kindText);
  if (!kind) throw new CliError(ExitCode.Usage, `Unknown kind "${kindText}". firstline notices kinds lists them.`);
  if (kind !== "all") {
    const never = neverSentReason(kind);
    if (never) throw new CliError(ExitCode.Usage, `${kind} is not sent by this command: it ${never}`);
  }
  const to = typeof options.to === "string" ? options.to.trim() : "";
  if (!to.includes("@") && !isTestAccountLabel(to)) {
    throw new CliError(ExitCode.Usage, "--to is a test account's e-mail address or the label of a set of test accounts.");
  }
  return { kind, to };
}

const isRoleReason = (s: NoticesSkippedView) => s.reason.startsWith("goes to ");

/** What `send` prints after the server answered. */
export function sendLines(answer: NoticesSendResponse): string[] {
  const lines = [`Sent ${answer.sent.length} test ${answer.sent.length === 1 ? "notice" : "notices"} to ${answer.to} on ${answer.server}.`];
  for (const a of answer.accounts) {
    const mine = answer.sent.filter((s) => s.email === a.email);
    const outside = mine.filter((s) => s.outsideRole).length;
    const role = `${a.kind}${a.admin ? ", admin" : ""}`;
    lines.push(`  ${a.email} (${role}): ${mine.length} sent${outside ? `, ${outside} that this role would not get` : ""}`);
  }
  const everyone = answer.skipped.filter((s) => s.email === null);
  const roles = answer.skipped.filter((s) => s.email !== null && isRoleReason(s));
  const missing = answer.skipped.filter((s) => s.email !== null && !isRoleReason(s));
  if (everyone.length || missing.length || roles.length) lines.push("Skipped:");
  for (const s of everyone) lines.push(`  ${s.kind}: ${s.reason}`);
  // Kinds an account lacks a record for, one line per account and reason.
  const groups = new Map<string, string[]>();
  for (const s of missing) {
    const key = `${s.email}\u0000${s.reason}`;
    groups.set(key, [...(groups.get(key) ?? []), s.kind]);
  }
  for (const [key, kinds] of groups) {
    const [email, reason] = key.split("\u0000");
    lines.push(`  ${kinds.join(", ")} (${email}): ${reason}`);
  }
  // Kinds of another role: a count per account, they are many.
  const byAccount = new Map<string, number>();
  for (const s of roles) byAccount.set(s.email!, (byAccount.get(s.email!) ?? 0) + 1);
  for (const [email, n] of byAccount) lines.push(`  ${n} ${n === 1 ? "kind" : "kinds"} for another role (${email}); --json lists them`);
  lines.push(`Each message starts with "${NOTICE_TEST_PREFIX.trim()}". They go when the set is removed.`);
  return lines;
}

/** What `kinds` prints: one line per kind. */
export function kindLines(): string[] {
  const rows = NOTICE_KIND_IDS.map(noticeKindLine);
  const idWidth = Math.max(...rows.map((r) => r.id.length));
  const opensWidth = Math.max(...rows.map((r) => r.opens.length));
  return [
    `${"Kind".padEnd(idWidth)}  ${"Opens".padEnd(opensWidth)}  Sent by notices send`,
    ...rows.map((r) => `${r.id.padEnd(idWidth)}  ${r.opens.padEnd(opensWidth)}  ${r.sends}`),
  ];
}

// ── The route ──

function hasJsonError(text: string): boolean {
  try {
    return typeof (JSON.parse(text) as { error?: unknown })?.error === "string";
  } catch {
    return false;
  }
}

// ── Commands ──

async function send(ctx: CommandContext): Promise<ExitCodeValue> {
  const body = sendRequest(ctx.options);
  const s = await openSession(ctx);
  const res = await s.api.send(NOTICES_PATH, { method: "POST", json: body, waitOnTooMany: false });
  const text = await res.text();
  // A server with test accounts off answers like an address it has no route for.
  if (res.status === 404 && !hasJsonError(text)) throw new CliError(ExitCode.NotSetUp, TEST_ACCOUNTS_OFF_MESSAGE);
  // The once-a-minute limit: said as it is, not waited out.
  if (res.status === 429) throw new CliError(ExitCode.WrongState, messageFrom(res.status, text));
  if (res.status >= 400) throw new CliError(exitCodeForStatus(res.status), messageFrom(res.status, text));
  let answer: NoticesSendResponse;
  try {
    answer = JSON.parse(text) as NoticesSendResponse;
  } catch {
    throw new CliError(ExitCode.Failed, `Firstline's answer to ${NOTICES_PATH} wasn't JSON`);
  }
  for (const l of sendLines(answer)) ctx.out.line(l);
  return ctx.out.finish(ExitCode.Ok, { data: answer });
}

async function kinds(ctx: CommandContext): Promise<ExitCodeValue> {
  for (const l of kindLines()) ctx.out.line(l);
  return ctx.out.finish(ExitCode.Ok, { data: { kinds: NOTICE_KIND_IDS.map(noticeKindLine) } });
}

export const NOTICES_HANDLERS: Record<string, Handler> = {
  "notices send": (parsed, io) => runCommand(parsed, io, send),
  "notices kinds": (parsed, io) => runCommand(parsed, io, kinds),
};
