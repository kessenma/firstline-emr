// Docs: https://docs.firstline.care/command-line/cases/
// apps/cli/src/commands/cases.ts
// `firstline cases list | export | import` (My cases, package C): a mission's case list in the
// terminal or as a spreadsheet, and planning before the team arrives from a spreadsheet (D17).
// Thin: the routes under /api/cli/cases run the app's own list and import as the key's admin,
// and decide what is refused. The import is a dry run unless --apply; --apply writes into the
// mission's drafts (a planner publishes them in the app) or, on a mission that plans live, onto
// the list. It never makes patients.

import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { ExitCode, type ExitCodeValue } from "@firstline/shared/cli";
import {
  CLI_CASES_IMPORT_PATH,
  CLI_CASES_PATH,
  IMPORT_TEMPLATE_HEADER,
  IMPORT_COLUMNS,
  MY_CASES_LIMITS,
  addDays,
  casesCsv,
  dayLabel,
  dayRange,
  draftDays,
  parseImportCsv,
  publishedLines,
  type CaseLine,
  type CliCasesResponse,
  type CliImportResponse,
  type DraftDayView,
  type ImportInput,
} from "@firstline/shared/my-cases";
import { openSession, type Session } from "../auth";
import { binaryStdout, checkTarget, outTarget, PrivateFile, type ExchangeIo } from "../files";
import { exitCodeForStatus, messageFrom, type RequestOptions } from "../http";
import { resolveMissions } from "../lookup";
import type { Handler } from "../main";
import { CliError, runCommand, type CommandContext } from "../output";

/** A spreadsheet larger than this isn't read (500 rows fit many times over). */
export const IMPORT_FILE_MAX_BYTES = 2 * 1024 * 1024;

/** Said when the server has no command-line routes for My cases. */
export const CASES_NOT_ON_SERVER = "This server doesn't offer My cases to the command line yet. Update it, or use the Theatre list in the app.";

const text = (v: unknown): string | null => (typeof v === "string" && v.length ? v : null);

function cwdOf(ctx: CommandContext): string {
  return (ctx.io as ExchangeIo).cwd ?? process.cwd();
}

function localDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// ── Pieces without a terminal ──

/** `--mission`: `org` (the organization's own list) or a mission id or exact name. */
export async function whichList(s: Session, ref: string | null): Promise<{ id: string | null; name: string | null }> {
  if (!ref) throw new CliError(ExitCode.Usage, "Say which list: --mission <id or exact name>, or --mission org without missions.");
  if (ref.trim().toLowerCase() === "org") return { id: null, name: null };
  const [m] = await resolveMissions(s.api, [ref]);
  return { id: m!.id, name: m!.name };
}

/** The route's query for --mission, --day, --from, --to (and --draft). */
export function listQuery(missionId: string | null, options: CommandContext["options"], draft = false): string {
  const range = dayRange({ day: text(options.day), from: text(options.from), to: text(options.to) });
  if (typeof range === "string") throw new CliError(ExitCode.Usage, range);
  const q = new URLSearchParams({ missionId: missionId ?? "org" });
  if (range.from) q.set("from", range.from);
  if (range.to) q.set("to", range.to);
  if (draft) q.set("draft", "1");
  return `${CLI_CASES_PATH}?${q}`;
}

/** The days a list covers: as asked, else the server's default (today and tomorrow there). */
export function daysOf(answer: CliCasesResponse, options: CommandContext["options"]): string[] {
  const day = text(options.day);
  const from = day ?? text(options.from) ?? answer.list.today;
  const to = day ?? text(options.to) ?? (text(options.from) ? from : addDays(answer.list.today, 1));
  const out: string[] = [];
  for (let d = from; d <= to && out.length < MY_CASES_LIMITS.rangeDaysMax; d = addDays(d, 1)) out.push(d);
  return out;
}

const PEOPLE: Array<[keyof Pick<CaseLine, "surgeons" | "assistants" | "anesthesia" | "nurses">, string]> = [
  ["surgeons", "Surgeon"],
  ["assistants", "Assistant"],
  ["anesthesia", "Anesthesia"],
  ["nurses", "Nurse"],
];

/** One case on one line: room, place, minutes, record number, patient, operation, people, marks. */
export function caseText(l: CaseLine, names: boolean): string {
  const place = l.standby ? "standby" : l.position === null ? "-" : String(l.position);
  const who = names ? `${l.firstName} ${l.lastName}`.trim() || l.initials : l.initials;
  const people = PEOPLE.filter(([k]) => l[k].length).map(([k, word]) => `${word}: ${l[k].join(", ")}`);
  const marks = [
    ...(l.status !== "planned" ? [l.status] : []),
    ...(l.toConfirm ? ["to confirm"] : !l.confirmed && l.status === "planned" ? ["not confirmed yet"] : []),
    ...(people.length ? [] : ["nobody on it yet"]),
  ];
  const parts = [
    `${l.changed ? "*" : " "} ${(l.room ?? "No room").padEnd(10)} ${place.padStart(7)}  ${l.minutes ? `${l.minutes} min`.padStart(8) : "        "}`,
    `${l.mrn ?? "-"}`.padStart(6),
    who,
    l.operation,
  ];
  return `${parts.join("  ")}${people.length ? `  · ${people.join(" · ")}` : ""}${marks.length ? `  · ${marks.join(", ")}` : ""}`;
}

/** The text of `cases list`. */
export function listLines(answer: CliCasesResponse, days: readonly string[], drafts: readonly DraftDayView[] | null, names: boolean): string[] {
  const where = answer.mission ? answer.mission.name : "The organization's list";
  const out = [`${where} · ${days.length === 1 ? days[0] : `${days[0]} to ${days[days.length - 1]}`} · days in ${answer.list.timeZone}`];
  const lines = publishedLines(answer.list);
  for (const day of days) {
    out.push("", dayLabel(day) + (day === answer.list.today ? " (today)" : ""));
    const ofDay = lines.filter((l) => l.day === day);
    if (!ofDay.length) out.push("  No cases published.");
    for (const l of ofDay) out.push(`  ${caseText(l, names)}`);
    const draft = drafts?.find((d) => d.day === day);
    if (draft) {
      const by = draft.editedByName ? `, saved by ${draft.editedByName}` : "";
      out.push(`  Draft: ${draft.changes} change${draft.changes === 1 ? "" : "s"} not published${by}. After Publish (* changed):`);
      if (!draft.lines.length) out.push("    No cases.");
      for (const l of draft.lines) out.push(`    ${caseText(l, names)}`);
      for (const why of draft.skipped) out.push(`    Not applied: ${why}`);
    }
  }
  const waiting = answer.list.waiting.length;
  out.push("");
  if (waiting) out.push(`${waiting} cleared patient${waiting === 1 ? " is" : "s are"} waiting for a case.`);
  if (answer.list.reminder === "no_list_tomorrow") out.push("Tomorrow has no published list yet.");
  for (const w of answer.list.warnings) out.push(`Warning (${w.day}): ${w.text}`);
  if (!waiting && answer.list.reminder === null && !answer.list.warnings.length) out.pop();
  return out;
}

/** Lines without patient names, for output that leaves them out. */
function withoutNames(lines: readonly CaseLine[]): Omit<CaseLine, "firstName" | "lastName">[] {
  return lines.map(({ firstName: _f, lastName: _l, ...rest }) => rest);
}

// ── The routes ──

function hasJsonError(body: string): boolean {
  try {
    return typeof (JSON.parse(body) as { error?: unknown })?.error === "string";
  } catch {
    return false;
  }
}

/** One request to a cases route. A server without them answers 404 with a page: said plainly. */
async function call<T>(s: Session, path: string, options: RequestOptions = {}): Promise<T> {
  const res = await s.api.send(path, options);
  const body = await res.text();
  if (res.status === 404 && !hasJsonError(body)) throw new CliError(ExitCode.NotSetUp, CASES_NOT_ON_SERVER);
  if (res.status >= 400) throw new CliError(exitCodeForStatus(res.status), messageFrom(res.status, body));
  try {
    return JSON.parse(body) as T;
  } catch {
    throw new CliError(ExitCode.Failed, `Firstline's answer to ${path.split("?")[0]} wasn't JSON`);
  }
}

/** Full names on a terminal need --force, as every patient record does (rules on the docs page). */
function refuseNamesOnTerminal(ctx: CommandContext): void {
  if (ctx.options.names === true && ctx.options.force !== true && binaryStdout(ctx.io).isTTY) {
    throw new CliError(ExitCode.Usage, "Full names are patient data, so they aren't printed to a terminal. Redirect the output, or add --force.");
  }
}

// ── Commands ──

async function list(ctx: CommandContext): Promise<ExitCodeValue> {
  refuseNamesOnTerminal(ctx);
  const names = ctx.options.names === true;
  const draft = ctx.options.draft === true;
  const s = await openSession(ctx);
  const mission = await whichList(s, text(ctx.options.mission));
  const answer = await call<CliCasesResponse>(s, listQuery(mission.id, ctx.options, draft));
  const days = daysOf(answer, ctx.options);
  const drafts = draft && answer.drafts ? draftDays(answer.list, answer.drafts, ctx.rt.now().toISOString()) : null;
  for (const l of listLines(answer, days, drafts, names)) ctx.out.line(l);
  const lines = publishedLines(answer.list).filter((l) => days.includes(l.day));
  return ctx.out.finish(ExitCode.Ok, {
    data: {
      server: answer.server,
      mission: answer.mission,
      timeZone: answer.list.timeZone,
      today: answer.list.today,
      days,
      cases: names ? lines : withoutNames(lines),
      ...(drafts ? { drafts: drafts.map((d) => ({ ...d, lines: names ? d.lines : withoutNames(d.lines) })) } : {}),
      waiting: answer.list.waiting.length,
      reminder: answer.list.reminder,
      warnings: answer.list.warnings,
    },
  });
}

export function defaultCasesName(now: Date): string {
  return `firstline-cases-${localDate(now)}.csv`;
}

async function exportCases(ctx: CommandContext): Promise<ExitCodeValue> {
  const force = ctx.options.force === true;
  const names = ctx.options.names === true;
  const target = outTarget(text(ctx.options.out) ?? undefined, defaultCasesName(ctx.rt.now()), { cwd: cwdOf(ctx), folders: false });
  // Before anything is asked: an existing file, a terminal, --json with stdout.
  checkTarget(target, { force, json: ctx.out.json, stdout: binaryStdout(ctx.io) });
  const s = await openSession(ctx);
  const mission = await whichList(s, text(ctx.options.mission));
  const answer = await call<CliCasesResponse>(s, listQuery(mission.id, ctx.options));
  const days = daysOf(answer, ctx.options);
  const lines = publishedLines(answer.list).filter((l) => days.includes(l.day));
  const bytes = new TextEncoder().encode(casesCsv(lines, { names }));
  if (target.kind === "file") {
    const out = await PrivateFile.create(target.path);
    try {
      await out.sink.write(bytes);
      await out.commit({ force });
    } catch (err) {
      await out.discard();
      throw err instanceof CliError ? err : new CliError(ExitCode.Failed, `Couldn't write ${target.path}; nothing was left behind.`);
    }
    ctx.out.addFile(target.path);
  } else {
    await binaryStdout(ctx.io).write(bytes);
    ctx.out.addFile("-");
  }
  const say = (l: string) => (target.kind === "stdout" ? ctx.out.progress(l) : ctx.out.line(l));
  const where = target.kind === "file" ? target.path : "stdout";
  const span = days.length === 1 ? days[0] : `${days[0]} to ${days[days.length - 1]}`;
  say(`Wrote ${where}: ${lines.length} case${lines.length === 1 ? "" : "s"}, ${span}, ${names ? "with full names" : "initials and record numbers (--names for full names)"}.`);
  return ctx.out.finish(ExitCode.Ok, { data: { mission: answer.mission, days, cases: lines.length, names } });
}

async function template(ctx: CommandContext): Promise<ExitCodeValue> {
  if (ctx.args.file) throw new CliError(ExitCode.Usage, "--template writes an empty file to fill in; it takes no file to read.");
  const body = `${IMPORT_TEMPLATE_HEADER}\r\n`;
  const outFile = text(ctx.options.out);
  if (!outFile || outFile === "-") {
    if (ctx.out.json) return ctx.out.finish(ExitCode.Ok, { data: { columns: [...IMPORT_COLUMNS] } });
    ctx.io.out(body);
    return ctx.out.finish(ExitCode.Ok);
  }
  const target = outTarget(outFile, outFile, { cwd: cwdOf(ctx), folders: false });
  checkTarget(target, { force: ctx.options.force === true, json: ctx.out.json, stdout: binaryStdout(ctx.io) });
  if (target.kind !== "file") throw new CliError(ExitCode.Usage, "--out takes a file name here.");
  const out = await PrivateFile.create(target.path);
  try {
    await out.sink.write(new TextEncoder().encode(body));
    await out.commit({ force: ctx.options.force === true });
  } catch (err) {
    await out.discard();
    throw err instanceof CliError ? err : new CliError(ExitCode.Failed, `Couldn't write ${target.path}.`);
  }
  ctx.out.addFile(target.path);
  ctx.out.line(`Wrote ${target.path}: the import's columns, one row per case. plannedOn and operation are needed.`);
  return ctx.out.finish(ExitCode.Ok, { data: { columns: [...IMPORT_COLUMNS] } });
}

/** Reads the spreadsheet: a file under the size limit, as UTF-8 (a leading byte-order mark is dropped). */
export async function readSpreadsheet(path: string): Promise<string> {
  let size: number;
  try {
    size = (await stat(path)).size;
  } catch {
    throw new CliError(ExitCode.Usage, `Can't read ${path}.`);
  }
  if (size > IMPORT_FILE_MAX_BYTES) throw new CliError(ExitCode.Usage, `${path} is larger than ${IMPORT_FILE_MAX_BYTES / 1024 / 1024} MB; split it.`);
  const body = await readFile(path, "utf8");
  return body.charCodeAt(0) === 0xfeff ? body.slice(1) : body;
}

const REASON: Record<string, string> = {
  no_match: "no patient matches",
  several_matches: "more than one patient matches",
  invalid: "the row is incomplete",
};

/** The text of an import answer (dry run or applied). `lines`: the spreadsheet line of each row. */
export function importLines(answer: CliImportResponse, lines: readonly number[], where: string): string[] {
  const row = (i: number) => `row ${i + 1} (line ${lines[i] ?? "?"})`;
  const out = [
    `${answer.dryRun ? "Dry run" : "Import"} for ${where}: ${answer.matched.length + answer.unmatched.length} rows, ${answer.matched.length} matched, ${answer.unmatched.length} not matched, ${answer.clashes.length} clash${answer.clashes.length === 1 ? "" : "es"}.`,
  ];
  if (answer.matched.length) out.push("", "Matched:");
  for (const m of answer.matched) {
    out.push(`  ${row(m.index)}  ${m.initials}  ${m.plannedOn}  ${m.operation}  (by ${m.matchedBy === "mrn" ? "record number" : "name and date of birth"})`);
    for (const n of m.notes) out.push(`    ${n}`);
  }
  if (answer.unmatched.length) out.push("", "Not matched (nothing is made for these; intake makes patients, the import plans cases):");
  for (const u of answer.unmatched) out.push(`  ${row(u.index)}  ${REASON[u.reason] ?? u.reason}: ${u.text}`);
  if (answer.clashes.length) out.push("", "Clashes (warnings only; they don't stop the import):");
  for (const c of answer.clashes) out.push(`  ${row(c.index)}  ${c.text}`);
  out.push("");
  return out;
}

async function importCases(ctx: CommandContext): Promise<ExitCodeValue> {
  if (ctx.options.template === true) return template(ctx);
  if (text(ctx.options.out)) throw new CliError(ExitCode.Usage, "--out goes with --template.");
  const file = ctx.args.file;
  if (!file) throw new CliError(ExitCode.Usage, "Give the spreadsheet to read (a .csv file), or --template for an empty one.");
  const path = resolve(cwdOf(ctx), file);
  const parsed = parseImportCsv(await readSpreadsheet(path));
  if (parsed.problems.length) {
    for (const p of parsed.problems) ctx.out.error(p);
    throw new CliError(ExitCode.Usage, `${file} can't be imported as it is; nothing was sent.`);
  }
  if (parsed.ignored.length) {
    ctx.out.progress(`Columns not read: ${parsed.ignored.join(", ")} (the import reads ${IMPORT_COLUMNS.join(", ")}).`);
  }
  const apply = ctx.options.apply === true;
  const s = await openSession(ctx);
  const mission = await whichList(s, text(ctx.options.mission));
  const where = mission.name ? `"${mission.name}"` : "the organization's list";
  const body = (dryRun: boolean): ImportInput => ({ missionId: mission.id, rows: parsed.rows, dryRun });
  const preview = await call<CliImportResponse>(s, CLI_CASES_IMPORT_PATH, { method: "POST", json: body(true), idempotent: true });
  for (const l of importLines(preview, parsed.lines, where)) ctx.out.line(l);
  const problems = preview.unmatched.length ? ExitCode.DoneWithProblems : ExitCode.Ok;
  const into = preview.via === "draft" ? "into each day's draft (nothing is published: a planner publishes in the app)" : "onto the list at once (this list plans live)";
  if (!apply) {
    ctx.out.line(preview.matched.length ? `Nothing was written. Add --apply to write the ${preview.matched.length} matched rows ${into}.` : "Nothing was written, and no row matched.");
    return ctx.out.finish(problems, { data: { mission: { id: mission.id, name: mission.name }, lines: parsed.lines, ...preview } });
  }
  if (!preview.matched.length) {
    ctx.out.line("Nothing was written: no row matched.");
    return ctx.out.finish(problems, { data: { mission: { id: mission.id, name: mission.name }, lines: parsed.lines, ...preview } });
  }
  const done = await call<CliImportResponse>(s, CLI_CASES_IMPORT_PATH, { method: "POST", json: body(false) });
  const days = new Set(done.matched.map((m) => m.plannedOn)).size;
  ctx.out.line(
    done.via === "draft"
      ? `Wrote ${done.written} rows into the drafts of ${days} day${days === 1 ? "" : "s"}. Publish them in the app (Theatre list), or see them with: firstline cases list --mission ${mission.id ?? "org"} --draft`
      : `Planned ${done.written} cases on the list.`,
  );
  return ctx.out.finish(done.unmatched.length ? ExitCode.DoneWithProblems : ExitCode.Ok, {
    data: { mission: { id: mission.id, name: mission.name }, lines: parsed.lines, ...done },
  });
}

export const CASES_HANDLERS: Record<string, Handler> = {
  "cases list": (parsed, io) => runCommand(parsed, io, list),
  "cases export": (parsed, io) => runCommand(parsed, io, exportCases),
  "cases import": (parsed, io) => runCommand(parsed, io, importCases),
};
