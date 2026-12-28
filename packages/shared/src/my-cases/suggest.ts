// packages/shared/src/my-cases/suggest.ts
// "Suggest a plan" and "Order this day" without a model (docs/features/my-cases/next.md, §4):
// a short list of rules a mission already follows, plus packing cases into room-days by
// minutes. Pure, so the web and the phone (offline) run the same code and tests pin it.
//
// Hard limits (always): a room-day is never filled past its length; nobody is put in two rooms
// at the same time; locked days are not touched; nothing already planned moves (the result only
// adds cases); a surgeon only takes a patient of their specialty.
//
// Packing (scheduling assistant setting): `spread` fills each room-day up to a target (80% by
// default) before any room-day goes past it; `fill` fills the first days first.
// Rules (each on or off with a weight 1-5): complex cases early in the trip; first and last
// days simple cases only; one standby patient per day; day 1 starts with an older, larger
// child; then youngest first; surgeons of one specialty balanced by planned minutes. The
// weight counts where rules pull against each other: which day and room a case goes to.
// People (setting): `room_teams` fills empty roles from the room's team for that day;
// `by_load` picks a surgeon of the patient's specialty with the fewest planned minutes in the
// range (ties by name), and anesthesia and assistant still come from the room team.
// Minutes: planned minutes, else the planned minutes from clearing (when the setting is on),
// else the learned duration of the operation, else the specialty default, else 60.

import { addDays, dayLabel } from './days';
import type { AssignmentRole } from './api';

export const SUGGEST_DEFAULT_MINUTES = 60;
/** A day's length when the mission has no day start and end: 08:00 to 16:00. */
export const SUGGEST_DAY_START = '08:00';
export const SUGGEST_DAY_END = '16:00';
export const SUGGEST_DAY_MINUTES = 480;
/** A case planned this long or longer counts as complex when the input doesn't say. */
export const SUGGEST_COMPLEX_MINUTES = 120;
export const SUGGEST_FILL_TARGET = 80;
export const SUGGEST_WEIGHT_MIN = 1;
export const SUGGEST_WEIGHT_MAX = 5;
export const SUGGEST_WEIGHT_DEFAULT = 3;

export const SUGGEST_RULE_KEYS = [
  'complexEarly',
  'simpleEnds',
  'keepStandby',
  'day1OlderFirst',
  'youngestFirst',
  'balanceSurgeons',
] as const;
export type SuggestRuleKey = (typeof SUGGEST_RULE_KEYS)[number];

export const SUGGEST_PACKINGS = ['spread', 'fill'] as const;
export type SuggestPacking = (typeof SUGGEST_PACKINGS)[number];
export const SUGGEST_PEOPLE_MODES = ['room_teams', 'by_load'] as const;
export type SuggestPeopleMode = (typeof SUGGEST_PEOPLE_MODES)[number];

export interface SuggestRuleSetting {
  on: boolean;
  /** 1 (counts little) to 5 (counts most). */
  weight: number;
}

export interface SuggestSettings {
  rules: Record<SuggestRuleKey, SuggestRuleSetting>;
  packing: SuggestPacking;
  /** Percent of a room-day `spread` fills before any room-day goes past it (50-100). */
  fillTarget: number;
  peopleMode: SuggestPeopleMode;
  /** Use the planned operation and minutes written when the patient was cleared. */
  useClearing: boolean;
  /** Default minutes per specialty (as written on the chart, any case). */
  specialtyMinutes: Record<string, number>;
  /** HH:MM, mission time. */
  dayStart: string;
  dayEnd: string;
}

const rule = (on = true, weight = SUGGEST_WEIGHT_DEFAULT): SuggestRuleSetting => ({ on, weight });

export const DEFAULT_SUGGEST_SETTINGS: Readonly<SuggestSettings> = Object.freeze({
  rules: {
    complexEarly: rule(),
    simpleEnds: rule(),
    keepStandby: rule(),
    day1OlderFirst: rule(),
    youngestFirst: rule(),
    balanceSurgeons: rule(),
  },
  packing: 'spread',
  fillTarget: SUGGEST_FILL_TARGET,
  peopleMode: 'room_teams',
  useClearing: true,
  specialtyMinutes: {},
  dayStart: SUGGEST_DAY_START,
  dayEnd: SUGGEST_DAY_END,
});

/** Settings as sent (any part missing or out of range) → complete settings. */
export type SuggestSettingsInput = Partial<Omit<SuggestSettings, 'rules'>> & {
  rules?: Partial<Record<SuggestRuleKey, Partial<SuggestRuleSetting> | boolean>>;
};

const clampInt = (n: unknown, lo: number, hi: number, dflt: number): number =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : dflt;

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Minutes after midnight of `HH:MM`, or null. */
export function clockMinutes(value: string | null | undefined): number | null {
  const m = HHMM.exec((value ?? '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function resolveSuggestSettings(input?: SuggestSettingsInput | null): SuggestSettings {
  const d = DEFAULT_SUGGEST_SETTINGS;
  const rules = {} as Record<SuggestRuleKey, SuggestRuleSetting>;
  for (const k of SUGGEST_RULE_KEYS) {
    const given = input?.rules?.[k];
    const base = d.rules[k];
    if (typeof given === 'boolean') rules[k] = { on: given, weight: base.weight };
    else
      rules[k] = {
        on: typeof given?.on === 'boolean' ? given.on : base.on,
        weight: clampInt(given?.weight, SUGGEST_WEIGHT_MIN, SUGGEST_WEIGHT_MAX, base.weight),
      };
  }
  const specialtyMinutes: Record<string, number> = {};
  for (const [k, v] of Object.entries(input?.specialtyMinutes ?? {})) {
    if (k.trim() && typeof v === 'number' && Number.isFinite(v) && v > 0) specialtyMinutes[k.trim()] = Math.min(1440, Math.round(v));
  }
  const dayStart = clockMinutes(input?.dayStart) != null ? input!.dayStart!.trim() : d.dayStart;
  const dayEnd = clockMinutes(input?.dayEnd) != null ? input!.dayEnd!.trim() : d.dayEnd;
  return {
    rules,
    packing: input?.packing === 'fill' ? 'fill' : 'spread',
    fillTarget: clampInt(input?.fillTarget, 50, 100, d.fillTarget),
    peopleMode: input?.peopleMode === 'by_load' ? 'by_load' : 'room_teams',
    useClearing: typeof input?.useClearing === 'boolean' ? input.useClearing : d.useClearing,
    specialtyMinutes,
    dayStart,
    dayEnd,
  };
}

/** The length of a day from its start and end (480 when the end is not after the start). */
export function dayLengthMinutes(dayStart: string | null | undefined, dayEnd: string | null | undefined): number {
  const s = clockMinutes(dayStart);
  const e = clockMinutes(dayEnd);
  return s != null && e != null && e > s ? e - s : SUGGEST_DAY_MINUTES;
}

export interface SuggestPerson {
  userId: string | null;
  name: string;
  specialties?: readonly string[] | null;
}

/** A room's people for one day. Any role may be missing. */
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
  /** Minutes a planner already wrote for this patient's case. */
  plannedMinutes?: number | null;
  /** The planned operation and minutes written when the patient was cleared. */
  clearingOperation?: string | null;
  clearingMinutes?: number | null;
  /** The usual minutes of this operation (median of finished cases), when known. */
  learnedMinutes?: number | null;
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
  /** Overrides the length from the settings' day start and end. */
  dayMinutes?: number;
  /** Day 1 of the mission (the day-1 rule). */
  firstMissionDay?: string | null;
  /** The mission's last day (the simple-ends rule); the last open day when not given. */
  lastMissionDay?: string | null;
  lockedDays?: readonly string[];
  /** Cleared patients with no case (the Waiting pool). */
  pool: readonly SuggestPatient[];
  /** Everything already planned, published or in the draft. Never moved. */
  existing: readonly SuggestExistingCase[];
  /** Room teams by `${day}|${room}`. */
  teams?: Readonly<Record<string, RoomTeam>>;
  /**
   * The mission's surgeons. A patient whose specialties none of them holds is left waiting with
   * that reason; `by_load` picks from them.
   */
  missionSurgeons?: readonly SuggestPerson[];
  settings?: SuggestSettingsInput | null;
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

const validMinutes = (m: number | null | undefined): m is number => typeof m === 'number' && Number.isFinite(m) && m > 0;

export function caseMinutes(m: number | null | undefined): number {
  return validMinutes(m) ? Math.round(m) : SUGGEST_DEFAULT_MINUTES;
}

const norm = (s: string) => s.trim().toLowerCase();

/**
 * A new case's minutes and where they came from: planned, else clearing (when used), else
 * learned, else the specialty default, else 60.
 */
export function minutesFor(
  p: Pick<SuggestPatient, 'plannedMinutes' | 'clearingMinutes' | 'learnedMinutes' | 'specialties'>,
  settings: Pick<SuggestSettings, 'useClearing' | 'specialtyMinutes'> = DEFAULT_SUGGEST_SETTINGS,
): { minutes: number; reason: string } {
  if (validMinutes(p.plannedMinutes)) return { minutes: Math.round(p.plannedMinutes), reason: `${Math.round(p.plannedMinutes)} min as planned` };
  if (settings.useClearing && validMinutes(p.clearingMinutes))
    return { minutes: Math.round(p.clearingMinutes), reason: `${Math.round(p.clearingMinutes)} min from clearing` };
  if (validMinutes(p.learnedMinutes))
    return { minutes: Math.round(p.learnedMinutes), reason: `${Math.round(p.learnedMinutes)} min: usual for this operation` };
  const byKey = new Map(Object.entries(settings.specialtyMinutes).map(([k, v]) => [norm(k), { k, v }]));
  for (const s of p.specialties ?? []) {
    const hit = byKey.get(norm(s));
    if (hit && validMinutes(hit.v)) return { minutes: Math.round(hit.v), reason: `${Math.round(hit.v)} min: ${hit.k} default` };
  }
  return { minutes: SUGGEST_DEFAULT_MINUTES, reason: `${SUGGEST_DEFAULT_MINUTES} min: no minutes known` };
}

/** The operation a new case gets: from clearing when used and written, else the patient's. */
export function operationFor(p: Pick<SuggestPatient, 'operation' | 'clearingOperation'>, useClearing: boolean): string | null {
  if (useClearing && p.clearingOperation?.trim()) return p.clearingOperation.trim();
  return p.operation?.trim() || null;
}

/** Does this surgeon hold one of the patient's specialties? A patient with none fits anyone. */
export function surgeonFits(surgeon: SuggestPerson | null | undefined, patient: Pick<SuggestPatient, 'specialties'>): boolean {
  const want = (patient.specialties ?? []).map(norm).filter(Boolean);
  if (want.length === 0 || !surgeon) return true;
  const has = new Set((surgeon.specialties ?? []).map(norm));
  return want.some((w) => has.has(w));
}

/** Strict: the surgeon holds one of the patient's specialties (a patient with none fits nobody). */
function surgeonHoldsSpecialty(surgeon: SuggestPerson, patient: Pick<SuggestPatient, 'specialties'>): boolean {
  const want = (patient.specialties ?? []).map(norm).filter(Boolean);
  if (want.length === 0) return false;
  const has = new Set((surgeon.specialties ?? []).map(norm));
  return want.some((w) => has.has(w));
}

const personKey = (p: { userId: string | null; name: string }) => p.userId ?? `name:${p.name}`;

interface OrderPatient {
  id: string;
  dob?: string | null;
  weightKg?: number | null;
}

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

/**
 * The order of new cases in one room's day: day 1 of an empty room starts with an older,
 * larger child, then youngest first. Returns ids with the reason each place has.
 */
export function orderByRules(
  items: readonly OrderPatient[],
  opts: { firstOfMission: boolean; roomWasEmpty: boolean; settings?: SuggestSettingsInput | null; day?: string | null },
): Array<{ id: string; reason: string }> {
  const { rules } = resolveSuggestSettings(opts.settings);
  const rest = [...items];
  const out: Array<{ id: string; reason: string }> = [];
  if (opts.firstOfMission && opts.roomWasEmpty && rules.day1OlderFirst.on && rest.length > 0) {
    // The oldest child (under 18 on the day; any known age when the day isn't given).
    const adultBefore = opts.day ? `${Number(opts.day.slice(0, 4)) - 18}${opts.day.slice(4)}` : null;
    const children = rest.filter((p) => !!p.dob && (!adultBefore || p.dob > adultBefore)).sort(olderFirst);
    const first = children[0];
    if (first) {
      rest.splice(rest.indexOf(first), 1);
      out.push({ id: first.id, reason: 'Day 1, first case: older, larger child' });
    }
  }
  if (rules.youngestFirst.on) rest.sort(youngerFirst);
  for (const p of rest) out.push({ id: p.id, reason: rules.youngestFirst.on ? 'Youngest first' : 'In the order planned' });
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
  opts: { firstOfMission: boolean; settings?: SuggestSettingsInput | null; day?: string | null },
): Array<{ id: string; listPosition: number; reason: string }> {
  const live = cases.filter((c) => !c.standby && !c.cancelled);
  const byPlace = (a: OrderDayCase, b: OrderDayCase) =>
    (a.listPosition ?? Number.MAX_SAFE_INTEGER) - (b.listPosition ?? Number.MAX_SAFE_INTEGER) ||
    (a.createdAt ?? '').localeCompare(b.createdAt ?? '');
  const started = live.filter((c) => c.status && c.status !== 'planned').sort(byPlace);
  const planned = live.filter((c) => !c.status || c.status === 'planned').sort(byPlace);
  const ordered = orderByRules(planned, {
    firstOfMission: opts.firstOfMission,
    roomWasEmpty: started.length === 0,
    settings: opts.settings,
    day: opts.day,
  });
  return [
    ...started.map((c, i) => ({ id: c.id, listPosition: i + 1, reason: 'Started: stays in place' })),
    ...ordered.map((o, i) => ({ id: o.id, listPosition: started.length + i + 1, reason: o.reason })),
  ];
}

interface RoomDay {
  day: string;
  room: string;
  dayIndex: number;
  roomIndex: number;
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
function roomTimes(
  rows: ReadonlyArray<{ id: string; minutes: number; listPosition: number | null; createdAt?: string }>,
): Map<string, { start: number; end: number }> {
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

const TEAM_ROLES: Array<[keyof RoomTeam, AssignmentRole, string]> = [
  ['surgeon', 'surgeon', 'Surgeon'],
  ['anesthesia', 'anesthesia_provider', 'Anesthesia'],
  ['assistant', 'assistant', 'Assistant'],
];

function shortName(name: string): string {
  return name.trim() || 'Someone';
}

/** How much a rule counts in the day choice: 0 when off, else weight / max. */
const pull = (r: SuggestRuleSetting) => (r.on ? r.weight / SUGGEST_WEIGHT_MAX : 0);

/** The plan the rules suggest. Adds cases only; `existing` is never changed. */
export function suggestPlan(input: SuggestInput): SuggestResult {
  const settings = resolveSuggestSettings(input.settings);
  const { rules } = settings;
  const dayMinutes = input.dayMinutes && input.dayMinutes > 0 ? input.dayMinutes : dayLengthMinutes(settings.dayStart, settings.dayEnd);
  const target = Math.floor((dayMinutes * settings.fillTarget) / 100);
  const locked = new Set(input.lockedDays ?? []);
  const rangeDays = new Set([...input.days, ...locked]);
  const days = [...new Set(input.days)].filter((d) => !locked.has(d)).sort();
  const rooms = [...new Set(input.rooms.map((r) => r.trim()).filter(Boolean))];
  const teams = input.teams ?? {};
  const byLoad = settings.peopleMode === 'by_load';
  const surgeons = (input.missionSurgeons ?? []).filter((s) => !!s.name.trim());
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

  const firstDay = input.firstMissionDay ?? days[0]!;
  const lastDay = input.lastMissionDay ?? days[days.length - 1]!;

  // Room-days and what they already hold.
  const roomDays = new Map<string, RoomDay>();
  days.forEach((d, di) =>
    rooms.forEach((r, ri) => roomDays.set(teamKey(d, r), { day: d, room: r, dayIndex: di, roomIndex: ri, used: 0, maxPos: 0, hadCases: false })),
  );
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
    if (rangeDays.has(c.day))
      for (const p of c.people) if (p.role === 'surgeon') surgeonLoad.set(personKey(p), (surgeonLoad.get(personKey(p)) ?? 0) + caseMinutes(c.minutes));
  }

  const sized = new Map(pool.map((p) => [p.id, minutesFor(p, settings)]));
  const minutesOf = (p: SuggestPatient) => sized.get(p.id)!.minutes;
  const complexOf = (p: SuggestPatient) => p.complex ?? minutesOf(p) >= SUGGEST_COMPLEX_MINUTES;
  const queue = [...pool].sort(
    (a, b) =>
      priorityRank(b.priority) - priorityRank(a.priority) ||
      (rules.complexEarly.on ? Number(complexOf(b)) - Number(complexOf(a)) : 0) ||
      minutesOf(b) - minutesOf(a) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );

  interface Draft {
    patient: SuggestPatient;
    rd: RoomDay;
    minutes: number;
    reasons: string[];
  }
  const placed: Draft[] = [];
  const left: Array<{ patient: SuggestPatient; reason: string; full: boolean }> = [];
  const lastIndex = Math.max(1, days.length - 1);
  const maxLoad = () => Math.max(1, ...surgeonLoad.values());

  for (const p of queue) {
    const m = minutesOf(p);
    const spec0 = (p.specialties ?? [])[0];
    const someone = surgeons.length > 0 && spec0 ? surgeons.some((s) => surgeonFits(s, p)) : true;
    if (!someone) {
      left.push({ patient: p, reason: `No ${spec0} surgeon on this mission`, full: false });
      continue;
    }
    if (m > dayMinutes) {
      left.push({ patient: p, reason: `Longer than a whole day (${m} min)`, full: false });
      continue;
    }
    const complex = complexOf(p);
    const urgent = priorityRank(p.priority) >= 3;
    // Room-days that keep the hard limits.
    let timeButNoSurgeon = false;
    const fits: Array<{ rd: RoomDay; surgeon: SuggestPerson | null }> = [];
    for (const rd of roomDays.values()) {
      if (rd.used + m > dayMinutes) continue;
      const s = byLoad ? null : (teams[teamKey(rd.day, rd.room)]?.surgeon ?? null);
      if (s && !surgeonFits(s, p)) {
        timeButNoSurgeon = true;
        continue;
      }
      fits.push({ rd, surgeon: s });
    }
    if (fits.length === 0) {
      left.push({
        patient: p,
        reason: timeButNoSurgeon && spec0 ? `No ${spec0} surgeon on a room team with time left` : 'Days full',
        full: !timeButNoSurgeon,
      });
      continue;
    }
    // Spread: room-days that stay at or under the target come first; only when none can take
    // the case does one go past it. Fill: the earliest day with room.
    let candidates = fits;
    let overTarget = false;
    if (settings.packing === 'spread') {
      const under = fits.filter((f) => f.rd.used + m <= target);
      if (under.length > 0) candidates = under;
      else overTarget = true;
    } else {
      const firstIndex = Math.min(...fits.map((f) => f.rd.dayIndex));
      candidates = fits.filter((f) => f.rd.dayIndex === firstIndex);
    }
    const cost = (f: { rd: RoomDay; surgeon: SuggestPerson | null }) => {
      const frac = f.rd.dayIndex / lastIndex;
      let c = 0;
      // Urgent cases always take the first day with time.
      if (urgent) c += frac * 10;
      // Spread: the emptiest room-day first.
      if (settings.packing === 'spread') c += (f.rd.used + m) / dayMinutes;
      if (complex) {
        c += pull(rules.complexEarly) * 2 * frac;
        const end = f.rd.day === firstDay || f.rd.day === lastDay;
        if (end && days.length > 2) c += pull(rules.simpleEnds) * 2;
      }
      if (f.surgeon && (p.specialties ?? []).length > 0) c += (pull(rules.balanceSurgeons) * (surgeonLoad.get(personKey(f.surgeon)) ?? 0)) / maxLoad();
      return c + frac * 0.001 + f.rd.roomIndex * 0.0001;
    };
    const pick = [...candidates].sort((a, b) => cost(a) - cost(b))[0]!;
    const chosen = pick.rd;
    chosen.used += m;
    const reasons: string[] = [];
    if (urgent) reasons.push(`${p.priority}: first day with time`);
    else if (complex && rules.complexEarly.on) reasons.push('Complex case: early in the trip');
    else if (settings.packing === 'spread') reasons.push(overTarget ? `Every day past ${settings.fillTarget}%: least full day` : 'Spread: least full day');
    else reasons.push('First day with time');
    if (complex && rules.simpleEnds.on && days.length > 2 && chosen.day !== firstDay && chosen.day !== lastDay) reasons.push('Not on the first or last day');
    reasons.push(sized.get(p.id)!.reason);
    if (pick.surgeon) {
      surgeonLoad.set(personKey(pick.surgeon), (surgeonLoad.get(personKey(pick.surgeon)) ?? 0) + m);
      reasons.push(
        spec0 ? `${spec0} → ${shortName(pick.surgeon.name)}${rules.balanceSurgeons.on ? ', least booked' : ''}` : `Room team: ${shortName(pick.surgeon.name)}`,
      );
    }
    placed.push({ patient: p, rd: chosen, minutes: m, reasons });
  }

  // One standby per day from what didn't fit for lack of time.
  const standby: Array<{ patient: SuggestPatient; day: string; minutes: number }> = [];
  if (rules.keepStandby.on) {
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
    const ra = roomDays.get(a)!;
    const rb = roomDays.get(b)!;
    return ra.dayIndex - rb.dayIndex || ra.roomIndex - rb.roomIndex;
  });
  const ordered: Array<Draft & { pos: number }> = [];
  for (const k of keys) {
    const list = byRoomDay.get(k)!;
    const rd = list[0]!.rd;
    const order = orderByRules(
      list.map((d) => ({ id: d.patient.id, dob: d.patient.dob, weightKg: d.patient.weightKg })),
      { firstOfMission: !!input.firstMissionDay && rd.day === input.firstMissionDay, roomWasEmpty: !rd.hadCases, settings, day: rd.day },
    );
    order.forEach((o, i) => {
      const d = list.find((x) => x.patient.id === o.id)!;
      d.reasons.push(o.reason);
      ordered.push({ ...d, pos: rd.maxPos + i + 1 });
    });
  }

  // People, never two rooms at once.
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
    if (byLoad) {
      const spec = (o.patient.specialties ?? [])[0];
      if (!spec) o.reasons.push('No specialty on the chart: surgeon left open');
      else {
        const ranked = surgeons
          .filter((s) => surgeonHoldsSpecialty(s, o.patient))
          .sort((a, b) => (surgeonLoad.get(personKey(a)) ?? 0) - (surgeonLoad.get(personKey(b)) ?? 0) || a.name.localeCompare(b.name));
        const free = ranked.find((s) => !clash(personKey(s), iv));
        if (free) {
          addInterval(personKey(free), iv);
          surgeonLoad.set(personKey(free), (surgeonLoad.get(personKey(free)) ?? 0) + o.minutes);
          people.push({ role: 'surgeon', userId: free.userId, name: free.name });
          o.reasons.push(`${spec} → ${shortName(free.name)}, fewest planned minutes`);
        } else o.reasons.push(ranked.length ? `Every ${spec} surgeon is in another room then: left open` : `No ${spec} surgeon on this mission: left open`);
      }
    }
    if (!team) {
      if (!byLoad) o.reasons.push('Surgeon left open (no room team)');
    } else {
      for (const [slot, role, word] of TEAM_ROLES) {
        if (byLoad && slot === 'surgeon') continue;
        const person = team[slot];
        if (!person) {
          if (slot === 'surgeon') o.reasons.push('No surgeon on the room team: left open');
          continue;
        }
        if (slot === 'surgeon' && !surgeonFits(person, o.patient)) continue;
        if (people.some((x) => personKey(x) === personKey(person))) continue;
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
      operation: operationFor(o.patient, settings.useClearing),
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
      operation: operationFor(s.patient, settings.useClearing),
      people: [],
      reasons: [`Standby on ${dayLabel(s.day)}: done if time allows`, sized.get(s.patient.id)!.reason, 'Surgeon left open (standby)'],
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
