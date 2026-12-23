// packages/shared/src/anesthesia/checklist.ts
// The three checklist pauses (plan D17). The items are the questions of WHO's Surgical Safety
// Checklist (https://www.who.int/docs/default-source/patient-safety/9789241598590-eng-checklist.pdf,
// revised 1/2009), laid out as three timed steps on a phone. That makes ours an adaptation, so
// per WHO's terms (plan F23) it carries no WHO logo and the info sheet shows CHECKLIST_CREDIT.
import type { I18n } from '../i18n';
import { RECORD_ENGLISH, i18nFor } from './reader';
import type { PauseKey } from './types';

/** Exactly as WHO asks for an adapted checklist. Do not reword. */
export const CHECKLIST_CREDIT =
  'Based on the WHO Surgical Safety Checklist, © World Health Organization 2009. All rights reserved.';

/** The info sheet: two short paragraphs, then the credit line. */
export const CHECKLIST_INFO: readonly string[] = [
  'The checklist is three short pauses the whole team takes together: before the anesthetic, before the cut, and before the patient leaves the room. At each pause one person reads the questions aloud and the team answers.',
  'It exists to catch the few things that are easy to miss when a team is busy: the wrong patient or site, an allergy nobody mentioned, a missing count. Tick what the team confirmed. Anything left unticked stays visible on the record.',
];

export interface ChecklistItem {
  key: string;
  text: string;
  /** Answers to choose from. Without them the item is a single tick. */
  answers?: readonly string[];
}

export interface ChecklistPause {
  key: PauseKey;
  title: string;
  when: string;
  who: string;
  items: readonly ChecklistItem[];
}

export const DONE = 'done';

export const CHECKLIST_PAUSES: readonly ChecklistPause[] = [
  {
    key: 'checklist_1',
    title: 'Checklist pause 1',
    when: 'Before induction of anaesthesia',
    who: 'With at least nurse and anaesthetist',
    items: [
      { key: 'identity', text: 'Has the patient confirmed his/her identity, site, procedure, and consent?' },
      { key: 'site_marked', text: 'Is the site marked?', answers: ['Yes', 'Not applicable'] },
      { key: 'machine_check', text: 'Is the anaesthesia machine and medication check complete?' },
      { key: 'oximeter', text: 'Is the pulse oximeter on the patient and functioning?' },
      { key: 'allergy', text: 'Does the patient have a known allergy?', answers: ['No', 'Yes'] },
      {
        key: 'airway',
        text: 'Does the patient have a difficult airway or aspiration risk?',
        answers: ['No', 'Yes, and equipment/assistance available'],
      },
      {
        key: 'blood_loss',
        text: 'Does the patient have a risk of >500ml blood loss (7ml/kg in children)?',
        answers: ['No', 'Yes, and two IVs/central access and fluids planned'],
      },
    ],
  },
  {
    key: 'checklist_2',
    title: 'Checklist pause 2',
    when: 'Before skin incision',
    who: 'With nurse, anaesthetist and surgeon',
    items: [
      { key: 'introductions', text: 'Confirm all team members have introduced themselves by name and role.' },
      { key: 'confirm_patient', text: 'Confirm the patient’s name, procedure, and where the incision will be made.' },
      {
        key: 'antibiotic',
        text: 'Has antibiotic prophylaxis been given within the last 60 minutes?',
        answers: ['Yes', 'Not applicable'],
      },
      {
        key: 'surgeon_events',
        text: 'To surgeon: What are the critical or non-routine steps? How long will the case take? What is the anticipated blood loss?',
      },
      { key: 'anaesthetist_events', text: 'To anaesthetist: Are there any patient-specific concerns?' },
      {
        key: 'nursing_events',
        text: 'To nursing team: Has sterility (including indicator results) been confirmed? Are there equipment issues or any concerns?',
      },
      { key: 'imaging', text: 'Is essential imaging displayed?', answers: ['Yes', 'Not applicable'] },
    ],
  },
  {
    key: 'checklist_3',
    title: 'Checklist pause 3',
    when: 'Before patient leaves operating room',
    who: 'With nurse, anaesthetist and surgeon',
    items: [
      { key: 'procedure_name', text: 'Nurse verbally confirms: the name of the procedure.' },
      { key: 'counts', text: 'Nurse verbally confirms: completion of instrument, sponge and needle counts.' },
      {
        key: 'specimens',
        text: 'Nurse verbally confirms: specimen labelling (read specimen labels aloud, including patient name).',
      },
      { key: 'equipment', text: 'Nurse verbally confirms: whether there are any equipment problems to be addressed.' },
      {
        key: 'recovery',
        text: 'To surgeon, anaesthetist and nurse: What are the key concerns for recovery and management of this patient?',
      },
    ],
  },
];

export function pauseByKey(key: PauseKey): ChecklistPause {
  return CHECKLIST_PAUSES.find((p) => p.key === key) ?? CHECKLIST_PAUSES[0];
}

/** A tick or an answer for one item; choosing the same answer again clears it. */
export function setAnswer(
  answers: Readonly<Record<string, string>>,
  itemKey: string,
  value: string,
): Record<string, string> {
  const next = { ...answers };
  if (next[itemKey] === value) delete next[itemKey];
  else next[itemKey] = value;
  return next;
}

/** How many of the pause's items have a tick or an answer. Unknown keys are ignored. */
export function answeredCount(pause: ChecklistPause, answers: Readonly<Record<string, string>>): number {
  return pause.items.filter((i) => typeof answers[i.key] === 'string' && answers[i.key] !== '').length;
}

/** "5 of 7 ticked" */
export function pauseSummary(pause: ChecklistPause, answers: Readonly<Record<string, string>>, i18n: I18n = RECORD_ENGLISH): string {
  const { t } = i18nFor(i18n);
  return t('{ticked} of {all} ticked', { ticked: answeredCount(pause, answers), all: pause.items.length });
}

/** The items left without a tick or an answer, for the record. */
export function unansweredItems(pause: ChecklistPause, answers: Readonly<Record<string, string>>): ChecklistItem[] {
  return pause.items.filter((i) => !answers[i.key]);
}
