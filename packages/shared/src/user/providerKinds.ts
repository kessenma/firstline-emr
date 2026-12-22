// @firstline/shared/user — kinds of care provider (docs/features/clinician-roles; the work
// order docs/features/specialties-and-demo-entry, phase K1)
//
// A kind is a person's own answer to "what kind of care provider are you?" ("Nurse"), with
// where they are in their training. An admin of the organization accepts it. It is a label:
// it opens no chart and changes nothing a person may do, and no rule about charts, sync or
// prescribing may read it. The words here never say that anyone looked at a document.
//
// The server decides with decideProviderKind; a form that uses the same function never offers
// what the server refuses.

import { accountTypeWord } from '../patient/enums';
import { isClinician, isTriage } from './accountTypes';

/** Where a person is in the training for their profession, as they stated it. */
export const TRAINING_STAGES = ['qualified', 'in_training', 'student'] as const;
export type TrainingStage = (typeof TRAINING_STAGES)[number];

export function isTrainingStage(value: unknown): value is TrainingStage {
  return (TRAINING_STAGES as readonly unknown[]).includes(value);
}

/** What follows a kind's name: "Doctor", "Doctor, in training", "Doctor, student". */
export const TRAINING_STAGE_AFTER_NAME: Record<TrainingStage, string | null> = {
  qualified: null,
  in_training: 'in training',
  student: 'student',
};

/** What an account without a kind reads. */
export const PROVIDER_KIND_NOT_STATED = 'Not stated';

/** Which accounts a kind is offered to (provider_kinds.audience). */
export const PROVIDER_KIND_AUDIENCES = ['clinician', 'triage', 'both'] as const;
export type ProviderKindAudience = (typeof PROVIDER_KIND_AUDIENCES)[number];

/**
 * The one kind a "Dr." before a name goes with (Kyle, Q47): a physician or surgeon, whatever
 * the stage. Nothing writes the title from this yet; the texts that say "Dr." change in the
 * phase that prints a kind on a prescription.
 */
export const PROVIDER_KIND_DOCTOR_KEY = 'doctor';
export function providerKindTakesDr(kindKey: string | null | undefined): boolean {
  return kindKey === PROVIDER_KIND_DOCTOR_KEY;
}

/** The kind that takes a profession in the person's own words. */
export const PROVIDER_KIND_OTHER_KEY = 'other';
/** Longest key of a kind, and longest typed profession. */
export const PROVIDER_KIND_KEY_MAX = 64;
export const PROVIDER_KIND_OTHER_MAX = 60;

/**
 * A kind and stage as people read them: "Doctor, in training", "Nurse", "Not stated". With
 * the kind "other", the profession as the person typed it stands for the name.
 */
export function providerKindWords(
  kindName: string | null | undefined,
  stage?: unknown,
  other?: string | null,
): string {
  const name = (other && other.trim()) || kindName;
  if (!name) return PROVIDER_KIND_NOT_STATED;
  const after = isTrainingStage(stage) ? TRAINING_STAGE_AFTER_NAME[stage] : null;
  return after ? `${name}, ${after}` : name;
}

// ─── Changing them ──────────────────────────────────────────────────────────

/**
 * The two profile fields: like the account type and the specialties, an admin changes them
 * directly and anyone else sends a request an admin decides (POST /api/profile-update-requests).
 * A list of its own, beside ADMIN_GATED_PROFILE_FIELDS: the request dialog and sheet that
 * exist are built for those two and offer neither of these.
 */
export const PROVIDER_KIND_PROFILE_FIELDS = ['providerKind', 'trainingStage'] as const;
export type ProviderKindProfileField = (typeof PROVIDER_KIND_PROFILE_FIELDS)[number];

export function isProviderKindProfileField(field: unknown): field is ProviderKindProfileField {
  return (PROVIDER_KIND_PROFILE_FIELDS as readonly unknown[]).includes(field);
}

export const PROVIDER_KIND_FIELD_LABELS: Record<ProviderKindProfileField, string> = {
  providerKind: 'Kind of care provider',
  trainingStage: 'Stage of training',
};

/** The 403 sentence PATCH /api/user/{id} answers a non-admin who sends one of the fields. */
export const PROVIDER_KIND_NEEDS_ADMIN =
  'A kind of care provider and a stage of training are changed by an admin. Send a change request instead.';

/** `code` of a 400 for a kind or stage the server does not take. */
export const PROVIDER_KIND_REFUSED = 'PROVIDER_KIND_REFUSED';

/** One sentence for each refusal. */
export const PROVIDER_KIND_MESSAGES = {
  notAKind: "A kind of care provider must be one of this server's kinds",
  unknown: (key: string) => `"${key}" is not a kind of care provider on this server`,
  notOffered: (name: string) => `"${name}" is not offered on this server as a kind of care provider`,
  notForAccount: (name: string, accountType: unknown) =>
    `"${name}" is not offered to ${accountTypeWord(String(accountType ?? ''))} accounts`,
  stageNeedsKind: 'A stage of training needs a kind of care provider',
  kindNeedsStage: 'A kind of care provider comes with a stage of training',
  notAStage: `A stage of training is one of: ${TRAINING_STAGES.join(', ')}`,
  otherNeedsOtherKind: `A profession in your own words is only taken with the kind "${PROVIDER_KIND_OTHER_KEY}"`,
  otherNeedsText: `The kind "${PROVIDER_KIND_OTHER_KEY}" needs the profession in your own words`,
  otherTooLong: `A profession in your own words is text of at most ${PROVIDER_KIND_OTHER_MAX} characters`,
  notARequest: 'A request for a kind of care provider names the kind and the stage of training',
} as const;

/** What the catalogue says about one kind. */
export interface ProviderKindFacts {
  key: string;
  name: string;
  audience: ProviderKindAudience;
  /** Not retired, and its specialty field (when it has one) is in use. */
  offered: boolean;
}

/** What an account holds: all null is "not stated". */
export interface HeldProviderKind {
  kind: string | null;
  other: string | null;
  stage: TrainingStage | null;
}

export const NO_PROVIDER_KIND: HeldProviderKind = { kind: null, other: null, stage: null };

/** What a request body sent; a field that was not sent is `undefined`. */
export interface SentProviderKind {
  providerKind?: unknown;
  providerKindOther?: unknown;
  trainingStage?: unknown;
}

export type ProviderKindDecision =
  | { ok: true; changed: false; value: HeldProviderKind }
  | { ok: true; changed: true; value: HeldProviderKind }
  | { ok: false; message: string; code: typeof PROVIDER_KIND_REFUSED };

const refuse = (message: string): ProviderKindDecision => ({ ok: false, message, code: PROVIDER_KIND_REFUSED });
/** Nothing, as forms send it. */
const empty = (value: unknown) => value === null || value === '';

/**
 * The fields of `sent` that ask for something other than what is held, before anything is
 * checked: a route decides WHO may change a kind from this, then calls decideProviderKind.
 */
export function providerKindFieldsAsked(sent: SentProviderKind, held: HeldProviderKind): ProviderKindProfileField[] {
  const differs = (value: unknown, now: string | null) => value !== undefined && (empty(value) ? null : value) !== now;
  const asked: ProviderKindProfileField[] = [];
  if (differs(sent.providerKind, held.kind) || differs(sent.providerKindOther, held.other)) asked.push('providerKind');
  if (differs(sent.trainingStage, held.stage)) asked.push('trainingStage');
  return asked;
}

/**
 * May this account be given what was sent? Answers what it would hold afterwards.
 *
 * - Nothing sent, or the same as held: no change, whatever is held (a form that sends the whole
 *   profile back keeps working, and a kind that is no longer offered stays with its holder).
 * - A kind not held yet must be offered, and offered to this type of account.
 * - A stage belongs to a kind: a new kind comes with its stage, a stage needs a kind, and
 *   taking the kind away takes the stage with it.
 * - A profession in the person's own words goes only with the kind "other".
 *
 * `kindOf` looks a key up in the catalogue; it is asked about at most one key, of at most
 * PROVIDER_KIND_KEY_MAX characters.
 */
export function decideProviderKind(params: {
  /** The account's type after the save. */
  accountType: unknown;
  held: HeldProviderKind;
  sent: SentProviderKind;
  kindOf: (key: string) => ProviderKindFacts | null;
}): ProviderKindDecision {
  const { accountType, held, sent, kindOf } = params;
  const unchanged: ProviderKindDecision = { ok: true, changed: false, value: held };
  if (providerKindFieldsAsked(sent, held).length === 0) return unchanged;

  // The kind.
  let kind = held.kind;
  if (sent.providerKind !== undefined) {
    if (empty(sent.providerKind)) {
      kind = null;
    } else if (typeof sent.providerKind !== 'string' || sent.providerKind.length > PROVIDER_KIND_KEY_MAX) {
      return refuse(PROVIDER_KIND_MESSAGES.notAKind);
    } else if (sent.providerKind !== held.kind) {
      const facts = kindOf(sent.providerKind);
      if (!facts) return refuse(PROVIDER_KIND_MESSAGES.unknown(sent.providerKind));
      if (!facts.offered) return refuse(PROVIDER_KIND_MESSAGES.notOffered(facts.name));
      const fits =
        facts.audience === 'both' ||
        (facts.audience === 'clinician' && isClinician(accountType)) ||
        (facts.audience === 'triage' && isTriage(accountType));
      if (!fits) return refuse(PROVIDER_KIND_MESSAGES.notForAccount(facts.name, accountType));
      kind = facts.key;
    }
  }
  const kindChanged = kind !== held.kind;

  // The stage: the held one stays only with the held kind.
  let stage: TrainingStage | null = kindChanged ? null : held.stage;
  if (sent.trainingStage !== undefined) {
    if (empty(sent.trainingStage)) stage = null;
    else if (isTrainingStage(sent.trainingStage)) stage = sent.trainingStage;
    else return refuse(PROVIDER_KIND_MESSAGES.notAStage);
  }
  if (kind === null && stage !== null) return refuse(PROVIDER_KIND_MESSAGES.stageNeedsKind);
  if (kind !== null && stage === null) return refuse(PROVIDER_KIND_MESSAGES.kindNeedsStage);

  // The profession in the person's own words: likewise only with the held kind.
  let other: string | null = kindChanged ? null : held.other;
  if (sent.providerKindOther !== undefined) {
    if (empty(sent.providerKindOther)) other = null;
    else if (typeof sent.providerKindOther !== 'string') return refuse(PROVIDER_KIND_MESSAGES.otherTooLong);
    else {
      other = sent.providerKindOther.trim() || null;
      if (other !== null && other.length > PROVIDER_KIND_OTHER_MAX) return refuse(PROVIDER_KIND_MESSAGES.otherTooLong);
    }
  }
  if (other !== null && kind !== PROVIDER_KIND_OTHER_KEY) return refuse(PROVIDER_KIND_MESSAGES.otherNeedsOtherKind);
  if (kind === PROVIDER_KIND_OTHER_KEY && other === null) return refuse(PROVIDER_KIND_MESSAGES.otherNeedsText);

  if (kind === held.kind && stage === held.stage && other === held.other) return unchanged;
  return { ok: true, changed: true, value: { kind, other, stage } };
}

// ─── Requests ───────────────────────────────────────────────────────────────

/**
 * What a change request for one of the two fields asks, as a request body's fields. A request
 * for `providerKind` names the kind and the stage together, `{ kind, stage, other? }`: a stage
 * is a statement about that profession. A request for `trainingStage` is the stage alone.
 * Null when the value has neither shape.
 */
export function sentFromProviderKindRequest(
  field: ProviderKindProfileField,
  requestedValue: unknown,
): SentProviderKind | null {
  if (field === 'trainingStage') {
    return typeof requestedValue === 'string' ? { trainingStage: requestedValue } : null;
  }
  if (!requestedValue || typeof requestedValue !== 'object' || Array.isArray(requestedValue)) return null;
  const asked = requestedValue as { kind?: unknown; stage?: unknown; other?: unknown };
  if (typeof asked.kind !== 'string' || asked.kind === '') return null;
  return {
    providerKind: asked.kind,
    trainingStage: asked.stage ?? null,
    providerKindOther: asked.other ?? null,
  };
}

/** A held kind as a request row keeps it (`current_value`, `requested_value`); null: not stated. */
export function providerKindRequestValue(
  field: ProviderKindProfileField,
  held: HeldProviderKind,
): string | { kind: string; stage: TrainingStage | null; other?: string } | null {
  if (field === 'trainingStage') return held.stage;
  if (held.kind === null) return null;
  return { kind: held.kind, stage: held.stage, ...(held.other ? { other: held.other } : {}) };
}

/**
 * Does what an account holds now give a request what it asked? (An admin's direct change closes
 * the open request; this says whether the change set the asked value.)
 */
export function providerKindRequestMet(
  field: ProviderKindProfileField,
  requestedValue: unknown,
  held: HeldProviderKind,
): boolean {
  const sent = sentFromProviderKindRequest(field, requestedValue);
  if (!sent) return false;
  if (field === 'trainingStage') return sent.trainingStage === held.stage;
  const other = typeof sent.providerKindOther === 'string' ? sent.providerKindOther.trim() || null : null;
  return sent.providerKind === held.kind && (sent.trainingStage ?? null) === held.stage && other === held.other;
}

/**
 * A request's or a log entry's value for one of the two fields, as a line of text:
 * "doctor, in training" from `{ kind: "doctor", stage: "in_training" }`, the stage's own words
 * from a stage. The kind reads by its key: a screen that has the catalogue shows its name.
 * Null when the value is not one of the two shapes.
 */
export function describeProviderKindValue(field: unknown, value: unknown): string | null {
  if (!isProviderKindProfileField(field)) return null;
  if (value === null || value === undefined || value === '') return PROVIDER_KIND_NOT_STATED;
  if (field === 'trainingStage') {
    return isTrainingStage(value) ? value.replace('_', ' ') : null;
  }
  if (typeof value !== 'object' || Array.isArray(value)) return null;
  const held = value as { kind?: unknown; stage?: unknown; other?: unknown };
  if (typeof held.kind !== 'string') return null;
  return providerKindWords(held.kind, held.stage, typeof held.other === 'string' ? held.other : null);
}
