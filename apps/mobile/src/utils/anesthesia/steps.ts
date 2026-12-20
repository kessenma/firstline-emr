// apps/mobile/src/utils/anesthesia/steps.ts
// The NEXT step button: which step it offers, given the template's order, what was charted and
// what the person skipped. A template only orders the steps; a step exists on the record only
// once someone taps it (plan D5).
import { STEP_LABELS, type CaseTemplate } from './catalog';
import { active, byHappened } from './entries';
import type { CaseRecord, PauseKey, StepKind } from './types';

export const PAUSES: readonly PauseKey[] = ['checklist_1', 'checklist_2', 'checklist_3'];

export function isPause(step: StepKind): step is PauseKey {
  return (PAUSES as readonly string[]).includes(step);
}

/** When each step was done (the latest active entry of that kind), ISO. */
export function stepTimes(record: CaseRecord): Partial<Record<StepKind, string>> {
  const out: Partial<Record<StepKind, string>> = {};
  for (const e of byHappened(active(record.events))) {
    if (e.kind in STEP_LABELS) out[e.kind as StepKind] = e.happenedAt;
  }
  // A checklist pause is done when its ticks were saved; it has no separate event row.
  for (const c of byHappened(active(record.checklists))) out[c.pause] = c.happenedAt;
  return out;
}

export function isStepDone(record: CaseRecord, step: StepKind): boolean {
  return stepTimes(record)[step] !== undefined;
}

/**
 * The step NEXT offers: the first one in the template's order that is neither done nor skipped
 * and comes after the furthest step already done. Doing a later step out of order moves NEXT
 * past the ones before it without charting them. Null when the order is used up.
 */
export function nextStep(
  template: Pick<CaseTemplate, 'steps'>,
  record: CaseRecord,
  skipped: readonly StepKind[],
): StepKind | null {
  const done = stepTimes(record);
  let furthest = -1;
  template.steps.forEach((s, i) => {
    if (done[s] !== undefined) furthest = i;
  });
  for (let i = furthest + 1; i < template.steps.length; i++) {
    const s = template.steps[i];
    if (done[s] === undefined && !skipped.includes(s)) return s;
  }
  return null;
}

/** Steps of the template not done yet, in order, for the "Other step…" list. */
export function openSteps(template: Pick<CaseTemplate, 'steps'>, record: CaseRecord): StepKind[] {
  const done = stepTimes(record);
  return template.steps.filter((s) => done[s] === undefined);
}

/** The skipped list after skipping `step` (each step at most once). */
export function withSkipped(skipped: readonly StepKind[], step: StepKind): StepKind[] {
  return skipped.includes(step) ? [...skipped] : [...skipped, step];
}

/** Steps that were skipped and never done afterwards, in the template's order. */
export function skippedAndNotDone(
  template: Pick<CaseTemplate, 'steps'>,
  record: CaseRecord,
  skipped: readonly StepKind[],
): StepKind[] {
  const done = stepTimes(record);
  return template.steps.filter((s) => skipped.includes(s) && done[s] === undefined);
}

/** True between an active "Tourniquet up" and the next "Tourniquet down". */
export function tourniquetIsUp(record: CaseRecord): boolean {
  let up = false;
  for (const e of byHappened(active(record.events))) {
    if (e.kind === 'tourniquet_up') up = true;
    else if (e.kind === 'tourniquet_down') up = false;
  }
  return up;
}

export function stepLabel(step: StepKind): string {
  return STEP_LABELS[step];
}
