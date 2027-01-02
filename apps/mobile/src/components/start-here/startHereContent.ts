// apps/mobile/src/components/start-here/startHereContent.ts
// "Start here" on the phone (specialties plan, D19 and phase E1): what it says, by kind of
// account. Pure: no React, no storage, nothing fetched, so it reads the same with no connection.
//
// One component draws every kind (StartHereView), wherever it is shown: inside the Settings
// sheet today, in a sheet of its own after entering the demo from phase B6. A later phase adds
// a kind by adding a word to StartHereKind, its entry to CONTENT and its rule to startHereKind:
// the demo's steps and the other fields' steps come with B6, "by field" instead of "every
// Doctor account" with T5.
//
// What a step may say: where a thing is in this app, in the plan's exact words for the step
// itself. It describes the app, never anesthesia: no dose, no advice, no reading to act on.
// The emergency manual is named and opened (the existing button and viewer); nothing of its
// content is written here (its licence allows no derivative, anesthesia plan D19).
import { canWriteAnesthesia } from '@firstline/shared/anesthesia';
import { msg, type MessageDescriptor } from '@firstline/shared/i18n';
import { ANESTHESIA_BETA_NOTE } from '@firstline/shared/beta-features';
import { FEATURE_TITLE } from '../../utils/anesthesia/feature';

/** The kinds of account that have a "Start here". One so far. */
export type StartHereKind = 'anesthesia';

/** Tabs of the app a step can lead to. */
export type StartHereTab = 'Dashboard' | 'Admin';

/** Where a step leads: a tab of the app, or the emergency manual opened in place. */
export type StartHereLink =
  | { type: 'tab'; tab: StartHereTab; label: string; adminOnly?: boolean }
  | { type: 'emergency_manual' };

export interface StartHereStep {
  key: string;
  /** The step, in the plan's exact words. */
  text: string;
  /** Where the thing is in the app. */
  where?: string;
  link?: StartHereLink;
}

export interface StartHereContent {
  kind: StartHereKind;
  /** What the steps are about, shown above them. */
  title: string;
  /** The line under "Start here" on its row in Settings. */
  rowDescription: string;
  /** The Beta sentence of the feature, word for word, or null for a kind that is not Beta. */
  beta: string | null;
  intro: string;
  steps: readonly StartHereStep[];
  /** The guide on docs.firstline.care. It opens in the browser and needs a connection. */
  guide: { label: string; url: string };
}

/** The words of the row in Settings and of the sheet's title. */
export const START_HERE_LABEL = 'Start here';

/** Said once above the steps of every kind. */
export const START_HERE_INTRO = 'Where things are in this app. Reading this page charts nothing.';

/** Under the guide's link: the one thing on the page that needs a connection. */
export const START_HERE_GUIDE_NOTE = 'Opens in the browser and needs a connection. Everything above works without one.';

const DOCS = 'https://docs.firstline.care';

const CONTENT: Record<StartHereKind, StartHereContent> = {
  // A clinician on an organization's server while the anesthesia record is switched on.
  anesthesia: {
    kind: 'anesthesia',
    title: FEATURE_TITLE,
    rowDescription: `${FEATURE_TITLE}: where things are, and the Emergency manual`,
    beta: ANESTHESIA_BETA_NOTE,
    intro: START_HERE_INTRO,
    steps: [
      {
        key: 'chart-bar',
        text: "Open a patient's chart and find the Anesthesia record bar.",
        where: "The bar is near the top of the chart, under the patient's name.",
        link: { type: 'tab', tab: 'Dashboard', label: 'Open the Patient Dashboard' },
      },
      {
        key: 'assessment',
        text: 'Write the assessment before anesthesia.',
        where:
          'Assessment is on the Anesthesia record bar, beside Cases. It saves without a connection and is sent later. The web chart has the same form.',
      },
      {
        key: 'start-a-case',
        text: 'Start a case.',
        where: 'Start a case is on the Anesthesia record bar. Cases, beside it, lists the cases of that patient.',
      },
      // The web's step, word for word (apps/web/components/start-here/startHere.ts, the record's
      // second round): the queue of requests is on the Theatre list on the phone too.
      {
        key: 'asked-for-anesthesia',
        text: 'Open the Theatre list and find "Asked for, no case yet".',
        where:
          'From Home: My cases, then Theatre list. The list shows it while a request is open. To ask for a patient, use Ask for anesthesia on the Anesthesia record bar of the chart. Asking and taking need a connection.',
      },
      {
        key: 'limit-table',
        text: 'The local anesthetic check is off until an admin picks a limit table.',
        where: "An admin picks it in Admin, under Beta Features. The record's screens say whether the check is on.",
        link: { type: 'tab', tab: 'Admin', label: 'Open Admin', adminOnly: true },
      },
      // The record's second round on the phone: the short case, drips, After the case, paper
      // pages and a mission's settings page. Each says where the thing is and nothing more.
      {
        key: 'short-case',
        text: 'Chart a short case.',
        where:
          'Short case is on the Anesthesia record bar, beside Start a case. It is for anesthesia work outside an operation, on one screen.',
      },
      {
        key: 'drips-after-paper',
        text: 'Chart a drip, where the patient went, and a photo of a paper record.',
        where:
          'In an open case: Drip instead is at the top of the dose form. After the case is on the After tab, once Anesthesia end is charted. Paper pages is on Summary.',
      },
      {
        key: 'mission-settings',
        text: "Find a mission's Anesthesia settings.",
        where:
          "Anesthesia settings is near the top of the Theatre list when the mission's settings are yours to set. To change a setting you need a connection.",
      },
      {
        key: 'emergency-manual',
        text: 'Emergency manual.',
        where:
          "It opens from here, from the top of every chart's Info tab and from the top of an open case, without a connection.",
        link: { type: 'emergency_manual' },
      },
    ],
    guide: { label: 'Guide: Anesthesia record', url: `${DOCS}/clinicians/anesthesia/` },
  },
};

/**
 * Which "Start here" an account gets, or null for none. Today: every account that may write the
 * anesthesia record (type Doctor) while the organization has the record switched on. With the
 * switch off there is none, so Settings shows no row.
 */
export function startHereKind(
  account: { accountType?: string | null } | null | undefined,
  organization: { anesthesiaOn: boolean },
): StartHereKind | null {
  if (!account || !organization.anesthesiaOn) return null;
  return canWriteAnesthesia(account.accountType) ? 'anesthesia' : null;
}

/**
 * The words of steps that are marked for the list of texts: the step about the requests for
 * anesthesia, then the three steps of the record's second round, each step's text and then where
 * it is. The earlier steps keep their English (tests compare it); StartHereView draws a step's
 * words through `shown()`, and a step that is not marked here reads as it is written.
 */
export const MARKED_STEP_WORDS: readonly MessageDescriptor[] = [
  msg('Open the Theatre list and find "Asked for, no case yet".'),
  msg(
    'From Home: My cases, then Theatre list. The list shows it while a request is open. To ask for a patient, use Ask for anesthesia on the Anesthesia record bar of the chart. Asking and taking need a connection.',
  ),
  msg('Chart a short case.'),
  msg(
    'Short case is on the Anesthesia record bar, beside Start a case. It is for anesthesia work outside an operation, on one screen.',
  ),
  msg('Chart a drip, where the patient went, and a photo of a paper record.'),
  msg(
    'In an open case: Drip instead is at the top of the dose form. After the case is on the After tab, once Anesthesia end is charted. Paper pages is on Summary.',
  ),
  msg("Find a mission's Anesthesia settings."),
  msg(
    "Anesthesia settings is near the top of the Theatre list when the mission's settings are yours to set. To change a setting you need a connection.",
  ),
];

export function startHereContent(kind: StartHereKind): StartHereContent {
  return CONTENT[kind];
}

/** The steps' links a reader gets: links for admins only are left out for everyone else. */
export function linkFor(step: StartHereStep, isAdmin: boolean): StartHereLink | null {
  const link = step.link;
  if (!link) return null;
  if (link.type === 'tab' && link.adminOnly && !isAdmin) return null;
  return link;
}
