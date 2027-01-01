// apps/mobile/src/utils/anesthesia/settingsPage.ts
// A mission's Anesthesia settings page on the phone (round 2, phase 13): what the page reads
// from the rows this phone holds, so it opens without a connection, and how those rows meet
// the server's answers. Pure. The words are the web page's (@firstline/shared/anesthesia,
// settingsPage.ts).
//
// Nothing here says who may change a setting. That is the server's answer, every time
// (services/anesthesiaMissionSettings.ts); this file only shows what it said. The one question
// asked of the phone's own rows is whether a screen DRAWS a way in to the page: a door, not a
// right. The page behind the door asks the server, and a person it refuses reads and changes
// nothing.
//
// A level is a label the server sends with a connection. Without one the line is left out: a
// phone holds no kinds of care provider and never guesses one.
import {
  ANESTHESIA_LEAD_MARKER,
  HELD_CHANGED_WHERE,
  adminHeldLines,
  leadLabelsOnPage,
  missionAnesthesiaSettingsOf,
  orderTeam,
  type AdminHeldLine,
  type LimitTableId,
  type MissionAnesthesiaSettings,
  type MissionAnesthesiaSettingsResponse,
  type MissionTeamResponse,
  type SurgeryClearanceRule,
} from '@firstline/shared/anesthesia';
import { syncTimestamp } from '@firstline/shared/clinical';
import { clinicalDateOr, t } from '@firstline/shared/i18n';
import { scopeKeyOf } from '@firstline/shared/my-cases';
import { USER_SPECIALTIES_KEY, userSpecialtiesColumn } from '../../db/specialtySql';
import { membershipByUser } from '../missionMembership';
import { markersFromRows, markersOnMission } from '../myCases/leadMarkers';
import { flag, text, type Row } from './rows';

// ── The reads ──────────────────────────────────────────────────────────────────────────────

export const MISSION_ROW_SQL = 'SELECT id, name, status FROM missions WHERE id = ?';
export const TEAM_USERS_SQL = `SELECT id, first_name, last_name, ${userSpecialtiesColumn()}, authorized FROM users`;
export const LOCAL_STAFF_SQL = 'SELECT mission_id, scope_key, name, role, active FROM mission_local_staff';

/** The mission as the page names it. `id` null: an organization that keeps no missions. */
export interface MissionOnPage {
  id: string | null;
  name: string;
  /** The mission's status is completed: only picks the sentence a read-only page shows. */
  completed: boolean;
}

/** The mission from its synced row; an organization without missions is named by its own name. */
export function missionOnPage(missionId: string | null, row: Row | null | undefined, organization: string): MissionOnPage {
  if (missionId === null) return { id: null, name: organization, completed: false };
  return { id: missionId, name: text(row?.name) ?? t('Mission'), completed: text(row?.status) === 'completed' };
}

// ── The settings in force ──────────────────────────────────────────────────────────────────

export interface SettingsInForce {
  settings: MissionAnesthesiaSettings;
  /** The mission has a row of its own; without one the built-in defaults show. */
  ownRow: boolean;
  changedByName: string | null;
  /** When the row was last changed, as a time every engine reads, or null. */
  changedAt: string | null;
}

const timeOf = (iso: string | null): number => {
  const ms = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(ms) ? ms : -Infinity;
};

/**
 * What the page shows as in force: the newer of the row this phone holds and the row in the
 * server's last answer. With the same time the server's answer is taken. An answer without a
 * row (the defaults) never hides a row the phone holds.
 */
export function settingsInForce(
  held: Row | null | undefined,
  answer: Pick<MissionAnesthesiaSettingsResponse, 'settings' | 'row'> | null | undefined,
): SettingsInForce {
  const heldAt = held ? syncTimestamp(held.updated_at) : null;
  const fromHeld: SettingsInForce | null = held
    ? { settings: missionAnesthesiaSettingsOf(held), ownRow: true, changedByName: text(held.updated_by_name), changedAt: heldAt }
    : null;
  if (!answer) return fromHeld ?? { settings: missionAnesthesiaSettingsOf(null), ownRow: false, changedByName: null, changedAt: null };
  if (!answer.row) return fromHeld ?? { settings: answer.settings, ownRow: false, changedByName: null, changedAt: null };
  const fromAnswer: SettingsInForce = {
    settings: answer.settings,
    ownRow: true,
    changedByName: answer.row.updatedByName,
    changedAt: answer.row.updatedAt,
  };
  if (!fromHeld) return fromAnswer;
  return timeOf(fromHeld.changedAt) > timeOf(fromAnswer.changedAt) ? fromHeld : fromAnswer;
}

/** "1 Jan 2027, 14:05" in the phone's own zone. Empty for a time that does not read. */
export function formatWhen(iso: string | null | undefined): string {
  const when = iso ? new Date(iso) : null;
  if (!when || Number.isNaN(when.getTime())) return '';
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const two = (n: number) => String(n).padStart(2, '0');
  const english = `${when.getDate()} ${MONTHS[when.getMonth()]} ${when.getFullYear()}, ${two(when.getHours())}:${two(when.getMinutes())}`;
  // English reads as before; another language gets the date in the person's own formats.
  return clinicalDateOr(english, when, 'dateTime');
}

// ── The team ───────────────────────────────────────────────────────────────────────────────

export interface TeamPersonOnPhone {
  id: string;
  name: string;
  image: string | null;
  specialties: string[];
  /** The marker rows the person holds on this mission, as stored. */
  markers: string[];
  /** The leads' labels after the name, from the one file that spells them. */
  labels: string[];
  /** The level as the server sent it, or null while the phone has no answer: never guessed. */
  level: string | null;
}

function specialtiesOf(row: Row): string[] {
  const raw = row[USER_SPECIALTIES_KEY];
  if (typeof raw !== 'string' || raw === '') return [];
  try {
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((s): s is string => typeof s === 'string' && s !== '') : [];
  } catch {
    return [];
  }
}

/**
 * The mission's current members from the synced rows, in the web page's order (leads, people
 * holding Anesthesia, the rest). `levels` is the server's team answer, or null without one.
 */
export function teamOnPhone(input: {
  missionId: string | null;
  users: readonly Row[] | null | undefined;
  members: readonly Row[] | null | undefined;
  markerRows: readonly Row[] | null | undefined;
  imageOf: (userId: string) => string | null;
  levels: MissionTeamResponse | null | undefined;
}): TeamPersonOnPhone[] {
  const { missionId } = input;
  if (missionId === null) return [];
  const memberOf = membershipByUser(input.members);
  const markers = markersOnMission(markersFromRows(input.markerRows), missionId);
  const levelOf = new Map((input.levels?.team ?? []).map((p) => [p.id, p.level]));
  const team: TeamPersonOnPhone[] = [];
  for (const row of input.users ?? []) {
    const id = text(row.id);
    if (!id || !flag(row.authorized) || !(memberOf.get(id) ?? []).includes(missionId)) continue;
    const held = markers.filter((m) => m.userId === id).map((m) => m.role);
    team.push({
      id,
      name: [text(row.first_name), text(row.last_name)].filter(Boolean).join(' ').trim() || t('Someone'),
      image: input.imageOf(id),
      specialties: specialtiesOf(row),
      markers: held,
      labels: leadLabelsOnPage(held),
      level: levelOf.get(id) ?? null,
    });
  }
  return orderTeam(team);
}

export interface LocalStaffOnPhone {
  name: string;
  role: string | null;
}

/** The names on the mission's list of local staff that are in use, by name. */
export function localStaffOnPhone(rows: readonly Row[] | null | undefined, missionId: string | null): LocalStaffOnPhone[] {
  const scopeKey = scopeKeyOf(missionId);
  const out: LocalStaffOnPhone[] = [];
  for (const row of rows ?? []) {
    const name = text(row.name);
    if (!name || (text(row.scope_key) ?? scopeKeyOf(text(row.mission_id))) !== scopeKey) continue;
    if (row.active != null && !flag(row.active)) continue;
    out.push({ name, role: text(row.role) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// ── What an admin holds ────────────────────────────────────────────────────────────────────

export interface HeldLineOnPhone extends AdminHeldLine {
  /** Where this is changed, for the lists whose editor is not on this page. */
  where: string | null;
}

/**
 * The read-only lines of "Set for the whole organization", in the web page's order, from the
 * lists this phone holds. The clearance rule is not synced: its line shows once the server
 * answered (`clearanceRule`), and is left out until then.
 */
export function heldOnPhone(input: {
  drugRows: readonly Row[] | null | undefined;
  templateRows: readonly Row[] | null | undefined;
  limitTableId: LimitTableId | null;
  clearanceRule: SurgeryClearanceRule | null;
}): HeldLineOnPhone[] {
  const active = (rows: readonly Row[] | null | undefined) => (rows ?? []).map((row) => ({ active: flag(row.active) }));
  return adminHeldLines({
    drugs: active(input.drugRows),
    templates: active(input.templateRows),
    limitTableId: input.limitTableId,
    clearanceRule: input.clearanceRule ?? 'triage',
  })
    .filter((line) => line.key !== 'clearance' || input.clearanceRule !== null)
    .map((line) => ({ ...line, where: HELD_CHANGED_WHERE[line.key] ?? null }));
}

// ── The way in ─────────────────────────────────────────────────────────────────────────────

/**
 * Whether a screen draws the way in to the page for this person: the mission's marker row this
 * phone holds, or the account's admin flag. A door and nothing more. The page asks the server
 * what the person may do, so a door drawn for someone the server refuses opens a page that
 * can only be read, and a door not drawn takes no right away.
 */
export function drawsSettingsDoor(input: {
  isAdmin: boolean;
  userId: string | null | undefined;
  markers: readonly { userId: string; role: string }[];
}): boolean {
  if (input.isAdmin) return true;
  return !!input.userId && input.markers.some((m) => m.userId === input.userId && m.role === ANESTHESIA_LEAD_MARKER);
}
