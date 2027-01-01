// apps/mobile/src/components/patient-chart/clinical-lists/listWords.ts
//
// Sentences that name one of the chart's lists. English built them from a verb and the
// list's noun ("Add " + "problem"); Arabic and German cannot take a bare English noun, so
// each list has its own whole sentence. English output is what the parts gave before; a
// test compares every sentence with `KIND_COPY`.
import type { ListItemKind } from '@firstline/shared/clinical';
import { msg, t, type MessageDescriptor } from '@firstline/shared/i18n';

type PerKind = Record<ListItemKind, MessageDescriptor>;

const ADD: PerKind = {
  problem: msg('Add problem'),
  surgery: msg('Add surgery'),
  family_history: msg('Add family history'),
  allergy: msg('Add allergy'),
  medication: msg('Add medicine'),
};

const EDIT: PerKind = {
  problem: msg('Edit problem'),
  surgery: msg('Edit surgery'),
  family_history: msg('Edit family history'),
  allergy: msg('Edit allergy'),
  medication: msg('Edit medicine'),
};

const REMOVE: PerKind = {
  problem: msg('Remove this problem?'),
  surgery: msg('Remove this surgery?'),
  family_history: msg('Remove this family history?'),
  allergy: msg('Remove this allergy?'),
  medication: msg('Remove this medicine?'),
};

const ADD_ANOTHER: PerKind = {
  problem: msg('Add another problem'),
  surgery: msg('Add another surgery'),
  family_history: msg('Add another family history'),
  allergy: msg('Add another allergy'),
  medication: msg('Add another medicine'),
};

/** "Add problem", "Add allergy" … */
export const addItemLabel = (kind: ListItemKind): string => t(ADD[kind]);
/** "Edit problem", "Edit allergy" … */
export const editItemLabel = (kind: ListItemKind): string => t(EDIT[kind]);
/** "Remove this problem?" … */
export const removeItemQuestion = (kind: ListItemKind): string => t(REMOVE[kind]);
/** "Add another problem" … (the new-patient form). */
export const addAnotherLabel = (kind: ListItemKind): string => t(ADD_ANOTHER[kind]);
