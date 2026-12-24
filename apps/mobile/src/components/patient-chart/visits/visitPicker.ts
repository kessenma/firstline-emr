// apps/mobile/src/components/patient-chart/visits/visitPicker.ts
// The visit picker on the phone's note and prescription forms (Q110), as on the web's forms
// (apps/web/components/patient-chart/visits/VisitLinks.tsx NoteVisitPicker): the choices, the
// default (today's open visit if there is one, else no visit) and, for the prescription form
// that posts straight to the server, what to do when the chosen visit is still only on this
// phone. Pure, tested in __tests__/visitPicker.test.ts.
import type { EncounterRow } from '@firstline/shared/visits';
import { clinicalDateOr, t } from '@firstline/shared/i18n';
import { VISIT_KIND, shown } from '../../../i18n/words';
import { CLASS_LABELS, findDayVisit } from './visitsLogic';

/** The picker's value for "no visit" (SingleSelectField needs a string). */
export const NO_VISIT = 'none';

export interface VisitOption {
  label: string;
  value: string;
}

type PickerVisit = Pick<EncounterRow, 'id' | 'startAt' | 'class' | 'status' | 'reasonText' | 'recordedById' | 'source'>;

function formatDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return clinicalDateOr(d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }), d);
}

/** Made on this phone and not yet on the server (the server fills recorded_by). */
export function isVisitOnlyOnPhone(e: Pick<EncounterRow, 'recordedById' | 'source'>): boolean {
  return !e.recordedById && e.source === 'clinician';
}

/** "Dec 14, 2026 · In person · Cough", as the web's visitLabel. */
export function visitOptionLabel(e: PickerVisit): string {
  const parts = [formatDay(e.startAt), shown(CLASS_LABELS[e.class] ?? e.class, VISIT_KIND)];
  if (e.reasonText) parts.push(e.reasonText);
  return parts.join(' · ');
}

/**
 * The choices: "No visit", then the patient's visits that aren't removed (newest first, as the
 * list arrives). A visit the form already points at but the list no longer has (removed) stays
 * choosable as "A removed visit", so editing a note doesn't drop its link silently.
 */
export function visitOptions(encounters: readonly PickerVisit[], current: string | null): VisitOption[] {
  const visits = encounters.filter((e) => e.status !== 'entered_in_error');
  const out: VisitOption[] = [{ label: t('No visit'), value: NO_VISIT }];
  if (current && !visits.some((e) => e.id === current)) out.push({ label: t('A removed visit'), value: current });
  for (const e of visits) out.push({ label: visitOptionLabel(e), value: e.id });
  return out;
}

/** Today's open visit, else none: the default for a new note or prescription. */
export function defaultVisitId(encounters: readonly EncounterRow[], now: Date): string | null {
  return findDayVisit(encounters, now)?.id ?? null;
}

/**
 * The visit to save: the clinician's choice once made (null = none), else the default.
 * `choice` undefined = not touched yet.
 */
export function chosenVisitId(choice: string | null | undefined, fallback: string | null): string | null {
  return choice === undefined ? fallback : choice;
}

/** A picker value → the id to save (null for "No visit" or a cleared field). */
export function visitIdFromPicker(value: string): string | null {
  return value === '' || value === NO_VISIT ? null : value;
}

// ---------------------------------------------------------------------------------------------
// The prescription form (posts to the server, online only)
// ---------------------------------------------------------------------------------------------

/** How often, and how long apart, the form asks again while its visit is still uploading. */
export const RX_VISIT_WAIT_ATTEMPTS = 5;
export const RX_VISIT_WAIT_MS = 2000;

/** The rx-order route's answer when `encounterId` names no visit it has (400). */
export function isUnknownVisitError(status: number, error: string | undefined): boolean {
  return status === 400 && !!error && /encounterId/i.test(error);
}

export type RxVisitStep =
  | { kind: 'done' }
  /** The visit is still on its way to the server: wait and send again. */
  | { kind: 'wait' }
  /** Stop and show this message; the form stays open. */
  | { kind: 'fail'; message: string };

/**
 * After the rx-order POST: a visit made on this phone may not have reached the server yet (it
 * uploads through PowerSync, possibly a moment after the phone came back online). Then the
 * route answers 400 for the unknown visit, and the form waits for the upload and sends again,
 * a few times. Other failures go back to the caller unchanged (`null`).
 */
export function rxVisitStep(
  res: { status: number; error?: string },
  ctx: { visitOnlyOnPhone: boolean; attempt: number },
): RxVisitStep | null {
  if (!res.error && res.status >= 200 && res.status < 300) return { kind: 'done' };
  if (!isUnknownVisitError(res.status, res.error)) return null;
  if (ctx.visitOnlyOnPhone && ctx.attempt < RX_VISIT_WAIT_ATTEMPTS) return { kind: 'wait' };
  return {
    kind: 'fail',
    message: ctx.visitOnlyOnPhone
      ? t('The visit hasn\'t reached the server yet. Try again in a moment, or choose No visit.')
      : t('That visit is no longer on the server. Choose another visit or No visit.'),
  };
}
