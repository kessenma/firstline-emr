// packages/shared/src/my-cases/stepsInfo.ts
// The words of the (i) sheet on My cases and the Theatre list (Q26): the order of steps for a
// case, for surgeons and planners alike. One copy for the web (StepsInfoSheet) and the phone
// (components/my-cases/StepsInfoSheet). Plain words, no new rules: it says what the app does.

export const STEPS_INFO_TITLE = 'How the case list works';
export const STEPS_INFO_DESCRIPTION = 'The same four steps for every case.';

export const CASE_STEPS: ReadonlyArray<{ title: string; text: string }> = [
  {
    title: 'Plan',
    text: 'A planner puts cases on days and rooms, with a surgeon, anesthesia and an assistant. Changes stay in a draft that only planners see. Without a planner, people put themselves on cases and changes show at once.',
  },
  {
    title: 'Publish',
    text: 'The planner publishes the day. Everyone on a case is told, and the whole mission sees the list.',
  },
  {
    title: 'Confirm',
    text: 'The surgeon confirms each case after seeing the patient. Cases not yet confirmed are marked To confirm.',
  },
  {
    title: 'Start',
    text: 'On the day, someone on the case starts it. The patient moves to Peri-Op / In Surgery and the anesthesia record opens.',
  },
];

export const IN_SURGERY_NOTE =
  "Choosing Peri-Op / In Surgery in a patient's status menu starts today's case for that patient. If the patient has no case today, it makes one and starts it.";

export const TIMES_NOTE = 'Times are about: they come from the day\'s start and each case\'s planned minutes. The order is what counts.';
