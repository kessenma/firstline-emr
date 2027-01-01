// apps/mobile/src/services/anesthesiaMissionSettings.ts
// The requests of the phone's Anesthesia settings page (round 2, phase 13). Each asks the
// server and hands back what it said: the phone works out no right of its own.
//
//   ask    GET /api/anesthesia/mission-settings: the settings in force and `canEdit`, whether
//          THIS caller may change them.
//   save   PUT /api/anesthesia/mission-settings: only with a connection. A change that cannot
//          be sent is not kept to send later; the person is told and tries again.
//   team   GET /api/anesthesia-settings/team: each person's level, a label the phone does not hold.
//   clearance  GET /api/anesthesia/clearance-setting: one read-only line of what an admin holds.
//
// Nothing here throws. An answer is one of three things: the server's answer, the server's
// refusal with its sentence as it came, or no answer at all.
import {
  surgeryClearanceOr,
  type ClearanceSettingResponse,
  type MissionAnesthesiaSettingsInput,
  type MissionAnesthesiaSettingsResponse,
  type MissionTeamResponse,
  type SurgeryClearanceRule,
} from '@firstline/shared/anesthesia';
import { apiClient } from './api';

export type ServerSaid<T> =
  | { kind: 'answered'; data: T }
  /** The server answered and said no: its status and its own sentence. */
  | { kind: 'refused'; status: number; message: string }
  /** No usable answer: no connection, the server could not be reached, or it failed. */
  | { kind: 'unreachable' };

interface Raw<T> {
  data?: T;
  error?: string;
  status: number;
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function isSettingsAnswer(v: unknown): v is MissionAnesthesiaSettingsResponse {
  return isObject(v) && isObject(v.settings) && typeof v.canEdit === 'boolean';
}

function said<T>(res: Raw<T>, shaped: (v: unknown) => v is T): ServerSaid<T> {
  if (res.status >= 200 && res.status < 300) return shaped(res.data) ? { kind: 'answered', data: res.data } : { kind: 'unreachable' };
  if (res.status === 0 || res.status >= 500) return { kind: 'unreachable' };
  return { kind: 'refused', status: res.status, message: res.error ?? '' };
}

/** `org`: an organization that keeps no missions. */
const missionWord = (missionId: string | null) => encodeURIComponent(missionId ?? 'org');

/** What the server holds for the mission, and whether this caller may change it. */
export async function askMissionSettings(missionId: string | null): Promise<ServerSaid<MissionAnesthesiaSettingsResponse>> {
  try {
    const res = await apiClient.get<MissionAnesthesiaSettingsResponse>(`/api/anesthesia/mission-settings?missionId=${missionWord(missionId)}`);
    return said(res, isSettingsAnswer);
  } catch {
    return { kind: 'unreachable' };
  }
}

/** Sends a change now. Nothing is queued: without an answer the caller keeps what was set on screen. */
export async function saveMissionSettings(
  missionId: string | null,
  input: MissionAnesthesiaSettingsInput,
): Promise<ServerSaid<MissionAnesthesiaSettingsResponse>> {
  try {
    const res = await apiClient.put<MissionAnesthesiaSettingsResponse>('/api/anesthesia/mission-settings', {
      missionId: missionId ?? 'org',
      ...input,
    });
    return said(res, isSettingsAnswer);
  } catch {
    return { kind: 'unreachable' };
  }
}

/** The team as the server lists it (for each person's level), or null without a usable answer. */
export async function getMissionTeam(missionId: string): Promise<MissionTeamResponse | null> {
  try {
    const res = await apiClient.get<MissionTeamResponse>(`/api/anesthesia-settings/team?missionId=${missionWord(missionId)}`);
    const ok = res.status >= 200 && res.status < 300 && isObject(res.data) && Array.isArray(res.data.team);
    return ok ? (res.data as MissionTeamResponse) : null;
  } catch {
    return null;
  }
}

/** Which clearances the organization asks for before surgery, or null without a usable answer. */
export async function getClearanceRule(): Promise<SurgeryClearanceRule | null> {
  try {
    const res = await apiClient.get<ClearanceSettingResponse>('/api/anesthesia/clearance-setting');
    const ok = res.status >= 200 && res.status < 300 && isObject(res.data);
    return ok ? surgeryClearanceOr((res.data as ClearanceSettingResponse).rule) : null;
  } catch {
    return null;
  }
}
