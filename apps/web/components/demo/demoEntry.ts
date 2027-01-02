// apps/web/components/demo/demoEntry.ts
//
// The demo's entry on the web: its words, what it may offer and what it sends
// (docs/features/specialties-and-demo-entry, "The demo entry", screens S0 to S3, the fast path
// and R). No React and no browser here: EntryWizard.tsx draws from this file, and the tests
// read it.
//
// Two rules hold everything together:
// - The wizard DRAWS only from `demo.entry` of the public profile. A kind the server does not
//   list is never shown, and nothing is ever selected for the visitor.
// - It SENDS only the fields the server's entry reads (lib/demo/entryChoice.ts): `role`,
//   `adminRights` and `specialty` for a choice, or `resume` alone. The visitor's id is never a
//   field: the browser's httpOnly cookie carries it. The answer to the third question ("Start
//   here" first?) is not sent either: it only decides whether this browser shows the card on
//   the first page (components/start-here).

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
} from "@firstline/shared/demo";
import { accountTypeWord } from "@firstline/shared/patient";

/** Where a visitor lands after entering. */
export const DEMO_LANDING_PATH = "/patient-dashboard";

// ─── The words (the plan's, exactly; WORDS_CHANGED lists any that differ) ───────────────────

export const WIZARD_TEXT = {
  // S0, the first visit.
  startTitle: "Look around the demo",
  startBody: (questions: number) =>
    `No account needed. You get a demo account of your own. ${COUNT_WORDS[questions] ?? questions} short questions decide what you see. Every kind you try shows the same made-up patients, as you left them.`,
  start: "Start",
  fast: "I know what I want",
  sameAsLastTime: (account: string) => `Same as last time: ${account}`,

  question: (n: number, of: number) => `Question ${n} of ${of}`,
  back: "Back",
  next: "Next",

  // S1.
  rightsTitle: "Do you want admin rights?",
  rightsWith: "With admin rights",
  rightsWithNote: "You also get the admin dashboard and can open every chart.",
  rightsWithout: "Without admin rights",
  rightsWithoutNote: "You see what a staff member sees.",
  rightsLater: "You can switch this later in Profile.",

  // The (i) beside "admin rights".
  infoTitle: "What an admin can do that others can't",
  infoPoints: [
    "Approve new accounts, and decide requests to change an account type or specialties.",
    "Change anyone's account type and specialties directly.",
    "Open every patient's chart. A clinician without admin rights opens the charts of their care team and their specialties, and any other for 24 hours with a reason.",
    "Use the admin dashboard: users, missions, statistics, organization and privacy settings, beta features.",
  ],
  infoDemo: "In the demo some admin actions are switched off. The app says so when you meet one.",
  /** The sheet's close button, for a screen reader (the plan draws no word for it). */
  close: "Close",

  // S2.
  kindTitle: "Triage or clinician?",
  kindNotes: {
    triage: "Registers new patients and sorts them: status, priority and specialty.",
    clinician: "Treats patients: notes, prescriptions and the anesthesia record.",
    /** The same line for a visitor who answered "Telehealth" (no surgery, so no anesthesia record). */
    clinicianTelehealth: "Treats patients: notes, prescriptions and video calls.",
  },
  field: "Field",
  specialty: "Specialty",
  beta: "Beta",
  betaNote: "Beta: no practitioner of this field has reviewed it yet.",

  // S3.
  startHereTitle: 'Do you want a short "Start here" first?',
  startHereYes: "Yes, show me where to start",
  startHereYesNote: "A few things to try, and a link to the guide.",
  startHereNo: "No, take me straight in",
  comeInAs: "You come in as:",

  // The fast path.
  fastTitle: "Enter the demo",
  fastRights: "Admin rights",
  fastWith: "With",
  fastWithout: "Without",
  fastIAm: "I am:",
  fastField: "Field and specialty:",
  fastChoose: "choose",
  fastStartHere: "Show me where to start",
  stepByStep: "Ask me step by step",

  // "Surgical missions or telehealth?" (org-modules D14), asked first when the server offers it.
  setupTitle: DEMO_SETUP_TEXT.title,
  setupSurgical: DEMO_SETUP_TEXT.surgical,
  setupSurgicalNote: DEMO_SETUP_TEXT.surgicalNote,
  setupTelehealth: DEMO_SETUP_TEXT.telehealth,
  setupTelehealthNote: DEMO_SETUP_TEXT.telehealthNote,
  setupLater: DEMO_SETUP_TEXT.later,
  fastSetup: "The demo:",

  enter: "Enter the demo",
  entering: "Opening the demo",

  // R, a visitor this server knows.
  welcomeTitle: "Welcome back",
  welcomeBody: "This browser already has a demo account:",
  lastUsed: (when: string) => `last used ${when}`,
  resume: "Pick up where I left off",
  startFresh: "Start fresh",
  startFreshNote: "Starting fresh lets that account and its made-up patients go and asks the questions again.",

  /** When the server's answer carries no sentence of its own. */
  problem: "The demo could not be opened. Try again in a minute.",
} as const;

const COUNT_WORDS: Record<number, string> = { 1: "One", 2: "Two", 3: "Three", 4: "Four" };

/** How many questions the wizard asks: admin rights, the kind of account, "Start here" first. */
export const WIZARD_QUESTIONS = 3;

/**
 * Does this server ask "Surgical missions or telehealth?" (`demo.setups`, servers from
 * 31 Dec 2026 on; org-modules D14)? Then it is the first question, and there are four.
 */
export function setupAsked(demo: Pick<DemoInfo, "setups"> | null | undefined): boolean {
  return Array.isArray(demo?.setups) && demo.setups.some((s) => isDemoSetup(s));
}

/** The questions this server's wizard asks: three, or four with the setup question. */
export const wizardQuestions = (demo: Pick<DemoInfo, "setups"> | null | undefined): number =>
  setupAsked(demo) ? WIZARD_QUESTIONS + 1 : WIZARD_QUESTIONS;

/**
 * Where these words differ from the plan's, and why. A test holds this list against the text
 * above, so a changed word is a decision someone wrote down. Empty since "Start here" exists on
 * the web and the third question is asked.
 */
export const WORDS_CHANGED: ReadonlyArray<{ where: string; plan: string; here: string; why: string }> = [];

/**
 * The sentences the server answers when nobody can come in right now (lib/demo/session.ts,
 * lib/demo/visitorRules.ts). The wizard shows the server's own sentence, whatever it is; this
 * list is for the tests, which hold it against the server's constants.
 */
export const SERVER_PROBLEM_SENTENCES = [
  "Too many tries. Wait a minute.",
  "Too many new demo visitors from this network. Try again in an hour.",
  "The demo is busy. Try again in a few minutes.",
  "The demo is not ready. Try again in a minute.",
  "The demo could not be opened. Try again in a minute.",
] as const;

/**
 * What to show for a sign-in that did not work: the server's sentence, or the last of the
 * five. NextAuth answers "CredentialsSignin" when the server gave no sentence.
 */
export function entryProblem(error: unknown): string {
  return typeof error === "string" && error.trim() !== "" && error !== "CredentialsSignin" && error.length <= 200
    ? error
    : WIZARD_TEXT.problem;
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
  typeof kind === "object" &&
  typeof (kind as DemoEntryKind).role === "string" &&
  typeof (kind as DemoEntryKind).label === "string" &&
  (kind as DemoEntryKind).label.trim() !== "";

/**
 * The kinds a server lists, with anything that is not a kind left out. With the answer to
 * "Surgical missions or telehealth?" each kind offers its field and names for that answer
 * (a telehealth clinician: Medicine; @firstline/shared/demo, entrySetup.ts).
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
 * "Telehealth" reads a clinician line without the anesthesia record (it needs surgery).
 */
export function groupNote(group: EntryGroup, setup?: DemoSetup | null): string | null {
  if (group.kinds.some((kind) => kind.role === "triage")) return WIZARD_TEXT.kindNotes.triage;
  if (group.kinds.some((kind) => kind.role === "doctor" || kind.role === "anesthesia" || kind.role === "mental")) {
    return setup === "telehealth" ? WIZARD_TEXT.kindNotes.clinicianTelehealth : WIZARD_TEXT.kindNotes.clinician;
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
  /**
   * The third question: "Start here" first? Never sent to the server. On the fast path it is a
   * tick box, where "not ticked" (null or false) means no.
   */
  startHere: boolean | null;
  /** "Surgical missions or telehealth?", when the server asks it (sent as `setup`). */
  setup?: DemoSetup | null;
}

export const NO_ANSWERS: WizardAnswers = { adminRights: null, label: null, role: null, specialty: null, startHere: null };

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

export function pickStartHere(answers: WizardAnswers, startHere: boolean): WizardAnswers {
  return { ...answers, startHere };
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

/** The third is: yes or no. */
export const startHereAnswered = (answers: WizardAnswers): boolean => answers.startHere !== null;

/**
 * Who comes in is answered (the first two questions): the fast path's "Enter the demo" works,
 * and these are the answers that are sent.
 */
export const canEnter = (entry: DemoEntryInfo | null | undefined, answers: WizardAnswers): boolean =>
  rightsAnswered(answers) && kindAnswered(entry, answers);

/** All three questions are answered: "Enter the demo" on the third works. */
export const allAnswered = (entry: DemoEntryInfo | null | undefined, answers: WizardAnswers): boolean =>
  canEnter(entry, answers) && startHereAnswered(answers);

/**
 * The fast path's one chooser for "Field and specialty": every field of the account type
 * picked, and under a field with names each of its names. Null when the account type needs
 * neither (Triage).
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
    const beta = kind.beta ? ` (${WIZARD_TEXT.beta})` : "";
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

// ─── What is sent ───────────────────────────────────────────────────────────────────────────

/** The fields of a sign-in with the choices made, as form text; null while something is unanswered. */
export function choiceFields(
  entry: DemoEntryInfo | null | undefined,
  answers: WizardAnswers,
): { role: string; adminRights: "true" | "false"; specialty?: string; setup?: DemoSetup } | null {
  const kind = chosenKind(entry, answers);
  if (!kind || answers.adminRights === null || !kindAnswered(entry, answers)) return null;
  return {
    role: kind.role,
    adminRights: answers.adminRights ? "true" : "false",
    // A kind without names takes no specialty: the server refuses one.
    ...(kindSpecialties(kind) ? { specialty: answers.specialty as string } : {}),
    // Sent only when asked and answered (servers that don't ask never get it).
    ...(isDemoSetup(answers.setup) ? { setup: answers.setup } : {}),
  };
}

/** The fields of "Pick up where I left off": nothing else is read by the server. */
export const RESUME_FIELDS = { resume: "true" } as const;

// ─── How an account reads ───────────────────────────────────────────────────────────────────

const rightsWords = (adminRights: boolean) => (adminRights ? "with admin rights" : "without admin rights");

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
    typeof account.adminRights === "boolean" ? rightsWords(account.adminRights) : null,
  ]
    .filter((part): part is string => !!part)
    .join(" · ");
}

/** The answers as an account reads, or null while something is unanswered. */
export function answersWords(entry: DemoEntryInfo | null | undefined, answers: WizardAnswers): string | null {
  const kind = chosenKind(entry, answers);
  if (!kind || !canEnter(entry, answers)) return null;
  return accountWords({ label: kind.label, field: kind.field, specialty: answers.specialty, adminRights: answers.adminRights });
}

/** "3 hours ago" from the server's time of last use; null when it is not a time. */
export function agoWords(lastUsed: unknown, now: Date = new Date()): string | null {
  const then = typeof lastUsed === "string" ? Date.parse(lastUsed) : Number.NaN;
  if (Number.isNaN(then)) return null;
  const minutes = Math.max(0, Math.floor((now.getTime() - then) / 60_000));
  const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`} ago`;
  if (minutes < 1) return "just now";
  if (minutes < 60) return count(minutes, "minute");
  if (minutes < 60 * 24) return count(Math.floor(minutes / 60), "hour");
  return count(Math.floor(minutes / (60 * 24)), "day");
}

/** The server's answer about this browser's account, read with care; null for anything else. */
export function readVisitorAnswer(body: unknown): Extract<DemoVisitorAnswer, { known: true }> | null {
  if (!body || typeof body !== "object") return null;
  const answer = body as Record<string, unknown>;
  if (answer.known !== true || typeof answer.label !== "string" || answer.label === "") return null;
  return {
    known: true,
    label: answer.label,
    field: typeof answer.field === "string" ? answer.field : null,
    specialty: typeof answer.specialty === "string" ? answer.specialty : null,
    adminRights: answer.adminRights === true,
    lastUsed: typeof answer.lastUsed === "string" ? answer.lastUsed : "",
  };
}

// ─── "Same as last time" ────────────────────────────────────────────────────────────────────

/**
 * Where a browser keeps the choices it entered with last: its own localStorage, as three plain
 * choices (`{ adminRights, role, specialty }`). Not an id, not a token, nothing that finds an
 * account: only the httpOnly cookie does that. The choices are offered again only when the
 * server no longer knows this browser, and only after they are checked against what the server
 * offers now.
 */
export const REMEMBERED_CHOICE_KEY = "fl_demo_last_choice";

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

/** Keep the choices a visitor has just entered with. Never throws (private windows refuse). */
export function rememberChoice(storage: Storage | null | undefined, entry: DemoEntryInfo, answers: WizardAnswers): void {
  const fields = choiceFields(entry, answers);
  if (!storage || !fields) return;
  try {
    storage.setItem(
      REMEMBERED_CHOICE_KEY,
      JSON.stringify({
        adminRights: fields.adminRights === "true",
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
export function rememberedAnswers(storage: Storage | null | undefined, entry: DemoEntryInfo | null | undefined): WizardAnswers | null {
  if (!storage || !hasEntryChoices(entry)) return null;
  let kept: unknown;
  try {
    const text = storage.getItem(REMEMBERED_CHOICE_KEY);
    if (!text || text.length > 300) return null;
    kept = JSON.parse(text);
  } catch {
    return null;
  }
  if (!kept || typeof kept !== "object" || Array.isArray(kept)) return null;
  const { adminRights, role, specialty, setup } = kept as Record<string, unknown>;
  if (typeof adminRights !== "boolean" || typeof role !== "string") return null;
  const kind = offeredKinds(entry, isDemoSetup(setup) ? setup : null).find((k) => k.role === role);
  if (!kind) return null;
  const answers: WizardAnswers = {
    adminRights,
    label: kind.label,
    role: kind.role,
    specialty: typeof specialty === "string" ? specialty : null,
    // Not one of the remembered choices: "Same as last time" leaves the card as this browser has it.
    startHere: null,
    ...(isDemoSetup(setup) ? { setup } : {}),
  };
  if (!kindSpecialties(kind) && answers.specialty !== null) return null;
  return canEnter(entry, answers) ? answers : null;
}

// ─── The screens ────────────────────────────────────────────────────────────────────────────

/**
 * checking  asking the server whether it knows this browser (nothing to choose yet)
 * welcome   R: it does
 * start     S0
 * setup     "Surgical missions or telehealth?" (first, when the server asks it)
 * rights    S1
 * kind      S2
 * startHere S3
 * fast      the fast path
 */
export type WizardScreen = "checking" | "welcome" | "start" | "setup" | "rights" | "kind" | "startHere" | "fast";

const WIZARD_SCREENS: readonly WizardScreen[] = ["checking", "welcome", "start", "setup", "rights", "kind", "startHere", "fast"];

export const isWizardScreen = (value: unknown): value is WizardScreen =>
  typeof value === "string" && (WIZARD_SCREENS as readonly string[]).includes(value);

/** The screen a visitor starts from, and the browser's Back button ends at. */
export const firstScreen = (known: boolean): WizardScreen => (known ? "welcome" : "start");

// ─── The box in Profile ─────────────────────────────────────────────────────────────────────

export const ACCOUNT_BOX_TEXT = {
  title: "Your demo account",
  rights: "Admin rights",
  rightsNote: "Off shows the app as a staff member sees it. You can switch it back on here.",
  changeNote:
    "With admin rights on, you change your account type and specialties below yourself. On a real server an admin does this.",
  /** The link to "Start here", further down the same page. */
  startHere: "Start here",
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
  const label = accountTypeWord(account.accountType ?? "");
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

