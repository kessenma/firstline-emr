// Docs: https://docs.firstline.care/clinicians/anesthesia/asking-for-anesthesia/
// packages/shared/src/anesthesia/requestViews.ts
// The words of a request for anesthesia: the chart's card and the queue "Asked for, no case
// yet" on the Theatre list (docs/features/anesthesia/round-2/phases/9-web-request-and-list.md;
// plan D14, D26). One file with no screen code in it, so the web and the phone say the same.
//
// What these words never do:
//   - decide a right. A screen offers a move only when the server's answer lists it
//     (RequestAbout.moves); the sentences here only say what the rule is.
//   - say more of a patient than a queue line may: initials, record number, the reason, now or
//     later, who asked and how long ago (Kyle, Q71: take it first, then read).
//   - say who was told beyond the number the server counted.
//   - propose anything. A request names no drug, no dose and no plan, and nothing here marks,
//     sorts or colours a line beyond "now" before "later" and the plain words "not taken".
//
// The words are English: that is what the web shows today, what the tests compare and what
// every function here returns when it is not told otherwise. A screen that reads another
// language passes its reader (`currentI18n()` of the i18n facade) as the last argument of a
// function, or draws a constant through `requestText()`; the end of the file marks every
// fixed text for the list of texts. Never looked up, whoever reads: a person's name, a record
// number, what was typed under Other, and a sentence the server sent.
// Pure.
import { msg, type I18n, type MessageDescriptor } from '../i18n';
import { dayLabel } from '../my-cases/days';
import { LEAD_ROLES, MISSION_ROLE_LABELS } from '../my-cases/missionRoleLabels';
import type { ValidationResult } from './api';
import { DRAFT_LABEL } from './catalog';
import { RECORD_ENGLISH, i18nFor } from './reader';
import {
  REQUEST_LIMITS,
  REQUEST_REASONS,
  REQUEST_REASON_LABELS,
  REQUEST_TOLD_AGAIN_MINUTES,
  isOpenRequest,
  isUntakenRequest,
  requestReasonLabel,
  validateAnesthesiaRequest,
  type AnesthesiaRequestEventRow,
  type AnesthesiaRequestInput,
  type AnesthesiaRequestRow,
  type RequestAbout,
  type RequestAction,
  type RequestReason,
  type RequestUrgency,
} from './requests';

const LEAD = MISSION_ROLE_LABELS.anesthesia_lead.label.toLowerCase();

// ── Titles and buttons ─────────────────────────────────────────────────────────────────────

export const REQUEST_CARD_TITLE = 'Asking for anesthesia';
export const ASK_BUTTON = 'Ask for anesthesia';
export const SEND_REQUEST_BUTTON = 'Send the request';
export const REQUESTS_QUEUE_TITLE = 'Asked for, no case yet';
export const OPEN_CHART_LINK = 'Open the chart';
export const NO_REQUEST_YET = 'Nobody has asked for anesthesia for this patient.';

/** What each move's button says. */
export const REQUEST_MOVE_LABELS: Readonly<Record<RequestAction, string>> = {
  take: "I'll take it",
  give_back: 'Give it back',
  give_to: 'Give it to',
  withdraw: 'Withdraw',
  close: 'Close as done',
};

// ── Sentences ──────────────────────────────────────────────────────────────────────────────

/** A request is not an order. Shown where a request is made. */
export const REQUEST_IS_NOT_AN_ORDER = 'A request asks for a person. It is not an order: it names no drug, no dose and no plan.';

/** The rule of who can take one, as the server holds it (leadRights.ts, mayTakeRequest). */
export const WHO_CAN_TAKE = `Who can take one: a clinician who is this mission's ${LEAD}, an admin, or on the mission with the Anesthesia specialty.`;

/** A request opens no chart (Kyle, Q71). */
export const TAKING_OPENS_THE_CHART =
  "A request opens no chart. Whoever takes it joins the patient's care team, and the chart opens for them then. It can be given back.";

/** On a list whose anesthesia is given by local staff no notice is sent. */
export const LOCAL_STAFF_NO_NOTICE =
  'Anesthesia on this mission is given by local staff, so no notice is sent for a request. Tell them in person.';

/** What "now" and "later" do, said before a request is sent. */
export const ASK_NOW_DOES = `Now: the people who can take it are told once. If nobody takes it in ${REQUEST_TOLD_AGAIN_MINUTES} minutes, the mission's ${LEAD} and planners are told once more. Nothing is sent after that.`;
export const ASK_LATER_DOES = `Later: nobody gets a notice. The request waits under "${REQUESTS_QUEUE_TITLE}" on the Theatre list.`;

export const NOBODY_COULD_BE_TOLD = `Nobody could be told by a notice. Ask the mission's ${LEAD} or an admin in person.`;
export const LATER_TELLS_NOBODY = `No notice was sent: a request for later waits under "${REQUESTS_QUEUE_TITLE}" on the Theatre list.`;
export const NOBODY_TOOK_IT_YET = 'Nobody has taken it yet.';
/** Said after who was told, once a "now" request nobody took was passed up. */
const PASSED_UP_ONCE = `Still not taken after ${REQUEST_TOLD_AGAIN_MINUTES} minutes: it was passed up once, to the mission's ${LEAD} and planners where the mission has them. Nothing more is sent.`;
export const NOBODY_ELSE_COULD_TAKE = 'Nobody else could take this request today.';

/** The reasons list is a draft: the line every screen puts beside it. */
export const REQUEST_REASONS_DRAFT_LINE = DRAFT_LABEL;

// ── Small words ────────────────────────────────────────────────────────────────────────────

const MINUTE = 60_000;

/** Whole minutes between a moment and now, never negative. Null for a time that cannot be read. */
function minutesSince(sinceIso: string | null | undefined, now: Date): number | null {
  const since = sinceIso ? Date.parse(sinceIso) : NaN;
  return Number.isFinite(since) ? Math.max(0, Math.floor((now.getTime() - since) / MINUTE)) : null;
}

/** "4 min", "3 h", "2 days": how long between two moments. Empty for a time that cannot be read. */
export function ageWords(sinceIso: string | null | undefined, now: Date, i18n: I18n = RECORD_ENGLISH): string {
  const { t, plural } = i18nFor(i18n);
  const minutes = minutesSince(sinceIso, now);
  if (minutes === null) return '';
  if (minutes < 60) return t('{minutes} min', { minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return t('{hours} h', { hours });
  return plural(Math.floor(hours / 24), { one: '# day', other: '# days' });
}

/** "just now", "4 min ago", "3 h ago", "2 days ago". */
export function agoWords(sinceIso: string | null | undefined, now: Date, i18n: I18n = RECORD_ENGLISH): string {
  const { t } = i18nFor(i18n);
  const minutes = minutesSince(sinceIso, now);
  if (minutes === null) return '';
  return minutes === 0 ? t('just now') : t('{age} ago', { age: ageWords(sinceIso, now, i18n) });
}

// Now and later, as the form lists them and as a line says them.
const NOW_WORD = 'Now';
const LATER_WORD = 'Later';

/** "Now", "Later", or "Later, Wed 30 Dec" when a day was given. */
export function requestWhenWords(row: { urgency?: unknown; wantedOn?: unknown }, i18n: I18n = RECORD_ENGLISH): string {
  const { t } = i18nFor(i18n);
  if (row.urgency === 'now') return requestText(NOW_WORD, i18n);
  return typeof row.wantedOn === 'string' && row.wantedOn !== '' ? t('Later, {day}', { day: dayLabel(row.wantedOn) }) : requestText(LATER_WORD, i18n);
}

/**
 * Why it was asked, for a line. A reason of the list is the reader's word for it. What a
 * person typed under Other is theirs: it is cut to the limit and never looked up.
 */
function reasonWords(row: { reason?: unknown; reasonOther?: unknown }, i18n: I18n): string {
  const label = requestReasonLabel(row).slice(0, REQUEST_LIMITS.reasonOtherMax);
  const listed = REQUEST_REASONS.some((reason) => reason !== 'other' && reason === row.reason);
  const typed = typeof row.reasonOther === 'string' && row.reasonOther.trim() !== '';
  return !listed && typed ? label : requestText(label, i18n);
}

/** The lead labels of a list of marker names, from the labels file; null for none. */
export function leadLabelOfMarkers(markers: readonly string[] | null | undefined): string | null {
  const labels = LEAD_ROLES.filter((role) => (markers ?? []).includes(role)).map((role) => MISSION_ROLE_LABELS[role].label);
  return labels.length > 0 ? labels.join(' · ') : null;
}

// ── What a request says ────────────────────────────────────────────────────────────────────

/**
 * Who was told when it was asked, as the server counted. Never a guess at who they were: only
 * how many. With nobody to tell, it says so and what to do instead.
 */
export function requestToldWords(
  row: Pick<AnesthesiaRequestRow, 'urgency' | 'recipientCount' | 'toldAgainAt'>,
  about: Pick<RequestAbout, 'localStaff'> | null | undefined,
  i18n: I18n = RECORD_ENGLISH,
): string {
  const { plural } = i18nFor(i18n);
  if (row.urgency !== 'now') return requestText(LATER_TELLS_NOBODY, i18n);
  if (about?.localStaff) return requestText(LOCAL_STAFF_NO_NOTICE, i18n);
  const first =
    row.recipientCount > 0
      ? plural(row.recipientCount, { one: '# person was told.', other: '# people were told.' })
      : requestText(NOBODY_COULD_BE_TOLD, i18n);
  if (!row.toldAgainAt) return first;
  return `${first} ${requestText(PASSED_UP_ONCE, i18n)}`;
}

/** How a closed request ended. */
export function requestClosedWords(row: Pick<AnesthesiaRequestRow, 'closeReason' | 'closedByName'>, i18n: I18n = RECORD_ENGLISH): string {
  const { t } = i18nFor(i18n);
  const name = row.closedByName;
  if (row.closeReason === 'case_made') return t('Closed: a case was made for the patient.');
  if (row.closeReason === 'withdrawn') return name ? t('Withdrawn by {name}.', { name }) : t('Withdrawn.');
  return name ? t('Closed as done by {name}.', { name }) : t('Closed as done.');
}

/** One request as a line of words: the same parts on the card and in the queue. */
export interface RequestLineWords {
  /** "Z.M." */
  initials: string;
  /** "#10023", or null without a record number. */
  recordNumber: string | null;
  reason: string;
  when: string;
  /** "Asked by Omar Khalil" */
  askedBy: string;
  askedByLead: string | null;
  /** "4 min ago" */
  asked: string;
  /** "Taken by Sara Nasser", or null while nobody holds it. */
  takenBy: string | null;
  takenByLead: string | null;
  /** "2 min ago", for the taking. */
  taken: string | null;
  /** "Not taken, 14 min": only for a "now" request that was passed up and is still untaken. */
  notTaken: string | null;
  /** "A case is planned for Thu 31 Dec.", when the patient has a planned operation. */
  casePlanned: string | null;
}

export function requestLineWords(
  row: AnesthesiaRequestRow,
  about: RequestAbout | null | undefined,
  now: Date,
  i18n: I18n = RECORD_ENGLISH,
): RequestLineWords {
  const { t, value } = i18nFor(i18n);
  const held = isOpenRequest(row) && !isUntakenRequest(row);
  return {
    // Initials and a record number are the patient's: kept whole, in their own direction.
    initials: value(about?.patientInitials ?? ''),
    recordNumber: about?.recordNumber ? value(`#${about.recordNumber}`) : null,
    reason: reasonWords(row, i18n),
    when: requestWhenWords(row, i18n),
    askedBy: t('Asked by {name}', { name: row.askedByName }),
    askedByLead: leadLabelOfMarkers(about?.askedByLeads),
    asked: agoWords(row.askedAt, now, i18n),
    takenBy: held ? t('Taken by {name}', { name: row.heldByName ?? t('someone') }) : null,
    takenByLead: held ? leadLabelOfMarkers(about?.heldByLeads) : null,
    taken: held ? agoWords(row.heldSince, now, i18n) : null,
    notTaken:
      isUntakenRequest(row) && row.urgency === 'now' && row.toldAgainAt ? t('Not taken, {age}', { age: ageWords(row.askedAt, now, i18n) }) : null,
    casePlanned: about?.casePlannedOn ? t('A case is planned for {day}.', { day: dayLabel(about.casePlannedOn) }) : null,
  };
}

/** One line of a request's history, without its time (the screen writes the time). */
export function requestEventWords(event: Pick<AnesthesiaRequestEventRow, 'what' | 'byName' | 'toName'>, i18n: I18n = RECORD_ENGLISH): string {
  const { t } = i18nFor(i18n);
  const name = event.byName ?? t('someone');
  switch (event.what) {
    case 'asked':
      return t('Asked by {name}', { name });
    case 'told':
      return t('A notice was sent');
    case 'told_again':
      return t('Still not taken: passed up once');
    case 'taken':
      return t('Taken by {name}', { name });
    case 'given_back':
      return t('Given back by {name}', { name });
    case 'given_to':
      return t('Given to {to} by {name}', { to: event.toName ?? t('someone'), name });
    case 'withdrawn':
      return t('Withdrawn by {name}', { name });
    case 'closed':
      return event.byName ? t('Closed by {name}', { name }) : t('Closed', undefined, { context: 'anesthesia request' });
  }
}

/**
 * The queue's order: open requests only, "now" before "later", and within each the one asked
 * first on top. Nothing else moves a line: not its age, not who asked.
 */
export function requestQueueOrder<T extends Pick<AnesthesiaRequestRow, 'urgency' | 'askedAt' | 'closedAt' | 'id'>>(rows: readonly T[]): T[] {
  const rank = (urgency: RequestUrgency | string) => (urgency === 'now' ? 0 : 1);
  return rows
    .filter((row) => isOpenRequest(row))
    .sort((a, b) => rank(a.urgency) - rank(b.urgency) || a.askedAt.localeCompare(b.askedAt) || a.id.localeCompare(b.id));
}

// ── The form ───────────────────────────────────────────────────────────────────────────────

/** What the asking form holds while it is filled in. Nothing is picked for the person. */
export interface AskDraft {
  reason: RequestReason | '';
  reasonOther: string;
  urgency: RequestUrgency | '';
  wantedOn: string;
}

export const emptyAskDraft = (): AskDraft => ({ reason: '', reasonOther: '', urgency: '', wantedOn: '' });

/** The reasons as the form lists them, in the draft list's order. */
export const ASK_REASON_OPTIONS: ReadonlyArray<{ value: RequestReason; label: string }> = REQUEST_REASONS.map((value) => ({
  value,
  label: REQUEST_REASON_LABELS[value],
}));

export const ASK_PICK_A_REASON = 'Pick a reason.';
export const ASK_PICK_WHEN = 'Pick now or later.';
export const ASK_SAY_WHAT_OTHER = `Say what it is for, in at most ${REQUEST_LIMITS.reasonOtherMax} characters.`;

/** The form as the body the route takes, or what is still missing in the form's own words. */
export function readAskDraft(draft: AskDraft, patientId: string): ValidationResult<AnesthesiaRequestInput> {
  const errors: string[] = [];
  if (draft.reason === '') errors.push(ASK_PICK_A_REASON);
  if (draft.urgency === '') errors.push(ASK_PICK_WHEN);
  const other = draft.reasonOther.trim();
  if (draft.reason === 'other' && (other === '' || other.length > REQUEST_LIMITS.reasonOtherMax)) errors.push(ASK_SAY_WHAT_OTHER);
  if (errors.length > 0) return { ok: false, errors };
  return validateAnesthesiaRequest({
    patientId,
    reason: draft.reason,
    reasonOther: draft.reason === 'other' ? other : null,
    urgency: draft.urgency,
    wantedOn: draft.urgency === 'later' && draft.wantedOn !== '' ? draft.wantedOn : null,
  });
}

// ── The words of the screens ───────────────────────────────────────────────────────────────
// What stands around a request on the web's card, on the phone's sheet and in the two questions
// a move asks before it is sent. Kept here, with no screen code, so the two apps say the same.

export const REQUESTS_LOADING = 'Loading…';
export const LOAD_REQUESTS_FAILED = 'The requests for anesthesia could not be loaded.';
export const NO_OPEN_REQUEST = 'No request is open.';
export const REQUEST_HISTORY_SHOW = 'Show what happened';
export const REQUEST_HISTORY_HIDE = 'Hide what happened';
export const EARLIER_REQUESTS = 'Earlier requests';

/** One line of a request's history with its time, which the screen writes its own way. */
export function requestEventLine(
  event: Pick<AnesthesiaRequestEventRow, 'what' | 'byName' | 'toName'>,
  atWords: string,
  i18n: I18n = RECORD_ENGLISH,
): string {
  const { t } = i18nFor(i18n);
  return t('{time}: {event}', { time: atWords, event: requestEventWords(event, i18n) });
}

/** One closed request as a line under "Earlier requests". The screen writes the time its own way. */
export function earlierRequestLine(
  row: Pick<AnesthesiaRequestRow, 'reason' | 'reasonOther' | 'urgency' | 'wantedOn' | 'askedByName' | 'closeReason' | 'closedByName'>,
  askedAtWords: string,
  i18n: I18n = RECORD_ENGLISH,
): string {
  const { t } = i18nFor(i18n);
  const asked = t('{reason} · {when} · asked by {name}, {time}.', {
    reason: reasonWords(row, i18n),
    when: requestWhenWords(row, i18n),
    name: row.askedByName,
    time: askedAtWords,
  });
  return `${asked} ${requestClosedWords(row, i18n)}`;
}

// The asking form.
export const ASK_REASON_LABEL = 'What is it for?';
export const ASK_REASON_PLACEHOLDER = 'Pick a reason';
export const ASK_OTHER_LABEL = 'In a few words';
export const ASK_OTHER_HINT = `At most ${REQUEST_LIMITS.reasonOtherMax} characters. Everyone who sees the Theatre list reads this line.`;
export const ASK_WHEN_LABEL = 'When?';
/** Now or later, in the order the form lists them. Neither is picked for the person. */
export const ASK_WHEN_OPTIONS: ReadonlyArray<{ value: RequestUrgency; label: string }> = [
  { value: 'now', label: NOW_WORD },
  { value: 'later', label: LATER_WORD },
];
export const ASK_DAY_LABEL = 'On which day? (optional)';
export const ASK_SENDING = 'Sending…';
export const ASK_CANCEL = 'Cancel';
export const ASK_NOT_SENT = 'The request could not be sent.';

/** The two moves that end a request ask once more before they are sent. */
export const REQUEST_MOVE_CONFIRMS: Readonly<Partial<Record<RequestAction, { title: string; description: string }>>> = {
  withdraw: {
    title: 'Withdraw this request?',
    description:
      "The request closes. Whoever took it is told and stays on the patient's care team until they leave it. A new request can be made afterwards.",
  },
  close: {
    title: 'Close this request as done?',
    description: 'The request closes and the person who asked is told. A new request can be made afterwards.',
  },
};
export const REQUEST_KEEP_IT = 'Keep it';
export const REQUEST_NOT_CHANGED = 'The request could not be changed.';

// "Give it to": the people the server named.
export const GIVE_TO_TITLE = 'Give this request to';
export const GIVE_TO_HINT = "The people who could take it. The person you pick joins the patient's care team and is told; they can give it back.";
export const GIVE_TO_LOADING = 'Loading who could take it…';
export const GIVE_BUTTON = 'Give it';
export const GIVE_TO_NOT_LOADED = 'The list could not be loaded.';
export const REQUEST_NOT_GIVEN = 'The request could not be given.';

// ── For a reader of another language ───────────────────────────────────────────────────────
// Every fixed text above, marked once for the list of texts. The constants keep their English:
// the web draws them as they are and the tests compare them. `requestText()` gives the
// reader's text for one of them. requestViews.marks.test.ts holds this list against the
// constants, so a word changed above fails there until its mark follows.

/** Tells a word of a request's lists from the same English with another meaning ("Now", "Other", "Closed"). */
export const REQUEST_WORD_CONTEXT = 'anesthesia request';

/** Words of the lists: the reasons, now and later, what each move's button says. */
const LIST_WORDS: readonly MessageDescriptor[] = [
  msg('An operation', { context: 'anesthesia request' }),
  msg('Assessment before anesthesia', { context: 'anesthesia request' }),
  msg('Airway help', { context: 'anesthesia request' }),
  msg('Nerve block', { context: 'anesthesia request' }),
  msg('Line placement', { context: 'anesthesia request' }),
  msg('Sedation outside the operating room', { context: 'anesthesia request' }),
  msg('Epidural or pain procedure', { context: 'anesthesia request' }),
  msg('Other', { context: 'anesthesia request' }),
  msg('Now', { context: 'anesthesia request' }),
  msg('Later', { context: 'anesthesia request' }),
  msg("I'll take it", { context: 'anesthesia request' }),
  msg('Give it back', { context: 'anesthesia request' }),
  msg('Give it to', { context: 'anesthesia request' }),
  msg('Withdraw', { context: 'anesthesia request' }),
  msg('Close as done', { context: 'anesthesia request' }),
];

/** Titles, buttons and whole sentences. */
const SENTENCES: readonly MessageDescriptor[] = [
  // titles and buttons
  msg('Asking for anesthesia'),
  msg('Ask for anesthesia'),
  msg('Send the request'),
  msg('Asked for, no case yet'),
  msg('Open the chart'),
  msg('Nobody has asked for anesthesia for this patient.'),
  // what a request is, who can take one, who is told
  msg('A request asks for a person. It is not an order: it names no drug, no dose and no plan.'),
  msg("Who can take one: a clinician who is this mission's head of anesthesia, an admin, or on the mission with the Anesthesia specialty."),
  msg("A request opens no chart. Whoever takes it joins the patient's care team, and the chart opens for them then. It can be given back."),
  msg('Anesthesia on this mission is given by local staff, so no notice is sent for a request. Tell them in person.'),
  msg("Now: the people who can take it are told once. If nobody takes it in 10 minutes, the mission's head of anesthesia and planners are told once more. Nothing is sent after that."),
  msg('Later: nobody gets a notice. The request waits under "Asked for, no case yet" on the Theatre list.'),
  msg("Nobody could be told by a notice. Ask the mission's head of anesthesia or an admin in person."),
  msg('No notice was sent: a request for later waits under "Asked for, no case yet" on the Theatre list.'),
  msg('Nobody has taken it yet.'),
  msg("Still not taken after 10 minutes: it was passed up once, to the mission's head of anesthesia and planners where the mission has them. Nothing more is sent."),
  msg('Nobody else could take this request today.'),
  // the form
  msg('Pick a reason.'),
  msg('Pick now or later.'),
  msg('Say what it is for, in at most 80 characters.'),
  msg('What is it for?'),
  msg('Pick a reason'),
  msg('In a few words'),
  msg('At most 80 characters. Everyone who sees the Theatre list reads this line.'),
  msg('When?'),
  msg('On which day? (optional)'),
  msg('Sending…'),
  msg('Cancel'),
  msg('The request could not be sent.'),
  // the card and the sheet
  msg('Loading…'),
  msg('The requests for anesthesia could not be loaded.'),
  msg('No request is open.'),
  msg('Show what happened'),
  msg('Hide what happened'),
  msg('Earlier requests'),
  // the two moves that ask first
  msg('Withdraw this request?'),
  msg("The request closes. Whoever took it is told and stays on the patient's care team until they leave it. A new request can be made afterwards."),
  msg('Close this request as done?'),
  msg('The request closes and the person who asked is told. A new request can be made afterwards.'),
  msg('Keep it'),
  msg('The request could not be changed.'),
  // "Give it to"
  msg('Give this request to'),
  msg("The people who could take it. The person you pick joins the patient's care team and is told; they can give it back."),
  msg('Loading who could take it…'),
  msg('Give it'),
  msg('The list could not be loaded.'),
  msg('The request could not be given.'),
];

// A word counts only when it is marked with the request's context, and a sentence only when it
// is marked without one: the text is then looked up under the very key its mark gave it.
const LIST_WORD_KEYS: ReadonlySet<string> = new Set(LIST_WORDS.filter((w) => w.context === REQUEST_WORD_CONTEXT).map((w) => w.message));
const SENTENCE_KEYS: ReadonlySet<string> = new Set(SENTENCES.filter((w) => w.context === undefined).map((w) => w.message));

/** Which list a text is marked in, or null for a text that is not marked. For the test. */
export function requestTextMark(text: string): 'word' | 'sentence' | null {
  return LIST_WORD_KEYS.has(text) ? 'word' : SENTENCE_KEYS.has(text) ? 'sentence' : null;
}

/** How many texts are marked here. For the test: no text is listed twice. */
export const REQUEST_TEXT_MARKS = { words: LIST_WORDS.length, sentences: SENTENCES.length } as const;

/**
 * One of the fixed texts of this file in the reader's language. The record's own English, and
 * any text that is not marked here, comes back as given: a name, a record number, what a person
 * typed and a sentence the server sent are never looked up.
 */
export function requestText(text: string, i18n: I18n = RECORD_ENGLISH): string {
  if (i18n.lang === 'en') return text;
  if (LIST_WORD_KEYS.has(text)) return i18n.t(text, undefined, { context: REQUEST_WORD_CONTEXT });
  if (SENTENCE_KEYS.has(text)) return i18n.t(text);
  // The draft line beside the reasons is a word of the record's lists (reader.ts).
  return text === DRAFT_LABEL ? i18nFor(i18n).word(text) : text;
}
