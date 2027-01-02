// apps/mobile/src/hooks/useAnesthesiaMissionSettings.ts
// Everything the phone's Anesthesia settings page shows and does (round 2, phase 13). The view
// under components/anesthesia-settings/ only draws what this hook hands it.
//
// Reads come from the rows this phone holds: the settings, the mission, its members and their
// markers, local staff, and the lists an admin holds. So the page opens without a connection.
//
// What this person may do is the SERVER's answer, asked when the page opens and again whenever
// the connection comes or goes (GET /api/anesthesia/mission-settings, `canEdit`). Until it has
// answered, and when it cannot be reached, every control is shown as it is and cannot be
// changed. A change is sent at once (PUT) and is never kept to send later: without an answer
// the person is told, what they set stays on screen, and they send it again themselves. A
// change the server refuses locks the form and shows the server's sentence.
//
// Each person's level and the clearance line are labels only the server has: they show once it
// answered and are left out until then.
//
// This hook is mounted only inside the record's frame (screens/anesthesia/anesthesiaScreen.tsx),
// which mounts nothing while the record is switched off: then no query here runs and no
// request is sent.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  SAVE_FAILED,
  SAVE_REFUSED_KEPT,
  addDestination,
  readSettingsDraft,
  settingsDraftOf,
  type MissionAnesthesiaSettingsResponse,
  type MissionTeamResponse,
  type SettingsDraft,
  type SurgeryClearanceRule,
} from '@firstline/shared/anesthesia';
import { usePowerSyncQuery } from './powersync';
import { useSyncConnection } from './powersync/useSyncStatus';
import { useLimitSettings } from './useAnesthesiaLimits';
import { useFacePhotos } from './useFacePhotos';
import { useOrgProfile } from './useOrgProfile';
import { askMissionSettings, getClearanceRule, getMissionTeam, saveMissionSettings } from '../services/anesthesiaMissionSettings';
import { CASE_MISSION_SETTINGS_SQL, caseSettingsScope } from '../utils/anesthesia/caseSettings';
import { said as inWords } from '../utils/anesthesia/reader';
import { DRUG_ROWS_SQL, TEMPLATE_ROWS_SQL, type Row } from '../utils/anesthesia/rows';
import {
  LOCAL_STAFF_SQL,
  MISSION_ROW_SQL,
  TEAM_USERS_SQL,
  heldOnPhone,
  localStaffOnPhone,
  missionOnPage,
  settingsInForce,
  teamOnPhone,
  type HeldLineOnPhone,
  type LocalStaffOnPhone,
  type MissionOnPage,
  type SettingsInForce,
  type TeamPersonOnPhone,
} from '../utils/anesthesia/settingsPage';
import { MISSION_MEMBERS_SQL } from '../utils/missionMembership';
import { MISSION_MARKERS_SQL } from '../utils/myCases/leadMarkers';

/** What the server said when asked whether this person may change the settings. */
export type AskState =
  /** Not answered yet. */
  | { phase: 'asking' }
  | { phase: 'answered'; canEdit: boolean }
  /** The server answered and said no to the question itself: its sentence as it came. */
  | { phase: 'refused'; status: number; message: string }
  /** No answer: no connection, or the server could not be reached. */
  | { phase: 'unreachable' };

export type SaveState =
  | { phase: 'idle' }
  | { phase: 'saving' }
  | { phase: 'saved' }
  /** What was set cannot be sent: the sentences say why. */
  | { phase: 'invalid'; errors: string[] }
  /** The server refused the change. The form keeps what was set and is locked. */
  | { phase: 'refused'; message: string }
  /** No answer. Nothing was sent for later; the person can send it again. */
  | { phase: 'failed'; message: string };

export interface SettingsHandlers {
  change(patch: Partial<Pick<SettingsDraft, 'dripFigure' | 'listLastRound' | 'recoveryRoundMinutes'>>): void;
  togglePlace(key: string, on: boolean): void;
  removePlace(key: string): void;
  typePlace(text: string): void;
  addPlace(): void;
  confirmList(): void;
  save(): void;
  /** Asks the server again. */
  retry(): void;
}

export interface MissionSettingsOnPhone {
  mission: MissionOnPage;
  organization: string;
  /** What is in force, from the phone's row or the server's newer answer. */
  inForce: SettingsInForce;
  /** What the controls show: what is in force, with what this person set on top. */
  draft: SettingsDraft;
  confirmList: boolean;
  ask: AskState;
  /** The server said this person may change the settings, and has not refused a change since. */
  canEdit: boolean;
  /** There is something to send. */
  canSave: boolean;
  /**
   * This person set something here that is not what is in force, and it is not saved. Leaving
   * the screen then asks first (the screen does that); leaving never saves it.
   */
  unsaved: boolean;
  save: SaveState;
  team: TeamPersonOnPhone[];
  /** The server's team answer is in: the level lines show. */
  levelsKnown: boolean;
  localStaff: LocalStaffOnPhone[];
  held: HeldLineOnPhone[];
  newPlace: string;
  placeError: string | null;
  on: SettingsHandlers;
}

const IDLE: SaveState = { phase: 'idle' };

export function useAnesthesiaMissionSettings(missionId: string | null): MissionSettingsOnPhone {
  const organization = useOrgProfile().displayName;
  const { isConnected } = useSyncConnection();
  const forMission = { enabled: missionId !== null };

  // ── The rows this phone holds ──────────────────────────────────────────────────────────
  const settingsRows = usePowerSyncQuery<Row>(CASE_MISSION_SETTINGS_SQL, [caseSettingsScope(missionId)]).data;
  const missionRows = usePowerSyncQuery<Row>(MISSION_ROW_SQL, [missionId ?? ''], forMission).data;
  const users = usePowerSyncQuery<Row>(TEAM_USERS_SQL, [], forMission).data;
  const members = usePowerSyncQuery<Row>(MISSION_MEMBERS_SQL, [], forMission).data;
  const markerRows = usePowerSyncQuery<Row>(MISSION_MARKERS_SQL, [], forMission).data;
  const staffRows = usePowerSyncQuery<Row>(LOCAL_STAFF_SQL, []).data;
  const drugRows = usePowerSyncQuery<Row>(DRUG_ROWS_SQL, []).data;
  const templateRows = usePowerSyncQuery<Row>(TEMPLATE_ROWS_SQL, []).data;
  const limits = useLimitSettings();
  const imageOf = useFacePhotos(useMemo(() => (missionId ? [missionId] : []), [missionId]));

  // ── What the server said ───────────────────────────────────────────────────────────────
  const [ask, setAsk] = useState<AskState>({ phase: 'asking' });
  const [answer, setAnswer] = useState<MissionAnesthesiaSettingsResponse | null>(null);
  const [levels, setLevels] = useState<MissionTeamResponse | null>(null);
  const [clearanceRule, setClearanceRule] = useState<SurgeryClearanceRule | null>(null);
  const [attempt, setAttempt] = useState(0);

  // ── What this person set ───────────────────────────────────────────────────────────────
  const [touched, setTouched] = useState<SettingsDraft | null>(null);
  const [confirmList, setConfirmList] = useState(false);
  const [save, setSave] = useState<SaveState>(IDLE);
  const [locked, setLocked] = useState(false);
  const [newPlace, setNewPlace] = useState('');
  const [placeError, setPlaceError] = useState<string | null>(null);

  // One mission per mounted page: the screen keys its body on the mission, so nothing said or
  // set for one mission is ever shown for another.

  // Ask when the page opens, when the connection comes or goes, and when the person asks again.
  useEffect(() => {
    let live = true;
    void askMissionSettings(missionId).then((said) => {
      if (!live) return;
      if (said.kind === 'answered') {
        setAnswer(said.data);
        setAsk({ phase: 'answered', canEdit: said.data.canEdit });
      } else if (said.kind === 'refused') {
        setAsk({ phase: 'refused', status: said.status, message: said.message });
      } else {
        setAsk({ phase: 'unreachable' });
      }
    });
    if (missionId !== null) {
      void getMissionTeam(missionId).then((team) => {
        if (live) setLevels(team);
      });
    }
    void getClearanceRule().then((rule) => {
      if (live) setClearanceRule(rule);
    });
    return () => {
      live = false;
    };
  }, [missionId, attempt, isConnected]);

  const inForce = useMemo(() => settingsInForce(settingsRows?.[0] ?? null, answer), [settingsRows, answer]);
  const draft = useMemo(() => touched ?? settingsDraftOf(inForce.settings), [touched, inForce]);
  const canEdit = ask.phase === 'answered' && ask.canEdit && !locked;

  const read = useMemo(() => readSettingsDraft(draft, inForce.settings, confirmList), [draft, inForce, confirmList]);
  // A draft that cannot be sent yet still offers Save, so the sentence saying why is shown.
  const canSave = canEdit && (read.ok ? read.changed : true);
  // Only what this person set counts: a switch put back as it was is no change, and a page
  // nobody touched has nothing to lose.
  const unsaved = touched !== null && (read.ok ? read.changed : true);

  const edit = useCallback(
    (change: (now: SettingsDraft) => SettingsDraft) => {
      if (!canEdit) return;
      setTouched((now) => change(now ?? settingsDraftOf(inForce.settings)));
      setSave((now) => (now.phase === 'saving' ? now : IDLE));
    },
    [canEdit, inForce],
  );

  const onSave = useCallback(async () => {
    if (!canEdit || save.phase === 'saving') return;
    if (!read.ok) {
      setSave({ phase: 'invalid', errors: read.errors });
      return;
    }
    if (!read.changed) return;
    setSave({ phase: 'saving' });
    const said = await saveMissionSettings(missionId, read.input);
    if (said.kind === 'answered') {
      setAnswer(said.data);
      setAsk({ phase: 'answered', canEdit: said.data.canEdit });
      setTouched(null);
      setConfirmList(false);
      setSave({ phase: 'saved' });
    } else if (said.kind === 'refused' && said.status === 400) {
      setSave({ phase: 'invalid', errors: [said.message] });
    } else if (said.kind === 'refused') {
      // The right ended while the page was open: keep what was set, and stop offering to save.
      setLocked(true);
      setSave({ phase: 'refused', message: `${said.status === 403 && said.message ? `${said.message} ` : ''}${inWords(SAVE_REFUSED_KEPT)}` });
    } else {
      // No answer. Nothing is kept to send later: what was set stays on screen.
      setAsk({ phase: 'unreachable' });
      setSave({ phase: 'failed', message: inWords(SAVE_FAILED) });
    }
  }, [canEdit, save.phase, read, missionId]);

  const team = useMemo(
    () => teamOnPhone({ missionId, users, members, markerRows, imageOf, levels }),
    [missionId, users, members, markerRows, imageOf, levels],
  );
  const localStaff = useMemo(() => localStaffOnPhone(staffRows, missionId), [staffRows, missionId]);
  const held = useMemo(
    () => heldOnPhone({ drugRows, templateRows, limitTableId: limits.settings.tableId, clearanceRule }),
    [drugRows, templateRows, limits.settings.tableId, clearanceRule],
  );
  const mission = useMemo(() => missionOnPage(missionId, missionRows?.[0] ?? null, organization), [missionId, missionRows, organization]);

  const on: SettingsHandlers = {
    change: (patch) => edit((now) => ({ ...now, ...patch })),
    togglePlace: (key, value) => edit((now) => ({ ...now, destinations: now.destinations.map((d) => (d.key === key ? { ...d, on: value } : d)) })),
    removePlace: (key) => edit((now) => ({ ...now, destinations: now.destinations.filter((d) => d.key !== key || d.builtIn) })),
    typePlace: (text) => {
      setNewPlace(text);
      setPlaceError(null);
    },
    addPlace: () => {
      if (!canEdit) return;
      const added = addDestination(draft.destinations, newPlace);
      if (!added.ok) {
        setPlaceError(added.error);
        return;
      }
      edit((now) => ({ ...now, destinations: added.list }));
      setNewPlace('');
      setPlaceError(null);
    },
    confirmList: () => {
      if (!canEdit) return;
      setConfirmList(true);
      setSave((now) => (now.phase === 'saving' ? now : IDLE));
    },
    save: () => void onSave(),
    retry: () => setAttempt((n) => n + 1),
  };

  return {
    mission,
    organization,
    inForce,
    draft,
    confirmList,
    ask,
    canEdit,
    canSave,
    unsaved,
    save,
    team,
    levelsKnown: levels !== null,
    localStaff,
    held,
    newPlace,
    placeError,
    on,
  };
}
