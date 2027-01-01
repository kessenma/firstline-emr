// What pauses a MedGemma batch and the admin's line about it (docs/features/medgemma, Builds
// and the model). Pure.
import { describe, expect, test } from 'bun:test';
import {
  MEDGEMMA_HOLD_MAX_MINUTES,
  MEDGEMMA_MIDBATCH_MAX_PRESSURE,
  MEDGEMMA_MIDBATCH_MIN_FREE_GB,
  MEDGEMMA_FREE_MEMORY_NEEDED_GB,
  MEDGEMMA_PAUSE_RETRY_MS,
  medgemmaPauseLine,
  medgemmaPauseText,
  readHoldRequest,
} from './index';

describe('the numbers', () => {
  test('the mid-batch floor sits below the 4 GB start gate', () => {
    expect(MEDGEMMA_MIDBATCH_MIN_FREE_GB).toBe(1.5);
    expect(MEDGEMMA_MIDBATCH_MIN_FREE_GB).toBeLessThan(MEDGEMMA_FREE_MEMORY_NEEDED_GB);
    expect(MEDGEMMA_MIDBATCH_MAX_PRESSURE).toBe(20);
  });

  test('a pause tries again in a minute; a hold lasts 30 minutes at most', () => {
    expect(MEDGEMMA_PAUSE_RETRY_MS).toBe(60_000);
    expect(MEDGEMMA_HOLD_MAX_MINUTES).toBe(30);
  });
});

describe('the admin line', () => {
  test('a hold says the server updates', () => {
    expect(medgemmaPauseText({ reason: 'hold', freeGb: null, pressure: null })).toBe('Suggestions paused while the server updates');
  });

  test('low memory names the free figure', () => {
    expect(medgemmaPauseText({ reason: 'memory', freeGb: 1.2, pressure: null })).toBe('Suggestions paused: server memory is low (1.2 GB free)');
  });

  test('memory pressure names the share of time programs waited', () => {
    expect(medgemmaPauseText({ reason: 'pressure', freeGb: 2.4, pressure: 31.5 })).toBe(
      'Suggestions paused: server memory is low (2.4 GB free, programs waited for memory 32% of the time)',
    );
    expect(medgemmaPauseText({ reason: 'pressure', freeGb: null, pressure: 25 })).toBe(
      'Suggestions paused: server memory is low (programs waited for memory 25% of the time)',
    );
  });

  test('the line says when it tries again', () => {
    const fmt = (iso: string) => `[${iso}]`;
    expect(medgemmaPauseLine({ text: 'Suggestions paused while the server updates', retryAt: '2027-01-01T10:00:00.000Z' }, fmt)).toBe(
      'Suggestions paused while the server updates. Tries again at [2027-01-01T10:00:00.000Z].',
    );
    expect(medgemmaPauseLine({ text: 'Suggestions paused while the server updates', retryAt: null }, fmt)).toBe(
      'Suggestions paused while the server updates.',
    );
  });
});

describe('a hold request (POST /api/medgemma/hold)', () => {
  test('no body: the longest hold, reason "update"', () => {
    expect(readHoldRequest(null)).toEqual({ ok: true, value: { minutes: 30, reason: 'update' } });
    expect(readHoldRequest({})).toEqual({ ok: true, value: { minutes: 30, reason: 'update' } });
  });

  test('minutes are capped at 30 and must be a positive number', () => {
    expect(readHoldRequest({ minutes: 45 })).toEqual({ ok: true, value: { minutes: 30, reason: 'update' } });
    expect(readHoldRequest({ minutes: 10 })).toEqual({ ok: true, value: { minutes: 10, reason: 'update' } });
    expect(readHoldRequest({ minutes: 2.5 })).toEqual({ ok: true, value: { minutes: 2.5, reason: 'update' } });
    expect(readHoldRequest({ minutes: 0 }).ok).toBe(false);
    expect(readHoldRequest({ minutes: -1 }).ok).toBe(false);
    expect(readHoldRequest({ minutes: '10' }).ok).toBe(false);
  });

  test('the reason is short plain words; anything else is refused', () => {
    expect(readHoldRequest({ reason: 'deploy web 3f2a1b0' })).toEqual({ ok: true, value: { minutes: 30, reason: 'deploy web 3f2a1b0' } });
    expect(readHoldRequest({ reason: 'x'.repeat(81) }).ok).toBe(false);
    expect(readHoldRequest({ reason: '<script>' }).ok).toBe(false);
    expect(readHoldRequest({ reason: 3 }).ok).toBe(false);
  });

  test('unknown fields and non-objects are refused', () => {
    expect(readHoldRequest({ patientId: 'a' }).ok).toBe(false);
    expect(readHoldRequest([1]).ok).toBe(false);
    expect(readHoldRequest('30').ok).toBe(false);
  });
});
