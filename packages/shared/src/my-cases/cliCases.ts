// packages/shared/src/my-cases/cliCases.ts
//
// `firstline cases list | export | import` (package C): the two command-line routes' shapes, the
// rows the CLI prints and writes, and the import's clash check. The routes live under
// /api/cli/cases and take a command-line key (contract.md, "Command line"); they answer with the
// same rows as the app's own routes and run the same rules, as the key's admin.

import { dayLabel, isValidDay } from './days';
import {
  applyDraft,
  applyDraftTeams,
  draftChangeCount,
  type AppliedDay,
  type PlanAssignment,
  type PlanCase,
  type PlanTeamSlot,
} from './draft';
import { initialsOf } from './dayList';
import { csvText } from './importCsv';
import { teamFillFor } from './roomTeams';
import type { PlanningMode } from './rules';
import {
  ROOM_TEAM_ROLES,
  type AssignmentRow,
  type CaseListItem,
  type CaseListResponse,
  type DayRoomTeam,
  type DraftRow,
  type ImportMatch,
  type ImportResponse,
  type ImportRow,
  type WaitingPatient,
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
  /**
   * Round 2, with `draft=1`: every day of this list (any date) whose draft has changes, for
   * `cases publish --all`. Absent from older servers.
   */
  draftDays?: string[];
  /** Round 2, with `draft=1`: the published room teams of the days asked for. */
  roomTeams?: DayRoomTeam[];
  /** Round 2: the key's admin, whom a publish never tells about their own changes. */
  you?: { userId: string; name: string };
  /** Round 2: `live` when the list has no drafts (Pick your own, no planner): nothing to publish. */
  planning?: PlanningMode;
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

/** One draft applied to the published list: the live rows it starts from and the result. */
interface AppliedDraftDay {
  touched: Set<string>;
  liveCases: PlanCase[];
  liveAssignments: PlanAssignment[];
  applied: AppliedDay;
}

function applyDayOf(list: CaseListResponse, d: DraftRow, now: string): AppliedDraftDay {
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
  return { touched, liveCases, liveAssignments, applied: applyDraft(liveCases, liveAssignments, d.data, now) };
}

function patientsOf(list: CaseListResponse): Map<string, Pick<WaitingPatient, 'firstName' | 'lastName' | 'mrn'>> {
  const patients = new Map<string, Pick<WaitingPatient, 'firstName' | 'lastName' | 'mrn'>>();
  for (const w of list.waiting) patients.set(w.id, w);
  for (const c of list.cases) patients.set(c.patientId, c.patient);
  return patients;
}

/**
 * Each draft applied to the published list (the same applyDraft the server publishes with).
 * New cases name their patient from the list or the waiting patients; one neither knows shows
 * as "?".
 */
export function draftDays(list: CaseListResponse, drafts: readonly DraftRow[], now: string): DraftDayView[] {
  const patients = patientsOf(list);
  const byId = new Map(list.cases.map((c) => [c.id, c]));
  const out: DraftDayView[] = [];
  for (const d of [...drafts].sort((a, b) => a.day.localeCompare(b.day))) {
    const changes = draftChangeCount(d.data);
    if (!changes) continue;
    const { touched, applied } = applyDayOf(list, d, now);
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

// ── `firstline cases publish` (round 2, Q30) ──

/** Someone a publish will tell, with the lines of their `published` notice. */
export interface ToldPerson {
  userId: string;
  name: string;
  lines: string[];
}

export interface PublishPreview {
  /** The days that have something to publish, as they will look after Publish. */
  days: DraftDayView[];
  /** As `PublishResponse.changes` will count them. */
  changes: number;
  /** One entry per person, sorted by name; never the key's admin. */
  told: ToldPerson[];
}

/** The published room teams of one day as the fill reads them. */
function teamSlotsOf(teams: readonly DayRoomTeam[], day: string): PlanTeamSlot[] {
  const out: PlanTeamSlot[] = [];
  for (const t of teams) {
    if (t.day !== day) continue;
    for (const role of ROOM_TEAM_ROLES) {
      const m = t[role];
      if (m) out.push({ room: t.room, role, userId: m.userId, localStaffId: m.localStaffId, name: m.name });
    }
  }
  return out;
}

/**
 * What publishing `days` will do and whom it will tell, worked out the way the server's publish
 * does (`publish` in apps/web/lib/my-cases/drafts.ts): per day with a draft, the draft applied to
 * the published list; people put on, taken off, on a moved or cancelled case; then each planned
 * case of the day takes its room's team (as after the draft) for the roles it has empty. The
 * server checks a few things this can't see (an account no longer approved, a case moved in from
 * a day outside the list), so its `told` is the count to trust.
 */
export function publishPreview(
  list: CaseListResponse,
  drafts: readonly DraftRow[],
  teams: readonly DayRoomTeam[],
  days: readonly string[],
  now: string,
  youId: string | null,
): PublishPreview {
  const wanted = drafts.filter((d) => days.includes(d.day) && draftChangeCount(d.data) > 0);
  const patients = patientsOf(list);
  const initials = (patientId: string) => {
    const p = patients.get(patientId);
    return p ? initialsOf(p.firstName, p.lastName) : '?';
  };
  const people = new Map<string, ToldPerson>();
  const tell = (userId: string | null, name: string, line: string) => {
    if (!userId || userId === youId) return;
    const p = people.get(userId) ?? { userId, name, lines: [] };
    if (!p.lines.includes(line)) p.lines.push(line);
    people.set(userId, p);
  };
  let changes = 0;
  for (const d of [...wanted].sort((a, b) => a.day.localeCompare(b.day))) {
    changes += draftChangeCount(d.data);
    const { liveCases, liveAssignments, applied } = applyDayOf(list, d, now);
    const liveCase = new Map(liveCases.map((c) => [c.id, c]));
    const liveRow = new Map(liveAssignments.map((a) => [a.id, a]));
    const isOn = (a: PlanAssignment) => a.state === 'on' && !!a.publishedAt && !a.removedAt;
    for (const c of applied.cases) {
      const before = liveCase.get(c.id);
      if (!before) continue;
      const onIt = liveAssignments.filter((a) => a.caseId === c.id && isOn(a));
      if (c.cancelledAt && !before.cancelledAt) {
        for (const a of onIt) tell(a.userId, a.name, `cancelled ${c.operation} (${initials(c.patientId)})`);
      } else if (c.plannedOn !== before.plannedOn || c.room !== before.room || c.listPosition !== before.listPosition) {
        const where = `${c.plannedOn ? dayLabel(c.plannedOn) : 'no day'}, ${c.room ?? 'no room yet'}`;
        for (const a of onIt) tell(a.userId, a.name, `${c.operation} (${initials(c.patientId)}) moved to ${where}`);
      }
    }
    const caseOf = new Map(applied.cases.map((c) => [c.id, c]));
    for (const a of applied.assignments) {
      const c = caseOf.get(a.caseId);
      if (!c) continue;
      const before = liveRow.get(a.id);
      const putOn = `put on ${c.operation} (${initials(c.patientId)}), ${dayLabel(c.plannedOn ?? d.day)}, ${c.room ?? 'no room yet'}`;
      if (!before) {
        if (!a.removedAt) tell(a.userId, a.name, putOn);
      } else if (a.removedAt && !before.removedAt) {
        if (isOn(before)) tell(before.userId, before.name, `taken off ${c.operation} (${initials(c.patientId)})`);
      } else if (a.state === 'on' && (before.state !== 'on' || !before.publishedAt)) {
        tell(before.userId, before.name, putOn);
      }
    }
    // Room teams: each planned, not cancelled case of the day takes its room's team.
    const team = applyDraftTeams(teamSlotsOf(teams, d.day), d.data);
    const filled = new Map<string, { name: string; room: string; n: number }>();
    for (const c of applied.cases) {
      if (c.plannedOn !== d.day || c.status !== 'planned' || c.cancelledAt || !c.room) continue;
      const slots = team.filter((s) => s.room === c.room);
      if (!slots.length) continue;
      const onCase = applied.assignments.filter((a) => a.caseId === c.id && isOn(a));
      for (const add of teamFillFor(onCase, slots)) {
        if (!add.userId) continue;
        const f = filled.get(add.userId) ?? { name: add.name, room: c.room, n: 0 };
        f.n += 1;
        filled.set(add.userId, f);
      }
    }
    for (const [userId, f] of filled) {
      tell(userId, f.name, `put on the ${f.room} team for ${dayLabel(d.day)}: ${f.n} ${f.n === 1 ? 'case' : 'cases'}`);
    }
  }
  const told = [...people.values()].sort((a, b) => a.name.localeCompare(b.name) || a.userId.localeCompare(b.userId));
  return { days: draftDays(list, wanted, now), changes, told };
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
