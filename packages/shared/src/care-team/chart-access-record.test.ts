import { describe, expect, test } from 'bun:test';
import {
  CHART_ACCESS_ACTION_LABELS,
  CHART_ACCESS_ACTIONS,
  CHART_ACCESS_REPEAT_ACTIONS,
  CHART_ACCESS_RETENTION_CHOICES,
  DEFAULT_CHART_ACCESS_RETENTION_DAYS,
  chartUseOfMethod,
  clientOccurredAt,
  isChartAccessAction,
  isRetentionChoice,
} from './chart-access-record';

describe('chart access record rules', () => {
  test('every action has a label, and the default retention is one of the choices', () => {
    for (const action of CHART_ACCESS_ACTIONS) {
      expect(CHART_ACCESS_ACTION_LABELS[action]).toBeTruthy();
      expect(isChartAccessAction(action)).toBe(true);
    }
    expect(isChartAccessAction('read')).toBe(false);
    expect(CHART_ACCESS_RETENTION_CHOICES.map((c) => c.days)).toContain(
      DEFAULT_CHART_ACCESS_RETENTION_DAYS,
    );
    expect(isRetentionChoice(365)).toBe(true);
    expect(isRetentionChoice(1)).toBe(false);
    expect(isRetentionChoice('365')).toBe(false);
  });

  test('a read opens the chart, any other request changes it; opens and changes count once', () => {
    expect(chartUseOfMethod('GET')).toBe('open');
    expect(chartUseOfMethod('head')).toBe('open');
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) expect(chartUseOfMethod(method)).toBe('change');
    expect([...CHART_ACCESS_REPEAT_ACTIONS].sort()).toEqual(['change', 'open']);
    expect(CHART_ACCESS_ACTION_LABELS.change).toBe('Changed the chart');
  });

  test("a phone's open keeps its own time unless it is in the future or too old", () => {
    const now = new Date('2026-12-21T12:00:00Z');
    expect(clientOccurredAt('2026-12-21T09:30:00Z', now).toISOString()).toBe('2026-12-21T09:30:00.000Z');
    // A few minutes ahead (phone clock) is fine; further ahead is not.
    expect(clientOccurredAt('2026-12-21T12:04:00Z', now).toISOString()).toBe('2026-12-21T12:04:00.000Z');
    expect(clientOccurredAt('2026-12-22T12:00:00Z', now)).toBe(now);
    expect(clientOccurredAt('2026-01-01T00:00:00Z', now)).toBe(now);
    expect(clientOccurredAt('not a date', now)).toBe(now);
    expect(clientOccurredAt(undefined, now)).toBe(now);
    expect(clientOccurredAt({}, now)).toBe(now);
  });
});
