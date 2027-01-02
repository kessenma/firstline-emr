// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// apps/mobile/src/hooks/useMissionDrugSheet.ts
// Everything the phone's drugs sheet screen shows and does (docs/features/anesthesia/
// drugs-on-a-mission, phase DR3). The view under components/anesthesia-drugs/ only draws what
// this hook hands it.
//
// Reads come from the rows this phone holds, so the sheet opens without a connection: the
// sheet's synced rows, the mission's settings row (who keeps the sheet), the mission, its
// members and markers, and the drug list. A keeper's change is written on this phone at once
// and sent when there is a connection (services/powersync/drugSheetUpload.ts).
//
// The Change button is a door: it is drawn where the SHARED rule (`mayKeepDrugSheet`) says a
// keeper may act, on the facts this phone's rows give. The server decides when the change
// arrives; a change it refuses stays beside the row with the server's own sentence.
//
// Nothing is worked out of a number here. The filter asks the shared `sheetRowPasses`; the one
// "short by" line is the shared `shortBy`, asked where the row is drawn.
//
// This hook is mounted only inside the record's frame (screens/anesthesia/anesthesiaScreen.tsx),
// which mounts nothing while the record is switched off: then no query here runs and no
// request is sent.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { sheetRowPasses, type SheetFilter, type SheetKeepers } from '@firstline/shared/anesthesia';
import { useAuth } from '../contexts/AuthContext';
import { dismissSheetNote, refreshSheetClashes, saveSheetRow } from '../services/drugSheet';
import { CASE_MISSION_SETTINGS_SQL } from '../utils/anesthesia/caseSettings';
import { DRUG_ROWS_SQL } from '../utils/anesthesia/rows';
import { MISSION_ROW_SQL, missionOnPage, type MissionOnPage } from '../utils/anesthesia/settingsPage';
import { changedParts, draftAfter, draftOf, draftProblems, questionOf, saveStatements, type DraftQuestion, type SheetDraft } from '../utils/drugSheet/form';
import {
  SHEET_ROWS_SQL,
  SHEET_SAID_SQL,
  SHEET_TYPED_SQL,
  SHEET_USER_SQL,
  keepersOf,
  sheetDoors,
  sheetOnPhone,
  sheetScope,
  sheetStandingOnPhone,
  typedPartsOf,
  type Row,
  type SheetRowOnPhone,
} from '../utils/drugSheet/rows';
import { SHEET_SAVE_FAILED } from '../utils/drugSheet/words';
import { MISSION_MEMBERS_SQL } from '../utils/missionMembership';
import { MISSION_MARKERS_SQL } from '../utils/myCases/leadMarkers';
import { usePowerSyncQuery } from './powersync';
import { useSyncConnection } from './powersync/useSyncStatus';
import { useOrgProfile } from './useOrgProfile';

export interface SheetHandlers {
  filter(filter: SheetFilter): void;
  edit(rowId: string): void;
  /**
   * One change in the form. When it would take a typed number away it changes nothing and
   * answers the question to put to the person; called again with `confirmed`, it is made.
   */
  change(patch: Partial<SheetDraft>, confirmed?: boolean): DraftQuestion | null;
  cancel(): void;
  save(): void;
  /** Puts away what the server said about one change. */
  dismiss(noteId: string): void;
}

export interface MissionDrugSheetOnPhone {
  mission: MissionOnPage;
  keepers: SheetKeepers;
  /** What the shared rules say for this account, from this phone's rows. Doors, not rights. */
  doors: { read: boolean; keep: boolean };
  /** Every row of the sheet, by name. */
  rows: SheetRowOnPhone[];
  /** The rows the chosen filter lists, in the same order. */
  shown: SheetRowOnPhone[];
  filter: SheetFilter;
  draft: SheetDraft | null;
  /** The form holds a change that is not saved. */
  unsaved: boolean;
  /** Why the form cannot be saved yet: the shared sentences, in English. */
  problems: string[];
  /** The moment ages are counted from. */
  now: Date;
  on: SheetHandlers;
}

/** The current time, looked at again once a minute: ages on the sheet are in minutes at the finest. */
function useMinute(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function useMissionDrugSheet(missionId: string | null): MissionDrugSheetOnPhone {
  const { user } = useAuth();
  const organization = useOrgProfile().displayName;
  const { isConnected } = useSyncConnection();
  const scope = sheetScope(missionId);
  const userId = user?.id ? String(user.id) : null;
  const forMission = { enabled: missionId !== null };

  // ── The rows this phone holds ──────────────────────────────────────────────────────────
  const sheetRows = usePowerSyncQuery<Row>(SHEET_ROWS_SQL, [scope]).data;
  const typedRows = usePowerSyncQuery<Row>(SHEET_TYPED_SQL, [scope]).data;
  const saidRows = usePowerSyncQuery<Row>(SHEET_SAID_SQL, [scope]).data;
  const settingsRows = usePowerSyncQuery<Row>(CASE_MISSION_SETTINGS_SQL, [scope]).data;
  const missionRows = usePowerSyncQuery<Row>(MISSION_ROW_SQL, [missionId ?? ''], forMission).data;
  const members = usePowerSyncQuery<Row>(MISSION_MEMBERS_SQL, [], forMission).data;
  const markerRows = usePowerSyncQuery<Row>(MISSION_MARKERS_SQL, []).data;
  const userRows = usePowerSyncQuery<Row>(SHEET_USER_SQL, [userId ?? ''], { enabled: userId !== null }).data;
  const drugRows = usePowerSyncQuery<Row>(DRUG_ROWS_SQL, []).data;

  const now = useMinute();
  const [filter, setFilter] = useState<SheetFilter>('all');
  const [draft, setDraft] = useState<SheetDraft | null>(null);
  const [problems, setProblems] = useState<string[]>([]);

  const keepers = useMemo(() => keepersOf(settingsRows?.[0] ?? null), [settingsRows]);
  const doors = useMemo(
    () =>
      sheetDoors(
        sheetStandingOnPhone({ missionId, userId, isAdmin: !!user?.isAdmin, members, markerRows, missionRow: missionRows?.[0] ?? null, userRow: userRows?.[0] ?? null }),
        keepers,
      ),
    [missionId, userId, user?.isAdmin, members, markerRows, missionRows, userRows, keepers],
  );
  const rows = useMemo(
    () => (doors.read ? sheetOnPhone({ rows: sheetRows, typedRows, saidRows, drugRows, nowMs: now.getTime() }) : []),
    [doors.read, sheetRows, typedRows, saidRows, drugRows, now],
  );
  const shown = useMemo(() => rows.filter((row) => sheetRowPasses(filter, row)), [rows, filter]);
  const mission = useMemo(() => missionOnPage(missionId, missionRows?.[0] ?? null, organization), [missionId, missionRows, organization]);

  // The day's clashes are the server's to tell: asked when the screen opens, when the
  // connection comes back, and when a row on this phone changed (a sync, or a save of its own).
  const stamp = useMemo(() => (sheetRows ?? []).map((r) => `${String(r.id)}@${String(r.updated_at)}`).join('|'), [sheetRows]);
  useEffect(() => {
    if (!isConnected || !doors.read) return;
    void refreshSheetClashes(missionId);
  }, [missionId, isConnected, doors.read, stamp]);

  const editing = draft ? rows.find((row) => row.id === draft.rowId) ?? null : null;
  const unsaved = !!draft && !!editing && changedParts(draft, editing).length > 0;

  const change = useCallback(
    (patch: Partial<SheetDraft>, confirmed = false): DraftQuestion | null => {
      if (!draft) return null;
      const question = questionOf(draft, patch);
      if (question && !confirmed) return question;
      const next = draftAfter(draft, patch, () => true);
      if (next) setDraft(next);
      setProblems([]);
      return null;
    },
    [draft],
  );

  const save = useCallback(() => {
    if (!draft || !editing || !doors.keep) return;
    const found = draftProblems(draft);
    if (found.length > 0) {
      setProblems(found);
      return;
    }
    const by = { id: userId, name: [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || user?.email || 'Someone' };
    const statements = saveStatements({ row: editing, draft, typedAt: new Date().toISOString(), by, pending: typedPartsOf(typedRows) });
    saveSheetRow(statements).then(
      () => {
        setDraft(null);
        setProblems([]);
      },
      // The phone's own words: nothing was written, and the form keeps what was typed.
      () => setProblems([SHEET_SAVE_FAILED]),
    );
  }, [draft, editing, doors.keep, userId, user?.firstName, user?.lastName, user?.email, typedRows]);

  const on: SheetHandlers = {
    filter: setFilter,
    edit: (rowId) => {
      const row = rows.find((r) => r.id === rowId);
      if (!row || !doors.keep) return;
      setDraft(draftOf(row));
      setProblems([]);
    },
    change,
    cancel: () => {
      setDraft(null);
      setProblems([]);
    },
    save,
    dismiss: (noteId) => void dismissSheetNote(noteId).catch(() => undefined),
  };

  return { mission, keepers, doors, rows, shown, filter, draft, unsaved, problems, now, on };
}
