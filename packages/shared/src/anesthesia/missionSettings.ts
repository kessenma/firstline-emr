// packages/shared/src/anesthesia/missionSettings.ts
// A mission's Anesthesia settings (docs/features/anesthesia/round-2/contract.md,
// "mission_anesthesia_settings"): the few choices that differ between missions, set by the
// mission's anesthesia lead or an admin. One row per mission key; no row means the defaults
// below. The drug list, the templates, the limit table and the clearance rule are NOT here:
// they stay one per organization.
//
// Nothing here is a dose, a rate or a limit. `recoveryRoundMinutes` is how often the screen
// reminds about a round after the case, nothing more. Pure.
//
// DRAFT, NOT YET CHECKED BY A CLINICIAN: the default of 15 minutes between recovery rounds and
// its bounds; the built-in destinations (handoffs.ts).
import { camelKeys, type ValidationResult } from './api';
import { bool, has, json, num, oneOf, listed, type Body } from './bodyRead';
import { DRAFT_LABEL } from './catalog';
import { HANDOFF_DESTINATIONS, HANDOFF_DESTINATION_LABELS, HANDOFF_LIMITS } from './handoffs';

export const MISSION_ANESTHESIA_SETTINGS_TABLE = 'mission_anesthesia_settings';

/** Who keeps the mission's drug sheet (drugs plan D7). Everyone on the mission reads it. */
export const SHEET_KEEPERS = ['lead', 'anesthesia_staff'] as const;
export type SheetKeepers = (typeof SHEET_KEEPERS)[number];

/** One place a patient can go after a case, on a mission's list. */
export interface MissionDestination {
  /** A built-in key (HANDOFF_DESTINATIONS) or one made from the label of an added place. */
  key: string;
  label: string;
}

/** The settings in force for a mission. */
export interface MissionAnesthesiaSettings {
  /** Drip totals: show a worked-out figure beside the total field. Off unless a lead switches it on. */
  dripFigure: boolean;
  /** Theatre list: show the last round with its age. */
  listLastRound: boolean;
  /** Minutes between rounds in recovery. Draft. */
  recoveryRoundMinutes: number;
  /** The mission's own list of places. Empty means the built-in draft list. */
  destinations: MissionDestination[];
  sheetKeepers: SheetKeepers;
}

/** Draft, not yet checked by a clinician. */
export const RECOVERY_ROUND_MINUTES = { default: 15, min: 5, max: 120 } as const;
export const RECOVERY_ROUND_MINUTES_NOTE = DRAFT_LABEL;

export const MISSION_ANESTHESIA_LIMITS = { destinationsMax: 20 } as const;

/** What a mission without a row has. A fresh copy each call, so nobody shares the list. */
export function missionAnesthesiaDefaults(): MissionAnesthesiaSettings {
  return {
    dripFigure: false,
    listLastRound: true,
    recoveryRoundMinutes: RECOVERY_ROUND_MINUTES.default,
    destinations: [],
    sheetKeepers: 'lead',
  };
}

/** The row the server stores and sends (camelCase, ISO timestamps). */
export interface MissionAnesthesiaSettingsRow extends MissionAnesthesiaSettings {
  id: string;
  missionId: string | null;
  /** The mission id as text, or `org` for an organization without missions. */
  scopeKey: string;
  updatedById: string | null;
  updatedByName: string | null;
  updatedAt: string;
  createdAt: string;
}

/** What PUT /api/anesthesia/mission-settings takes: any of the five. Left out means unchanged. */
export type MissionAnesthesiaSettingsInput = Partial<MissionAnesthesiaSettings>;

/** What both methods of /api/anesthesia/mission-settings answer. */
export interface MissionAnesthesiaSettingsResponse {
  /** The settings in force: the stored row's, or the defaults. */
  settings: MissionAnesthesiaSettings;
  /** The stored row, or null while the mission has none. */
  row: MissionAnesthesiaSettingsRow | null;
  /** Whether the caller may change them. */
  canEdit: boolean;
}

/** The built-in list as a mission's list. */
export function builtInDestinations(): MissionDestination[] {
  return HANDOFF_DESTINATIONS.map((key) => ({ key, label: HANDOFF_DESTINATION_LABELS[key] }));
}

/** The places offered on a mission: its own list, or the built-in one while that is empty. */
export function destinationsInForce(settings: Pick<MissionAnesthesiaSettings, 'destinations'> | null | undefined): MissionDestination[] {
  const own = settings?.destinations ?? [];
  return own.length > 0 ? own.map((d) => ({ ...d })) : builtInDestinations();
}

const KEY = /^[a-z0-9][a-z0-9_]*$/;

/** A key for an added place, made from its label and not among `taken`. */
export function destinationKeyFromLabel(label: string, taken: readonly string[]): string {
  const base =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, HANDOFF_LIMITS.keyMax - 4) || 'place';
  if (!taken.includes(base)) return base;
  for (let n = 2; ; n++) {
    const key = `${base}_${n}`;
    if (!taken.includes(key)) return key;
  }
}

/** A list of places as stored or sent. Null when it is not a readable list. */
function readDestinations(value: unknown, errors: string[] | null): MissionDestination[] | null {
  const raw = json(value);
  if (raw === null || raw === undefined) return raw === null ? [] : null;
  if (!Array.isArray(raw)) return null;
  if (raw.length > MISSION_ANESTHESIA_LIMITS.destinationsMax) {
    errors?.push(`destinations takes at most ${MISSION_ANESTHESIA_LIMITS.destinationsMax} places.`);
    return null;
  }
  const out: MissionDestination[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const { key, label } = item as { key?: unknown; label?: unknown };
    const name = typeof label === 'string' ? label.trim() : '';
    const builtIn = oneOf(key, HANDOFF_DESTINATIONS);
    const shown = name !== '' ? name : builtIn ? HANDOFF_DESTINATION_LABELS[builtIn] : '';
    if (shown === '' || shown.length > HANDOFF_LIMITS.labelMax) {
      errors?.push(`Each place needs a label of at most ${HANDOFF_LIMITS.labelMax} characters.`);
      return null;
    }
    const taken = out.map((d) => d.key);
    let k = typeof key === 'string' ? key.trim() : '';
    if (k === '') k = destinationKeyFromLabel(shown, taken);
    if (k.length > HANDOFF_LIMITS.keyMax || !KEY.test(k)) {
      errors?.push('A place key is lower-case letters, digits and underscores.');
      return null;
    }
    if (taken.includes(k)) {
      errors?.push(`The place "${shown}" is on the list twice.`);
      return null;
    }
    out.push({ key: k, label: shown });
  }
  return out;
}

/**
 * The settings in force from a stored row: the server's (camelCase) or a phone's synced row
 * (column names, booleans as 0 and 1, the list as JSON text). No row, or a value that does not
 * read, gives the default for that setting.
 */
export function missionAnesthesiaSettingsOf(row: unknown): MissionAnesthesiaSettings {
  const d = missionAnesthesiaDefaults();
  const b = camelKeys(row);
  if (!b) return d;
  const minutes = num(b.recoveryRoundMinutes);
  return {
    dripFigure: bool(b.dripFigure) ?? d.dripFigure,
    listLastRound: bool(b.listLastRound) ?? d.listLastRound,
    recoveryRoundMinutes:
      minutes !== null &&
      Number.isInteger(minutes) &&
      minutes >= RECOVERY_ROUND_MINUTES.min &&
      minutes <= RECOVERY_ROUND_MINUTES.max
        ? minutes
        : d.recoveryRoundMinutes,
    destinations: readDestinations(b.destinations, null) ?? d.destinations,
    sheetKeepers: oneOf(b.sheetKeepers, SHEET_KEEPERS) ?? d.sheetKeepers,
  };
}

const SETTING_KEYS = ['dripFigure', 'listLastRound', 'recoveryRoundMinutes', 'destinations', 'sheetKeepers'] as const;
/** Sent beside the settings to say which mission; not settings themselves. */
const ADDRESS_KEYS = ['missionId', 'scopeKey'] as const;

/**
 * Reads a body that changes the settings. Only the five settings may be sent (and the mission's
 * address): any other field is refused, so nothing here can ever carry a dose, a rate or a limit.
 */
export function validateMissionAnesthesiaSettings(body: unknown): ValidationResult<MissionAnesthesiaSettingsInput> {
  const b: Body | null = camelKeys(body);
  if (!b) return { ok: false, errors: ['Send the fields as a JSON object.'] };
  const errors: string[] = [];
  const known = new Set<string>([...SETTING_KEYS, ...ADDRESS_KEYS]);
  for (const key of Object.keys(b)) {
    if (!known.has(key)) errors.push(`${key} is not one of the settings.`);
  }
  const value: MissionAnesthesiaSettingsInput = {};
  for (const key of ['dripFigure', 'listLastRound'] as const) {
    if (!has(b, key)) continue;
    const v = bool(b[key]);
    if (v === null) errors.push(`${key} must be true or false.`);
    else value[key] = v;
  }
  if (has(b, 'recoveryRoundMinutes')) {
    const n = num(b.recoveryRoundMinutes);
    const { min, max } = RECOVERY_ROUND_MINUTES;
    if (n === null || !Number.isInteger(n) || n < min || n > max) {
      errors.push(`recoveryRoundMinutes must be a whole number from ${min} to ${max}.`);
    } else value.recoveryRoundMinutes = n;
  }
  if (has(b, 'destinations')) {
    const before = errors.length;
    const list = readDestinations(b.destinations, errors);
    if (list === null) {
      if (errors.length === before) errors.push('destinations must be a list of places, each with a label.');
    } else value.destinations = list;
  }
  if (has(b, 'sheetKeepers')) {
    const v = oneOf(b.sheetKeepers, SHEET_KEEPERS);
    if (v === null) errors.push(`sheetKeepers must be ${listed(SHEET_KEEPERS)}.`);
    else value.sheetKeepers = v;
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value };
}

/** The stored settings with a change applied: what the route writes. */
export function mergeMissionAnesthesiaSettings(
  stored: MissionAnesthesiaSettings | null | undefined,
  input: MissionAnesthesiaSettingsInput,
): MissionAnesthesiaSettings {
  const base = stored ?? missionAnesthesiaDefaults();
  return {
    dripFigure: input.dripFigure ?? base.dripFigure,
    listLastRound: input.listLastRound ?? base.listLastRound,
    recoveryRoundMinutes: input.recoveryRoundMinutes ?? base.recoveryRoundMinutes,
    destinations: (input.destinations ?? base.destinations).map((d) => ({ ...d })),
    sheetKeepers: input.sheetKeepers ?? base.sheetKeepers,
  };
}
