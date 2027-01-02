// packages/shared/src/anesthesia/caseShape.ts
// A case's staffing mode and monitors, for every reader of a `surgical_cases` row.
//
// Both are null on a case the case list planned (docs/features/my-cases/contract.md,
// "Relaxed"), and they stay null on a case started from the list until someone chooses them.
// This file is the one place that says what a reader reads then. Pure: no React, no database.
//
// Two questions are asked of such a case, and they have two answers:
// - What do the record's rules count with (the Missing list)? A provider present and no monitor
//   in use, none with a reason: `caseShape`.
// - What does a person read as the staffing? That it is not chosen yet: `staffingLabelOfCase`.
//   The words never borrow the rules' answer, so a planned case is not shown as staffed.
//
// Nothing a person chose is filled in or tidied here: a mode or monitors that are stored are
// handed on as stored.
import { NO_SEPARATE_WATCHER, STAFFING_NOT_CHOSEN_LABEL, emptyMonitors, staffingLabel } from './catalog';
import { RECORD_ENGLISH, i18nFor } from './reader';
import type { I18n } from '../i18n';
import type { Monitors, StaffingMode } from './types';

/** What a reader holds of a case: the two fields as stored, null or left out while not chosen. */
export interface CaseShapeSource {
  staffingMode?: StaffingMode | null;
  monitors?: Monitors | null;
}

/** The staffing mode the record's rules count with while none is chosen. */
export const UNCHOSEN_STAFFING_MODE: StaffingMode = 'provider';

/** True once a staffing mode is stored on the case. */
export function staffingChosen(c: Pick<CaseShapeSource, 'staffingMode'>): boolean {
  return c.staffingMode !== null && c.staffingMode !== undefined;
}

/** True once the monitors question is stored on the case. */
export function monitorsAnswered(c: Pick<CaseShapeSource, 'monitors'>): boolean {
  return c.monitors !== null && c.monitors !== undefined;
}

/** The stored monitors, else every monitor not in use and no reason given. */
export function monitorsOrNone(monitors: Monitors | null | undefined): Monitors {
  return monitors ?? emptyMonitors();
}

export interface CaseShape {
  /** The chosen mode, else UNCHOSEN_STAFFING_MODE. */
  staffingMode: StaffingMode;
  /** The stored monitors, else none in use. */
  monitors: Monitors;
  staffingChosen: boolean;
  monitorsAnswered: boolean;
}

/** What the record's rules count with: the Missing list reads a case through this. */
export function caseShape(c: CaseShapeSource): CaseShape {
  return {
    staffingMode: c.staffingMode ?? UNCHOSEN_STAFFING_MODE,
    monitors: monitorsOrNone(c.monitors),
    staffingChosen: staffingChosen(c),
    monitorsAnswered: monitorsAnswered(c),
  };
}

type Labelled = Pick<CaseShapeSource, 'staffingMode'> & { noSeparateWatcher?: boolean };

/** The staffing as a header or a summary names it; "Staffing not chosen yet" while it is null. */
export function staffingLabelOfCase(c: Labelled, i18n: I18n = RECORD_ENGLISH): string {
  if (c.staffingMode === null || c.staffingMode === undefined) return i18nFor(i18n).word(STAFFING_NOT_CHOSEN_LABEL);
  return staffingLabel(c.staffingMode, c, i18n);
}

/** The staffing on one line, for a list; "Staffing not chosen yet" while it is null. */
export function staffingLineOfCase(c: Labelled, i18n: I18n = RECORD_ENGLISH): string {
  const label = staffingLabelOfCase(c, i18n);
  return c.noSeparateWatcher ? `${label} · ${i18nFor(i18n).word(NO_SEPARATE_WATCHER)}` : label;
}
