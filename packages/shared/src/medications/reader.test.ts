// packages/shared/src/medications/reader.test.ts
//
// The lines this folder makes for both charts (sent, opened, cancelled, the toasts) take the
// reader's translator as their last argument (../messaging/reader.ts).
//
//   - With no reader named, each line is the English it was before the argument existed. The
//     old ways of building the lines are written out here to compare against.
//   - With a reader, the sentence is theirs; dates, counts and typed reasons are values.
//   - A patient's reason code reads, for an Arabic reader, as the sentence the
//     patient was offered in that language.
import { describe, expect, test } from 'bun:test';
import { createI18n, messageKey, pluralMessage, stripIsolates } from '../i18n';
import { MESSAGING_CHANNELS } from '../messaging/channels';
import {
  cancellerRoleWord,
  describePatientReasonCode,
  describePrescriptionCancellation,
  getPatientCancellationReasons,
  PATIENT_CANCELLATION_REASONS,
  RX_CANCELLER_ROLES,
} from './cancellation';
import {
  PRESCRIBING_REFUSED_TEXT,
  describePrescriptionCancelFailure,
  describePrescriptionSendFailure,
  prescriptionCancelToast,
  prescriptionLinkCopiedToast,
  prescriptionMissingLinkToast,
  prescriptionSendToast,
} from './prescription-feedback';
import { PRESCRIBING_REFUSED_MESSAGE } from './prescribing';
import { describePrescriptionDelivery, formatMedicationDate, formatMedicationDateOnly } from './utils';

const SENT = '2026-12-20T09:15:00.000Z';
const OPENED = '2026-12-21T10:30:00.000Z';
const FAILED = '2026-12-22T07:23:00.000Z';
const day = (iso: string) => formatMedicationDateOnly(iso);

describe('English, with no reader named: the lines as they were', () => {
  test('where a prescription got to', () => {
    expect(describePrescriptionDelivery({}).summary).toBe('Not sent to the patient yet');
    expect(describePrescriptionDelivery({ patientLinkSentAt: SENT }).summary).toBe(`Sent ${day(SENT)} · not opened yet`);
    expect(describePrescriptionDelivery({ patientLinkSentAt: SENT, patientLinkOpenedAt: OPENED }).summary).toBe(
      `Sent ${day(SENT)} · opened ${day(OPENED)}`,
    );
    expect(describePrescriptionDelivery({}).warning).toBeNull();
  });

  test('failed attempts and a locked link', () => {
    for (const failed of [1, 2, 5]) {
      const attempts = `${failed} failed access attempt${failed === 1 ? '' : 's'}`;
      expect(describePrescriptionDelivery({ patientLinkFailedCount: failed }).warning).toBe(attempts);
      expect(describePrescriptionDelivery({ patientLinkFailedCount: failed, patientLinkLastFailedAt: FAILED }).warning).toBe(
        `${attempts} · last ${formatMedicationDate(FAILED)}`,
      );
      expect(describePrescriptionDelivery({ patientLinkFailedCount: failed, patientLinkLockState: 'locked' }).warning).toBe(
        `Link locked after ${failed} failed access attempts — re-send to issue a new code`,
      );
    }
  });

  test('a missing date', () => {
    expect(formatMedicationDate(null)).toBe('Unknown date');
    expect(formatMedicationDateOnly(undefined)).toBe('Not available');
    expect(formatMedicationDate(null, 'never')).toBe('never');
    expect(formatMedicationDateOnly(null, '')).toBe('');
  });

  test('who cancelled', () => {
    for (const role of RX_CANCELLER_ROLES) {
      expect(describePrescriptionCancellation({ cancelledAt: SENT, cancelledByRole: role })?.headline).toBe(
        `Cancelled by ${cancellerRoleWord(role)} · ${day(SENT)}`,
      );
    }
    expect(describePrescriptionCancellation({ cancelledAt: SENT })?.headline).toBe(`Cancelled · ${day(SENT)}`);
    expect(describePrescriptionCancellation({})).toBeNull();
  });

  test("a patient's reason code", () => {
    const english = getPatientCancellationReasons('English');
    for (const { code, label } of english) expect(describePatientReasonCode(code)).toBe(label);
    expect(describePatientReasonCode('something else')).toBeNull();
    expect(
      describePrescriptionCancellation({ cancelledAt: SENT, cancelledByRole: 'patient', cancellationReasonCode: 'other', cancellationReason: ' moved away ' })?.reason,
    ).toBe('Another reason — moved away');
  });

  test('the toasts', () => {
    expect(prescriptionSendToast({ ok: true, channel: 'telegram' })).toEqual({
      title: 'Sent on Telegram',
      description: 'The patient now has the prescription link and their access code.',
      variant: 'success',
    });
    expect(prescriptionSendToast({ ok: false, reason: 'offline' })).toEqual({
      title: 'Could not send',
      description: "You're offline — reconnect to send this prescription.",
      variant: 'destructive',
    });
    expect(describePrescriptionSendFailure('no-channel')).toBe(`${MESSAGING_CHANNELS.telegram.unreachableLabel}, so the link cannot be sent.`);
    expect(describePrescriptionSendFailure('no-channel')).toBe('This patient has no Telegram chat, so the link cannot be sent.');
    expect(describePrescriptionSendFailure('no-thread')).toBe('No conversation exists with this patient yet, so there is nowhere to send the link.');
    expect(describePrescriptionSendFailure('missing-link')).toBe('This prescription has no patient link. Re-create it, then send again.');
    expect(describePrescriptionSendFailure('not-allowed')).toBe(PRESCRIBING_REFUSED_MESSAGE);
    expect(describePrescriptionSendFailure('unknown')).toBe('Could not send the prescription. Please try again.');
    expect(describePrescriptionSendFailure(null)).toBeNull();
    expect(prescriptionLinkCopiedToast()).toEqual({
      title: 'Link copied',
      description: 'The prescription link has been copied to your clipboard.',
      variant: 'success',
    });
    expect(prescriptionMissingLinkToast()).toEqual({
      title: 'No prescription link',
      description: 'This prescription has no patient link. Re-create the prescription, then share it again.',
      variant: 'destructive',
    });
    expect(prescriptionCancelToast({ ok: true, notifiedPatient: true })).toEqual({
      title: 'Prescription cancelled',
      description: 'The patient has been told, and the care team has been notified.',
      variant: 'success',
    });
    expect(prescriptionCancelToast({ ok: true, notifiedPatient: false }).description).toBe('The care team has been notified.');
    expect(prescriptionCancelToast({ ok: false, reason: 'already-cancelled' })).toEqual({
      title: 'Could not cancel',
      description: 'This prescription has already been cancelled.',
      variant: 'destructive',
    });
    expect(describePrescriptionCancelFailure('offline')).toBe("You're offline — reconnect to cancel this prescription.");
    expect(describePrescriptionCancelFailure('reason-required')).toBe('A reason is required before this prescription can be cancelled.');
    expect(describePrescriptionCancelFailure('not-found')).toBe('This prescription could not be found.');
    expect(describePrescriptionCancelFailure('unknown')).toBe('Could not cancel the prescription. Please try again.');
  });

  test('the refusal that is marked is the refusal the server answers', () => {
    expect(PRESCRIBING_REFUSED_TEXT.message).toBe(PRESCRIBING_REFUSED_MESSAGE);
  });
});

describe('a reader', () => {
  const attempts = pluralMessage({ one: '# failed access attempt', other: '# failed access attempts' });
  const german = createI18n('de', {
    [messageKey('Not sent to the patient yet')]: 'Noch nicht gesendet',
    [messageKey('Sent {sent} · opened {opened}')]: 'Gesendet {sent} · geöffnet {opened}',
    [messageKey(attempts)]: '{count, plural, one {# fehlgeschlagener Zugriffsversuch} other {# fehlgeschlagene Zugriffsversuche}}',
    [messageKey('Cancelled by the pharmacy · {when}')]: 'Von der Apotheke storniert · {when}',
    [messageKey('Link copied')]: 'Link kopiert',
    [messageKey('Sent on Telegram')]: 'Über Telegram gesendet',
    [messageKey(PRESCRIBING_REFUSED_MESSAGE)]: 'Nur für Behandelnde.',
    [messageKey('This patient has no Telegram chat, so the link cannot be sent.')]: 'Kein Telegram-Chat, der Link kann nicht gesendet werden.',
    [messageKey('Dec', 'month')]: 'Dez',
  });

  test('gets the sentence in their language, with the date as a value', () => {
    expect(describePrescriptionDelivery({}, german).summary).toBe('Noch nicht gesendet');
    const both = describePrescriptionDelivery({ patientLinkSentAt: SENT, patientLinkOpenedAt: OPENED }, german).summary;
    expect(both).toMatch(/^Gesendet \d{1,2} Dez 2026 · geöffnet \d{1,2} Dez 2026$/);
    expect(describePrescriptionDelivery({ patientLinkFailedCount: 1 }, german).warning).toBe('1 fehlgeschlagener Zugriffsversuch');
    expect(describePrescriptionDelivery({ patientLinkFailedCount: 3 }, german).warning).toBe('3 fehlgeschlagene Zugriffsversuche');
    expect(describePrescriptionCancellation({ cancelledAt: SENT, cancelledByRole: 'pharmacist' }, german)?.headline).toMatch(
      /^Von der Apotheke storniert · \d{1,2} Dez 2026$/,
    );
    expect(prescriptionLinkCopiedToast(german).title).toBe('Link kopiert');
    expect(prescriptionSendToast({ ok: true, channel: 'telegram' }, german).title).toBe('Über Telegram gesendet');
    expect(describePrescriptionSendFailure('not-allowed', german)).toBe('Nur für Behandelnde.');
    expect(describePrescriptionSendFailure('no-channel', german)).toBe('Kein Telegram-Chat, der Link kann nicht gesendet werden.');
    // a sentence this catalog does not hold: the English
    expect(describePrescriptionCancelFailure('not-found', german)).toBe('This prescription could not be found.');
  });

  test('what was typed and the variant are never changed', () => {
    const line = describePrescriptionCancellation(
      { cancelledAt: SENT, cancelledByRole: 'doctor', cancellationReason: 'Switching to Enoxaparin 40 mg once daily' },
      german,
    );
    expect(line?.reason).toBe('Switching to Enoxaparin 40 mg once daily');
    expect(line?.role).toBe('doctor');
    expect(prescriptionCancelToast({ ok: false, reason: 'offline' }, german).variant).toBe('destructive');
  });

  test("a patient's reason code reads as the patient's own sentence in that language", () => {
    const arabic = createI18n('ar', {});
    const offered = getPatientCancellationReasons('Arabic');
    for (const { code, label } of offered) {
      expect(describePatientReasonCode(code, arabic)).toBe(label);
      expect(/[\u0600-\u06ff]/.test(label)).toBe(true);
    }
    // German patient sentences come with the German patient side (plan PR 9): English till then.
    for (const code of PATIENT_CANCELLATION_REASONS) {
      expect(describePatientReasonCode(code, german)).toBe(describePatientReasonCode(code));
    }
  });

  test('Arabic: the date keeps its own order inside the sentence', () => {
    const arabic = createI18n('ar', {
      [messageKey('Sent {sent} · not opened yet')]: 'أُرسلت {sent} · لم تُفتح بعد',
    });
    const line = describePrescriptionDelivery({ patientLinkSentAt: SENT }, arabic).summary;
    expect(line).not.toBe(stripIsolates(line));
    // The month in Arabic from the organization's set (Q21), whatever the catalog holds.
    expect(stripIsolates(line)).toMatch(/^أُرسلت \d{1,2} ديسمبر 2026 · لم تُفتح بعد$/);
  });
});
