// packages/shared/src/anesthesia/requests.test.ts
// Asking for anesthesia: what a request may carry, when it is open, and which case closes it.
import { describe, expect, test } from 'bun:test';
import { DRAFT_LABEL } from './catalog';
import {
  REQUEST_ACTIONS,
  validateRequestAction,
  REQUEST_CLOSE_REASONS,
  REQUEST_EVENT_KINDS,
  REQUEST_LIMITS,
  REQUEST_REASONS,
  REQUEST_REASONS_NOTE,
  REQUEST_REASON_LABELS,
  REQUEST_TOLD_AGAIN_MINUTES,
  REQUEST_TOLD_AGAIN_NOTE,
  REQUEST_URGENCIES,
  caseClosesRequest,
  isOpenRequest,
  isUntakenRequest,
  requestReasonLabel,
  validateAnesthesiaRequest,
} from './requests';
import { SHORT_CASE_KINDS } from './shortCase';

const PATIENT = '11111111-1111-4111-8111-111111111111';

describe('the lists', () => {
  test('the reasons are a draft; each has a label and fits its column', () => {
    expect(REQUEST_REASONS_NOTE).toBe(DRAFT_LABEL);
    expect(REQUEST_TOLD_AGAIN_NOTE).toBe(DRAFT_LABEL);
    expect(REQUEST_TOLD_AGAIN_MINUTES).toBe(10);
    for (const r of REQUEST_REASONS) {
      expect(REQUEST_REASON_LABELS[r].length).toBeGreaterThan(0);
      expect(r.length).toBeLessThanOrEqual(REQUEST_LIMITS.reasonMax);
    }
  });

  test('every kind of short case can be asked for by the same word', () => {
    for (const k of SHORT_CASE_KINDS) expect((REQUEST_REASONS as readonly string[]).includes(k)).toBe(true);
  });

  test('the stored words', () => {
    expect([...REQUEST_URGENCIES]).toEqual(['now', 'later']);
    expect([...REQUEST_CLOSE_REASONS]).toEqual(['case_made', 'done', 'withdrawn']);
    expect([...REQUEST_EVENT_KINDS]).toEqual(['asked', 'told', 'told_again', 'taken', 'given_back', 'given_to', 'withdrawn', 'closed']);
  });
});

describe('a body that asks', () => {
  test('a reason and now', () => {
    expect(validateAnesthesiaRequest({ patientId: PATIENT, reason: 'nerve_block', urgency: 'now' })).toEqual({
      ok: true,
      value: { patientId: PATIENT, reason: 'nerve_block', reasonOther: null, urgency: 'now', wantedOn: null },
    });
  });

  test('later may name a day; now may not', () => {
    const later = validateAnesthesiaRequest({ patient_id: PATIENT, reason: 'assessment', urgency: 'later', wanted_on: '2026-02-03' });
    expect(later.ok).toBe(true);
    if (later.ok) expect(later.value.wantedOn).toBe('2026-02-03');
    expect(validateAnesthesiaRequest({ patientId: PATIENT, reason: 'assessment', urgency: 'later' }).ok).toBe(true);
    expect(validateAnesthesiaRequest({ patientId: PATIENT, reason: 'assessment', urgency: 'now', wantedOn: '2026-02-03' }).ok).toBe(false);
    expect(validateAnesthesiaRequest({ patientId: PATIENT, reason: 'assessment', urgency: 'later', wantedOn: '2026-02-30' }).ok).toBe(false);
    expect(validateAnesthesiaRequest({ patientId: PATIENT, reason: 'assessment', urgency: 'later', wantedOn: 'tomorrow' }).ok).toBe(false);
  });

  test('other needs its few words, and only other takes them', () => {
    const other = validateAnesthesiaRequest({ patientId: PATIENT, reason: 'other', reasonOther: ' dressing change ', urgency: 'now' });
    expect(other.ok).toBe(true);
    if (other.ok) expect(other.value.reasonOther).toBe('dressing change');
    expect(validateAnesthesiaRequest({ patientId: PATIENT, reason: 'other', urgency: 'now' })).toEqual({
      ok: false,
      errors: ['The reason other needs reasonOther.'],
    });
    expect(validateAnesthesiaRequest({ patientId: PATIENT, reason: 'line', reasonOther: 'x', urgency: 'now' }).ok).toBe(false);
    expect(validateAnesthesiaRequest({ patientId: PATIENT, reason: 'other', reasonOther: 'x'.repeat(81), urgency: 'now' }).ok).toBe(false);
  });

  test('a patient, a known reason and an urgency are needed', () => {
    expect(validateAnesthesiaRequest({ reason: 'line', urgency: 'now' }).ok).toBe(false);
    expect(validateAnesthesiaRequest({ patientId: PATIENT, reason: 'coffee', urgency: 'now' }).ok).toBe(false);
    expect(validateAnesthesiaRequest({ patientId: PATIENT, reason: 'line', urgency: 'soon' }).ok).toBe(false);
    expect(validateAnesthesiaRequest(null).ok).toBe(false);
  });
});

describe('a body that moves a request', () => {
  test('five actions; only give_to names a person, and it must', () => {
    expect([...REQUEST_ACTIONS]).toEqual(['take', 'give_back', 'give_to', 'withdraw', 'close']);
    expect(validateRequestAction({ action: 'take' })).toEqual({ ok: true, value: { action: 'take', toUserId: null } });
    expect(validateRequestAction({ action: 'give_to', to_user_id: PATIENT })).toEqual({
      ok: true,
      value: { action: 'give_to', toUserId: PATIENT },
    });
    expect(validateRequestAction({ action: 'give_to' })).toEqual({ ok: false, errors: ['give_to needs toUserId.'] });
    expect(validateRequestAction({ action: 'take', toUserId: PATIENT }).ok).toBe(false);
    expect(validateRequestAction({ action: 'give_to', toUserId: 'someone' }).ok).toBe(false);
    expect(validateRequestAction({ action: 'delete' }).ok).toBe(false);
    expect(validateRequestAction(7).ok).toBe(false);
  });
});

describe('reading a stored request', () => {
  test('open until it has a closing time; untaken until someone holds it', () => {
    expect(isOpenRequest(null)).toBe(false);
    expect(isOpenRequest({ closedAt: null })).toBe(true);
    expect(isOpenRequest({})).toBe(true);
    expect(isOpenRequest({ closedAt: '2026-01-05T10:00:00.000Z' })).toBe(false);
    expect(isUntakenRequest({ closedAt: null, heldById: null, heldByName: null })).toBe(true);
    expect(isUntakenRequest({ closedAt: null, heldById: PATIENT, heldByName: 'Made-up Person' })).toBe(false);
    expect(isUntakenRequest({ closedAt: '2026-01-05T10:00:00.000Z' })).toBe(false);
  });

  test('a short case closes any request; an operation only one that asked for the operation', () => {
    for (const r of REQUEST_REASONS) expect(caseClosesRequest(r, 'short')).toBe(true);
    expect(caseClosesRequest('operation', 'operation')).toBe(true);
    expect(caseClosesRequest('operation', undefined)).toBe(true);
    for (const r of REQUEST_REASONS.filter((x) => x !== 'operation')) expect(caseClosesRequest(r, 'operation')).toBe(false);
  });

  test('the label of a reason', () => {
    expect(requestReasonLabel({ reason: 'airway_help' })).toBe('Airway help');
    expect(requestReasonLabel({ reason: 'other', reasonOther: 'dressing change' })).toBe('dressing change');
    expect(requestReasonLabel({ reason: 'other' })).toBe('Other');
    expect(requestReasonLabel({ reason: 'a_reason_from_a_newer_build' })).toBe('Other');
  });
});
