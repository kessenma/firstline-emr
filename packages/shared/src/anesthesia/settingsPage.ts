// Docs: https://docs.firstline.care/admin/mission-anesthesia-settings/
// packages/shared/src/anesthesia/settingsPage.ts
// A mission's Anesthesia settings page (round 2, plan D3 and D4): its words, the draft a form
// holds, and the order of the team's rows. No React here: the web page uses it now and the
// phone's page will (Phase 13), so both say the same sentences.
//
// The four settings a lead answers on the page. None is a dose, a rate or a limit, and no
// sentence proposes one. The fifth stored setting (who keeps the drug sheet) belongs to the
// drugs plan's own page and is not asked here.
//
// A person's level is a label read from the account: this file only places it on a line.
import { DRAFT_LABEL, DRUG_LIST, TEMPLATES } from './catalog';
import { PUBLISHED_TABLES, type LimitTableId } from './localAnestheticLimits';
import { surgeryClearanceLabel, type SurgeryClearanceRule } from './webClearance';
import { HANDOFF_DESTINATIONS, HANDOFF_DESTINATION_LABELS, HANDOFF_LIMITS, type HandoffDestination } from './handoffs';
import { ANESTHESIA_LEAD_MARKER, LEAD_IN_SENTENCE } from './leadRights';
import { ANESTHESIA_BADGE_LABEL } from '../beta-features/betaNotes';
import { LEAD_ROLES, MISSION_ROLE_LABELS } from '../my-cases/missionRoleLabels';
import {
  MISSION_ANESTHESIA_LIMITS,
  RECOVERY_ROUND_MINUTES,
  builtInDestinations,
  destinationKeyFromLabel,
  missionAnesthesiaDefaults,
  type MissionAnesthesiaSettings,
  type MissionAnesthesiaSettingsInput,
  type MissionDestination,
} from './missionSettings';

// ── Where the page is ──────────────────────────────────────────────────────────────────────

/** The page's address for a mission, or for an organization that keeps no missions (`org`). */
export function anesthesiaSettingsPath(missionId: string | null | undefined): string {
  return `/anesthesia-settings/${missionId ? missionId : 'org'}`;
}

// ── The words ──────────────────────────────────────────────────────────────────────────────

export const SETTINGS_PAGE_TITLE = 'Anesthesia settings';

export interface SettingWords {
  label: string;
  /** One plain sentence or two on what it changes. It proposes nothing. */
  help: string;
  /** The built-in value in words, shown beside "Default". */
  defaultWords: string;
}

export const SETTING_WORDS: Record<'dripFigure' | 'listLastRound' | 'recoveryRoundMinutes' | 'destinations', SettingWords> = {
  dripFigure: {
    label: 'Drip totals: show a worked-out figure',
    help:
      'When a drip is stopped, a person types the total that was given. With this on, a figure worked out from the charted rates and times shows beside that field, and one tap takes it. Nothing is filled in for them.',
    defaultWords: 'off',
  },
  listLastRound: {
    label: 'Theatre list: show the last round',
    help:
      'On a case that is running or in recovery, the Theatre list shows the last charted round and how long ago it was charted, as plain text.',
    defaultWords: 'on',
  },
  recoveryRoundMinutes: {
    label: 'Minutes between rounds in recovery',
    help:
      "How often rounds are charted in recovery on this mission. The After tab in the phone app counts with it. It is not an alarm: nothing sounds and nothing is coloured.",
    defaultWords: `${RECOVERY_ROUND_MINUTES.default} minutes`,
  },
  destinations: {
    label: 'Where patients go after a case',
    help: 'The places offered when someone charts where a patient went. Switch a place off to leave it out, or add one of your own.',
    defaultWords: 'the built-in list',
  },
};

/** Said while a mission has no row of its own. */
export const SETTINGS_ARE_DEFAULTS = 'Nobody has changed these yet. What you see are the built-in defaults.';
/** Why a member who is not the lead cannot change anything. */
export const READ_ONLY_MEMBER = `You can read these settings. Only this mission's ${LEAD_IN_SENTENCE} or an admin can change them.`;
/** Why nothing can be changed on a completed mission (an admin still can). */
export const READ_ONLY_COMPLETED = 'This mission is completed. Its settings can be read, and only an admin can still change them.';
/** Said when a save was refused because the right ended while the page was open. */
export const SAVE_REFUSED_KEPT = 'Your change was not saved. What you set is still shown here, so you can copy it.';
export const SAVE_FAILED = 'Could not save. Check the connection and try again: what you set is still here.';
export const LOAD_FAILED = 'Could not load the settings. Check the connection and try again.';
export const DESTINATIONS_NEED_ONE = 'Keep at least one place on the list.';
export const DESTINATIONS_DRAFT_NOTE = `${DRAFT_LABEL}. It stays marked so until this mission's list is saved here.`;
export const RECOVERY_MINUTES_DRAFT_NOTE = `The built-in ${RECOVERY_ROUND_MINUTES.default} minutes is a draft, not yet checked by a clinician.`;

/** What a level line says about itself: a label, with no claim that anyone looked at it. */
export const LEVEL_IS_A_LABEL = 'A level is what is stated on the account. It is a label: nobody is asked for it here, and it changes nothing a person may do.';
export const LEVEL_PREFIX = 'Level';
export const ADMIN_HOLDS_TITLE = 'Set for the whole organization';
export function askAnAdmin(organization: string): string {
  return `Ask an admin of ${organization} to change these.`;
}
export const NO_MISSION_TEAM = 'An organization that keeps no missions has no mission team to show.';

/** "Amira Haddad, 19 Dec 2026, 14:05" is built by the screen; this is the sentence around it. */
export function lastChangedLine(who: string | null | undefined, when: string | null | undefined): string | null {
  if (!when) return null;
  return who ? `Last changed by ${who}, ${when}.` : `Last changed ${when}.`;
}

// ── The form's draft ───────────────────────────────────────────────────────────────────────

/** One place in the form: a built-in one can be switched off, an added one can be taken away. */
export interface DestinationDraft {
  key: string;
  label: string;
  on: boolean;
  builtIn: boolean;
}

export interface SettingsDraft {
  dripFigure: boolean;
  listLastRound: boolean;
  /** As typed: a form field holds text. */
  recoveryRoundMinutes: string;
  destinations: DestinationDraft[];
}

const isBuiltIn = (key: string): key is HandoffDestination => (HANDOFF_DESTINATIONS as readonly string[]).includes(key);

/** The places as the form lists them: every built-in place (on when the mission offers it), then the mission's own. */
export function destinationDrafts(settings: Pick<MissionAnesthesiaSettings, 'destinations'>): DestinationDraft[] {
  const own = settings.destinations;
  const offered = new Set(own.map((d) => d.key));
  const builtIn = builtInDestinations().map((d) => ({
    key: d.key,
    label: own.find((o) => o.key === d.key)?.label ?? d.label,
    on: own.length === 0 || offered.has(d.key),
    builtIn: true,
  }));
  const added = own.filter((d) => !isBuiltIn(d.key)).map((d) => ({ key: d.key, label: d.label, on: true, builtIn: false }));
  return [...builtIn, ...added];
}

export function settingsDraftOf(settings: MissionAnesthesiaSettings): SettingsDraft {
  return {
    dripFigure: settings.dripFigure,
    listLastRound: settings.listLastRound,
    recoveryRoundMinutes: String(settings.recoveryRoundMinutes),
    destinations: destinationDrafts(settings),
  };
}

/** A typed name added to the list. Null with the sentence to show when it cannot be added. */
export function addDestination(list: readonly DestinationDraft[], typed: string): { ok: true; list: DestinationDraft[] } | { ok: false; error: string } {
  const label = typed.trim().replace(/\s+/g, ' ');
  if (label === '') return { ok: false, error: 'Type the name of the place.' };
  if (label.length > HANDOFF_LIMITS.labelMax) return { ok: false, error: `A name takes at most ${HANDOFF_LIMITS.labelMax} characters.` };
  if (list.some((d) => d.label.toLowerCase() === label.toLowerCase())) return { ok: false, error: `"${label}" is already on the list.` };
  if (list.length >= MISSION_ANESTHESIA_LIMITS.destinationsMax) {
    return { ok: false, error: `The list takes at most ${MISSION_ANESTHESIA_LIMITS.destinationsMax} places.` };
  }
  const key = destinationKeyFromLabel(label, list.map((d) => d.key));
  return { ok: true, list: [...list, { key, label, on: true, builtIn: false }] };
}

/** The places a draft offers, as the server stores them. */
export function destinationsOfDraft(list: readonly DestinationDraft[]): MissionDestination[] {
  return list.filter((d) => d.on).map((d) => ({ key: d.key, label: d.label }));
}

const sameDestinations = (a: readonly MissionDestination[], b: readonly MissionDestination[]) =>
  a.length === b.length && a.every((d, i) => d.key === b[i].key && d.label === b[i].label);

export type DraftRead = { ok: true; input: MissionAnesthesiaSettingsInput; changed: boolean } | { ok: false; errors: string[] };

/**
 * What a draft asks the server to change: only the settings that differ from what is in force,
 * so two people on the page do not write over each other's other settings. `confirmList` sends
 * the places even when they equal the built-in list: that is how a mission's list is saved as
 * its own for the first time.
 */
export function readSettingsDraft(draft: SettingsDraft, inForce: MissionAnesthesiaSettings, confirmList = false): DraftRead {
  const errors: string[] = [];
  const input: MissionAnesthesiaSettingsInput = {};
  if (draft.dripFigure !== inForce.dripFigure) input.dripFigure = draft.dripFigure;
  if (draft.listLastRound !== inForce.listLastRound) input.listLastRound = draft.listLastRound;

  const typed = draft.recoveryRoundMinutes.trim();
  const minutes = /^\d{1,3}$/.test(typed) ? Number(typed) : NaN;
  const { min, max } = RECOVERY_ROUND_MINUTES;
  if (!Number.isInteger(minutes) || minutes < min || minutes > max) {
    errors.push(`Minutes between rounds is a whole number from ${min} to ${max}.`);
  } else if (minutes !== inForce.recoveryRoundMinutes) {
    input.recoveryRoundMinutes = minutes;
  }

  const places = destinationsOfDraft(draft.destinations);
  if (places.length === 0) errors.push(DESTINATIONS_NEED_ONE);
  else {
    const stored = inForce.destinations;
    const offered = stored.length > 0 ? stored : builtInDestinations();
    if (!sameDestinations(places, offered) || (confirmList && stored.length === 0)) input.destinations = places;
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, input, changed: Object.keys(input).length > 0 };
}

/** Whether a value in force is the built-in one, for the "Default" mark beside it. */
export function isDefaultSetting(key: keyof typeof SETTING_WORDS, settings: MissionAnesthesiaSettings): boolean {
  const d = missionAnesthesiaDefaults();
  if (key === 'destinations') return settings.destinations.length === 0;
  return settings[key] === d[key];
}

/** A built-in place's label, for a row whose stored label was left as it is. */
export function builtInPlaceLabel(key: string): string | null {
  return isBuiltIn(key) ? HANDOFF_DESTINATION_LABELS[key] : null;
}

// ── The team ───────────────────────────────────────────────────────────────────────────────

/** One person of the mission as the page shows them. The level is words, never a right. */
export interface MissionTeamMember {
  id: string;
  name: string;
  /** A picture's address, or null. */
  image: string | null;
  specialties: string[];
  /** The level as stated on the account ("Nurse anesthetist, in training"), or "Not stated". */
  level: string;
  /** The names of the marker rows the person holds on this mission, as stored. */
  markers: string[];
}

export interface MissionTeamLocalStaff {
  name: string;
  role: string | null;
}

/** What GET /api/anesthesia-settings/team answers. */
export interface MissionTeamResponse {
  team: MissionTeamMember[];
  localStaff: MissionTeamLocalStaff[];
}

export const ANESTHESIA_SPECIALTY_NAME = 'Anesthesia';

/**
 * 0: the mission's anesthesia lead; 1: another lead (a marker of LEAD_ROLES in the labels
 * file); 2: holds Anesthesia; 3: everyone else. A marker that is no lead's (a planner's, one
 * this build does not know) moves nobody. The order is for reading only: it gives nothing.
 */
export function teamRank(member: Pick<MissionTeamMember, 'markers' | 'specialties'>): number {
  if (member.markers.includes(ANESTHESIA_LEAD_MARKER)) return 0;
  if (leadLabelsOnPage(member.markers).length > 0) return 1;
  if (member.specialties.includes(ANESTHESIA_SPECIALTY_NAME)) return 2;
  return 3;
}

/** Leads first, then people holding Anesthesia, then the rest; by name inside each group. */
export function orderTeam<T extends Pick<MissionTeamMember, 'markers' | 'specialties' | 'name'>>(team: readonly T[]): T[] {
  return [...team].sort((a, b) => teamRank(a) - teamRank(b) || a.name.localeCompare(b.name));
}

/** "Level: Nurse anesthetist, in training". */
export function levelLine(level: string): string {
  return `${LEVEL_PREFIX}: ${level}`;
}

/**
 * The words after a lead's name on this page, the mission's anesthesia lead first. They are
 * read from the one file that spells them (packages/shared/src/my-cases/missionRoleLabels.ts);
 * a planner's marker and a marker this build does not know show no label.
 */
export function leadLabelsOnPage(markers: readonly string[]): string[] {
  return LEAD_ROLES.filter((lead) => markers.includes(lead)).map((lead) => MISSION_ROLE_LABELS[lead].label);
}

export const TEAM_TITLE = 'Team on this mission';
export const TEAM_EMPTY = 'Nobody is on this mission yet.';
export const LOCAL_STAFF_TITLE = 'Local staff';
export function teamCountWords(members: number, localStaff: number): string {
  const people = `${members} ${members === 1 ? 'person' : 'people'}`;
  return localStaff > 0 ? `${people}, ${localStaff} local staff` : people;
}

// ── What an admin holds ────────────────────────────────────────────────────────────────────

/** One line of the read-only block: what it is, and what is in force. Never a number of a dose. */
export interface AdminHeldLine {
  key: 'beta' | 'drug_list' | 'templates' | 'limit_table' | 'clearance';
  label: string;
  value: string;
}

export interface AdminHeldFacts {
  /** The organization's own rows of the drug list; empty means the built-in list is in use. */
  drugs: readonly { active: boolean }[];
  /** The organization's own templates; empty means the built-in ones are in use. */
  templates: readonly { active: boolean }[];
  /** The limit table picked, or null when none is. */
  limitTableId: LimitTableId | null;
  clearanceRule: SurgeryClearanceRule;
}

const countWords = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function ownOrBuiltIn(rows: readonly { active: boolean }[], builtIn: number, one: string, many: string): string {
  if (rows.length === 0) return `The built-in drafts (${countWords(builtIn, one, many)})`;
  const on = rows.filter((r) => r.active).length;
  const off = rows.length - on;
  return `The organization's own (${countWords(on, one, many)}${off > 0 ? `, ${off} switched off` : ''})`;
}

function limitTableWords(id: LimitTableId | null): string {
  if (id === null) return 'None picked. The local anesthetic check is off.';
  if (id === 'own') return "The organization's own table";
  return PUBLISHED_TABLES.find((t) => t.id === id)?.name ?? id;
}

/** The lines of "What an admin holds". The page exists only while the Beta feature is on. */
export function adminHeldLines(facts: AdminHeldFacts): AdminHeldLine[] {
  return [
    { key: 'beta', label: `Anesthesia record (${ANESTHESIA_BADGE_LABEL.toLowerCase()})`, value: 'On' },
    { key: 'drug_list', label: 'Drug list', value: ownOrBuiltIn(facts.drugs, DRUG_LIST.length, 'drug', 'drugs') },
    { key: 'templates', label: 'Case templates', value: ownOrBuiltIn(facts.templates, TEMPLATES.length, 'template', 'templates') },
    { key: 'limit_table', label: 'Local anesthetic limit table', value: limitTableWords(facts.limitTableId) },
    { key: 'clearance', label: 'Cleared for surgery by', value: surgeryClearanceLabel(facts.clearanceRule) },
  ];
}

export const ADMIN_HELD_UNKNOWN = 'Could not load what the organization has set.';
export const DRUGS_LINK_TITLE = 'Drugs on this mission';
/** Where the sheet is: on the web (Drugs on a mission, DR2) and in the phone app (DR3). Both pages draw this; the name is from before the phone had it. */
export const DRUGS_LINK_NOT_YET = 'The drugs sheet of a mission is on the web and in the phone app.';

// ── Small words both pages draw ────────────────────────────────────────────────────────────
// The phone's page reads these. The web's page writes the same words in its own file, where
// the build-time marker for translation reads them; a test of the phone's page holds the two
// to the same text (apps/mobile, components/anesthesia-settings, sameWordsAsWeb.test.tsx).

export const SETTINGS_FOR_MISSION = 'Settings for this mission';
export const SETTINGS_FOR_ORGANIZATION = 'Settings for this organization';
/** The title of the settings block: a mission's, or the organization's own (no missions). */
export function settingsBlockTitle(missionId: string | null | undefined): string {
  return missionId ? SETTINGS_FOR_MISSION : SETTINGS_FOR_ORGANIZATION;
}

export const DEFAULT_MARK = 'Default';
/** The mark beside a value: "Default" when it is the built-in one, else what the built-in one is. */
export function defaultMarkWords(isDefault: boolean, defaultWords: string): string {
  return isDefault ? DEFAULT_MARK : `${DEFAULT_MARK}: ${defaultWords}`;
}

export const SWITCH_ON = 'On';
export const SWITCH_OFF = 'Off';
export function switchStateWord(on: boolean): string {
  return on ? SWITCH_ON : SWITCH_OFF;
}

export const MINUTES_WORD = 'minutes';
export const ADD_A_PLACE = 'Add a place';
export const ADD_PLACE_BUTTON = 'Add';
export const REMOVE_PLACE_BUTTON = 'Remove';
/** What a screen reader says for a built-in place's switch. */
export function offerPlaceLabel(place: string): string {
  return `Offer ${place}`;
}
/** What a screen reader says for the button that takes an added place away. */
export function removePlaceLabel(place: string): string {
  return `${REMOVE_PLACE_BUTTON} ${place}`;
}
export const USE_LIST_AS_IT_IS = 'Use this list as it is';
export const LIST_KEPT_AS_OWN = "Saving keeps this list as this mission's own.";
export const SAVE_SETTINGS = 'Save settings';
export const SAVING_SETTINGS = 'Saving...';
export const SETTINGS_SAVED = 'Saved.';
export const TRY_AGAIN = 'Try again';
export const NO_SPECIALTY_ON_ACCOUNT = 'No specialty on the account';

// ── The phone's page ───────────────────────────────────────────────────────────────────────
// The phone shows the settings from the rows it holds, so the page opens without a connection.
// Changing them needs the server: it says whether this person may (the phone works that out
// nowhere), and nothing is kept on the phone to send later.

/** While the phone waits for the server to say whether this person may change the settings. */
export const ASKING_THE_SERVER = 'Asking the server whether you can change these settings.';
/** No connection: the settings show as the phone holds them and cannot be changed. */
export const NEEDS_A_CONNECTION =
  'A connection is needed to change these settings. Nothing is kept to send later. What you see is what this phone holds.';
/** Offline the team shows without levels: a level is never guessed. */
export const LEVELS_NEED_A_CONNECTION = "Each person's level shows when this phone has a connection.";

/** Under a line of "Set for the whole organization" on the phone: where that list is changed. */
export const HELD_CHANGED_WHERE: Partial<Record<AdminHeldLine['key'], string>> = {
  drug_list: 'The drug list is edited on the web, where there is room for it. Its history is on the web too.',
  templates: 'Case templates are edited on the web, where there is room for them. Their history is on the web too.',
  limit_table: 'An admin picks the limit table in the admin dashboard, on the web or in this app.',
};
