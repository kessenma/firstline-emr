// apps/mobile/src/utils/demoWizard.ts
//
// The demo's entry on the phone: its words, what it may offer and what it sends
// (docs/features/specialties-and-demo-entry, "The demo entry": screens S0 to S2, the fast path
// and R, and "Screens: phone"). No React and no storage here: components/demo/DemoWizard.tsx
// draws from this file, and the tests read it.
//
// THIS IS A CHECKED COPY of the web's apps/web/components/demo/demoEntry.ts, function for
// function and sentence for sentence. The phone cannot import a file of the web app, and the
// web's file was being changed by another package while this one was written, so it was not
// moved to packages/shared. src/utils/__tests__/demoWizard.sameAsWeb.test.ts loads both files
// and fails when a sentence differs, when the web gains a sentence the phone neither shows nor
// lists below, or when the two give different answers for the same choices. What differs on
// purpose is listed in PHONE_WORDS_DIFFER and LEFT_OUT_UNTIL_START_HERE.
//
// Two rules hold everything together, as on the web:
// - The wizard DRAWS only from `demo.entry` of the public profile. A kind the server does not
//   list is never shown, and nothing is ever selected for the visitor.
// - It SENDS only the fields the server's entry reads (apps/web/lib/demo/entryChoice.ts):
//   `role`, `adminRights` and `specialty` for a choice, or `resume` alone, and `setup` when the
//   server asks "Surgical missions or telehealth?" (`demo.setups`, org-modules D14). AuthService
//   adds the visitor id this phone keeps and, to a server that states one, the data shape number.

import {
  DEMO_SETUP_TEXT,
  demoVisitorRole,
  isDemoSetup,
  isDemoVisitorEmail,
  kindForSetup,
  kindNamesForAnySetup,
  kindOfferedAfter,
  type DemoEntryInfo,
  type DemoEntryKind,
  type DemoInfo,
  type DemoRole,
  type DemoSetup,
  type DemoVisitorAnswer,
} from '@firstline/shared/demo';
import { accountTypeWord } from '@firstline/shared/patient';

// ─── The words (the web's, exactly; PHONE_WORDS_DIFFER says where they are not) ────────────

export const WIZARD_TEXT = {
  // S0, the first visit.
  startTitle: 'Look around the demo',
  startBody: (questions: number) =>
    `No account needed. You get a demo account of your own. ${COUNT_WORDS[questions] ?? questions} short questions decide what you see. Every kind you try shows the same made-up patients, as you left them.`,
  start: 'Start',
  fast: 'I know what I want',
  sameAsLastTime: (account: string) => `Same as last time: ${account}`,

  question: (n: number, of: number) => `Question ${n} of ${of}`,
  back: 'Back',
  next: 'Next',

  // S1.
  rightsTitle: 'Do you want admin rights?',
  rightsWith: 'With admin rights',
  rightsWithNote: 'You also get the admin dashboard and can open every chart.',
  rightsWithout: 'Without admin rights',
  rightsWithoutNote: 'You see what a staff member sees.',
  rightsLater: 'You can switch this later in Profile.',

  // The (i) beside "admin rights".
  infoTitle: "What an admin can do that others can't",
  infoPoints: [
    'Approve new accounts, and decide requests to change an account type or specialties.',
    "Change anyone's account type and specialties directly.",
    "Open every patient's chart. A clinician without admin rights opens the charts of their care team and their specialties, and any other for 24 hours with a reason.",
    'Use the admin dashboard: users, missions, statistics, organization and privacy settings, beta features.',
  ],
  infoDemo: 'In the demo some admin actions are switched off. The app says so when you meet one.',
  /** A sheet's close button, for a screen reader. */
  close: 'Close',

  // S2.
  kindTitle: 'Triage or clinician?',
  kindNotes: {
    triage: 'Registers new patients and sorts them: status, priority and specialty.',
    clinician: 'Treats patients: notes, prescriptions and the anesthesia record.',
    clinicianTelehealth: 'Treats patients: notes, prescriptions and video calls.',
  },
  field: 'Field',
  specialty: 'Specialty',
  beta: 'Beta',
  betaNote: 'Beta: no practitioner of this field has reviewed it yet.',
  comeInAs: 'You come in as:',

  // The fast path.
  fastTitle: 'Enter the demo',
  fastRights: 'Admin rights',
  fastWith: 'With',
  fastWithout: 'Without',
  fastIAm: 'I am:',
  fastField: 'Field and specialty:',
  fastChoose: 'choose',
  stepByStep: 'Ask me step by step',

  // "Surgical missions or telehealth?" (org-modules D14), asked first when the server offers it.
  setupTitle: DEMO_SETUP_TEXT.title,
  setupSurgical: DEMO_SETUP_TEXT.surgical,
  setupSurgicalNote: DEMO_SETUP_TEXT.surgicalNote,
  setupTelehealth: DEMO_SETUP_TEXT.telehealth,
  setupTelehealthNote: DEMO_SETUP_TEXT.telehealthNote,
  setupLater: DEMO_SETUP_TEXT.later,
  fastSetup: 'The demo:',

  enter: 'Enter the demo',
  entering: 'Opening the demo',

  // R, a visitor this server knows.
  welcomeTitle: 'Welcome back',
  welcomeBody: 'This phone already has a demo account:',
  lastUsed: (when: string) => `last used ${when}`,
  resume: 'Pick up where I left off',
  startFresh: 'Start fresh',
  startFreshNote: 'Starting fresh lets that account and its made-up patients go and asks the questions again.',

  /** When the server's answer carries no sentence of its own. */
  problem: 'The demo could not be opened. Try again in a minute.',
} as const;

const COUNT_WORDS: Record<number, string> = { 1: 'One', 2: 'Two', 3: 'Three', 4: 'Four' };

/**
 * How many questions the phone asks: admin rights, and triage or clinician. The plan's third
 * ("Do you want a short Start here first?") is not asked yet: the phone's "Start here" page
 * exists for one kind of account only (a clinician, while the anesthesia record is on), so
 * "Yes" could open nothing for a triage account. The steps for every kind come with phase B6's
 * phone run, and the question with them. The web asks three since its own B6.
 */
export const WIZARD_QUESTIONS = 2;

/**
 * Does this server ask "Surgical missions or telehealth?" (`demo.setups`, servers from
 * 31 Dec 2026 on; org-modules D14)? Then it is the first question, as on the web.
 */
export function setupAsked(demo: Pick<DemoInfo, 'setups'> | null | undefined): boolean {
  return Array.isArray(demo?.setups) && demo.setups.some((s) => isDemoSetup(s));
}

/** The questions this server's phone wizard asks: two, or three with the setup question. */
export const wizardQuestions = (demo: Pick<DemoInfo, 'setups'> | null | undefined): number =>
  setupAsked(demo) ? WIZARD_QUESTIONS + 1 : WIZARD_QUESTIONS;

/**
 * Where the phone's words differ from the web's, and why. The test holds this list against
 * both files, so a different word is a decision someone wrote down.
 */
export const PHONE_WORDS_DIFFER: ReadonlyArray<{ key: keyof typeof WIZARD_TEXT; web: string; phone: string; why: string }> = [
  {
    key: 'welcomeBody',
    web: 'This browser already has a demo account:',
    phone: 'This phone already has a demo account:',
    why: 'The plan\'s words for the phone ("Screens: phone").',
  },
];

/**
 * What the plan draws and the phone leaves out until its "Start here" has steps for every
 * kind of account (phase B6, phone run): the third question (S3), the fast path's tick box
 * and the link in the Profile box. With S3 gone, its line "You come in as: …" and the button
 * "Enter the demo" stand on the second question. No word of these is in the texts of this
 * file; the row "Start here" in Settings is another screen's and stays.
 */
export const LEFT_OUT_UNTIL_START_HERE = [
  'Do you want a short "Start here" first?',
  'Yes, show me where to start',
  'A few things to try, and a link to the guide.',
  'No, take me straight in',
  'Show me where to start',
  'Start here',
] as const;

/**
 * The sentences the server answers when nobody can come in right now (apps/web/lib/demo/
 * session.ts and visitorRules.ts). The wizard shows the server's own sentence, whatever it is;
 * this list is for the tests, which hold it against the server's constants.
 */
export const SERVER_PROBLEM_SENTENCES = [
  'Too many tries. Wait a minute.',
  'Too many new demo visitors from this network. Try again in an hour.',
  'The demo is busy. Try again in a few minutes.',
  'The demo is not ready. Try again in a minute.',
  'The demo could not be opened. Try again in a minute.',
] as const;

/** What to show for an entry that did not work: the server's sentence, or the last of the five. */
export function entryProblem(error: unknown): string {
  return typeof error === 'string' && error.trim() !== '' && error !== 'CredentialsSignin' && error.length <= 200
    ? error
    : WIZARD_TEXT.problem;
}

/**
 * The one sentence under the button for an entry the phone could not finish. With no answer
 * at all (no connection, or none in time) and from a server that is not a demo, the phone's
 * own sentence for that (`error`, as the two buttons show it); for every answer of a demo, the
 * server's sentence or the last of the five.
 */
export function entryFailureSentence(failure: {
  reason?: string | null;
  error?: string | null;
  serverError?: string | null;
}): string {
  if ((failure.reason === 'network' || failure.reason === 'not_demo') && failure.error) return failure.error;
  return entryProblem(failure.serverError);
}

// ─── What the server offers ─────────────────────────────────────────────────────────────────

/** The kinds of one account type: "Triage", or "Clinician" with one kind per field. */
export interface EntryGroup {
  /** The account type as the server words it. */
  label: string;
  kinds: DemoEntryKind[];
}

const isKind = (kind: unknown): kind is DemoEntryKind =>
  !!kind &&
  typeof kind === 'object' &&
  typeof (kind as DemoEntryKind).role === 'string' &&
  typeof (kind as DemoEntryKind).label === 'string' &&
  (kind as DemoEntryKind).label.trim() !== '';

/**
 * The kinds a server lists, with anything that is not a kind left out. With the answer to
 * "Surgical missions or telehealth?" each kind offers its field and names for that answer
 * (a telehealth clinician: Medicine; @firstline/shared/demo, entrySetup.ts), as on the web.
 */
export function offeredKinds(entry: DemoEntryInfo | null | undefined, setup?: DemoSetup | null): DemoEntryKind[] {
  const kinds = Array.isArray(entry?.kinds) ? entry.kinds.filter(isKind) : [];
  // A kind not offered after the answer (anesthesia after "Telehealth") is left out.
  return isDemoSetup(setup) ? kinds.filter((kind) => kindOfferedAfter(kind, setup)).map((kind) => kindForSetup(kind, setup)) : kinds;
}

/** True when the profile has an `entry` the wizard can draw from; false keeps the two buttons. */
export function hasEntryChoices(entry: DemoEntryInfo | null | undefined): entry is DemoEntryInfo {
  return offeredKinds(entry).length > 0;
}

/** The kinds by account type, in the server's order (as offered after `setup`). */
export function entryGroups(entry: DemoEntryInfo | null | undefined, setup?: DemoSetup | null): EntryGroup[] {
  const groups: EntryGroup[] = [];
  for (const kind of offeredKinds(entry, setup)) {
    const group = groups.find((g) => g.label === kind.label);
    if (group) group.kinds.push(kind);
    else groups.push({ label: kind.label, kinds: [kind] });
  }
  return groups;
}

/**
 * The one line under an account type, when the plan has one for it. A visitor who answered
 * "Telehealth" reads a clinician line without the anesthesia record (it needs surgery), as on the web.
 */
export function groupNote(group: EntryGroup, setup?: DemoSetup | null): string | null {
  if (group.kinds.some((kind) => kind.role === 'triage')) return WIZARD_TEXT.kindNotes.triage;
  if (group.kinds.some((kind) => kind.role === 'doctor' || kind.role === 'anesthesia' || kind.role === 'mental')) {
    return setup === 'telehealth' ? WIZARD_TEXT.kindNotes.clinicianTelehealth : WIZARD_TEXT.kindNotes.clinician;
  }
  return null;
}

/** A kind's own name within its account type: its field, or the account type when it has none. */
export const kindName = (kind: DemoEntryKind): string => kind.field ?? kind.label;

/** The specialties of a kind, or null when it takes none. */
export const kindSpecialties = (kind: DemoEntryKind | null | undefined): string[] | null =>
  Array.isArray(kind?.specialties) && kind.specialties.length > 0 ? kind.specialties : null;

// ─── The visitor's answers ──────────────────────────────────────────────────────────────────

/** Everything is null until the visitor answers: nothing is preselected. */
export interface WizardAnswers {
  adminRights: boolean | null;
  /** The account type picked (an EntryGroup's label). */
  label: string | null;
  /** The kind picked: at once for an account type with one kind, else with the field. */
  role: DemoRole | null;
  specialty: string | null;
  /** "Surgical missions or telehealth?", when the server asks it (sent as `setup`). */
  setup?: DemoSetup | null;
}

export const NO_ANSWERS: WizardAnswers = { adminRights: null, label: null, role: null, specialty: null };

/**
 * Answer "Surgical missions or telehealth?". With the server's `entry`, a kind picked before
 * that is not offered after the new answer (Anesthesia, then Telehealth) is let go: the account
 * type stays, and its field is asked again (or is the one field it has left).
 */
export function pickSetup(answers: WizardAnswers, setup: DemoSetup, entry?: DemoEntryInfo | null): WizardAnswers {
  const next = { ...answers, setup };
  if (!entry || !next.label || !next.role || chosenKind(entry, next)) return next;
  const group = entryGroups(entry, setup).find((g) => g.label === next.label);
  return { ...next, role: group && group.kinds.length === 1 ? group.kinds[0].role : null, specialty: null };
}

/** The setup question is answered, or not asked by this server. */
export const setupAnswered = (asked: boolean, answers: WizardAnswers): boolean => !asked || isDemoSetup(answers.setup);

export function pickRights(answers: WizardAnswers, adminRights: boolean): WizardAnswers {
  return { ...answers, adminRights };
}

/** Pick an account type. With one kind under it that kind is the answer; never a specialty. */
export function pickGroup(entry: DemoEntryInfo, answers: WizardAnswers, label: string): WizardAnswers {
  const group = entryGroups(entry, answers.setup).find((g) => g.label === label);
  if (!group) return answers;
  if (answers.label === label) return answers;
  return { ...answers, label, role: group.kinds.length === 1 ? group.kinds[0].role : null, specialty: null };
}

/** Pick a field (a kind of the account type picked). */
export function pickKind(entry: DemoEntryInfo, answers: WizardAnswers, role: string): WizardAnswers {
  const kind = offeredKinds(entry, answers.setup).find((k) => k.role === role && k.label === answers.label);
  if (!kind) return answers;
  if (answers.role === kind.role) return answers;
  return { ...answers, role: kind.role, specialty: null };
}

/** Pick one of the picked kind's specialties. */
export function pickSpecialty(entry: DemoEntryInfo, answers: WizardAnswers, specialty: string): WizardAnswers {
  const names = kindSpecialties(chosenKind(entry, answers));
  return names?.includes(specialty) ? { ...answers, specialty } : answers;
}

/** The kind the answers name (as offered after their setup answer), or null while there is none. */
export function chosenKind(entry: DemoEntryInfo | null | undefined, answers: WizardAnswers): DemoEntryKind | null {
  if (!answers.label || !answers.role) return null;
  return offeredKinds(entry, answers.setup).find((kind) => kind.label === answers.label && kind.role === answers.role) ?? null;
}

/** The first question is answered. */
export const rightsAnswered = (answers: WizardAnswers): boolean => answers.adminRights !== null;

/** The second is: an account type, its field when there are several, its specialty when it has names. */
export function kindAnswered(entry: DemoEntryInfo | null | undefined, answers: WizardAnswers): boolean {
  const kind = chosenKind(entry, answers);
  if (!kind) return false;
  const names = kindSpecialties(kind);
  return names ? !!answers.specialty && names.includes(answers.specialty) : true;
}

/** Everything is answered: "Enter the demo" works. */
export const canEnter = (entry: DemoEntryInfo | null | undefined, answers: WizardAnswers): boolean =>
  rightsAnswered(answers) && kindAnswered(entry, answers);

/**
 * Every "field and specialty" of the account type picked: each field, and under a field with
 * names each of its names. Null when the account type needs neither (Triage): the row that
 * opens the sheet is then not drawn.
 */
export interface FieldChoice {
  role: DemoRole;
  specialty: string | null;
  /** The field the choice sits under; null for a field that is itself the choice. */
  under: string | null;
  text: string;
}

export function fieldChoices(entry: DemoEntryInfo, label: string | null, setup?: DemoSetup | null): FieldChoice[] | null {
  const group = entryGroups(entry, setup).find((g) => g.label === label);
  if (!group) return null;
  if (group.kinds.length === 1 && !kindSpecialties(group.kinds[0])) return null;
  const choices: FieldChoice[] = [];
  for (const kind of group.kinds) {
    const names = kindSpecialties(kind);
    const beta = kind.beta ? ` (${WIZARD_TEXT.beta})` : '';
    if (names) {
      for (const name of names) choices.push({ role: kind.role, specialty: name, under: `${kindName(kind)}${beta}`, text: name });
    } else {
      choices.push({ role: kind.role, specialty: null, under: null, text: `${kindName(kind)}${beta}` });
    }
  }
  return choices;
}

/** Which of fieldChoices() the answers name, or -1. */
export function fieldChoiceIndex(choices: FieldChoice[] | null, answers: WizardAnswers): number {
  if (!choices || !answers.role) return -1;
  return choices.findIndex((c) => c.role === answers.role && c.specialty === (answers.specialty ?? null));
}

/** Pick one of fieldChoices(). */
export function pickFieldChoice(answers: WizardAnswers, choice: FieldChoice | undefined): WizardAnswers {
  return choice ? { ...answers, role: choice.role, specialty: choice.specialty } : { ...answers, role: null, specialty: null };
}

/**
 * What the row "Field and specialty:" reads once it is answered: "Orthopedics · Spine", or
 * "Anesthesia (Beta)" for a field without names. Null while it is not answered: the row then
 * reads "choose".
 */
export function fieldChoiceWords(entry: DemoEntryInfo, answers: WizardAnswers): string | null {
  const choices = fieldChoices(entry, answers.label, answers.setup);
  const choice = choices?.[fieldChoiceIndex(choices, answers)];
  if (!choice) return null;
  return choice.under ? `${choice.under} · ${choice.text}` : choice.text;
}

// ─── What is sent ───────────────────────────────────────────────────────────────────────────

/** The fields of an entry with the choices made, as the server's JSON reader takes them. */
export interface DemoChoiceBody {
  role: DemoRole;
  adminRights: boolean;
  specialty?: string;
  /** Only when the server asked it and the visitor answered. */
  setup?: DemoSetup;
}

/** The fields of "Pick up where I left off": nothing else is read by the server. */
export interface DemoResumeBody {
  resume: true;
}

/** What an entry from the wizard asks the server for. */
export type DemoEntryRequest = DemoChoiceBody | DemoResumeBody;

/** The fields of an entry with the choices made; null while something is unanswered. */
export function choiceBody(entry: DemoEntryInfo | null | undefined, answers: WizardAnswers): DemoChoiceBody | null {
  const kind = chosenKind(entry, answers);
  if (!kind || answers.adminRights === null || !kindAnswered(entry, answers)) return null;
  return {
    role: kind.role,
    adminRights: answers.adminRights,
    // A kind without names takes no specialty: the server refuses one.
    ...(kindSpecialties(kind) ? { specialty: answers.specialty as string } : {}),
    // Sent only when asked and answered (servers that don't ask never get it).
    ...(isDemoSetup(answers.setup) ? { setup: answers.setup } : {}),
  };
}

export const RESUME_BODY: DemoResumeBody = { resume: true };

// ─── How an account reads ───────────────────────────────────────────────────────────────────

const rightsWords = (adminRights: boolean) => (adminRights ? 'with admin rights' : 'without admin rights');

/** "Clinician · Orthopedics · Spine · with admin rights": the parts there are, in that order. */
export function accountWords(account: {
  label: string;
  field?: string | null;
  specialty?: string | null;
  adminRights?: boolean | null;
}): string {
  return [
    account.label,
    account.field || null,
    // A field whose one specialty has its own name (Anesthesia) is said once.
    account.specialty && account.specialty !== account.field ? account.specialty : null,
    typeof account.adminRights === 'boolean' ? rightsWords(account.adminRights) : null,
  ]
    .filter((part): part is string => !!part)
    .join(' · ');
}

/** The answers as an account reads, or null while something is unanswered. */
export function answersWords(entry: DemoEntryInfo | null | undefined, answers: WizardAnswers): string | null {
  const kind = chosenKind(entry, answers);
  if (!kind || !canEnter(entry, answers)) return null;
  return accountWords({ label: kind.label, field: kind.field, specialty: answers.specialty, adminRights: answers.adminRights });
}

/** "3 hours ago" from the server's time of last use; null when it is not a time. */
export function agoWords(lastUsed: unknown, now: Date = new Date()): string | null {
  const then = typeof lastUsed === 'string' ? Date.parse(lastUsed) : Number.NaN;
  if (Number.isNaN(then)) return null;
  const minutes = Math.max(0, Math.floor((now.getTime() - then) / 60_000));
  const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`} ago`;
  if (minutes < 1) return 'just now';
  if (minutes < 60) return count(minutes, 'minute');
  if (minutes < 60 * 24) return count(Math.floor(minutes / 60), 'hour');
  return count(Math.floor(minutes / (60 * 24)), 'day');
}

export type KnownDemoVisitor = Extract<DemoVisitorAnswer, { known: true }>;

/** The server's answer about this phone's account, read with care; null for anything else. */
export function readVisitorAnswer(body: unknown): KnownDemoVisitor | null {
  if (!body || typeof body !== 'object') return null;
  const answer = body as Record<string, unknown>;
  if (answer.known !== true || typeof answer.label !== 'string' || answer.label === '') return null;
  return {
    known: true,
    label: answer.label,
    field: typeof answer.field === 'string' ? answer.field : null,
    specialty: typeof answer.specialty === 'string' ? answer.specialty : null,
    adminRights: answer.adminRights === true,
    lastUsed: typeof answer.lastUsed === 'string' ? answer.lastUsed : '',
  };
}

// ─── "Same as last time" ────────────────────────────────────────────────────────────────────

/**
 * The key the remembered choices are kept under, in whatever keeps them. On the phone that is
 * the app's plain store (MMKV), once per demo server (services/demoWizardCalls.ts): three
 * plain choices (`{ adminRights, role, specialty }`). Not in the Keychain, because it is not a
 * secret: not an id, not a token, nothing that finds an account. Only the visitor id does that
 * (services/demoVisitor.ts). The choices are offered again only when the server no longer
 * knows this phone, and only after they are checked against what the server offers now.
 */
export const REMEMBERED_CHOICE_KEY = 'fl_demo_last_choice';

/** What keeps the remembered choices: one text under one key. */
export interface ChoiceStore {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

/** Keep the choices a visitor has just entered with. Never throws. */
export function rememberChoice(storage: ChoiceStore | null | undefined, entry: DemoEntryInfo, answers: WizardAnswers): void {
  const fields = choiceBody(entry, answers);
  if (!storage || !fields) return;
  try {
    storage.setItem(
      REMEMBERED_CHOICE_KEY,
      JSON.stringify({
        adminRights: fields.adminRights,
        role: fields.role,
        specialty: fields.specialty ?? null,
        ...(fields.setup ? { setup: fields.setup } : {}),
      }),
    );
  } catch {
    // Nothing to keep it in: the visitor just answers again next time.
  }
}

/** The remembered choices as answers, when this server still offers exactly them; else null. */
export function rememberedAnswers(storage: ChoiceStore | null | undefined, entry: DemoEntryInfo | null | undefined): WizardAnswers | null {
  if (!storage || !hasEntryChoices(entry)) return null;
  let kept: unknown;
  try {
    const text = storage.getItem(REMEMBERED_CHOICE_KEY);
    if (!text || text.length > 300) return null;
    kept = JSON.parse(text);
  } catch {
    return null;
  }
  if (!kept || typeof kept !== 'object' || Array.isArray(kept)) return null;
  const { adminRights, role, specialty, setup } = kept as Record<string, unknown>;
  if (typeof adminRights !== 'boolean' || typeof role !== 'string') return null;
  const kind = offeredKinds(entry, isDemoSetup(setup) ? setup : null).find((k) => k.role === role);
  if (!kind) return null;
  const answers: WizardAnswers = {
    adminRights,
    label: kind.label,
    role: kind.role,
    specialty: typeof specialty === 'string' ? specialty : null,
    ...(isDemoSetup(setup) ? { setup } : {}),
  };
  if (!kindSpecialties(kind) && answers.specialty !== null) return null;
  return canEnter(entry, answers) ? answers : null;
}

// ─── The screens ────────────────────────────────────────────────────────────────────────────

/**
 * checking  asking the server whether it knows this phone (nothing to choose yet)
 * welcome   R: it does
 * start     S0
 * setup     "Surgical missions or telehealth?" (first, when the server asks it)
 * rights    S1
 * kind      S2
 * fast      the fast path
 */
export type WizardScreen = 'checking' | 'welcome' | 'start' | 'setup' | 'rights' | 'kind' | 'fast';

const WIZARD_SCREENS: readonly WizardScreen[] = ['checking', 'welcome', 'start', 'setup', 'rights', 'kind', 'fast'];

export const isWizardScreen = (value: unknown): value is WizardScreen =>
  typeof value === 'string' && (WIZARD_SCREENS as readonly string[]).includes(value);

/** The screen a visitor starts from, and Back ends at. */
export const firstScreen = (known: boolean): WizardScreen => (known ? 'welcome' : 'start');

/**
 * The screens a visitor went through, oldest first. The phone has no browser history, so the
 * wizard keeps its own: every step forward is one entry, and Back (the button, and Android's)
 * takes one away.
 */
export type WizardTrail = readonly WizardScreen[];

export const trailStart = (known: boolean): WizardTrail => [firstScreen(known)];

/** The screen shown: the last of the trail. */
export const trailScreen = (trail: WizardTrail): WizardScreen => trail[trail.length - 1] ?? 'start';

export const trailForward = (trail: WizardTrail, next: WizardScreen): WizardTrail =>
  trailScreen(trail) === next ? trail : [...trail, next];

/** One step back; null when the trail is at its first screen (Back is then not the wizard's). */
export const trailBack = (trail: WizardTrail): WizardTrail | null => (trail.length > 1 ? trail.slice(0, -1) : null);

/**
 * From this text scale on (iOS "Larger Text" starts at about 1.6), what stands side by side on
 * the wizard and in the Profile box stands one above the other: two buttons in a row break
 * their labels inside a word, and a note beside the switch gets a column a few letters wide.
 */
export const BIG_TEXT_SCALE = 1.6;

// ─── The box in Profile ─────────────────────────────────────────────────────────────────────

export const ACCOUNT_BOX_TEXT = {
  title: 'Your demo account',
  rights: 'Admin rights',
  rightsNote: 'Off shows the app as a staff member sees it. You can switch it back on here.',
  changeNote:
    'With admin rights on, you change your account type and specialties below yourself. On a real server an admin does this.',
} as const;

/** What the box says when the switch did not work (the web's words, components/demo/demoCalls.ts). */
export const ACCOUNT_BOX_PROBLEMS = {
  noConnection: 'No connection to the server. Try again.',
  refused: 'Could not change the admin rights. Try again.',
} as const;

/**
 * Is the box shown? Only on a demo, and only for a visitor's own account (its made-up address
 * says so; a seeded account and every account of an organization's server have another).
 */
export function showsAccountBox(onDemo: boolean, email: string | null | undefined): boolean {
  return onDemo && isDemoVisitorEmail(email);
}

/**
 * "Clinician · Orthopedics": the signed-in visitor's account as it is now. The field is the
 * one whose names hold a specialty of the account; for an account without one, the field of
 * the kind the account was made as when that kind has no names (the same reading as the
 * server's "Welcome back").
 */
export function ownAccountWords(
  entry: DemoEntryInfo | null | undefined,
  account: { accountType?: string | null; specialties?: readonly string[] | null; email?: string | null },
): string {
  const label = accountTypeWord(account.accountType ?? '');
  const kinds = offeredKinds(entry).filter((kind) => kind.label === label);
  const held = account.specialties ?? [];
  // A kind's names for every answer count: a telehealth clinician holds a Medicine name.
  const byName = kinds.find((kind) => kindNamesForAnySetup(kind).some((name) => held.includes(name)));
  const field = byName
    ? (kindSpecialties(byName)?.some((name) => held.includes(name))
        ? byName.field
        : Object.values(byName.forSetup ?? {}).find((v) => v?.specialties?.some((name) => held.includes(name)))?.field)
    : undefined;
  const madeAs = demoVisitorRole(account.email);
  const made = kinds.find((kind) => kind.role === madeAs && !kindSpecialties(kind));
  return accountWords({ label, field: field ?? made?.field ?? null });
}
