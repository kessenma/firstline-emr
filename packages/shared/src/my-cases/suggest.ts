// packages/shared/src/my-cases/suggest.ts
// "Suggest a plan" and "Order this day" without a model (docs/features/my-cases/next.md, §4):
// a short list of rules a mission already follows, plus packing cases into room-days by
// minutes. Pure, so the web and the phone (offline) run the same code and tests pin it.
//
// Hard limits: a room-day is never filled past its length; a patient only goes to a room whose
// team surgeon holds one of the patient's specialties; nobody is put in two rooms at the same
// time; locked days are not touched; nothing already planned moves (the result only adds
// cases). Day rules: complex cases early, one standby patient per day. Packing: priority first,
// then longest first, first room-day it fits (first fit decreasing). Order of a room's day:
// on day 1 an older, larger child first, then youngest first. Balance: among room-days that
// fit on the same day, the least booked surgeon of the patient's specialty.
//
// People come only from room teams (Q36 is open): with no team the surgeon stays a gap.

import { addDays, dayLabel } from './days';
import type { AssignmentRole } from './api';

export const SUGGEST_DEFAULT_MINUTES = 60;
/** A day's length when the mission has no day start and end yet (F6): 08:00 to 16:00. */
export const SUGGEST_DAY_START = '08:00';
export const SUGGEST_DAY_MINUTES = 480;
/** A case planned this long or longer counts as complex when the input doesn't say. */
export const SUGGEST_COMPLEX_MINUTES = 120;

export interface SuggestRules {
  /** Complex cases go to the earliest days. */
  complexEarly: boolean;
  /** One patient per day left over is kept as standby (done if time allows). */
  keepStandby: boolean;
  /** Day 1: the first case of each empty room is an older, larger child. */
  day1OlderFirst: boolean;
  /** Then the youngest first (fasting). */
  youngestFirst: boolean;
  /** Spread cases over the surgeons of one specialty by booked minutes. */
  balanceSurgeons: boolean;
}

export const DEFAULT_SUGGEST_RULES: SuggestRules = {
  complexEarly: true,
  keepStandby: true,
  day1OlderFirst: true,
  youngestFirst: true,
  balanceSurgeons: true,
};

export interface SuggestPerson {
  userId: string | null;
  name: string;
  specialties?: readonly string[] | null;
}

/** A room's people for one day (phase 3 of next.md). Any role may be missing. */
export interface RoomTeam {
  surgeon?: SuggestPerson | null;
  anesthesia?: SuggestPerson | null;
  assistant?: SuggestPerson | null;
}

export interface SuggestPatient {
  id: string;
  /** Date of birth, YYYY-MM-DD. */
  dob?: string | null;
  weightKg?: number | null;
  specialties?: readonly string[] | null;
  operation?: string | null;
  plannedMinutes?: number | null;
  /** The patient's priority as stored (Emergency, Urgent, Moderate, Routine, Not Selected). */
  priority?: string | null;
  complex?: boolean;
}

export interface SuggestExistingCase {
  id: string;
  patientId: string;
  day: string | null;
  room: string | null;
  listPosition: number | null;
  minutes: number | null;
  standby: boolean;
  cancelled: boolean;
  people: ReadonlyArray<{ userId: string | null; name: string; role: AssignmentRole }>;
  createdAt?: string;
}

export interface SuggestInput {
  /** The days that may take cases (mission days not past), YYYY-MM-DD. */
  days: readonly string[];
  /** The mission's rooms, in order. */
  rooms: readonly string[];
  dayMinutes?: number;
  /** Day 1 of the mission (the day-1 rule). */
  firstMissionDay?: string | null;
  lockedDays?: readonly string[];
  /** Cleared patients with no case (the Waiting pool). */
  pool: readonly SuggestPatient[];
  /** Everything already planned, published or in the draft. Never moved. */
  existing: readonly SuggestExistingCase[];
  /** Room teams by `${day}|${room}`. */
  teams?: Readonly<Record<string, RoomTeam>>;
  /**
   * The mission's surgeons. When given, a patient whose specialties none of them holds is left
   * waiting with that reason (the hard limit holds before any room team exists).
   */
  missionSurgeons?: readonly SuggestPerson[];
  rules?: Partial<SuggestRules>;
}

export interface SuggestPlacementPerson {
  role: AssignmentRole;
  userId: string | null;
  name: string;
}

export interface SuggestPlacement {
  patientId: string;
  day: string;
  room: string | null;
  listPosition: number | null;
  minutes: number;
  standby: boolean;
  operation: string | null;
  people: SuggestPlacementPerson[];
  /** Short lines a planner reads on the case ("Youngest first", "Surgeon left open"). */
  reasons: string[];
}

export interface SuggestMiss {
  patientId: string;
  reason: string;
}

export interface SuggestResult {
  placements: SuggestPlacement[];
  misses: SuggestMiss[];
}

export const teamKey = (day: string, room: string): string => `${day}|${room}`;

const PRIORITY_RANK: Record<string, number> = { emergency: 4, urgent: 3, moderate: 2, routine: 1 };

export function priorityRank(p: string | null | undefined): number {
  return PRIORITY_RANK[(p ?? '').trim().toLowerCase()] ?? 0;
}

export function caseMinutes(m: number | null | undefined): number {
  return typeof m === 'number' && Number.isFinite(m) && m > 0 ? Math.round(m) : SUGGEST_DEFAULT_MINUTES;
}

const norm = (s: string) => s.trim().toLowerCase();

/** Does this surgeon hold one of the patient's specialties? A patient with none fits anyone. */
export function surgeonFits(surgeon: SuggestPerson | null | undefined, patient: Pick<SuggestPatient, 'specialties'>): boolean {
  const want = (patient.specialties ?? []).map(norm).filter(Boolean);
  if (want.length === 0 || !surgeon) return true;
  const has = new Set((surgeon.specialties ?? []).map(norm));
  return want.some((w) => has.has(w));
}

const personKey = (p: { userId: string | null; name: string }) => p.userId ?? `name:${p.name}`;

/**
 * Younger first: a later date of birth is younger; unknown last. Weight breaks ties (lighter
 * first), then the id, so the order never depends on input order.
 */
function youngerFirst(a: OrderPatient, b: OrderPatient): number {
  const da = a.dob ?? '';
  const db = b.dob ?? '';
  if (da !== db) {
    if (!da) return 1;
    if (!db) return -1;
    return da < db ? 1 : -1;
  }
  const wa = a.weightKg ?? Number.POSITIVE_INFINITY;
  const wb = b.weightKg ?? Number.POSITIVE_INFINITY;
  if (wa !== wb) return wa - wb;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Older and larger first (unknown last). */
function olderFirst(a: OrderPatient, b: OrderPatient): number {
  const da = a.dob ?? '';
  const db = b.dob ?? '';
  if (da !== db) {
    if (!da) return 1;
    if (!db) return -1;
    return da < db ? -1 : 1;
  }
  const wa = a.weightKg ?? Number.NEGATIVE_INFINITY;
  const wb = b.weightKg ?? Number.NEGATIVE_INFINITY;
  if (wa !== wb) return wb - wa;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

interface OrderPatient {
  id: string;
  dob?: string | null;
  weightKg?: number | null;
}

/**
 * The order of new cases in one room's day: day 1 of an empty room starts with an older,
 * larger child, then youngest first. Returns ids with the reason each place has.
 */
export function orderByRules(
  items: readonly OrderPatient[],
  opts: { firstOfMission: boolean; roomWasEmpty: boolean; rules?: Partial<SuggestRules>; day?: string | null },
): Array<{ id: string; reason: string }> {
  const rules = { ...DEFAULT_SUGGEST_RULES, ...opts.rules };
  const rest = [...items];
  const out: Array<{ id: string; reason: string }> = [];
  if (opts.firstOfMission && opts.roomWasEmpty && rules.day1OlderFirst && rest.length > 0) {
    // The oldest child (under 18 on the day; any known age when the day isn't given).
    const adultBefore = opts.day ? `${Number(opts.day.slice(0, 4)) - 18}${opts.day.slice(4)}` : null;
    const children = rest.filter((p) => !!p.dob && (!adultBefore || p.dob > adultBefore)).sort(olderFirst);
    const first = children[0];
    if (first) {
      rest.splice(rest.indexOf(first), 1);
      out.push({ id: first.id, reason: 'Day 1, first case: older, larger child' });
    }
  }
  if (rules.youngestFirst) rest.sort(youngerFirst);
  for (const p of rest) out.push({ id: p.id, reason: rules.youngestFirst ? 'Youngest first' : 'In the order planned' });
  return out;
}

export interface OrderDayCase extends OrderPatient {
  status?: string | null;
  standby?: boolean;
  cancelled?: boolean;
  listPosition: number | null;
  createdAt?: string;
}

/**
 * "Order this day" for one room: started cases keep their places at the top; planned cases
 * follow the mission's rules. Returns every ordered case with its new place and reason.
 * Standby and cancelled cases are left out (they are listed apart).
 */
export function orderRoomDay(
  cases: readonly OrderDayCase[],
  opts: { firstOfMission: boolean; rules?: Partial<SuggestRules>; day?: string | null },
): Array<{ id: string; listPosition: number; reason: string }> {
  const live = cases.filter((c) => !c.standby && !c.cancelled);
  const byPlace = (a: OrderDayCase, b: OrderDayCase) =>
    (a.listPosition ?? Number.MAX_SAFE_INTEGER) - (b.listPosition ?? Number.MAX_SAFE_INTEGER) ||
    (a.createdAt ?? '').localeCompare(b.createdAt ?? '');
  const started = live.filter((c) => c.status && c.status !== 'planned').sort(byPlace);
  const planned = live.filter((c) => !c.status || c.status === 'planned');
  const ordered = orderByRules(planned, { firstOfMission: opts.firstOfMission, roomWasEmpty: started.length === 0, rules: opts.rules, day: opts.day });
  return [
    ...started.map((c, i) => ({ id: c.id, listPosition: i + 1, reason: 'Started: stays in place' })),
    ...ordered.map((o, i) => ({ id: o.id, listPosition: started.length + i + 1, reason: o.reason })),
  ];
}

interface RoomDay {
  day: string;
  room: string;
  used: number;
  maxPos: number;
  hadCases: boolean;
}

interface Interval {
  day: string;
  room: string;
  start: number;
  end: number;
}

/** Start and end minutes of each case in a room's day: list order, back to back from 0. */
function roomTimes(rows: ReadonlyArray<{ id: string; minutes: number; listPosition: number | null; createdAt?: string }>): Map<string, { start: number; end: number }> {
  const sorted = [...rows].sort(
    (a, b) =>
      (a.listPosition ?? Number.MAX_SAFE_INTEGER) - (b.listPosition ?? Number.MAX_SAFE_INTEGER) ||
      (a.createdAt ?? '').localeCompare(b.createdAt ?? '') ||
      a.id.localeCompare(b.id),
  );
  const out = new Map<string, { start: number; end: number }>();
  let t = 0;
  for (const r of sorted) {
    out.set(r.id, { start: t, end: t + r.minutes });
    t += r.minutes;
  }
  return out;
}

const ROLE_FROM_TEAM: Array<[keyof RoomTeam, AssignmentRole, string]> = [
  ['surgeon', 'surgeon', 'Surgeon'],
  ['anesthesia', 'anesthesia_provider', 'Anesthesia'],
  ['assistant', 'assistant', 'Assistant'],
];

function shortName(name: string): string {
  return name.trim() || 'Someone';
}

/** The plan the rules suggest. Adds cases only; `existing` is never changed. */
export function suggestPlan(input: SuggestInput): SuggestResult {
  const rules = { ...DEFAULT_SUGGEST_RULES, ...input.rules };
  const dayMinutes = input.dayMinutes && input.dayMinutes > 0 ? input.dayMinutes : SUGGEST_DAY_MINUTES;
  const locked = new Set(input.lockedDays ?? []);
  const days = [...new Set(input.days)].filter((d) => !locked.has(d)).sort();
  const rooms = [...new Set(input.rooms.map((r) => r.trim()).filter(Boolean))];
  const teams = input.teams ?? {};
  const misses: SuggestMiss[] = [];
  const placements: SuggestPlacement[] = [];

  const live = input.existing.filter((c) => !c.cancelled);
  const planned = new Set(live.map((c) => c.patientId));
  const seen = new Set<string>();
  const pool = input.pool.filter((p) => {
    if (seen.has(p.id)) return false;
    seen.add(p.id);
    if (planned.has(p.id)) {
      misses.push({ patientId: p.id, reason: 'Already has a case' });
      return false;
    }
    return true;
  });

  if (rooms.length === 0 || days.length === 0) {
    const reason = rooms.length === 0 ? 'No rooms set for this mission' : 'No open days to plan';
    return { placements, misses: [...misses, ...pool.map((p) => ({ patientId: p.id, reason }))] };
  }

  // Room-days and what they already hold.
  const roomDays = new Map<string, RoomDay>();
  for (const d of days) for (const r of rooms) roomDays.set(teamKey(d, r), { day: d, room: r, used: 0, maxPos: 0, hadCases: false });
  const standbyDays = new Set<string>();
  const surgeonLoad = new Map<string, number>();
  for (const c of live) {
    if (!c.day) continue;
    if (c.standby) {
      standbyDays.add(c.day);
      continue;
    }
    const rd = c.room ? roomDays.get(teamKey(c.day, c.room.trim())) : undefined;
    if (rd) {
      rd.used += caseMinutes(c.minutes);
      rd.maxPos = c.listPosition != null ? Math.max(rd.maxPos, c.listPosition) : rd.maxPos + 1;
      rd.hadCases = true;
    }
    for (const p of c.people) if (p.role === 'surgeon') surgeonLoad.set(personKey(p), (surgeonLoad.get(personKey(p)) ?? 0) + caseMinutes(c.minutes));
  }

  const minutesOf = (p: SuggestPatient) => caseMinutes(p.plannedMinutes);
  const complexOf = (p: SuggestPatient) => p.complex ?? minutesOf(p) >= SUGGEST_COMPLEX_MINUTES;
  const queue = [...pool].sort(
    (a, b) =>
      priorityRank(b.priority) - priorityRank(a.priority) ||
      (rules.complexEarly ? Number(complexOf(b)) - Number(complexOf(a)) : 0) ||
      minutesOf(b) - minutesOf(a) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );

  interface Draft {
    patient: SuggestPatient;
    rd: RoomDay;
    minutes: number;
    reasons: string[];
    surgeon: SuggestPerson | null;
  }
  const placed: Draft[] = [];
  const left: Array<{ patient: SuggestPatient; reason: string; full: boolean }> = [];

  for (const p of queue) {
    const m = minutesOf(p);
    const spec0 = (p.specialties ?? [])[0];
    if (input.missionSurgeons && input.missionSurgeons.length > 0 && spec0 && !input.missionSurgeons.some((s) => surgeonFits(s, p))) {
      left.push({ patient: p, reason: `No ${spec0} surgeon on this mission`, full: false });
      continue;
    }
    if (m > dayMinutes) {
      left.push({ patient: p, reason: `Longer than a whole day (${m} min)`, full: false });
      continue;
    }
    let chosen: RoomDay | null = null;
    let teamSurgeon: SuggestPerson | null = null;
    let timeButNoSurgeon = false;
    for (const d of days) {
      const fits: Array<{ rd: RoomDay; surgeon: SuggestPerson | null }> = [];
      for (const r of rooms) {
        const rd = roomDays.get(teamKey(d, r))!;
        if (rd.used + m > dayMinutes) continue;
        const s = teams[teamKey(d, r)]?.surgeon ?? null;
        if (s && !surgeonFits(s, p)) {
          timeButNoSurgeon = true;
          continue;
        }
        fits.push({ rd, surgeon: s && surgeonFits(s, p) ? s : null });
      }
      if (fits.length === 0) continue;
      const withSurgeon = fits.filter((f) => f.surgeon && (p.specialties ?? []).length > 0);
      let pick = fits[0]!;
      if (rules.balanceSurgeons && withSurgeon.length > 1) {
        pick = [...withSurgeon].sort((a, b) => (surgeonLoad.get(personKey(a.surgeon!)) ?? 0) - (surgeonLoad.get(personKey(b.surgeon!)) ?? 0))[0]!;
      } else if (withSurgeon.length > 0) {
        pick = withSurgeon[0]!;
      }
      chosen = pick.rd;
      teamSurgeon = pick.surgeon ?? teams[teamKey(pick.rd.day, pick.rd.room)]?.surgeon ?? null;
      break;
    }
    if (!chosen) {
      const spec = (p.specialties ?? [])[0];
      left.push({
        patient: p,
        reason: timeButNoSurgeon && spec ? `No ${spec} surgeon on a room team with time left` : 'Days full',
        full: !timeButNoSurgeon,
      });
      continue;
    }
    chosen.used += m;
    const reasons: string[] = [];
    if (priorityRank(p.priority) >= 3) reasons.push(`${p.priority}: first day with time`);
    else if (rules.complexEarly && complexOf(p)) reasons.push('Complex case: early in the trip');
    else reasons.push("First day with time");
    if (teamSurgeon) {
      surgeonLoad.set(personKey(teamSurgeon), (surgeonLoad.get(personKey(teamSurgeon)) ?? 0) + m);
      const spec = (p.specialties ?? [])[0];
      reasons.push(spec ? `${spec} → ${shortName(teamSurgeon.name)}${rules.balanceSurgeons ? ', least booked' : ''}` : `Room team: ${shortName(teamSurgeon.name)}`);
    }
    placed.push({ patient: p, rd: chosen, minutes: m, reasons, surgeon: teamSurgeon });
  }

  // One standby per day from what didn't fit for lack of time.
  const standby: Array<{ patient: SuggestPatient; day: string; minutes: number }> = [];
  if (rules.keepStandby) {
    for (const d of days) {
      if (standbyDays.has(d)) continue;
      const i = left.findIndex((l) => l.full);
      if (i < 0) break;
      const [l] = left.splice(i, 1);
      standby.push({ patient: l!.patient, day: d, minutes: minutesOf(l!.patient) });
      standbyDays.add(d);
    }
  }
  for (const l of left) misses.push({ patientId: l.patient.id, reason: l.reason });

  // Order each room-day's new cases and number them after what is there.
  const byRoomDay = new Map<string, Draft[]>();
  for (const d of placed) {
    const k = teamKey(d.rd.day, d.rd.room);
    byRoomDay.set(k, [...(byRoomDay.get(k) ?? []), d]);
  }
  const keys = [...byRoomDay.keys()].sort((a, b) => {
    const [da, ra] = a.split('|');
    const [db, rb] = b.split('|');
    return da!.localeCompare(db!) || rooms.indexOf(ra!) - rooms.indexOf(rb!);
  });
  const ordered: Array<Draft & { pos: number }> = [];
  for (const k of keys) {
    const list = byRoomDay.get(k)!;
    const rd = list[0]!.rd;
    const order = orderByRules(
      list.map((d) => ({ id: d.patient.id, dob: d.patient.dob, weightKg: d.patient.weightKg })),
      { firstOfMission: !!input.firstMissionDay && rd.day === input.firstMissionDay, roomWasEmpty: !rd.hadCases, rules, day: rd.day },
    );
    order.forEach((o, i) => {
      const d = list.find((x) => x.patient.id === o.id)!;
      d.reasons.push(o.reason);
      ordered.push({ ...d, pos: rd.maxPos + i + 1 });
    });
  }

  // People from room teams, never two rooms at once.
  const intervals = new Map<string, Interval[]>();
  const addInterval = (who: string, iv: Interval) => intervals.set(who, [...(intervals.get(who) ?? []), iv]);
  const timesByRoomDay = new Map<string, Map<string, { start: number; end: number }>>();
  for (const k of new Set([...keys, ...live.filter((c) => c.day && c.room && !c.standby).map((c) => teamKey(c.day!, c.room!.trim()))])) {
    const [day, room] = k.split('|') as [string, string];
    const rows = [
      ...live
        .filter((c) => c.day === day && (c.room ?? '').trim() === room && !c.standby)
        .map((c) => ({ id: `e:${c.id}`, minutes: caseMinutes(c.minutes), listPosition: c.listPosition, createdAt: c.createdAt })),
      ...ordered.filter((o) => o.rd.day === day && o.rd.room === room).map((o) => ({ id: `n:${o.patient.id}`, minutes: o.minutes, listPosition: o.pos })),
    ];
    timesByRoomDay.set(k, roomTimes(rows));
  }
  for (const c of live) {
    if (!c.day || !c.room || c.standby) continue;
    const t = timesByRoomDay.get(teamKey(c.day, c.room.trim()))?.get(`e:${c.id}`);
    if (!t) continue;
    for (const p of c.people) addInterval(personKey(p), { day: c.day, room: c.room.trim(), ...t });
  }
  const clash = (who: string, iv: Interval) =>
    (intervals.get(who) ?? []).find((x) => x.day === iv.day && x.room !== iv.room && x.start < iv.end && iv.start < x.end) ?? null;

  for (const o of ordered) {
    const team = teams[teamKey(o.rd.day, o.rd.room)];
    const t = timesByRoomDay.get(teamKey(o.rd.day, o.rd.room))!.get(`n:${o.patient.id}`)!;
    const iv: Interval = { day: o.rd.day, room: o.rd.room, ...t };
    const people: SuggestPlacementPerson[] = [];
    if (!team) o.reasons.push('Surgeon left open (no room team)');
    else {
      for (const [slot, role, word] of ROLE_FROM_TEAM) {
        const person = team[slot];
        if (!person) {
          if (slot === 'surgeon') o.reasons.push('No surgeon on the room team: left open');
          continue;
        }
        if (slot === 'surgeon' && !surgeonFits(person, o.patient)) continue;
        const other = clash(personKey(person), iv);
        if (other) {
          o.reasons.push(`${shortName(person.name)} is in ${other.room} then: ${word.toLowerCase()} left open`);
          continue;
        }
        addInterval(personKey(person), iv);
        people.push({ role, userId: person.userId, name: person.name });
      }
    }
    placements.push({
      patientId: o.patient.id,
      day: o.rd.day,
      room: o.rd.room,
      listPosition: o.pos,
      minutes: o.minutes,
      standby: false,
      operation: o.patient.operation?.trim() || null,
      people,
      reasons: o.reasons,
    });
  }
  for (const s of standby) {
    placements.push({
      patientId: s.patient.id,
      day: s.day,
      room: null,
      listPosition: null,
      minutes: s.minutes,
      standby: true,
      operation: s.patient.operation?.trim() || null,
      people: [],
      reasons: [`Standby on ${dayLabel(s.day)}: done if time allows`, 'Surgeon left open (no room team)'],
    });
  }
  return { placements, misses };
}

/** Every day from `from` to `to`, both in (at most 62). */
export function suggestDays(from: string, to: string, notBefore?: string | null): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 62; d = addDays(d, 1)) if (!notBefore || d >= notBefore) out.push(d);
  return out;
}
