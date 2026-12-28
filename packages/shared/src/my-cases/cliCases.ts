// packages/shared/src/my-cases/cliCases.ts
//
// `firstline cases list | export | import` (package C): the two command-line routes' shapes, the
// rows the CLI prints and writes, and the import's clash check. The routes live under
// /api/cli/cases and take a command-line key (contract.md, "Command line"); they answer with the
// same rows as the app's own routes and run the same rules, as the key's admin.

import { isValidDay } from './days';
import { applyDraft, draftChangeCount, type PlanAssignment, type PlanCase } from './draft';
import { initialsOf } from './dayList';
import { csvText } from './importCsv';
import type {
  AssignmentRow,
  CaseListItem,
  CaseListResponse,
  DraftRow,
  ImportMatch,
  ImportResponse,
  ImportRow,
  WaitingPatient,
} from './api';

export const CLI_CASES_PATH = '/api/cli/cases';
export const CLI_CASES_IMPORT_PATH = `${CLI_CASES_PATH}/import`;
/** Round 2 (Q30): publish days with a key that holds the import scope. */
export const CLI_CASES_PUBLISH_PATH = `${CLI_CASES_PATH}/publish`;

/** GET /api/cli/cases?missionId=&from=&to=&draft=1 (scope `export`). */
export interface CliCasesResponse {
  /** The server's public address. */
  server: string;
  /** Null for the organization's own list (no missions). */
  mission: { id: string; name: string } | null;
  list: CaseListResponse;
  /** With `draft=1`: the drafts of the days asked for. Null when not asked. */
  drafts: DraftRow[] | null;
}

/** Something in the file that may not be what the planner wants. Never a refusal. */
export interface ImportClash {
  /** The row (0-based, as in `matched` and `unmatched`). */
  index: number;
  kind: 'patient_has_case' | 'same_patient_twice' | 'place_taken';
  text: string;
}

/** POST /api/cli/cases/import (scope `import`): the app's import answer plus the clashes. */
export interface CliImportResponse extends ImportResponse {
  clashes: ImportClash[];
}

/** A case already on the list, as the clash check needs it. */
export interface ExistingCase {
  id: string;
  patientId: string;
  plannedOn: string | null;
  room: string | null;
  listPosition: number | null;
  operation: string;
  cancelled: boolean;
}

const sameRoom = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

/**
 * The clashes of an import: a matched patient who already has a case that day, the same patient
 * twice on one day in the file, and a room and order already taken that day (on the list or by
 * an earlier row of the file). Cancelled cases don't count.
 */
export function importClashes(
  rows: readonly ImportRow[],
  matched: readonly Pick<ImportMatch, 'index' | 'patientId' | 'initials'>[],
  existing: readonly ExistingCase[],
): ImportClash[] {
  const out: ImportClash[] = [];
  const live = existing.filter((c) => !c.cancelled && c.plannedOn);
  const seen: Array<{ index: number; patientId: string; day: string; room: string | null; position: number | null }> = [];
  for (const m of [...matched].sort((a, b) => a.index - b.index)) {
    const row = rows[m.index];
    if (!row) continue;
    const day = row.plannedOn;
    const has = live.filter((c) => c.patientId === m.patientId && c.plannedOn === day);
    if (has.length) {
      out.push({
        index: m.index,
        kind: 'patient_has_case',
        text: `${m.initials} already has a case on ${day}: ${has.map((c) => c.operation).join('; ')}`,
      });
    }
    const twice = seen.find((s) => s.patientId === m.patientId && s.day === day);
    if (twice) {
      out.push({ index: m.index, kind: 'same_patient_twice', text: `${m.initials} is in the file twice for ${day} (also row ${twice.index + 1})` });
    }
    const position = row.listPosition ?? null;
    if (row.room && position !== null) {
      const onList = live.find((c) => c.plannedOn === day && c.listPosition === position && sameRoom(c.room, row.room));
      const inFile = seen.find((s) => s.day === day && s.position === position && sameRoom(s.room, row.room));
      if (onList || inFile) {
        out.push({
          index: m.index,
          kind: 'place_taken',
          text: `${row.room.trim()}, place ${position} on ${day} is already taken${onList ? ` by ${onList.operation}` : ` by row ${inFile!.index + 1}`}`,
        });
      }
    }
    seen.push({ index: m.index, patientId: m.patientId, day, room: row.room ?? null, position });
  }
  return out;
}

// ── The rows the CLI prints and writes ──

/** One case as `cases list` prints it and `cases export` writes it. */
export interface CaseLine {
  caseId: string;
  day: string;
  room: string | null;
  position: number | null;
  minutes: number | null;
  standby: boolean;
  patientId: string;
  initials: string;
  firstName: string;
  lastName: string;
  mrn: string | null;
  operation: string;
  /** `planned`, `running`, `recovery`, `signed`, or `cancelled`. */
  status: string;
  confirmed: boolean;
  toConfirm: boolean;
  surgeons: string[];
  assistants: string[];
  anesthesia: string[];
  nurses: string[];
  /** Only in a draft view: the draft adds or changes this case. */
  changed?: boolean;
}

const isLiveRow = (a: Pick<AssignmentRow, 'state' | 'publishedAt' | 'removedAt'>) => a.state === 'on' && !!a.publishedAt && !a.removedAt;

function peopleOf(assignments: readonly Pick<PlanAssignment, 'name' | 'role' | 'state' | 'publishedAt' | 'removedAt'>[]) {
  const live = assignments.filter(isLiveRow);
  const names = (...roles: string[]) => live.filter((a) => roles.includes(a.role)).map((a) => a.name);
  return {
    surgeons: names('surgeon'),
    assistants: names('assistant'),
    anesthesia: names('anesthesia_provider', 'supervisor'),
    nurses: names('nurse'),
  };
}

export function caseLineOf(c: CaseListItem): CaseLine {
  return {
    caseId: c.id,
    day: c.plannedOn ?? '',
    room: c.room,
    position: c.listPosition,
    minutes: c.plannedMinutes,
    standby: c.standby,
    patientId: c.patientId,
    initials: c.patient.initials,
    firstName: c.patient.firstName,
    lastName: c.patient.lastName,
    mrn: c.patient.mrn,
    operation: c.operation,
    status: c.cancelledAt ? 'cancelled' : c.status,
    confirmed: !!c.confirmedAt,
    toConfirm: c.toConfirm,
    ...peopleOf(c.assignments),
  };
}

/** Day, then room (none last), then standby last, then order, then the case id (stable). */
export function sortCaseLines(lines: readonly CaseLine[]): CaseLine[] {
  const pos = (l: CaseLine) => (l.position === null ? Number.MAX_SAFE_INTEGER : l.position);
  return [...lines].sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      (a.room === null ? 1 : 0) - (b.room === null ? 1 : 0) ||
      (a.room ?? '').localeCompare(b.room ?? '') ||
      Number(a.standby) - Number(b.standby) ||
      pos(a) - pos(b) ||
      a.caseId.localeCompare(b.caseId),
  );
}

/** The published list as lines, cancelled cases left out unless asked for. */
export function publishedLines(list: CaseListResponse, opts: { cancelled?: boolean } = {}): CaseLine[] {
  return sortCaseLines(list.cases.filter((c) => c.plannedOn && (opts.cancelled || !c.cancelledAt)).map(caseLineOf));
}

/** A day of the draft view: the day as it will look after Publish. */
export interface DraftDayView {
  day: string;
  changes: number;
  editedByName: string | null;
  editedAt: string;
  lines: CaseLine[];
  /** Changes that could not apply (from applyDraft). */
  skipped: string[];
}

/**
 * Each draft applied to the published list (the same applyDraft the server publishes with).
 * New cases name their patient from the list or the waiting patients; one neither knows shows
 * as "?".
 */
export function draftDays(list: CaseListResponse, drafts: readonly DraftRow[], now: string): DraftDayView[] {
  const patients = new Map<string, Pick<WaitingPatient, 'firstName' | 'lastName' | 'mrn'>>();
  for (const w of list.waiting) patients.set(w.id, w);
  for (const c of list.cases) patients.set(c.patientId, c.patient);
  const byId = new Map(list.cases.map((c) => [c.id, c]));
  const out: DraftDayView[] = [];
  for (const d of [...drafts].sort((a, b) => a.day.localeCompare(b.day))) {
    const changes = draftChangeCount(d.data);
    if (!changes) continue;
    const touched = new Set([...Object.keys(d.data.cases), ...Object.values(d.data.assignments).map((a) => a.caseId)]);
    // Live cases of that day, and live cases of other days the draft moves here.
    const liveCases: PlanCase[] = list.cases
      .filter((c) => c.plannedOn === d.day || touched.has(c.id))
      .map((c) => ({
        id: c.id,
        patientId: c.patientId,
        operation: c.operation,
        hospital: c.hospital,
        plannedOn: c.plannedOn,
        room: c.room,
        listPosition: c.listPosition,
        plannedMinutes: c.plannedMinutes,
        standby: c.standby,
        cancelledAt: c.cancelledAt,
        cancelReason: c.cancelReason,
        status: c.status,
      }));
    const liveIds = new Set(liveCases.map((c) => c.id));
    const liveAssignments: PlanAssignment[] = list.cases
      .filter((c) => liveIds.has(c.id))
      .flatMap((c) => c.assignments.map((a) => ({ id: a.id, caseId: a.caseId, userId: a.userId, name: a.name, localStaffId: a.localStaffId, role: a.role, state: a.state, publishedAt: a.publishedAt, removedAt: a.removedAt })));
    const applied = applyDraft(liveCases, liveAssignments, d.data, now);
    const lines: CaseLine[] = applied.cases
      .filter((c) => c.plannedOn === d.day && !c.cancelledAt)
      .map((c) => {
        const known = byId.get(c.id);
        const p = patients.get(c.patientId);
        return {
          caseId: c.id,
          day: d.day,
          room: c.room,
          position: c.listPosition,
          minutes: c.plannedMinutes,
          standby: c.standby,
          patientId: c.patientId,
          initials: p ? initialsOf(p.firstName, p.lastName) : '?',
          firstName: p?.firstName ?? '',
          lastName: p?.lastName ?? '',
          mrn: p?.mrn ?? null,
          operation: c.operation,
          status: c.status,
          confirmed: !!known?.confirmedAt,
          toConfirm: known?.toConfirm ?? false,
          ...peopleOf(applied.assignments.filter((a) => a.caseId === c.id)),
          changed: touched.has(c.id),
        };
      });
    out.push({ day: d.day, changes, editedByName: d.editedByName, editedAt: d.editedAt, lines: sortCaseLines(lines), skipped: applied.skipped.map((s) => s.why) });
  }
  return out;
}

/** The CSV columns of `cases export`. Names only with `names`. */
export function caseExportHeader(names: boolean): string[] {
  return [
    'plannedOn',
    'room',
    'listPosition',
    'plannedMinutes',
    'standby',
    'mrn',
    ...(names ? ['firstName', 'lastName'] : ['initials']),
    'operation',
    'status',
    'confirmed',
    'surgeons',
    'assistants',
    'anesthesiaTeam',
    'nurses',
  ];
}

/**
 * The CSV of `cases export`. Its day, room, order, minutes, standby, record number and
 * operation columns are the import's own, so a file can be read back by `cases import` (people
 * are names there, not accounts: the import reads them as unknown columns).
 */
export function casesCsv(lines: readonly CaseLine[], opts: { names: boolean }): string {
  const join = (xs: string[]) => xs.join('; ');
  return csvText([
    caseExportHeader(opts.names),
    ...lines.map((l) => [
      l.day,
      l.room,
      l.position,
      l.minutes,
      l.standby,
      l.mrn,
      ...(opts.names ? [l.firstName, l.lastName] : [l.initials]),
      l.operation,
      l.status,
      l.confirmed,
      join(l.surgeons),
      join(l.assistants),
      join(l.anesthesia),
      join(l.nurses),
    ]),
  ]);
}

/** `--day`, or `--from`/`--to`, as the route's query; null fields mean the server's default. */
export function dayRange(opts: { day?: string | null; from?: string | null; to?: string | null }): { from: string | null; to: string | null } | string {
  const { day, from, to } = opts;
  for (const [name, v] of [['day', day], ['from', from], ['to', to]] as const) {
    if (v != null && !isValidDay(v)) return `--${name} is a day written YYYY-MM-DD (got "${v}").`;
  }
  if (day) {
    if (from || to) return 'Give --day, or --from and --to, not both.';
    return { from: day, to: day };
  }
  if (to && !from) return '--to goes with --from.';
  if (from && to && to < from) return '--to is before --from.';
  // --from alone: that day only, as the app's list route reads it.
  return { from: from ?? null, to: to ?? null };
}
