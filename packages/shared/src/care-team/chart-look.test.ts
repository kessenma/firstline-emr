import { describe, expect, test } from 'bun:test';
import {
  CHART_LOOK_MS,
  CHART_LOOK_REASON_MIN,
  checkLookReason,
  isLookActive,
  lookBannerText,
  lookEndsAt,
  lookTimeLeft,
} from './chart-look';
import { evaluateChartAccess } from './chart-access';
import { CLINICIAN } from '../user/accountTypes';

const NOW = new Date('2026-12-21T10:00:00Z');

describe('24-hour look', () => {
  test('a reason is required and tidied', () => {
    expect(checkLookReason(undefined).ok).toBe(false);
    expect(checkLookReason('   ').ok).toBe(false);
    expect(checkLookReason('x'.repeat(CHART_LOOK_REASON_MIN - 1)).ok).toBe(false);
    expect(checkLookReason('x'.repeat(501)).ok).toBe(false);
    expect(checkLookReason('  covering   tonight\nfor Dr A ')).toEqual({
      ok: true,
      reason: 'covering tonight for Dr A',
    });
  });

  test('it lasts 24 hours unless ended early', () => {
    const ends = lookEndsAt(NOW);
    expect(ends.getTime() - NOW.getTime()).toBe(CHART_LOOK_MS);
    expect(isLookActive({ endsAt: ends.toISOString() }, NOW)).toBe(true);
    expect(isLookActive({ endsAt: ends.toISOString() }, new Date(ends.getTime() + 1))).toBe(false);
    expect(isLookActive({ endsAt: ends.toISOString(), endedAt: NOW.toISOString() }, NOW)).toBe(false);
    expect(isLookActive({ endsAt: 'nonsense' }, NOW)).toBe(false);
  });

  test('time left and the banner', () => {
    const ends = lookEndsAt(NOW).toISOString();
    expect(lookTimeLeft(ends, NOW)).toBe('24 h left');
    expect(lookTimeLeft(ends, new Date(NOW.getTime() + 55 * 60_000))).toBe('23 h 5 min left');
    expect(lookTimeLeft(ends, new Date(NOW.getTime() + CHART_LOOK_MS - 12 * 60_000))).toBe('12 min left');
    expect(lookTimeLeft(ends, new Date(NOW.getTime() + CHART_LOOK_MS - 20_000))).toBe(
      'less than a minute left',
    );
    expect(lookTimeLeft(ends, new Date(NOW.getTime() + CHART_LOOK_MS))).toBe('ended');
    expect(lookBannerText(ends, NOW)).toContain('Every open is recorded');
    expect(lookBannerText(ends, new Date(NOW.getTime() + CHART_LOOK_MS + 1))).toContain('has ended');
  });

  test('the chart rule: a look opens a chart the rule refuses, and changes nothing else', () => {
    const outside = {
      accountType: CLINICIAN,
      userId: 'u1',
      doctorSpecialties: ['Spine'],
      patient: { specialties: ['Cardiology'], careTeam: [] },
    };
    expect(evaluateChartAccess(outside).allowed).toBe(false);
    expect(evaluateChartAccess({ ...outside, hasChartLook: true })).toEqual({
      allowed: true,
      reason: 'allowed-chart-look',
      message: null,
    });
    // Care team and specialty still name their own reason when a look runs too.
    expect(
      evaluateChartAccess({ ...outside, doctorSpecialties: ['Cardiology'], hasChartLook: true }).reason,
    ).toBe('allowed-specialty-match');
    expect(evaluateChartAccess({ ...outside, accountType: 'Triage', hasChartLook: false }).reason).toBe(
      'allowed-non-doctor',
    );
    // The refusal names both ways in.
    expect(evaluateChartAccess(outside).message).toContain('24 hours');
  });
});
