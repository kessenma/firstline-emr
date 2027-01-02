// A length of time in the record is written by one helper. Without a reader it is the record's
// own English; a named reader gets their words around the same numbers.
import { describe, expect, test } from 'bun:test';
import { createI18n, stripIsolates } from '../i18n';
import { formatMinutes, MINUTE_MS } from './clock';

const GERMAN = createI18n('de', { '{minutes} min': '{minutes} Min.', '{hours} h {minutes} min': '{hours} Std. {minutes} Min.' });
const ARABIC = createI18n('ar', { '{minutes} min': '{minutes} MIN', '{hours} h {minutes} min': '{hours} H {minutes} MIN' });

describe('formatMinutes for a reader', () => {
  test('no reader named: the English it always gave', () => {
    expect(formatMinutes(17 * MINUTE_MS)).toBe('17 min');
    expect(formatMinutes(483 * MINUTE_MS)).toBe('8 h 03 min');
    expect(formatMinutes(-5)).toBe('0 min');
  });

  test('an English reader reads the same', () => {
    expect(formatMinutes(483 * MINUTE_MS, createI18n('en'))).toBe('8 h 03 min');
  });

  test('another reader gets their words; the numbers and their order stay', () => {
    expect(formatMinutes(17 * MINUTE_MS, GERMAN)).toBe('17 Min.');
    expect(formatMinutes(483 * MINUTE_MS, GERMAN)).toBe('8 Std. 03 Min.');
    expect(stripIsolates(formatMinutes(483 * MINUTE_MS, ARABIC))).toBe('8 H 03 MIN');
  });

  test('a reader with no row for it reads the English', () => {
    expect(formatMinutes(65 * MINUTE_MS, createI18n('de', {}))).toBe('1 h 05 min');
  });
});
