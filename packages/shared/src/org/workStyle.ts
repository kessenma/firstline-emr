// packages/shared/src/org/workStyle.ts
//
// Programs groundwork (docs/features/programs/README.md, Phase 0, PRG6): how an organisation
// works, its word for "mission", the month its quarters start and its time zone. Stored on the
// organisation profile row and `missions.kind`; every default keeps today's behaviour, and
// nothing shows them yet (Phase 1 and 2 read them). Pure, so the web and the phone share the
// lists and the checks.

/** A mission row's kind (D1): a trip with dates, or an ongoing program. */
export type MissionKind = "mission" | "program";
export const MISSION_KINDS: readonly MissionKind[] = ["mission", "program"];
export const DEFAULT_MISSION_KIND: MissionKind = "mission";

/** How an organisation works (D5): sets defaults only, never hides data. */
export type WorkStyle = "missions" | "programs" | "both";
export const WORK_STYLES: readonly WorkStyle[] = ["missions", "programs", "both"];
export const DEFAULT_WORK_STYLE: WorkStyle = "missions";

/**
 * The organisation's word for "mission" (D2, PRG7): a key from a fixed list, each translated,
 * never free text (a free word can't be translated or put into a sentence's grammar).
 */
export type MissionWordKey = "mission" | "program" | "project" | "deployment" | "service";
export const MISSION_WORD_KEYS: readonly MissionWordKey[] = ["mission", "program", "project", "deployment", "service"];
export const DEFAULT_MISSION_WORD: MissionWordKey = "mission";

/** English forms of each word (the languages' glossary translates them). */
export const MISSION_WORDS: Readonly<Record<MissionWordKey, { one: string; other: string }>> = {
  mission: { one: "Mission", other: "Missions" },
  program: { one: "Program", other: "Programs" },
  project: { one: "Project", other: "Projects" },
  deployment: { one: "Deployment", other: "Deployments" },
  service: { one: "Service", other: "Services" },
};

/** The month quarters start, 1-12 (D3; default January). */
export const DEFAULT_CYCLE_START_MONTH = 1;

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (list as readonly string[]).includes(value);

export const isMissionKind = (value: unknown): value is MissionKind => isOneOf(MISSION_KINDS, value);
export const isWorkStyle = (value: unknown): value is WorkStyle => isOneOf(WORK_STYLES, value);
export const isMissionWordKey = (value: unknown): value is MissionWordKey => isOneOf(MISSION_WORD_KEYS, value);

export const missionKindOr = (value: unknown): MissionKind => (isMissionKind(value) ? value : DEFAULT_MISSION_KIND);
export const workStyleOr = (value: unknown): WorkStyle => (isWorkStyle(value) ? value : DEFAULT_WORK_STYLE);
export const missionWordOr = (value: unknown): MissionWordKey => (isMissionWordKey(value) ? value : DEFAULT_MISSION_WORD);

/** `value` when it is a whole month 1-12, else January. */
export function cycleStartMonthOr(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 12
    ? value
    : DEFAULT_CYCLE_START_MONTH;
}

/** True for a time zone the runtime knows (an IANA name such as "Asia/Gaza", or "UTC"). */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || value.trim() === "" || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** The organisation's time zone: a known zone, else null (null means UTC, as today). */
export const orgTimeZoneOr = (value: unknown): string | null => (isTimeZone(value) ? value : null);

/** The organisation's work settings, as the profile row holds them. */
export interface OrgWorkSettings {
  workStyle: WorkStyle;
  missionWord: MissionWordKey;
  cycleStartMonth: number;
  /** Null: UTC. */
  timeZone: string | null;
}

export const DEFAULT_WORK_SETTINGS: OrgWorkSettings = {
  workStyle: DEFAULT_WORK_STYLE,
  missionWord: DEFAULT_MISSION_WORD,
  cycleStartMonth: DEFAULT_CYCLE_START_MONTH,
  timeZone: null,
};

/** The organisation's word for one mission or several ("Mission", "Missions"). */
export function missionWord(key: unknown, options: { plural?: boolean } = {}): string {
  const forms = MISSION_WORDS[missionWordOr(key)];
  return options.plural ? forms.other : forms.one;
}

/** One cycle (quarter): its first day and its last day, as dates in the zone (YYYY-MM-DD). */
export interface Cycle {
  /** The calendar year the cycle starts in. */
  year: number;
  /** 1-4, counted from the start month. */
  quarter: 1 | 2 | 3 | 4;
  start: string;
  end: string;
}

/** The date (year, month 1-12, day) of an instant in a time zone (null: UTC). */
function dateIn(at: Date, zone: string | null): { y: number; m: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone ?? "UTC",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(at);
  const n = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return { y: n("year"), m: n("month") };
}

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/**
 * The quarter an instant falls in (D3), quarters starting on the first of `startMonth`, the date
 * taken in `zone` (null: UTC). Worked out, never stored.
 */
export function cycleFor(at: Date, startMonth: unknown = DEFAULT_CYCLE_START_MONTH, zone: string | null = null): Cycle {
  const first = cycleStartMonthOr(startMonth);
  const { y, m } = dateIn(at, orgTimeZoneOr(zone));
  const offset = (m - first + 12) % 12; // months since the cycle year began
  const quarter = (Math.floor(offset / 3) + 1) as Cycle["quarter"];
  const startMonthAbs = first + (quarter - 1) * 3; // may pass 12
  const startYear = m >= first ? y : y - 1;
  const sy = startYear + Math.floor((startMonthAbs - 1) / 12);
  const sm = ((startMonthAbs - 1) % 12) + 1;
  const endAbs = sm + 2;
  const ey = sy + Math.floor((endAbs - 1) / 12);
  const em = ((endAbs - 1) % 12) + 1;
  return {
    year: sy,
    quarter,
    start: `${sy}-${pad(sm)}-01`,
    end: `${ey}-${pad(em)}-${pad(lastDay(ey, em))}`,
  };
}
