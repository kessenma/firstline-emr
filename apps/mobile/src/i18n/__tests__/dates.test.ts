// apps/mobile/src/i18n/__tests__/dates.test.ts
//
// Dates on the phone (plan D8): English keeps the text it had; Arabic and German get day,
// month name from the catalog, year, a 24-hour clock and Latin digits, never the device's
// own formatter. The last test holds the rule in the source: a date formatted with
// `toLocaleDateString` / `toLocaleTimeString` is handed to `clinicalDateOr`.
import fs from 'fs';
import path from 'path';
import { messageKey, setActiveI18n, setLanguage, stripIsolates } from '@firstline/shared/i18n';
import { formatMedicationDate, formatMedicationDateOnly } from '@firstline/shared/medications';
import { formatDate, formatDateWithTime } from '@firstline/shared/patient-utils';

const AFTERNOON = new Date(2026, 11, 23, 22, 1, 0);

afterEach(() => {
  setActiveI18n(null);
});

describe('dates on the phone', () => {
  it('keeps English as it was', () => {
    expect(formatMedicationDate(AFTERNOON)).toBe(
      new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(AFTERNOON),
    );
    expect(formatMedicationDateOnly(AFTERNOON)).toBe(
      new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric' }).format(AFTERNOON),
    );
    expect(formatDate(AFTERNOON)).toBe(AFTERNOON.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }));
  });

  it('gives German the day, the month from the catalog, the year and a 24-hour clock', () => {
    setLanguage('de', { [messageKey('Dec', 'month')]: 'Dez' });
    expect(formatMedicationDateOnly(AFTERNOON)).toBe('23 Dez 2026');
    expect(formatMedicationDate(AFTERNOON)).toBe('23 Dez 2026, 22:01');
    expect(formatDateWithTime(AFTERNOON)).toBe('23 Dez 2026, 22:01');
  });

  it('shows a date of birth as written, in Latin digits, in Arabic', () => {
    setLanguage('ar', { [messageKey('Jan', 'month')]: 'يناير' });
    const text = stripIsolates(formatDate('1992-01-10'));
    expect(text).toBe('10 يناير 1992');
    expect(stripIsolates(formatMedicationDate(AFTERNOON))).not.toMatch(/[\u0660-\u0669\u06f0-\u06f9]|AM|PM/);
    expect(stripIsolates(formatMedicationDate(AFTERNOON))).toContain('22:01');
  });
});

describe('the phone never prints a date with the device formatter alone', () => {
  const SRC = path.resolve(__dirname, '../..');
  // A call on a value that may be absent (`lastChecked?.toLocaleTimeString()`): two admin
  // status lines for IT, left as they are.
  const ALLOWED: Record<string, number> = {
    'components/admin/sections/powerSyncService/PowerSyncServiceView.tsx': 1,
    'components/admin/sections/translationService/TranslationServiceView.tsx': 1,
  };

  function files(dir: string, out: string[] = []): string[] {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!/^(__tests__|__mocks__|testing|assets|data)$/.test(entry.name)) files(full, out);
      } else if (/\.tsx?$/.test(entry.name) && !/\.(test|d)\.tsx?$/.test(entry.name)) out.push(full);
    }
    return out;
  }

  it('hands every toLocaleDateString and toLocaleTimeString to clinicalDateOr', () => {
    const offenders: string[] = [];
    for (const file of files(SRC)) {
      const source = fs.readFileSync(file, 'utf8');
      const calls = (source.match(/\.toLocale(Date|Time)String\(/g) ?? []).length;
      if (calls === 0) continue;
      const routed = (source.match(/clinicalDateOr\(\s*[^;]*?\.toLocale(Date|Time)String\(/g) ?? []).length;
      const rel = path.relative(SRC, file);
      if (calls - routed > (ALLOWED[rel] ?? 0)) offenders.push(`${rel}: ${calls - routed} not routed`);
    }
    expect(offenders).toEqual([]);
  });
});
