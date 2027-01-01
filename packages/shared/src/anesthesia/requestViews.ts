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
// Pure.
import { dayLabel } from '../my-cases/days';
import { LEAD_ROLES, MISSION_ROLE_LABELS } from '../my-cases/missionRoleLabels';
import type { ValidationResult } from './api';
import { DRAFT_LABEL } from './catalog';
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
export const NOBODY_ELSE_COULD_TAKE = 'Nobody else could take this request today.';

/** The reasons list is a draft: the line every screen puts beside it. */
export const REQUEST_REASONS_DRAFT_LINE = DRAFT_LABEL;

// ── Small words ────────────────────────────────────────────────────────────────────────────

const MINUTE = 60_000;

/** "4 min", "3 h", "2 days": how long between two moments. Empty for a time that cannot be read. */
export function ageWords(sinceIso: string | null | undefined, now: Date): string {
  const since = sinceIso ? Date.parse(sinceIso) : NaN;
  if (!Number.isFinite(since)) return '';
  const minutes = Math.max(0, Math.floor((now.getTime() - since) / MINUTE));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} days`;
}

/** "just now", "4 min ago", "3 h ago", "2 days ago". */
export function agoWords(sinceIso: string | null | undefined, now: Date): string {
  const age = ageWords(sinceIso, now);
  if (age === '') return '';
  return age === '0 min' ? 'just now' : `${age} ago`;
}

/** "Now", "Later", or "Later, Wed 30 Dec" when a day was given. */
export function requestWhenWords(row: { urgency?: unknown; wantedOn?: unknown }): string {
  if (row.urgency === 'now') return 'Now';
  return typeof row.wantedOn === 'string' && row.wantedOn !== '' ? `Later, ${dayLabel(row.wantedOn)}` : 'Later';
}

/** The lead labels of a list of marker names, from the labels file; null for none. */
export function leadLabelOfMarkers(markers: readonly string[] | null | undefined): string | null {
  const labels = LEAD_ROLES.filter((role) => (markers ?? []).includes(role)).map((role) => MISSION_ROLE_LABELS[role].label);
  return labels.length > 0 ? labels.join(' · ') : null;
}

// ── What a request says ────────────────────────────────────────────────────────────────────

const people = (n: number) => (n === 1 ? '1 person was told.' : `${n} people were told.`);

/**
 * Who was told when it was asked, as the server counted. Never a guess at who they were: only
 * how many. With nobody to tell, it says so and what to do instead.
 */
export function requestToldWords(
  row: Pick<AnesthesiaRequestRow, 'urgency' | 'recipientCount' | 'toldAgainAt'>,
  about: Pick<RequestAbout, 'localStaff'> | null | undefined,
): string {
  if (row.urgency !== 'now') return LATER_TELLS_NOBODY;
  if (about?.localStaff) return LOCAL_STAFF_NO_NOTICE;
  const first = row.recipientCount > 0 ? people(row.recipientCount) : NOBODY_COULD_BE_TOLD;
  if (!row.toldAgainAt) return first;
  return `${first} Still not taken after ${REQUEST_TOLD_AGAIN_MINUTES} minutes: it was passed up once, to the mission's ${LEAD} and planners where the mission has them. Nothing more is sent.`;
}

/** How a closed request ended. */
export function requestClosedWords(row: Pick<AnesthesiaRequestRow, 'closeReason' | 'closedByName'>): string {
  const by = row.closedByName ? ` by ${row.closedByName}` : '';
  if (row.closeReason === 'case_made') return 'Closed: a case was made for the patient.';
  if (row.closeReason === 'withdrawn') return `Withdrawn${by}.`;
  return `Closed as done${by}.`;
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

export function requestLineWords(row: AnesthesiaRequestRow, about: RequestAbout | null | undefined, now: Date): RequestLineWords {
  const held = isOpenRequest(row) && !isUntakenRequest(row);
  return {
    initials: about?.patientInitials ?? '',
    recordNumber: about?.recordNumber ? `#${about.recordNumber}` : null,
    reason: requestReasonLabel(row).slice(0, REQUEST_LIMITS.reasonOtherMax),
    when: requestWhenWords(row),
    askedBy: `Asked by ${row.askedByName}`,
    askedByLead: leadLabelOfMarkers(about?.askedByLeads),
    asked: agoWords(row.askedAt, now),
    takenBy: held ? `Taken by ${row.heldByName ?? 'someone'}` : null,
    takenByLead: held ? leadLabelOfMarkers(about?.heldByLeads) : null,
    taken: held ? agoWords(row.heldSince, now) : null,
    notTaken: isUntakenRequest(row) && row.urgency === 'now' && row.toldAgainAt ? `Not taken, ${ageWords(row.askedAt, now)}` : null,
    casePlanned: about?.casePlannedOn ? `A case is planned for ${dayLabel(about.casePlannedOn)}.` : null,
  };
}

/** One line of a request's history, without its time (the screen writes the time). */
export function requestEventWords(event: Pick<AnesthesiaRequestEventRow, 'what' | 'byName' | 'toName'>): string {
  const by = event.byName ?? 'someone';
  switch (event.what) {
    case 'asked':
      return `Asked by ${by}`;
    case 'told':
      return 'A notice was sent';
    case 'told_again':
      return 'Still not taken: passed up once';
    case 'taken':
      return `Taken by ${by}`;
    case 'given_back':
      return `Given back by ${by}`;
    case 'given_to':
      return `Given to ${event.toName ?? 'someone'} by ${by}`;
    case 'withdrawn':
      return `Withdrawn by ${by}`;
    case 'closed':
      return event.byName ? `Closed by ${by}` : 'Closed';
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
export function requestEventLine(event: Pick<AnesthesiaRequestEventRow, 'what' | 'byName' | 'toName'>, atWords: string): string {
  return `${atWords}: ${requestEventWords(event)}`;
}

/** One closed request as a line under "Earlier requests". The screen writes the time its own way. */
export function earlierRequestLine(
  row: Pick<AnesthesiaRequestRow, 'reason' | 'reasonOther' | 'urgency' | 'wantedOn' | 'askedByName' | 'closeReason' | 'closedByName'>,
  askedAtWords: string,
): string {
  return `${requestReasonLabel(row).slice(0, REQUEST_LIMITS.reasonOtherMax)} · ${requestWhenWords(row)} · asked by ${row.askedByName}, ${askedAtWords}. ${requestClosedWords(row)}`;
}

// The asking form.
export const ASK_REASON_LABEL = 'What is it for?';
export const ASK_REASON_PLACEHOLDER = 'Pick a reason';
export const ASK_OTHER_LABEL = 'In a few words';
export const ASK_OTHER_HINT = `At most ${REQUEST_LIMITS.reasonOtherMax} characters. Everyone who sees the Theatre list reads this line.`;
export const ASK_WHEN_LABEL = 'When?';
/** Now or later, in the order the form lists them. Neither is picked for the person. */
export const ASK_WHEN_OPTIONS: ReadonlyArray<{ value: RequestUrgency; label: string }> = [
  { value: 'now', label: 'Now' },
  { value: 'later', label: 'Later' },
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
