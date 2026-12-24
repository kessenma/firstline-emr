// apps/mobile/src/utils/__tests__/strictLimits.test.ts
// The organization's own limits table: typed numbers read strictly before the choice is saved.
import { DEFAULT_LIMIT_SETTINGS, readOwnRows, type LimitSettings } from '@firstline/shared/anesthesia';
import { strictLimitSettings } from '../anesthesia/strictLimits';

const own = (mgPerKg: string, maxMg = ''): LimitSettings => ({
  ...DEFAULT_LIMIT_SETTINGS,
  tableId: 'own',
  ownRows: [{ name: 'Lidocaine', mgPerKg, maxMg, epiMgPerKg: '', epiMaxMg: '' }],
});

describe('strictLimitSettings', () => {
  it('saves 4,5 and ٤٫٥ as 4.5, which every reader reads the same', () => {
    for (const typed of ['4,5', '٤٫٥', '4٫5', '4.5']) {
      const read = strictLimitSettings(own(typed, '300'));
      expect(read.ok).toBe(true);
      const rows = read.ok ? read.settings.ownRows : [];
      expect(rows[0].mgPerKg).toBe('4.5');
      expect(readOwnRows(rows).rows[0].plain).toEqual({ mgPerKg: 4.5, maxMg: 300 });
    }
  });

  it('refuses 2,500 with one sentence naming the row and the field (it was kept as 2.5)', () => {
    // The shared reader is strict too now (lang-p5-web-numbers): the row is not read at all.
    expect(readOwnRows(own('4.5', '2,500').ownRows).rows).toEqual([]);
    expect(strictLimitSettings(own('4.5', '2,500'))).toEqual({
      ok: false,
      error: 'Lidocaine, Maximum, mg: 2,500 could mean 2.5 or 2500; type the number without a thousands mark.',
    });
  });

  it('other tables come back unchanged', () => {
    const settings = { ...DEFAULT_LIMIT_SETTINGS, ownRows: own('2,500').ownRows };
    expect(strictLimitSettings(settings)).toEqual({ ok: true, settings });
  });
});
