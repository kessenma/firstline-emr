// The compatibility table (compat.json) and the code's constants must agree
// (docs/features/versions-and-whats-new/plan.md, D5).
import { describe, expect, test } from 'bun:test';
import { DATA_SHAPE } from '../user/dataShape';
import compat from './compat.json';
import { COMPAT_ROWS, compareReleases, isReleaseVersion } from './index';

const ROW_KEYS = [
  'dataShape',
  'date',
  'firstPhoneVersion',
  'firstServerVersion',
  'note',
  'oldestPhoneShape',
  'oldestServerShape',
];

describe('compat.json', () => {
  test('has at least one row, and only the known keys', () => {
    expect(Object.keys(compat).sort()).toEqual(['about', 'rows']);
    expect(COMPAT_ROWS.length).toBeGreaterThan(0);
    for (const row of compat.rows) expect(Object.keys(row).sort()).toEqual(ROW_KEYS);
  });

  test('the top row is the data shape this code builds with', () => {
    expect(COMPAT_ROWS[0].dataShape).toBe(DATA_SHAPE);
  });

  test("the top row's oldest shapes are the ones the code accepts", () => {
    // Until the window (Phase 1) adds its own constants, a server serves only phones of its own
    // shape and a phone uses only servers of its own shape: both oldest shapes are DATA_SHAPE.
    expect(COMPAT_ROWS[0].oldestPhoneShape).toBe(DATA_SHAPE);
    expect(COMPAT_ROWS[0].oldestServerShape).toBe(DATA_SHAPE);
  });

  test('every row: whole shapes, oldest between 1 and its own, a real date, a note', () => {
    for (const row of COMPAT_ROWS) {
      expect(Number.isSafeInteger(row.dataShape) && row.dataShape >= 1).toBe(true);
      for (const oldest of [row.oldestPhoneShape, row.oldestServerShape]) {
        expect(Number.isSafeInteger(oldest)).toBe(true);
        expect(oldest).toBeGreaterThanOrEqual(1);
        expect(oldest).toBeLessThanOrEqual(row.dataShape);
      }
      expect(row.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new Date(`${row.date}T00:00:00Z`).toISOString().slice(0, 10)).toBe(row.date);
      expect(row.note.trim().length).toBeGreaterThan(0);
    }
  });

  test('versions are release numbers or null (not tagged yet)', () => {
    for (const row of COMPAT_ROWS) {
      for (const v of [row.firstServerVersion, row.firstPhoneVersion]) {
        if (v !== null) expect(isReleaseVersion(v)).toBe(true);
      }
    }
  });

  test('newest first: shapes go down, dates and versions do not go up', () => {
    for (let i = 1; i < COMPAT_ROWS.length; i++) {
      const newer = COMPAT_ROWS[i - 1];
      const older = COMPAT_ROWS[i];
      expect(older.dataShape).toBeLessThan(newer.dataShape);
      expect(older.date <= newer.date).toBe(true);
      for (const key of ['firstServerVersion', 'firstPhoneVersion'] as const) {
        const a = newer[key];
        const b = older[key];
        if (a !== null && b !== null) expect(compareReleases(b, a)!).toBeLessThan(0);
      }
    }
  });
});
