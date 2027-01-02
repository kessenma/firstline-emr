// apps/mobile/src/utils/anesthesia/caseSettings.ts
// What a mission's Anesthesia settings say for the charting screens of one case. Pure.
//
// The phone holds the settings row read only (it syncs; a lead changes it on the web). No row
// gives the shared defaults: no worked-out figure, the built-in minutes and places.
import {
  destinationsInForce,
  missionAnesthesiaSettingsOf,
  type MissionDestination,
} from '@firstline/shared/anesthesia';
import { scopeKeyOf } from '@firstline/shared/my-cases';

type Row = Record<string, unknown>;

export const CASE_MISSION_SETTINGS_SQL = 'SELECT * FROM mission_anesthesia_settings WHERE scope_key = ?';

/** The value the query asks for: the mission's id, or the organization's key for a case with no mission. */
export function caseSettingsScope(missionId: string | null | undefined): string {
  return scopeKeyOf(missionId ?? null);
}

export interface CaseMissionSettings {
  /** Show a worked-out figure beside a drip's total at Stop. Off unless a lead switched it on. */
  dripFigure: boolean;
  /** Minutes between rounds in recovery. */
  recoveryRoundMinutes: number;
  /** Where a patient can go after a case: the mission's list, or the built-in one. */
  destinations: MissionDestination[];
  /** True when the mission has a list of places of its own. */
  ownDestinations: boolean;
  /** True when this phone holds a settings row for the mission: the numbers are the mission's own. */
  fromMission: boolean;
}

export function caseMissionSettings(row: Row | null | undefined): CaseMissionSettings {
  const settings = missionAnesthesiaSettingsOf(row ?? null);
  return {
    dripFigure: settings.dripFigure,
    recoveryRoundMinutes: settings.recoveryRoundMinutes,
    destinations: destinationsInForce(settings),
    ownDestinations: settings.destinations.length > 0,
    fromMission: !!row,
  };
}
