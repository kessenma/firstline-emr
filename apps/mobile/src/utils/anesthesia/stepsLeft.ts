// apps/mobile/src/utils/anesthesia/stepsLeft.ts
// What the Now view says when NEXT has no step to offer. Pure.
//
// NEXT walks the template's order from the furthest step already done (shared steps.ts), so it
// runs out as soon as the last step is charted: "Anesthesia end" charted out of order leaves it
// with nothing to offer although earlier steps were neither charted nor skipped. The line under
// "Next step" must then say only what is true: how many steps are left, and which.
import { openSteps, stepLabel, type CaseRecord, type CaseTemplate, type StepKind } from '@firstline/shared/anesthesia';
import { plural, t } from '@firstline/shared/i18n';
import { recordWord } from './reader';

export interface StepsLeft {
  /** One plain sentence for the screen. */
  line: string;
  /** The steps neither charted nor skipped, in the template's order, by their labels. */
  names: string[];
}

/** The template's steps that are neither charted nor skipped, in its order. */
export function stepsNeitherDoneNorSkipped(
  template: Pick<CaseTemplate, 'steps'>,
  record: CaseRecord,
  skipped: readonly StepKind[],
): StepKind[] {
  return openSteps(template, record).filter((s) => !skipped.includes(s));
}

export function stepsLeft(template: Pick<CaseTemplate, 'steps'>, record: CaseRecord, skipped: readonly StepKind[]): StepsLeft {
  if (template.steps.length === 0) return { line: t('This case has no template steps.'), names: [] };
  const left = stepsNeitherDoneNorSkipped(template, record, skipped);
  if (left.length === 0) {
    const anySkipped = openSteps(template, record).length > 0;
    return {
      line: anySkipped ? t('All steps of this template are charted or skipped.') : t('All steps of this template are charted.'),
      names: [],
    };
  }
  return {
    line: plural(left.length, {
      one: '# step of this template is neither charted nor skipped:',
      other: '# steps of this template are neither charted nor skipped:',
    }),
    names: left.map((s) => recordWord(stepLabel(s))),
  };
}
