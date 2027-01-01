// What the clinician is told after trying to send a prescription.
//
// The wording lives here rather than at each call site because web and mobile
// both report the same outcomes, and previously drifted: web's toast said
// "TelegramMessage Copied … the SMS message has been copied", describing a
// clipboard write, for a button labelled like a send. Owning the copy centrally
// means a change to what the button does can't leave one platform describing
// the old behaviour.
//
// The toast *mechanism* stays platform-specific — web's `setToast` and mobile's
// `toast` are separate implementations — but they take the same shape, so these
// descriptors drop straight into either.

import { MESSAGING_CHANNELS, type MessagingChannel } from '../messaging/channels';
import { PRESCRIBING_REFUSED_MESSAGE } from './prescribing';
import { msg, type I18n } from '../i18n';
import { channelLabels } from '../messaging/channels';
import { i18nFor } from '../messaging/reader';

/**
 * The refusal as a marked text. The constant itself is what the server answers and what tests
 * compare, so it stays plain; prescription-feedback.test.ts holds the two equal.
 */
export const PRESCRIBING_REFUSED_TEXT = msg('Only clinicians can write or send prescriptions.');

/** The variants both platforms' toast components implement. */
export type PrescriptionToastVariant = 'success' | 'destructive';

export interface PrescriptionToast {
  title: string;
  description: string;
  variant: PrescriptionToastVariant;
}

/**
 * Why a send failed, in the vocabulary the server returns.
 *
 * `no-channel` and `no-thread` are deliberately distinct: the first means the
 * patient has no messaging address at all, the second that nobody has ever
 * opened a conversation with them. They need different things done about them.
 */
export type PrescriptionSendFailureReason =
  | 'offline'
  | 'no-channel'
  | 'no-thread'
  | 'missing-link'
  | 'not-allowed'
  | 'unknown';

const SERVER_SEND_REASONS: readonly PrescriptionSendFailureReason[] = [
  'no-channel',
  'no-thread',
  'missing-link',
  'not-allowed',
];

/** The failure reason in a refused send's answer body (`reason`), else 'unknown'. */
export function prescriptionSendFailureFrom(body: unknown): PrescriptionSendFailureReason {
  const reason = (body as { reason?: unknown } | null | undefined)?.reason;
  return SERVER_SEND_REASONS.includes(reason as PrescriptionSendFailureReason)
    ? (reason as PrescriptionSendFailureReason)
    : 'unknown';
}

/**
 * One line, for an inline warning under the button.
 * `i18n` here and below: the reader (messaging/reader.ts). Left out, the text is English.
 */
export function describePrescriptionSendFailure(
  reason: PrescriptionSendFailureReason | null | undefined,
  i18n?: I18n,
): string | null {
  const { t, translated } = i18nFor(i18n);
  switch (reason) {
    case 'offline':
      return t("You're offline — reconnect to send this prescription.");
    case 'no-channel':
      // One sentence for a reader; the English is built from the channel's own line as before.
      return translated
        ? t('This patient has no Telegram chat, so the link cannot be sent.')
        : `${MESSAGING_CHANNELS.telegram.unreachableLabel}, so the link cannot be sent.`;
    case 'no-thread':
      return t('No conversation exists with this patient yet, so there is nowhere to send the link.');
    case 'missing-link':
      return t('This prescription has no patient link. Re-create it, then send again.');
    case 'not-allowed':
      return translated ? t(PRESCRIBING_REFUSED_TEXT) : PRESCRIBING_REFUSED_MESSAGE;
    case 'unknown':
      return t('Could not send the prescription. Please try again.');
    default:
      return null;
  }
}

export type PrescriptionSendOutcome =
  | { ok: true; channel: MessagingChannel }
  | { ok: false; reason: PrescriptionSendFailureReason };

/**
 * The toast shown after a send attempt.
 *
 * The success description names both messages on purpose: the clinician needs
 * to know the access code went out too, because a patient who only receives the
 * link will call the clinic rather than the pharmacy.
 */
export function prescriptionSendToast(
  outcome: PrescriptionSendOutcome,
  i18n?: I18n,
): PrescriptionToast {
  const { t } = i18nFor(i18n);
  if (outcome.ok) {
    return {
      title: channelLabels(outcome.channel, i18n).sentLabel,
      description: t('The patient now has the prescription link and their access code.'),
      variant: 'success',
    };
  }

  return {
    title: t('Could not send'),
    description:
      describePrescriptionSendFailure(outcome.reason, i18n) ??
      t('Could not send the prescription. Please try again.'),
    variant: 'destructive',
  };
}

/** The clipboard path, which is a different promise from a send. */
export function prescriptionLinkCopiedToast(i18n?: I18n): PrescriptionToast {
  const { t } = i18nFor(i18n);
  return {
    title: t('Link copied'),
    description: t('The prescription link has been copied to your clipboard.'),
    variant: 'success',
  };
}

export function prescriptionMissingLinkToast(i18n?: I18n): PrescriptionToast {
  const { t } = i18nFor(i18n);
  return {
    title: t('No prescription link'),
    description: t(
      'This prescription has no patient link. Re-create the prescription, then share it again.',
    ),
    variant: 'destructive',
  };
}

// ---------------------------------------------------------------------------
// Cancellation
// ---------------------------------------------------------------------------

export type PrescriptionCancelFailureReason =
  | 'offline'
  | 'reason-required'
  | 'already-cancelled'
  | 'not-found'
  | 'unknown';

export function describePrescriptionCancelFailure(
  reason: PrescriptionCancelFailureReason | null | undefined,
  i18n?: I18n,
): string | null {
  const { t } = i18nFor(i18n);
  switch (reason) {
    case 'offline':
      return t("You're offline — reconnect to cancel this prescription.");
    case 'reason-required':
      return t('A reason is required before this prescription can be cancelled.');
    case 'already-cancelled':
      // Terminal by design, so a second attempt is a no-op rather than an
      // error the user should try to fix.
      return t('This prescription has already been cancelled.');
    case 'not-found':
      return t('This prescription could not be found.');
    case 'unknown':
      return t('Could not cancel the prescription. Please try again.');
    default:
      return null;
  }
}

export type PrescriptionCancelOutcome =
  | { ok: true; notifiedPatient: boolean }
  | { ok: false; reason: PrescriptionCancelFailureReason };

/**
 * The toast after a cancellation.
 *
 * `notifiedPatient` is false when the patient cancelled it themselves — telling
 * them they have been told would be nonsense.
 */
export function prescriptionCancelToast(
  outcome: PrescriptionCancelOutcome,
  i18n?: I18n,
): PrescriptionToast {
  const { t } = i18nFor(i18n);
  if (outcome.ok) {
    return {
      title: t('Prescription cancelled'),
      description: outcome.notifiedPatient
        ? t('The patient has been told, and the care team has been notified.')
        : t('The care team has been notified.'),
      variant: 'success',
    };
  }

  return {
    title: t('Could not cancel'),
    description:
      describePrescriptionCancelFailure(outcome.reason, i18n) ??
      t('Could not cancel the prescription. Please try again.'),
    variant: 'destructive',
  };
}
